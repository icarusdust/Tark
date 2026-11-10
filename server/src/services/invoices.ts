import { randomBytes, randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import {
  T, asLanguage, calcTotals, estonianReference, formatInvoiceNumber, money, nameKey, normalizeLines, parentIdsOf, quoteState,
  todayISO, type InvoiceDraftInput, type InvoiceStatus, type Language, type SendInput,
} from '@smartbills/shared';
import { prisma, type Tx } from '../db.ts';
import { HttpError, notFound } from '../http.ts';
import { toClientSnapshot, toCompany, toInvoice, toSummary } from '../mappers.ts';
import { publicUrl, renderInvoiceEmail, sendMail, senderHeader } from './mail.ts';
import { nextReminderFor } from './reminders.ts';
import { SYSTEM, audit, invoiceLabel, type Actor } from './audit.ts';
import { moveStockForDocument } from './stock.ts';
import { localToday } from './clock.ts';

export const fullInclude = {
  lines: { orderBy: { position: 'asc' as const } },
  events: { orderBy: { at: 'desc' as const }, take: 60 },
  emails: { orderBy: { createdAt: 'desc' as const }, take: 1 },
  creditFor: { select: { id: true, number: true } },
  creditNotes: { select: { id: true, number: true, status: true, totalCents: true }, orderBy: { createdAt: 'asc' as const } },
  recurring: { select: { id: true, interval: true, nextRun: true, active: true } },
  quote: { select: { id: true, number: true, fromQuote: { where: { prepayment: true, status: { not: 'draft' as const } }, select: { number: true }, orderBy: { createdAt: 'asc' as const } } } },
  fromQuote: { select: { id: true, number: true, status: true, prepayment: true, totalCents: true }, orderBy: { createdAt: 'asc' as const } },
};

async function findOwned(db: Tx, companyId: string, id: string) {
  const inv = await db.invoice.findFirst({ where: { id, companyId }, include: fullInclude });
  if (!inv) throw notFound('Invoice');
  return inv;
}

// audit actions that aren't already in the email timeline
const HISTORY_ACTIONS = ['created a draft', 'created a draft quote', 'created a prepayment invoice', 'created an invoice from quote', 'marked as accepted', 'marked as declined', 'reopened', 'created a credit note', 'edited', 'duplicated', 'paused reminders for', 'resumed reminders for', 'created from schedule'];

export async function getInvoice(companyId: string, id: string) {
  const row = await findOwned(prisma, companyId, id);
  const [company, history, sentReminders] = await Promise.all([
    prisma.company.findUniqueOrThrow({ where: { id: companyId } }),
    prisma.auditEvent.findMany({ where: { companyId, entityId: id, action: { in: HISTORY_ACTIONS } }, orderBy: { at: 'desc' }, take: 30 }),
    prisma.invoiceEmail.findMany({ where: { invoiceId: id, kind: 'reminder' }, select: { reminderDay: true } }),
  ]);
  const inv = toInvoice(row);
  inv.nextReminder = nextReminderFor(company, row, sentReminders.map((r) => r.reminderDay ?? -999));
  inv.activity = [
    ...inv.activity,
    ...history.map((h) => ({ id: h.id, type: 'audit' as const, detail: h.action === 'duplicated' ? `${h.action} ${h.detail}` : h.action, at: h.at.toISOString(), by: h.actor })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return inv;
}

export async function listInvoices(companyId: string) {
  const rows = await prisma.invoice.findMany({
    where: { companyId },
    orderBy: [{ updatedAt: 'desc' }],
    include: {
      client: { select: { name: true } },
      emails: { where: { status: 'sent', kind: 'invoice' }, orderBy: { createdAt: 'desc' }, take: 1 },
      // invoiced = has a non-prepayment invoice
      _count: { select: { fromQuote: { where: { prepayment: false } } } },
    },
  });
  return rows.map(toSummary);
}

export const languageFor = (client: { language: string } | null, company: { language: string }): Language =>
  asLanguage(client?.language || company.language);

const QUOTE_VALID_DAYS = 30;

export async function createInvoice(companyId: string, clientId: string | null | undefined, actor: Actor, kind: 'invoice' | 'quote' = 'invoice') {
  const company = await prisma.company.findUniqueOrThrow({ where: { id: companyId } });
  const client = clientId ? await prisma.client.findFirst({ where: { id: clientId, companyId } }) : null;
  if (clientId && !client) throw notFound('Client');
  const row = await prisma.invoice.create({
    data: {
      companyId,
      kind,
      currency: company.currency,
      issued: new Date(todayISO() + 'T00:00:00Z'),
      // terms = valid days for quotes
      terms: kind === 'quote' ? QUOTE_VALID_DAYS : company.terms,
      clientId: client?.id ?? null,
      taxPct: company.taxPct,
      pricesIncludeVat: company.pricesIncludeVat,
      accent: company.accent,
      notes: company.notes,
      language: languageFor(client, company),
      lines: { create: [{ id: randomUUID(), position: 0, description: '', qty: 1, rateCents: 0 }] },
    },
    include: fullInclude,
  });
  await audit(companyId, actor, { action: kind === 'quote' ? 'created a draft quote' : 'created a draft', entity: 'invoice', entityId: row.id, label: client ? `for ${client.name}` : '' });
  return getInvoice(companyId, row.id);
}

export async function updateDraft(companyId: string, id: string, input: InvoiceDraftInput) {
  await prisma.$transaction(async (tx) => {
    const current = await tx.invoice.findFirst({ where: { id, companyId }, select: { status: true, kind: true, clientId: true, prepaidCents: true } });
    if (!current) throw notFound('Invoice');
    if (current.status !== 'draft') throw new HttpError(409, 'Sent invoices are locked. Duplicate it to make changes.');

    // credit note is always for the original client
    const wantedClient = current.kind === 'credit' ? current.clientId : input.clientId;
    const clientId = wantedClient && (await tx.client.findFirst({ where: { id: wantedClient, companyId } })) ? wantedClient : null;
    const wanted = [...new Set(input.lines.map((l) => l.itemId).filter((x): x is string => !!x))];
    const known = new Set((await tx.item.findMany({ where: { id: { in: wanted }, companyId }, select: { id: true } })).map((i) => i.id));
    const lines = normalizeLines(input.lines);
    const kind = current.kind === 'credit' || current.kind === 'quote' ? current.kind : 'invoice';
    const totals = calcTotals({ ...input, lines, kind, prepaidCents: current.prepaidCents, paidCents: kind === 'invoice' ? input.paidCents : 0 });

    await tx.invoiceLine.deleteMany({ where: { invoiceId: id } });
    await tx.invoice.update({
      where: { id },
      data: {
        currency: input.currency,
        issued: new Date(input.issued + 'T00:00:00Z'),
        terms: input.terms,
        clientId,
        discountPct: input.discountPct,
        taxPct: input.taxPct,
        pricesIncludeVat: input.pricesIncludeVat,
        // no partial payments on credit notes / quotes
        paidCents: kind === 'invoice' ? input.paidCents : 0,
        accent: input.accent,
        template: input.template,
        language: input.language,
        notes: input.notes,
        totalCents: totals.totalCents,
        dueCents: totals.dueCents,
        lines: {
          create: lines.map((l, position) => ({
            id: l.id, position, description: l.description, qty: l.qty, rateCents: l.rateCents, parentId: l.parentId,
            itemId: l.itemId && known.has(l.itemId) ? l.itemId : null,
          })),
        },
      },
    });
  });
  return getInvoice(companyId, id);
}

// draft -> issued: validate, catalogue lines, take a number, freeze snapshots
async function finalize(tx: Tx, companyId: string, inv: Awaited<ReturnType<typeof findOwned>>, actor: Actor) {
  const client = inv.clientId ? await tx.client.findFirst({ where: { id: inv.clientId, companyId } }) : null;
  if (!client) throw new HttpError(422, 'Choose a client before sending.');
  if (!inv.lines.some((l) => l.description.trim() && l.qty > 0)) {
    throw new HttpError(422, 'Add at least one line with a description before sending.');
  }
  const credit = inv.kind === 'credit';
  const quote = inv.kind === 'quote';
  if (credit) await checkCreditLimit(tx, inv);
  else await catalogueLines(tx, companyId, inv.lines);

  const number = credit ? await takeCreditNumber(tx, companyId) : quote ? await takeQuoteNumber(tx, companyId) : await takeNumber(tx, companyId);
  const company = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
  await tx.invoice.update({
    where: { id: inv.id },
    data: {
      status: 'sent',
      number,
      // nothing to pay -> no reference
      reference: !credit && !quote && company.useReference ? estonianReference(number) : null,
      sentAt: new Date(),
      fromSnapshot: toCompany(company) as unknown as Prisma.InputJsonObject,
      toSnapshot: toClientSnapshot(client) as unknown as Prisma.InputJsonObject,
    },
  });
  // stock: invoice out, credit note back in. quotes don't touch it
  if (!quote) await moveStockForDocument(tx, companyId, { id: inv.id, number, kind: inv.kind }, actor);
  if (inv.kind === 'invoice' && inv.quoteId && !inv.prepayment) await recalcPrepaid(tx, inv.id);
  if (credit && inv.creditForId) {
    await recalcCredited(tx, inv.creditForId);
    await tx.invoiceEvent.create({ data: { invoiceId: inv.creditForId, type: 'credited', detail: `${number}, ${money(inv.totalCents, inv.currency)}`, actor: actor.name } });
  }
  return number;
}

async function checkCreditLimit(tx: Tx, inv: { id: string; creditForId: string | null; totalCents: number; currency: string }) {
  if (!inv.creditForId) return;
  const original = await tx.invoice.findUnique({ where: { id: inv.creditForId }, select: { totalCents: true, number: true, currency: true } });
  if (!original) return;
  const others = await tx.invoice.aggregate({
    where: { creditForId: inv.creditForId, status: { not: 'draft' }, id: { not: inv.id } },
    _sum: { totalCents: true },
  });
  const left = original.totalCents + (others._sum.totalCents ?? 0); // credit totals are negative
  if (-inv.totalCents > left) {
    throw new HttpError(422, `This credit note (${money(-inv.totalCents, inv.currency)}) is more than what's left to credit on ${original.number} (${money(left, original.currency)}).`);
  }
  if (inv.totalCents >= 0) throw new HttpError(422, 'Add at least one line with an amount to credit.');
}

async function recalcCredited(tx: Tx, invoiceId: string) {
  const inv = await tx.invoice.findUnique({ where: { id: invoiceId }, include: { lines: true } });
  if (!inv) return;
  const sum = await tx.invoice.aggregate({ where: { creditForId: invoiceId, status: { not: 'draft' } }, _sum: { totalCents: true } });
  const creditedCents = -(sum._sum.totalCents ?? 0);
  const t = calcTotals({ ...inv, kind: 'invoice', creditedCents });
  await tx.invoice.update({ where: { id: invoiceId }, data: { creditedCents, dueCents: t.dueCents } });
}

const ALLOWED: Record<InvoiceStatus, InvoiceStatus[]> = { draft: ['sent'], sent: ['paid'], paid: ['sent'] };
const QUOTE_ALLOWED: Record<InvoiceStatus, InvoiceStatus[]> = { draft: ['sent'], sent: [], paid: [] };

async function recalcPrepaid(tx: Tx, invoiceId: string) {
  const inv = await tx.invoice.findUnique({ where: { id: invoiceId }, include: { lines: true } });
  if (!inv?.quoteId || inv.prepayment) return;
  const sum = await tx.invoice.aggregate({ where: { quoteId: inv.quoteId, prepayment: true, status: { not: 'draft' } }, _sum: { totalCents: true } });
  const prepaidCents = Math.min(sum._sum.totalCents ?? 0, inv.totalCents);
  const t = calcTotals({ ...inv, kind: 'invoice', prepaidCents });
  await tx.invoice.update({ where: { id: invoiceId }, data: { prepaidCents, dueCents: t.dueCents } });
}

export async function setStatus(companyId: string, id: string, next: InvoiceStatus, actor: Actor) {
  let label = '';
  let changed = false;
  await prisma.$transaction(async (tx) => {
    const inv = await findOwned(tx, companyId, id);
    label = invoiceLabel(inv);
    if (inv.status === next) return;
    if (inv.kind === 'quote' && !QUOTE_ALLOWED[inv.status].includes(next)) {
      throw new HttpError(409, 'A quote is accepted or declined, not paid. Create an invoice from it instead.');
    }
    if (!ALLOWED[inv.status].includes(next)) {
      throw new HttpError(409, inv.status === 'draft'
        ? 'A draft has to be sent before it can be marked paid.'
        : 'Sent invoices cannot go back to draft. Duplicate it to make changes.');
    }
    changed = true;
    if (inv.status === 'draft') {
      const number = await finalize(tx, companyId, inv, actor);
      label = number;
      await tx.invoiceEvent.create({ data: { invoiceId: id, type: 'sent', detail: `${number}, without email`, actor: actor.name } });
      if (inv.kind === 'invoice' && inv.prepayment && inv.quoteId) await refreshFinalsOf(tx, inv.quoteId);
      return;
    }
    await tx.invoice.update({ where: { id }, data: { status: next, paidAt: next === 'paid' ? new Date() : null } });
    await tx.invoiceEvent.create({ data: { invoiceId: id, type: next === 'paid' ? 'paid' : 'unpaid', actor: actor.name } });
  });
  if (changed) {
    await audit(companyId, actor, {
      action: next === 'sent' ? 'marked as sent' : next === 'paid' ? 'marked as paid' : 'marked as unpaid',
      entity: 'invoice', entityId: id, label,
    });
  }
  return getInvoice(companyId, id);
}

// row lock on company keeps numbers sequential under concurrency
async function takeNumber(tx: Tx, companyId: string): Promise<string> {
  for (;;) {
    const c = await tx.company.update({ where: { id: companyId }, data: { nextNumber: { increment: 1 } } });
    const number = formatInvoiceNumber(c.prefix, c.nextNumber - 1);
    const taken = await tx.invoice.findUnique({ where: { companyId_number: { companyId, number } }, select: { id: true } });
    if (!taken) return number;
  }
}

async function takeQuoteNumber(tx: Tx, companyId: string): Promise<string> {
  for (;;) {
    const c = await tx.company.update({ where: { id: companyId }, data: { nextQuoteNumber: { increment: 1 } } });
    const number = formatInvoiceNumber(c.quotePrefix, c.nextQuoteNumber - 1);
    const taken = await tx.invoice.findUnique({ where: { companyId_number: { companyId, number } }, select: { id: true } });
    if (!taken) return number;
  }
}

// prepayment issued after the final was drafted -> update the deduction
async function refreshFinalsOf(tx: Tx, quoteId: string) {
  const finals = await tx.invoice.findMany({ where: { quoteId, prepayment: false, status: 'draft' }, select: { id: true } });
  for (const f of finals) await recalcPrepaid(tx, f.id);
}

async function takeCreditNumber(tx: Tx, companyId: string): Promise<string> {
  for (;;) {
    const c = await tx.company.update({ where: { id: companyId }, data: { nextCreditNumber: { increment: 1 } } });
    const number = formatInvoiceNumber(c.creditPrefix, c.nextCreditNumber - 1);
    const taken = await tx.invoice.findUnique({ where: { companyId_number: { companyId, number } }, select: { id: true } });
    if (!taken) return number;
  }
}

async function catalogueLines(tx: Tx, companyId: string, lines: { id: string; itemId: string | null; description: string; rateCents: number; parentId: string | null }[]) {
  const parents = parentIdsOf(lines);
  for (const l of lines) {
    if (parents.has(l.id)) continue; // a heading for its sub-items, not something you sell on its own
    if (l.itemId || !l.description.trim()) continue;
    const key = nameKey(l.description);
    const item = await tx.item.upsert({
      where: { companyId_nameKey: { companyId, nameKey: key } },
      update: {},
      create: { companyId, name: l.description.trim(), nameKey: key, priceCents: l.rateCents, source: 'invoice' },
    });
    await tx.invoiceLine.update({ where: { id: l.id }, data: { itemId: item.id } });
  }
}

export { defaultEmail } from '@smartbills/shared';

// finalize in its own tx so a failed email doesn't leave a half-issued invoice
export async function sendInvoice(companyId: string, id: string, input: SendInput, user: { email: string }, actor: Actor = SYSTEM) {
  let wasDraft = false;
  await prisma.$transaction(async (tx) => {
    const inv = await findOwned(tx, companyId, id);
    if (inv.status === 'draft') {
      wasDraft = true;
      await finalize(tx, companyId, inv, actor);
      if (inv.kind === 'invoice' && inv.prepayment && inv.quoteId) await refreshFinalsOf(tx, inv.quoteId);
    }
  });

  const invoice = await getInvoice(companyId, id);
  const from = invoice.from!;
  let { subject, message } = input;
  if (input.expectedNumber && invoice.number && input.expectedNumber !== invoice.number) {
    subject = subject.split(input.expectedNumber).join(invoice.number);
    message = message.split(input.expectedNumber).join(invoice.number);
  }

  const token = randomBytes(24).toString('base64url');
  const email = await prisma.invoiceEmail.create({
    data: { invoiceId: id, token, to: input.to, cc: input.cc, subject, message },
  });

  const mail = renderInvoiceEmail({ invoice, subject, message, token, baseUrl: publicUrl() });
  try {
    await sendMail({
      from: senderHeader(from.name),
      replyTo: from.email || undefined,
      to: input.to,
      cc: input.cc || undefined,
      bcc: input.copyMe && user.email ? user.email : undefined,
      subject,
      html: mail.html,
      text: mail.text,
    });
  } catch (e) {
    const reason = (e as Error).message?.slice(0, 300) || 'unknown error';
    await prisma.$transaction([
      prisma.invoiceEmail.update({ where: { id: email.id }, data: { status: 'failed', error: reason } }),
      prisma.invoiceEvent.create({ data: { invoiceId: id, emailId: email.id, type: 'failed', detail: reason, actor: actor.name } }),
    ]);
    throw new HttpError(502, `${invoice.number} is issued, but the email to ${input.to} could not be sent (${reason}). Try sending again.`);
  }

  await prisma.$transaction([
    prisma.invoiceEmail.update({ where: { id: email.id }, data: { status: 'sent', sentAt: new Date() } }),
    prisma.invoiceEvent.create({ data: { invoiceId: id, emailId: email.id, type: 'emailed', detail: [input.to, input.cc].filter(Boolean).join(', '), actor: actor.name } }),
  ]);
  await audit(companyId, actor, {
    action: wasDraft ? 'sent' : 'sent again', entity: 'invoice', entityId: id, label: invoice.number, detail: `to ${input.to}`,
  });
  return getInvoice(companyId, id);
}

export async function duplicateInvoice(companyId: string, id: string, actor: Actor) {
  const src = await prisma.invoice.findFirst({ where: { id, companyId }, include: { lines: { orderBy: { position: 'asc' } }, client: true } });
  if (!src) throw notFound('Invoice');
  if (src.kind === 'credit') throw new HttpError(409, 'Credit notes can’t be duplicated. Create a new one from the invoice instead.');
  const kind = src.kind === 'quote' ? 'quote' : 'invoice';
  const totals = calcTotals({ ...src, kind, paidCents: 0, creditedCents: 0 });
  // new ids, keep sub-items attached
  const newIds = new Map(src.lines.map((l) => [l.id, randomUUID()]));
  const row = await prisma.invoice.create({
    data: {
      companyId,
      kind,
      currency: src.currency,
      issued: new Date(todayISO() + 'T00:00:00Z'),
      terms: src.terms,
      clientId: src.client ? src.client.id : null,
      discountPct: src.discountPct,
      taxPct: src.taxPct,
      pricesIncludeVat: src.pricesIncludeVat,
      accent: src.accent,
      template: src.template,
      language: src.language,
      notes: src.notes,
      totalCents: totals.totalCents,
      dueCents: totals.dueCents,
      lines: {
        create: src.lines.map((l, position) => ({
          id: newIds.get(l.id)!, position, itemId: l.itemId, description: l.description, qty: l.qty, rateCents: l.rateCents,
          parentId: l.parentId ? newIds.get(l.parentId) ?? null : null,
        })),
      },
    },
  });
  await audit(companyId, actor, { action: 'duplicated', entity: 'invoice', entityId: row.id, label: '', detail: `from ${invoiceLabel(src)}` });
  return getInvoice(companyId, row.id);
}

export async function createCreditNote(companyId: string, id: string, actor: Actor) {
  const src = await prisma.invoice.findFirst({ where: { id, companyId }, include: { lines: { orderBy: { position: 'asc' } } } });
  if (!src) throw notFound('Invoice');
  if (src.kind === 'credit') throw new HttpError(409, 'This is already a credit note.');
  if (src.kind === 'quote') throw new HttpError(409, 'Quotes aren’t owed, so there is nothing to credit.');
  if (src.status === 'draft') throw new HttpError(409, 'Only issued invoices can be credited. Edit or delete the draft instead.');
  const draft = await prisma.invoice.findFirst({ where: { creditForId: id, status: 'draft' }, select: { id: true } });
  if (draft) return getInvoice(companyId, draft.id); // finish the one already started
  const issued = await prisma.invoice.aggregate({ where: { creditForId: id, status: { not: 'draft' } }, _sum: { totalCents: true } });
  if (src.totalCents + (issued._sum.totalCents ?? 0) <= 0) throw new HttpError(409, `${src.number} is already fully credited.`);

  const newIds = new Map(src.lines.map((l) => [l.id, randomUUID()]));
  const totals = calcTotals({ ...src, paidCents: 0, kind: 'credit' });
  const row = await prisma.invoice.create({
    data: {
      companyId,
      kind: 'credit',
      creditForId: src.id,
      currency: src.currency,
      issued: new Date(todayISO() + 'T00:00:00Z'),
      terms: 0,
      clientId: src.clientId,
      discountPct: src.discountPct,
      taxPct: src.taxPct,
      pricesIncludeVat: src.pricesIncludeVat,
      accent: src.accent,
      template: 'classic',
      language: src.language,
      notes: '',
      totalCents: totals.totalCents,
      dueCents: totals.dueCents,
      lines: {
        create: src.lines.map((l, position) => ({
          id: newIds.get(l.id)!, position, itemId: l.itemId, description: l.description, qty: l.qty, rateCents: l.rateCents,
          parentId: l.parentId ? newIds.get(l.parentId) ?? null : null,
        })),
      },
    },
  });
  await audit(companyId, actor, { action: 'created a credit note', entity: 'invoice', entityId: row.id, label: `for ${src.number}` });
  return getInvoice(companyId, row.id);
}

export async function setRemindersPaused(companyId: string, id: string, paused: boolean, actor: Actor) {
  const inv = await prisma.invoice.findFirst({ where: { id, companyId }, select: { number: true, kind: true } });
  if (!inv) throw notFound('Invoice');
  await prisma.invoice.update({ where: { id }, data: { remindersPaused: paused } });
  await audit(companyId, actor, { action: paused ? 'paused reminders for' : 'resumed reminders for', entity: 'invoice', entityId: id, label: invoiceLabel(inv) });
  return getInvoice(companyId, id);
}

export async function deleteInvoice(companyId: string, id: string, actor: Actor) {
  const inv = await prisma.invoice.findFirst({ where: { id, companyId }, select: { status: true, kind: true, number: true } });
  if (!inv) throw notFound('Invoice');
  if (inv.status !== 'draft') throw new HttpError(409, 'Only drafts can be deleted. Sent invoices stay on record.');
  await prisma.invoice.delete({ where: { id } });
  await audit(companyId, actor, { action: inv.kind === 'credit' ? 'deleted a draft credit note' : 'deleted a draft', entity: 'invoice', entityId: id });
}

// quotes

type Decision = 'accepted' | 'declined' | 'open';

async function applyDecision(tx: Tx, inv: { id: string; kind: string; status: string }, decision: Decision, by: string, note: string, actorName: string) {
  if (inv.kind !== 'quote') throw new HttpError(409, 'Only quotes are accepted or declined.');
  if (inv.status === 'draft') throw new HttpError(409, 'Send the quote before recording an answer.');
  const now = new Date();
  await tx.invoice.update({
    where: { id: inv.id },
    data: decision === 'open'
      ? { acceptedAt: null, declinedAt: null, decidedBy: '', decisionNote: '' }
      : { acceptedAt: decision === 'accepted' ? now : null, declinedAt: decision === 'declined' ? now : null, decidedBy: by.slice(0, 120), decisionNote: note.slice(0, 500) },
  });
  if (decision !== 'open') {
    await tx.invoiceEvent.create({ data: { invoiceId: inv.id, type: decision, detail: [by, note].filter(Boolean).join(': '), actor: actorName } });
  }
}

export async function setQuoteDecision(companyId: string, id: string, decision: Decision, note: string, actor: Actor) {
  let label = '';
  await prisma.$transaction(async (tx) => {
    const inv = await findOwned(tx, companyId, id);
    label = invoiceLabel(inv);
    await applyDecision(tx, inv, decision, decision === 'open' ? '' : actor.name, note, actor.name);
  });
  await audit(companyId, actor, {
    action: decision === 'accepted' ? 'marked as accepted' : decision === 'declined' ? 'marked as declined' : 'reopened', entity: 'invoice', entityId: id, label,
  });
  return getInvoice(companyId, id);
}

// online answers: not on expired quotes, and can't be changed online afterwards
export async function decideQuoteByToken(token: string, decision: 'accepted' | 'declined', name: string, note: string) {
  const email = await prisma.invoiceEmail.findUnique({ where: { token }, select: { invoiceId: true, status: true } });
  if (!email || email.status !== 'sent') throw notFound('Quote');
  const inv = await prisma.invoice.findUniqueOrThrow({ where: { id: email.invoiceId }, include: { _count: { select: { fromQuote: { where: { prepayment: false } } } } } });
  const state = quoteState(
    { status: inv.status, issued: inv.issued.toISOString().slice(0, 10), terms: inv.terms, acceptedAt: inv.acceptedAt?.toISOString() ?? null, declinedAt: inv.declinedAt?.toISOString() ?? null, invoiced: inv._count.fromQuote > 0 },
    localToday(),
  );
  if (inv.kind !== 'quote') throw new HttpError(409, 'Only quotes can be accepted.');
  if (state === 'expired') throw new HttpError(409, 'This quote has expired.');
  if (state !== 'open') throw new HttpError(409, 'This quote has already been answered.');
  if (decision === 'accepted' && !name.trim()) throw new HttpError(422, 'Please type your name to accept.');
  await prisma.$transaction((tx) => applyDecision(tx, inv, decision, name.trim(), note.trim(), name.trim() || 'Client'));
  await audit(inv.companyId, { id: null, name: name.trim() || 'Client' }, {
    action: decision === 'accepted' ? 'accepted quote' : 'declined quote', entity: 'invoice', entityId: inv.id, label: inv.number ?? '',
  });
  await notifyDecision(inv.companyId, inv.id).catch((e) => console.error('Quote decision email failed', e));
}

async function notifyDecision(companyId: string, id: string) {
  const company = await prisma.company.findUniqueOrThrow({ where: { id: companyId } });
  if (!company.email) return;
  const q = await prisma.invoice.findUniqueOrThrow({ where: { id } });
  const client = (q.toSnapshot as { name?: string } | null)?.name ?? 'Your client';
  const accepted = !!q.acceptedAt;
  const link = `${publicUrl()}/app/${companyId}/invoices/${id}`;
  const text = `${client} ${accepted ? 'accepted' : 'declined'} quote ${q.number} (${money(q.totalCents, q.currency)}).`
    + `${q.decidedBy ? `\nName: ${q.decidedBy}` : ''}${q.decisionNote ? `\nNote: ${q.decisionNote}` : ''}`
    + `\n\n${accepted ? 'Create the invoice' : 'Open the quote'}: ${link}\n`;
  await sendMail({ from: senderHeader('SmartBills'), to: company.email, subject: `${client} ${accepted ? 'accepted' : 'declined'} quote ${q.number}`, text, html: text.replace(/\n/g, '<br>') });
}

export async function invoiceFromQuote(companyId: string, quoteId: string, input: { type: 'final' | 'prepayment'; pct: number }, actor: Actor) {
  const q = await prisma.invoice.findFirst({ where: { id: quoteId, companyId }, include: { lines: { orderBy: { position: 'asc' } } } });
  if (!q) throw notFound('Quote');
  if (q.kind !== 'quote') throw new HttpError(409, 'This isn’t a quote.');
  if (q.status === 'draft') throw new HttpError(409, 'Send the quote first, so the invoice can refer to its number.');
  if (q.declinedAt) throw new HttpError(409, 'This quote was declined. Reopen it first if the client changed their mind.');
  const company = await prisma.company.findUniqueOrThrow({ where: { id: companyId } });
  const lang = asLanguage(q.language);
  const base = {
    companyId, kind: 'invoice', quoteId: q.id, currency: q.currency, issued: new Date(todayISO() + 'T00:00:00Z'), terms: company.terms,
    clientId: q.clientId, discountPct: q.discountPct, taxPct: q.taxPct, pricesIncludeVat: q.pricesIncludeVat, accent: q.accent,
    template: q.template, language: q.language, notes: company.notes,
  };

  if (input.type === 'prepayment') {
    const pct = Math.min(100, Math.max(1, Math.round(input.pct)));
    // share of the amount after discount, same vat mode as the quote
    const t = calcTotals({ ...q, kind: 'invoice', paidCents: 0 });
    const rateCents = Math.round(((t.subCents - t.discountCents) * pct) / 100);
    const lines = [{ id: randomUUID(), itemId: null, description: T[lang].prepaymentLine(q.number ?? '', pct), qty: 1, rateCents, parentId: null }];
    const totals = calcTotals({ ...base, lines, discountPct: 0, paidCents: 0, kind: 'invoice' });
    const row = await prisma.invoice.create({
      data: { ...base, discountPct: 0, prepayment: true, totalCents: totals.totalCents, dueCents: totals.dueCents, lines: { create: lines.map((l, position) => ({ ...l, position })) } },
    });
    await audit(companyId, actor, { action: 'created a prepayment invoice', entity: 'invoice', entityId: row.id, label: `for ${q.number}`, detail: `${pct}%` });
    return getInvoice(companyId, row.id);
  }

  // prepayments issued so far get deducted (recalculated again on send)
  const newIds = new Map(q.lines.map((l) => [l.id, randomUUID()]));
  const prepaid = await prisma.invoice.aggregate({ where: { quoteId: q.id, prepayment: true, status: { not: 'draft' } }, _sum: { totalCents: true } });
  const totals0 = calcTotals({ ...q, kind: 'invoice', paidCents: 0 });
  const prepaidCents = Math.min(prepaid._sum.totalCents ?? 0, totals0.totalCents);
  const totals = calcTotals({ ...q, kind: 'invoice', paidCents: 0, prepaidCents });
  const row = await prisma.invoice.create({
    data: {
      ...base, prepaidCents, totalCents: totals.totalCents, dueCents: totals.dueCents,
      lines: {
        create: q.lines.map((l, position) => ({
          id: newIds.get(l.id)!, position, itemId: l.itemId, description: l.description, qty: l.qty, rateCents: l.rateCents,
          parentId: l.parentId ? newIds.get(l.parentId) ?? null : null,
        })),
      },
    },
  });
  // invoicing it = accepted
  if (!q.acceptedAt) await prisma.invoice.update({ where: { id: q.id }, data: { acceptedAt: new Date(), decidedBy: q.decidedBy || actor.name } });
  await audit(companyId, actor, { action: 'created an invoice from quote', entity: 'invoice', entityId: row.id, label: q.number ?? '' });
  return getInvoice(companyId, row.id);
}
