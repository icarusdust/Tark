import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { nameKey } from '@smartbills/shared';
import { prisma } from '../db.ts';
import { HttpError, notFound, parse } from '../http.ts';
import { toItem } from '../mappers.ts';
import { adjustStockSchema, ensureItemSchema, itemSchema, receiveStockSchema } from '../schemas.ts';
import { actorOf, audit } from '../services/audit.ts';
import { adjustStock, receiveStock, stockHistory } from '../services/stock.ts';
import '../types.ts';

export const itemsRouter = Router();
const withUsage = { _count: { select: { lines: true } } };
const byKey = (companyId: string, key: string) => ({ companyId_nameKey: { companyId, nameKey: key } });

itemsRouter.get('/', async (req, res) => {
  const rows = await prisma.item.findMany({ where: { companyId: req.companyId! }, orderBy: { name: 'asc' }, include: withUsage });
  res.json(rows.map(toItem));
});

itemsRouter.post('/', async (req, res) => {
  const data = parse(itemSchema, req.body);
  const key = nameKey(data.name);
  if (await prisma.item.findUnique({ where: byKey(req.companyId!, key) })) throw new HttpError(409, 'An item with that name already exists.');
  const row = await prisma.item.create({ data: { ...data, nameKey: key, source: 'manual', companyId: req.companyId! }, include: withUsage });
  await audit(req.companyId!, actorOf(req), { action: 'added item', entity: 'item', entityId: row.id, label: row.name });
  res.status(201).json(toItem(row));
});

// called when the editor commits a line. returns { item, created }
itemsRouter.post('/ensure', async (req, res) => {
  const { name, priceCents } = parse(ensureItemSchema, req.body);
  const cid = req.companyId!;
  const key = nameKey(name);
  const existing = await prisma.item.findUnique({ where: byKey(cid, key), include: withUsage });
  if (existing) {
    res.json({ item: toItem(existing), created: false });
    return;
  }
  if (priceCents <= 0) throw new HttpError(422, 'Add a rate before saving this as an item.');
  try {
    const row = await prisma.item.create({ data: { name: name.trim(), nameKey: key, priceCents, source: 'invoice', companyId: cid }, include: withUsage });
    await audit(cid, actorOf(req), { action: 'added item', entity: 'item', entityId: row.id, label: row.name, detail: 'from an invoice line' });
    res.status(201).json({ item: toItem(row), created: true });
  } catch (e) {
    // two tabs racing on the same new line
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      const row = await prisma.item.findUniqueOrThrow({ where: byKey(cid, key), include: withUsage });
      res.json({ item: toItem(row), created: false });
      return;
    }
    throw e;
  }
});

itemsRouter.put('/:id', async (req, res) => {
  const data = parse(itemSchema, req.body);
  const cid = req.companyId!;
  const key = nameKey(data.name);
  if (!(await prisma.item.findFirst({ where: { id: req.params.id, companyId: cid } }))) throw notFound('Item');
  const clash = await prisma.item.findUnique({ where: byKey(cid, key) });
  if (clash && clash.id !== req.params.id) throw new HttpError(409, 'An item with that name already exists.');
  const row = await prisma.item.update({ where: { id: req.params.id }, data: { ...data, nameKey: key }, include: withUsage });
  await audit(cid, actorOf(req), { action: 'updated item', entity: 'item', entityId: row.id, label: row.name });
  res.json(toItem(row));
});

// lines keep their text, only the link goes
itemsRouter.delete('/:id', async (req, res) => {
  const item = await prisma.item.findFirst({ where: { id: req.params.id, companyId: req.companyId! } });
  if (!item) throw notFound('Item');
  await prisma.item.delete({ where: { id: req.params.id } });
  await audit(req.companyId!, actorOf(req), { action: 'removed item', entity: 'item', entityId: item.id, label: item.name });
  res.status(204).end();
});

// stock

itemsRouter.get('/:id/stock', async (req, res) => {
  res.json(await stockHistory(req.companyId!, req.params.id));
});

itemsRouter.post('/:id/stock/receive', async (req, res) => {
  await receiveStock(req.companyId!, req.params.id, parse(receiveStockSchema, req.body), actorOf(req));
  res.json(toItem(await prisma.item.findUniqueOrThrow({ where: { id: req.params.id }, include: withUsage })));
});

itemsRouter.post('/:id/stock/adjust', async (req, res) => {
  await adjustStock(req.companyId!, req.params.id, parse(adjustStockSchema, req.body), actorOf(req));
  res.json(toItem(await prisma.item.findUniqueOrThrow({ where: { id: req.params.id }, include: withUsage })));
});
