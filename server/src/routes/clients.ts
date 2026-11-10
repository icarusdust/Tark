import { Router } from 'express';
import type { Client } from '@smartbills/shared';
import { prisma } from '../db.ts';
import { notFound, parse } from '../http.ts';
import { toClient } from '../mappers.ts';
import { clientSchema } from '../schemas.ts';
import { actorOf, audit } from '../services/audit.ts';
import '../types.ts';

export const clientsRouter = Router();

async function statsFor(companyId: string, ids: string[]) {
  const rows = await prisma.invoice.findMany({
    where: { companyId, clientId: { in: ids } },
    select: { clientId: true, status: true, totalCents: true, dueCents: true },
  });
  const map = new Map<string, Client['stats']>();
  for (const id of ids) map.set(id, { invoices: 0, billedCents: 0, unpaidCents: 0 });
  for (const r of rows) {
    const s = map.get(r.clientId!)!;
    s.invoices++;
    if (r.status !== 'draft') s.billedCents += r.totalCents;
    if (r.status === 'sent') s.unpaidCents += r.dueCents;
  }
  return map;
}

async function owned(companyId: string, id: string) {
  const c = await prisma.client.findFirst({ where: { id, companyId } });
  if (!c) throw notFound('Client');
  return c;
}

clientsRouter.get('/', async (req, res) => {
  const rows = await prisma.client.findMany({ where: { companyId: req.companyId! }, orderBy: { name: 'asc' } });
  const stats = await statsFor(req.companyId!, rows.map((r) => r.id));
  res.json(rows.map((r) => toClient(r, stats.get(r.id)!)));
});

clientsRouter.post('/', async (req, res) => {
  const row = await prisma.client.create({ data: { ...parse(clientSchema, req.body), companyId: req.companyId! } });
  await audit(req.companyId!, actorOf(req), { action: 'added client', entity: 'client', entityId: row.id, label: row.name });
  res.status(201).json(toClient(row, { invoices: 0, billedCents: 0, unpaidCents: 0 }));
});

clientsRouter.put('/:id', async (req, res) => {
  const data = parse(clientSchema, req.body);
  await owned(req.companyId!, req.params.id);
  const row = await prisma.client.update({ where: { id: req.params.id }, data });
  await audit(req.companyId!, actorOf(req), { action: 'updated client', entity: 'client', entityId: row.id, label: row.name });
  const stats = await statsFor(req.companyId!, [row.id]);
  res.json(toClient(row, stats.get(row.id)!));
});

// sent invoices keep their snapshot
clientsRouter.delete('/:id', async (req, res) => {
  const c = await owned(req.companyId!, req.params.id);
  await prisma.client.delete({ where: { id: req.params.id } });
  await audit(req.companyId!, actorOf(req), { action: 'removed client', entity: 'client', entityId: c.id, label: c.name });
  res.status(204).end();
});
