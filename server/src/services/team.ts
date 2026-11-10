import { randomBytes } from 'node:crypto';
import type { Accent, InviteCreated, InvitePreview, InviteRole, MyInvite, Role, Team, TeamInvite } from '@smartbills/shared';
import { ROLE_INFO } from '@smartbills/shared';
import { prisma } from '../db.ts';
import { HttpError, notFound } from '../http.ts';
import { sha256 } from '../auth.ts';
import { logoUrl } from '../mappers.ts';
import { mailConfigured, publicUrl, sendMail, senderHeader } from './mail.ts';

const INVITE_DAYS = 14;
const DAY = 864e5;

type Actor = { id: string; email: string; name: string };
type InviteRow = { id: string; email: string; role: string; createdAt: Date; expiresAt: Date; invitedBy: { name: string } };

const toInvite = (r: InviteRow): TeamInvite => ({
  id: r.id,
  email: r.email,
  role: r.role as InviteRole,
  invitedBy: r.invitedBy.name,
  createdAt: r.createdAt.toISOString(),
  expiresAt: r.expiresAt.toISOString(),
});

const companyCard = (c: { name: string; accent: string; logoHash: string | null }) => ({
  name: c.name,
  accent: c.accent as Accent,
  logoUrl: logoUrl(c.logoHash),
});

// team page
export async function listTeam(companyId: string): Promise<Team> {
  const c = await prisma.company.findUniqueOrThrow({
    where: { id: companyId },
    include: {
      owner: true,
      members: { include: { user: true }, orderBy: { createdAt: 'asc' } },
      invites: { where: { acceptedAt: null }, include: { invitedBy: { select: { name: true } } }, orderBy: { createdAt: 'desc' } },
    },
  });
  return {
    members: [
      { userId: c.owner.id, name: c.owner.name, email: c.owner.email, role: 'owner', joinedAt: c.createdAt.toISOString() },
      ...c.members.map((m) => ({ userId: m.userId, name: m.user.name, email: m.user.email, role: m.role as Role, joinedAt: m.createdAt.toISOString() })),
    ],
    invites: c.invites.map(toInvite),
  };
}

// invites
// replaces any pending invite for the same email
export async function createInvite(companyId: string, email: string, role: InviteRole, actor: Actor): Promise<InviteCreated> {
  const company = await prisma.company.findUniqueOrThrow({ where: { id: companyId }, include: { owner: true } });
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing && (existing.id === company.ownerId || (await prisma.companyMember.findUnique({ where: { companyId_userId: { companyId, userId: existing.id } } })))) {
    throw new HttpError(409, `${email} is already in ${company.name}. Change their role in the list instead.`);
  }
  await prisma.companyInvite.deleteMany({ where: { companyId, email, acceptedAt: null } });
  return issue(companyId, company.name, email, role, actor);
}

// new token, old link stops working
export async function resendInvite(companyId: string, inviteId: string, actor: Actor): Promise<InviteCreated> {
  const inv = await prisma.companyInvite.findFirst({ where: { id: inviteId, companyId, acceptedAt: null }, include: { company: true } });
  if (!inv) throw notFound('Invitation');
  await prisma.companyInvite.delete({ where: { id: inv.id } });
  return issue(companyId, inv.company.name, inv.email, inv.role as InviteRole, actor);
}

export async function revokeInvite(companyId: string, inviteId: string) {
  const { count } = await prisma.companyInvite.deleteMany({ where: { id: inviteId, companyId, acceptedAt: null } });
  if (!count) throw notFound('Invitation');
}

