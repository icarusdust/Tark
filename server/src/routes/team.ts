import { Router } from 'express';
import { HttpError, parse } from '../http.ts';
import { inviteSchema, roleSchema } from '../schemas.ts';
import { allow } from '../permissions.ts';
import { createInvite, listTeam, removeMember, resendInvite, revokeInvite, setMemberRole } from '../services/team.ts';
import { actorOf, audit } from '../services/audit.ts';
import { ROLE_INFO } from '@smartbills/shared';
import { prisma } from '../db.ts';
import '../types.ts';

export const teamRouter = Router();

teamRouter.get('/', async (req, res) => {
  res.json(await listTeam(req.companyId!));
});

teamRouter.post('/invites', allow('team.manage'), async (req, res) => {
  const { email, role } = parse(inviteSchema, req.body);
  const out = await createInvite(req.companyId!, email, role, req.user!);
  await audit(req.companyId!, actorOf(req), { action: 'invited', entity: 'team', label: email, detail: `as ${ROLE_INFO[role].label}` });
  res.status(201).json(out);
});

teamRouter.post('/invites/:id/resend', allow('team.manage'), async (req, res) => {
  const out = await resendInvite(req.companyId!, req.params.id, req.user!);
  await audit(req.companyId!, actorOf(req), { action: 'sent a new invitation to', entity: 'team', label: out.invite.email });
  res.json(out);
});

teamRouter.delete('/invites/:id', allow('team.manage'), async (req, res) => {
  const inv = await prisma.companyInvite.findFirst({ where: { id: req.params.id, companyId: req.companyId! }, select: { email: true } });
  await revokeInvite(req.companyId!, req.params.id);
  await audit(req.companyId!, actorOf(req), { action: 'withdrew the invitation for', entity: 'team', label: inv?.email ?? '' });
  res.status(204).end();
});

teamRouter.put('/members/:userId', allow('team.manage'), async (req, res) => {
  const { role } = parse(roleSchema, req.body);
  await setMemberRole(req.companyId!, req.params.userId, role);
  const who = await prisma.user.findUnique({ where: { id: req.params.userId }, select: { name: true } });
  await audit(req.companyId!, actorOf(req), { action: 'changed the role of', entity: 'team', label: who?.name ?? '', detail: `to ${ROLE_INFO[role].label}` });
  res.json(await listTeam(req.companyId!));
});

// owner can't leave
teamRouter.delete('/members/:userId', async (req, res) => {
  const self = req.params.userId === req.user!.id;
  if (!self && req.role !== 'owner' && req.role !== 'admin') throw new HttpError(403, 'Only the owner or an admin can manage the team.');
  if (self && req.role === 'owner') throw new HttpError(403, 'The owner can’t leave. Delete the company instead.');
  const who = await prisma.user.findUnique({ where: { id: req.params.userId }, select: { name: true } });
  await removeMember(req.companyId!, req.params.userId);
  await audit(req.companyId!, actorOf(req), self
    ? { action: 'left the company', entity: 'team' }
    : { action: 'removed', entity: 'team', label: who?.name ?? '', detail: 'from the team' });
  res.status(204).end();
});
