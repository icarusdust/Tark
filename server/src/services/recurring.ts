import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import {
  INTERVAL_LABEL, asLanguage, calcTotals, defaultEmail, formatInvoiceNumber, nextRunDate, normalizeLines, type Interval, type InvoiceLine, type RecurringInput, type RecurringProfile,
} from '@smartbills/shared';
import { prisma } from '../db.ts';
import { HttpError, notFound } from '../http.ts';
import { toRecurringSummary } from '../mappers.ts';
import { SYSTEM, audit, type Actor } from './audit.ts';
import { localToday } from './clock.ts';
import { getInvoice, sendInvoice } from './invoices.ts';

interface Template {
  currency: string;
  terms: number;
  discountPct: number;
  taxPct: number;
  pricesIncludeVat?: boolean;
  accent: string;
  template: string;
  notes: string;
  language: string;
  lines: Pick<InvoiceLine, 'id' | 'itemId' | 'description' | 'qty' | 'rateCents' | 'parentId'>[];
}

async function templateFrom(companyId: string, invoiceId: string) {
  const inv = await prisma.invoice.findFirst({ where: { id: invoiceId, companyId }, include: { lines: { orderBy: { position: 'asc' } } } });
  if (!inv) throw notFound('Invoice');
  if (inv.kind === 'credit') throw new HttpError(409, 'Credit notes can’t repeat.');
  if (inv.kind === 'quote') throw new HttpError(409, 'Quotes can’t repeat. Create an invoice from it, then repeat that.');
  if (!inv.clientId) throw new HttpError(422, 'Choose a client first. A repeating invoice needs someone to bill.');
  const template: Template = {
    currency: inv.currency, terms: inv.terms, discountPct: inv.discountPct, taxPct: inv.taxPct, pricesIncludeVat: inv.pricesIncludeVat, accent: inv.accent,
    template: inv.template, notes: inv.notes, language: inv.language,
    lines: inv.lines.map((l) => ({ id: l.id, itemId: l.itemId, description: l.description, qty: l.qty, rateCents: l.rateCents, parentId: l.parentId })),
  };
  return { inv, template };
}

const ymd = (iso: string) => new Date(iso + 'T00:00:00Z');

export async function createRecurring(companyId: string, invoiceId: string, input: RecurringInput, actor: Actor) {
  const { inv, template } = await templateFrom(companyId, invoiceId);
  if (input.nextRun < localToday()) throw new HttpError(422, 'Pick today or a later date for the first invoice.');
  if (inv.recurringId) {
    const existing = await prisma.recurringInvoice.findUnique({ where: { id: inv.recurringId }, select: { active: true } });
    if (existing?.active) throw new HttpError(409, 'This invoice already repeats. Change that schedule instead.');
  }
  const row = await prisma.recurringInvoice.create({
    data: {
      companyId,
      clientId: inv.clientId,
      interval: input.interval,
      anchorDay: Number(input.nextRun.slice(8, 10)),
      nextRun: ymd(input.nextRun),
      endAfter: input.endAfter,
      autoSend: input.autoSend,
      template: template as unknown as Prisma.InputJsonObject,
      sourceNumber: inv.number,
    },
  });
  await prisma.invoice.update({ where: { id: inv.id }, data: { recurringId: row.id } });
  await audit(companyId, actor, {
    action: 'set up a repeating invoice', entity: 'recurring', entityId: row.id,
    label: inv.number ?? 'from a draft', detail: `${INTERVAL_LABEL[input.interval].toLowerCase()}, first on ${input.nextRun}`,
  });
  return getRecurring(companyId, row.id);
}

export async function updateRecurring(companyId: string, id: string, input: RecurringInput, actor: Actor) {
  const row = await owned(companyId, id);
  await prisma.recurringInvoice.update({
    where: { id },
    data: {
      interval: input.interval,
      anchorDay: Number(input.nextRun.slice(8, 10)),
      nextRun: ymd(input.nextRun),
      endAfter: input.endAfter,
      autoSend: input.autoSend,
      // raising the limit restarts a finished schedule
      active: input.endAfter === null || input.endAfter > row.runs ? row.active : false,
    },
  });
  await audit(companyId, actor, { action: 'changed a repeating invoice', entity: 'recurring', entityId: id, label: row.client?.name ?? '' });
  return getRecurring(companyId, id);
}

export async function setRecurringActive(companyId: string, id: string, active: boolean, actor: Actor) {
  const row = await owned(companyId, id);
  if (active && row.endAfter !== null && row.runs >= row.endAfter) throw new HttpError(409, 'This schedule has made all its invoices. Raise the limit to continue.');
  const nextRun = active && (!row.nextRun || row.nextRun.toISOString().slice(0, 10) < localToday()) ? ymd(localToday()) : row.nextRun;
  await prisma.recurringInvoice.update({ where: { id }, data: { active, nextRun } });
  await audit(companyId, actor, { action: active ? 'resumed a repeating invoice' : 'paused a repeating invoice', entity: 'recurring', entityId: id, label: row.client?.name ?? '' });
  return getRecurring(companyId, id);
}

// e.g. after editing a generated draft
export async function updateTemplate(companyId: string, id: string, invoiceId: string, actor: Actor) {
  const row = await owned(companyId, id);
  const { inv, template } = await templateFrom(companyId, invoiceId);
  await prisma.recurringInvoice.update({
    where: { id },
    data: { template: template as unknown as Prisma.InputJsonObject, clientId: inv.clientId, sourceNumber: inv.number },
  });
  await audit(companyId, actor, { action: 'updated a repeating invoice from', entity: 'recurring', entityId: id, label: inv.number ?? 'a draft', detail: row.client?.name ?? '' });
  return getRecurring(companyId, id);
}