async function issue(companyId: string, companyName: string, email: string, role: InviteRole, actor: Actor): Promise<InviteCreated> {
  const token = randomBytes(32).toString('base64url');
  const row = await prisma.companyInvite.create({
    data: { companyId, email, role, tokenHash: sha256(token), invitedById: actor.id, expiresAt: new Date(Date.now() + INVITE_DAYS * DAY) },
    include: { invitedBy: { select: { name: true } } },
  });
  const link = `${publicUrl()}/invite/${token}`;
  let emailed = false;
  try {
    await sendMail({ from: senderHeader(companyName), replyTo: actor.email, to: email, ...inviteEmail(companyName, actor.name, role, link) });
    emailed = mailConfigured();
  } catch (e) {
    console.error('invite email failed', e);
  }
  return { invite: toInvite(row), link, emailed };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function inviteEmail(company: string, inviter: string, role: InviteRole, link: string) {
  const r = ROLE_INFO[role];
  const subject = `${inviter} invited you to ${company} on SmartBills`;
  const text = [
    `${inviter} invited you to join ${company} on SmartBills as ${r.label}.`,
    '',
    `${r.label}: ${r.summary}`,
    '',
    `Accept the invitation: ${link}`,
    '',
    `The link works for ${INVITE_DAYS} days. If you weren't expecting this, you can ignore it.`,
  ].join('\n');
  const html = `<!doctype html><html><body style="margin:0;padding:32px 12px;background:#eef0f5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:10px;overflow:hidden;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1a1d28">
<tr><td style="height:6px;background:#3243c9"></td></tr>
<tr><td style="padding:28px 32px 6px;font-size:20px;font-weight:700">Join ${esc(company)} on SmartBills</td></tr>
<tr><td style="padding:6px 32px 0;font-size:15px;line-height:1.55">${esc(inviter)} invited you to join <b>${esc(company)}</b> as <b>${esc(r.label)}</b>.</td></tr>
<tr><td style="padding:14px 32px 0"><div style="background:#f5f6f9;border-radius:8px;padding:12px 14px;font-size:13px;color:#4a5064;line-height:1.5"><b style="color:#1a1d28">${esc(r.label)}</b>: ${esc(r.summary)}</div></td></tr>
<tr><td style="padding:22px 32px 8px"><a href="${link}" style="display:inline-block;background:#3243c9;color:#fff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:8px">Accept invitation</a></td></tr>
<tr><td style="padding:10px 32px 26px;font-size:12px;color:#6a7083;line-height:1.5">The link works for ${INVITE_DAYS} days. If you weren’t expecting this, you can ignore it.</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}

// members
async function memberOrThrow(companyId: string, userId: string) {
  const company = await prisma.company.findUniqueOrThrow({ where: { id: companyId }, select: { ownerId: true } });
  if (company.ownerId === userId) throw new HttpError(403, 'The owner’s access can’t be changed or removed.');
  const m = await prisma.companyMember.findUnique({ where: { companyId_userId: { companyId, userId } } });
  if (!m) throw notFound('Member');
  return m;
}

export async function setMemberRole(companyId: string, userId: string, role: InviteRole) {
  await memberOrThrow(companyId, userId);
  await prisma.companyMember.update({ where: { companyId_userId: { companyId, userId } }, data: { role } });
}

export async function removeMember(companyId: string, userId: string) {
  await memberOrThrow(companyId, userId);
  await prisma.companyMember.delete({ where: { companyId_userId: { companyId, userId } } });
}

// invitee side
const byToken = (token: string) =>
  prisma.companyInvite.findUnique({
    where: { tokenHash: sha256(token) },
    include: { company: true, invitedBy: { select: { name: true } } },
  });

export async function previewInvite(token: string): Promise<InvitePreview> {
  const inv = await byToken(token);
  if (!inv) throw new HttpError(404, 'This invitation link isn’t valid. It may have been replaced by a newer one or withdrawn.');
  const accountExists = !!(await prisma.user.findUnique({ where: { email: inv.email }, select: { id: true } }));
  return {
    company: companyCard(inv.company),
    email: inv.email,
    role: inv.role as InviteRole,
    invitedBy: inv.invitedBy.name,
    status: inv.acceptedAt ? 'accepted' : inv.expiresAt < new Date() ? 'expired' : 'pending',
    accountExists,
  };
}

export async function myInvites(user: Actor): Promise<MyInvite[]> {
  const rows = await prisma.companyInvite.findMany({
    where: { email: user.email, acceptedAt: null, expiresAt: { gt: new Date() } },
    include: { company: true, invitedBy: { select: { name: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map((r) => ({ id: r.id, company: companyCard(r.company), role: r.role as InviteRole, invitedBy: r.invitedBy.name }));
}

export async function acceptInvite(user: Actor, ref: { token: string } | { id: string }): Promise<string> {
  const inv = 'token' in ref
    ? await byToken(ref.token)
    : await prisma.companyInvite.findFirst({ where: { id: ref.id, email: user.email }, include: { company: true, invitedBy: { select: { name: true } } } });
  if (!inv) throw notFound('Invitation');
  if (inv.email !== user.email) {
    throw new HttpError(403, `This invitation is for ${inv.email}. Log in with that email to accept it.`);
  }
  if (inv.acceptedAt) {
    // double click etc
    const ok = inv.company.ownerId === user.id || (await prisma.companyMember.findUnique({ where: { companyId_userId: { companyId: inv.companyId, userId: user.id } } }));
    if (ok) return inv.companyId;
    throw new HttpError(410, 'This invitation has already been used.');
  }
  if (inv.expiresAt < new Date()) throw new HttpError(410, 'This invitation has expired. Ask for a new one.');

  await prisma.$transaction(async (tx) => {
    if (inv.company.ownerId !== user.id) {
      await tx.companyMember.upsert({
        where: { companyId_userId: { companyId: inv.companyId, userId: user.id } },
        create: { companyId: inv.companyId, userId: user.id, role: inv.role },
        update: { role: inv.role },
      });
    }
    await tx.companyInvite.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } });
  });
  return inv.companyId;
}

export async function declineInvite(user: Actor, id: string) {
  const { count } = await prisma.companyInvite.deleteMany({ where: { id, email: user.email, acceptedAt: null } });
  if (!count) throw notFound('Invitation');
}
