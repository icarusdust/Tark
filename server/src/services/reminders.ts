import { randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { T, asLanguage, calcTotals, dateText, dueDate, money, reminderLabel } from '@smartbills/shared';
import { prisma } from '../db.ts';
import { publicUrl, renderInvoiceEmail, sendMail, senderHeader } from './mail.ts';
import { SYSTEM, audit } from './audit.ts';
import { addDays, daysBetween, localHour, localToday } from './clock.ts';

// office hours only
const OFFICE_FROM = 9;
const OFFICE_TO = 18;

type CompanyLike = { remindersOn: boolean; reminderDays: number[] };
type InvoiceLike = { kind: string; status: string; dueCents: number; remindersPaused: boolean; issued: Date; terms: number; emails?: { status: string }[] };

function eligible(company: CompanyLike, inv: InvoiceLike) {
  return company.remindersOn && company.reminderDays.length > 0 && inv.kind === 'invoice' && inv.status === 'sent' && inv.dueCents > 0 && !inv.remindersPaused;
}

// only the latest due reminder is sent, skipped days don't count
export function nextReminderFor(company: CompanyLike, inv: InvoiceLike, sentDays: number[], today = localToday()): string | null {
  if (!eligible(company, inv) || !inv.emails?.length) return null;
  const due = dueDate(inv.issued.toISOString().slice(0, 10), inv.terms);
  const late = daysBetween(due, today);
  const days = [...company.reminderDays].sort((a, b) => a - b);
  const pending = Math.max(...days.filter((d) => d <= late), -Infinity);
  if (Number.isFinite(pending) && !sentDays.some((d) => d >= pending)) return today;
  const next = days.find((d) => d > late);
  return next === undefined ? null : addDays(due, next);
}

// idempotent: each schedule day at most once per invoice
export async function runReminders(now = new Date()) {
  const hour = localHour(now);
  if (hour < OFFICE_FROM || hour >= OFFICE_TO) return 0;
  const today = localToday(now);

  const invoices = await prisma.invoice.findMany({
    where: { kind: 'invoice', status: 'sent', dueCents: { gt: 0 }, remindersPaused: false, company: { remindersOn: true } },
    include: {
      company: true,
      lines: true,
      emails: { where: { status: 'sent' }, orderBy: { createdAt: 'desc' } },
    },
  });

  let sent = 0;
  for (const inv of invoices) {
    const lastToClient = inv.emails.find((e) => e.kind === 'invoice');
    if (!lastToClient || !eligible(inv.company, inv)) continue;
    // not on the same day as the invoice email
    const lastAny = inv.emails[0];
    if (lastAny?.sentAt && now.getTime() - lastAny.sentAt.getTime() < 20 * 3600e3) continue;

    const due = dueDate(inv.issued.toISOString().slice(0, 10), inv.terms);
    const late = daysBetween(due, today);
    const day = Math.max(...inv.company.reminderDays.filter((d) => d <= late), -Infinity);
    if (!Number.isFinite(day)) continue;
    const used = inv.emails.filter((e) => e.kind === 'reminder').map((e) => e.reminderDay ?? -999);
    if (used.some((d) => d >= day)) continue;

    try {
      if (await sendReminder(inv, day, lastToClient.to, lastToClient.cc, late)) sent++;
    } catch (e) {
      console.error(`reminder for ${inv.number} failed`, e);
    }
  }
  return sent;
}

async function sendReminder(inv: { id: string; companyId: string; number: string | null; language: string }, day: number, to: string, cc: string, late: number) {
  const full = await import('./invoices.ts').then((m) => m.getInvoice(inv.companyId, inv.id));
  const lang = asLanguage(inv.language);
  const t = T[lang];
  const from = full.from!;
  const totals = calcTotals(full);
  const amount = money(totals.dueCents, full.currency, lang);
  const due = dateText(dueDate(full.issued, full.terms), lang);
  const snap = full.to;
  const who = (snap?.contact || snap?.name || '').trim().split(/\s+/)[0] || t.hello;
  const subject = t.reminderSubject(full.number ?? '', late > 0);
  const message = t.reminderMessage(who, full.number ?? '', amount, due, late, from.name);

  const token = randomBytes(24).toString('base64url');
  let email;
  try {
    email = await prisma.invoiceEmail.create({
      data: { invoiceId: inv.id, token, kind: 'reminder', reminderDay: day, to, cc, subject, message },
    });
  } catch (e) {
    // another run got it
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return false;
    throw e;
  }

  const mail = renderInvoiceEmail({ invoice: full, subject, message, token, baseUrl: publicUrl() });
  try {
    await sendMail({ from: senderHeader(from.name), replyTo: from.email || undefined, to, cc: cc || undefined, subject, html: mail.html, text: mail.text });
  } catch (e) {
    const reason = (e as Error).message?.slice(0, 300) || 'unknown error';
    await prisma.$transaction([
      prisma.invoiceEmail.update({ where: { id: email.id }, data: { status: 'failed', error: reason } }),
      prisma.invoiceEvent.create({ data: { invoiceId: inv.id, emailId: email.id, type: 'failed', detail: `Reminder: ${reason}`, actor: SYSTEM.name } }),
    ]);
    return false;
  }
  await prisma.$transaction([
    prisma.invoiceEmail.update({ where: { id: email.id }, data: { status: 'sent', sentAt: new Date() } }),
    prisma.invoiceEvent.create({
      data: { invoiceId: inv.id, emailId: email.id, type: 'reminded', detail: `${to} · ${reminderLabel(day).toLowerCase()}${day ? ' the due date' : ''}`, actor: SYSTEM.name },
    }),
  ]);
  await audit(inv.companyId, SYSTEM, { action: 'sent a payment reminder for', entity: 'invoice', entityId: inv.id, label: inv.number, detail: `to ${to}` });
  return true;
}