export async function deleteRecurring(companyId: string, id: string, actor: Actor) {
  const row = await owned(companyId, id);
  await prisma.recurringInvoice.delete({ where: { id } });
  await audit(companyId, actor, { action: 'deleted a repeating invoice', entity: 'recurring', entityId: id, label: row.client?.name ?? '' });
}

async function owned(companyId: string, id: string) {
  const row = await prisma.recurringInvoice.findFirst({ where: { id, companyId }, include: { client: true } });
  if (!row) throw notFound('Repeating invoice');
  return row;
}

type Row = Awaited<ReturnType<typeof owned>>;
function toProfile(r: Row): RecurringProfile {
  const t = r.template as unknown as Template;
  const totals = calcTotals({ lines: t.lines ?? [], discountPct: t.discountPct, taxPct: t.taxPct, paidCents: 0, pricesIncludeVat: !!t.pricesIncludeVat });
  return {
    ...toRecurringSummary(r),
    clientName: r.client?.name ?? null,
    clientEmail: r.client?.email || null,
    totalCents: totals.totalCents,
    currency: t.currency,
    autoSend: r.autoSend,
    endAfter: r.endAfter,
    runs: r.runs,
    lastRunAt: r.lastRunAt?.toISOString() ?? null,
    lastError: r.lastError,
    sourceNumber: r.sourceNumber,
    createdAt: r.createdAt.toISOString(),
  };
}

export async function getRecurring(companyId: string, id: string) {
  return toProfile(await owned(companyId, id));
}

export async function listRecurring(companyId: string) {
  const rows = await prisma.recurringInvoice.findMany({ where: { companyId }, include: { client: true }, orderBy: [{ active: 'desc' }, { nextRun: 'asc' }] });
  return rows.map(toProfile);
}

// one invoice per schedule per run, so a long downtime catches up gradually
export async function runRecurring() {
  const today = localToday();
  const due = await prisma.recurringInvoice.findMany({
    where: { active: true, nextRun: { lte: ymd(today) } },
    include: { client: true, company: true },
  });
  let made = 0;
  for (const r of due) {
    // claim first so two servers can't both make it
    const runDate = r.nextRun!.toISOString().slice(0, 10);
    const next = nextRunDate(runDate, r.interval as Interval, r.anchorDay);
    const runs = r.runs + 1;
    const finished = r.endAfter !== null && runs >= r.endAfter;
    const claimed = await prisma.recurringInvoice.updateMany({
      where: { id: r.id, nextRun: r.nextRun, active: true },
      data: { nextRun: finished ? null : ymd(next), runs, active: !finished, lastRunAt: new Date(), lastError: '' },
    });
    if (!claimed.count) continue;

    if (!r.client) {
      await prisma.recurringInvoice.update({ where: { id: r.id }, data: { active: false, lastError: 'The client was deleted, so this schedule stopped.' } });
      continue;
    }
    try {
      const t = r.template as unknown as Template;
      const lines = normalizeLines((t.lines ?? []).map((l) => ({ ...l, parentId: l.parentId ?? null })));
      const ids = new Map(lines.map((l) => [l.id, randomUUID()]));
      const totals = calcTotals({ lines, discountPct: t.discountPct, taxPct: t.taxPct, paidCents: 0, pricesIncludeVat: !!t.pricesIncludeVat });
      const inv = await prisma.invoice.create({
        data: {
          companyId: r.companyId,
          recurringId: r.id,
          clientId: r.client.id,
          currency: t.currency,
          issued: ymd(runDate),
          terms: t.terms,
          discountPct: t.discountPct,
          taxPct: t.taxPct,
          pricesIncludeVat: !!t.pricesIncludeVat,
          accent: t.accent,
          template: t.template,
          notes: t.notes,
          language: asLanguage(t.language),
          totalCents: totals.totalCents,
          dueCents: totals.dueCents,
          lines: {
            create: lines.map((l, position) => ({
              id: ids.get(l.id)!, position, itemId: l.itemId, description: l.description, qty: l.qty, rateCents: l.rateCents,
              parentId: l.parentId ? ids.get(l.parentId) ?? null : null,
            })),
          },
        },
      });
      made++;
      await audit(r.companyId, SYSTEM, { action: 'created from schedule', entity: 'invoice', entityId: inv.id, label: `for ${r.client.name}` });

      if (r.autoSend) {
        if (!r.client.email) {
          await prisma.recurringInvoice.update({ where: { id: r.id }, data: { lastError: `${r.client.name} has no email, so the invoice was left as a draft.` } });
          continue;
        }
        const draft = await getInvoice(r.companyId, inv.id);
        const nextNumber = formatInvoiceNumber(r.company.prefix, r.company.nextNumber);
        const { subject, message } = defaultEmail({ ...draft, number: nextNumber }, r.company.name, r.client);
        await sendInvoice(
          r.companyId, inv.id,
          { to: r.client.email, cc: '', subject, message, copyMe: false, expectedNumber: nextNumber },
          { email: '' }, SYSTEM,
        );
      }
    } catch (e) {
      const reason = (e as Error).message?.slice(0, 300) || 'unknown error';
      console.error(`recurring ${r.id} failed`, e);
      await prisma.recurringInvoice.update({ where: { id: r.id }, data: { lastError: reason } });
    }
  }
  return made;
}
