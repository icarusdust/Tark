import type { StockMove as StockMoveRow } from '@prisma/client';
import { parentIdsOf, qtyText, type AdjustStockInput, type ReceiveStockInput, type StockKind, type StockMove } from '@smartbills/shared';
import { prisma, type Tx } from '../db.ts';
import { HttpError, notFound } from '../http.ts';
import { audit, type Actor } from './audit.ts';

// stock: every change is a StockMove so the history adds up

// 0.1 + 0.2 issues
const round = (n: number) => Math.round(n * 1000) / 1000;

// stock <= 0: just take the new price
export function averageCost(stockQty: number, costCents: number | null, inQty: number, inCostCents: number | null): number | null {
  if (inCostCents === null) return costCents;
  if (stockQty <= 0 || costCents === null) return inCostCents;
  return Math.round((stockQty * costCents + inQty * inCostCents) / (stockQty + inQty));
}

// parents with sub-items aren't sold themselves
export function quantitiesByItem(lines: { id: string; itemId: string | null; qty: number; parentId: string | null }[], tracked: Set<string>) {
  const parents = parentIdsOf(lines);
  const out = new Map<string, number>();
  for (const l of lines) {
    if (!l.itemId || !tracked.has(l.itemId) || parents.has(l.id) || !(l.qty > 0)) continue;
    out.set(l.itemId, round((out.get(l.itemId) ?? 0) + l.qty));
  }
  return out;
}

async function record(tx: Tx, data: { companyId: string; itemId: string; kind: StockKind; delta: number; costCents?: number | null; invoiceId?: string; label?: string; note?: string; actor: string; newCost?: number | null }) {
  const item = await tx.item.update({
    where: { id: data.itemId },
    data: { stockQty: { increment: data.delta }, ...(data.newCost !== undefined ? { costCents: data.newCost } : {}) },
  });
  const after = round(item.stockQty);
  if (after !== item.stockQty) await tx.item.update({ where: { id: item.id }, data: { stockQty: after } });
  await tx.stockMove.create({
    data: {
      companyId: data.companyId, itemId: data.itemId, kind: data.kind, qty: round(data.delta), stockAfter: after,
      costCents: data.costCents ?? null, invoiceId: data.invoiceId ?? null, label: data.label ?? '', note: data.note ?? '', actor: data.actor,
    },
  });
  return after;
}

// runs inside the issuing tx, safe to call twice
export async function moveStockForDocument(tx: Tx, companyId: string, doc: { id: string; number: string; kind: string }, actor: Actor) {
  const lines = await tx.invoiceLine.findMany({ where: { invoiceId: doc.id }, select: { id: true, itemId: true, qty: true, parentId: true } });
  const ids = [...new Set(lines.map((l) => l.itemId).filter((x): x is string => !!x))];
  if (!ids.length) return;
  const tracked = new Set<string>((await tx.item.findMany({ where: { id: { in: ids }, companyId, trackStock: true }, select: { id: true } })).map((i: { id: string }) => i.id));
  const kind: StockKind = doc.kind === 'credit' ? 'return' : 'sale';
  for (const [itemId, qty] of quantitiesByItem(lines, tracked)) {
    const done = await tx.stockMove.findUnique({ where: { invoiceId_itemId_kind: { invoiceId: doc.id, itemId, kind } } });
    if (done) continue;
    await record(tx, { companyId, itemId, kind, delta: kind === 'sale' ? -qty : qty, invoiceId: doc.id, label: doc.number, actor: actor.name });
  }
}

async function trackedItem(tx: Tx, companyId: string, itemId: string) {
  const item = await tx.item.findFirst({ where: { id: itemId, companyId } });
  if (!item) throw notFound('Item');
  if (!item.trackStock) throw new HttpError(409, `Turn on stock tracking for ${item.name} first.`);
  return item;
}

export async function receiveStock(companyId: string, itemId: string, input: ReceiveStockInput, actor: Actor) {
  const { item, after } = await prisma.$transaction(async (tx) => {
    const item = await trackedItem(tx, companyId, itemId);
    const newCost = averageCost(item.stockQty, item.costCents, input.qty, input.costCents);
    const after = await record(tx, {
      companyId, itemId, kind: 'receive', delta: input.qty, costCents: input.costCents, label: input.supplier.trim(), note: input.note.trim(), actor: actor.name, newCost,
    });
    return { item, after };
  });
  await audit(companyId, actor, {
    action: 'received stock of', entity: 'item', entityId: itemId, label: item.name,
    detail: `+${qtyText(input.qty)}${item.unit ? ` ${item.unit}` : ''}${input.supplier.trim() ? ` from ${input.supplier.trim()}` : ''}, now ${qtyText(after)}`,
  });
}

export async function adjustStock(companyId: string, itemId: string, input: AdjustStockInput, actor: Actor) {
  const result = await prisma.$transaction(async (tx) => {
    const item = await trackedItem(tx, companyId, itemId);
    const delta = input.mode === 'count' ? round(input.qty - item.stockQty) : input.qty;
    if (delta === 0) return { item, after: item.stockQty, delta };
    const after = await record(tx, { companyId, itemId, kind: input.mode, delta, label: input.reason.trim(), actor: actor.name });
    return { item, after, delta };
  });
  if (result.delta === 0) return;
  await audit(companyId, actor, {
    action: input.mode === 'count' ? 'counted stock of' : 'corrected stock of', entity: 'item', entityId: itemId, label: result.item.name,
    detail: `${result.delta > 0 ? '+' : ''}${qtyText(result.delta)}, now ${qtyText(result.after)}${input.reason.trim() ? ` (${input.reason.trim()})` : ''}`,
  });
}

const toMove = (m: StockMoveRow): StockMove => ({
  id: m.id, kind: m.kind as StockKind, qty: m.qty, stockAfter: m.stockAfter, costCents: m.costCents, invoiceId: m.invoiceId,
  label: m.label, note: m.note, actor: m.actor, at: m.createdAt.toISOString(),
});

export async function stockHistory(companyId: string, itemId: string) {
  const item = await prisma.item.findFirst({ where: { id: itemId, companyId }, select: { id: true } });
  if (!item) throw notFound('Item');
  const rows = await prisma.stockMove.findMany({ where: { itemId }, orderBy: { createdAt: 'desc' }, take: 200 });
  return rows.map(toMove);
}
