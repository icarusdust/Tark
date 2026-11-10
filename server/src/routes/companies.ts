import { Router, type NextFunction, type Request, type Response } from 'express';
import type { Prisma } from '@prisma/client';
import { formatIban, type BankAccount, type Role } from '@smartbills/shared';
import { prisma } from '../db.ts';
import { notFound, parse } from '../http.ts';
import { toCompany } from '../mappers.ts';
import { companyCreateSchema, companyUpdateSchema, logoSchema } from '../schemas.ts';
import { saveLogo } from '../services/logos.ts';
import { clientsRouter } from './clients.ts';
import { itemsRouter } from './items.ts';
import { invoicesRouter } from './invoices.ts';
import { teamRouter } from './team.ts';
import { overviewRouter } from './overview.ts';
import { actorOf, audit } from '../services/audit.ts';
import { allow, writesNeed } from '../permissions.ts';
import '../types.ts';

export const companiesRouter = Router();

// non-members get 404 so ids don't leak
async function loadCompany(req: Request, _res: Response, next: NextFunction) {
  const uid = req.user!.id;
  const c = await prisma.company.findUnique({
    where: { id: req.params.companyId },
    select: { id: true, ownerId: true, members: { where: { userId: uid }, select: { role: true } } },
  });
  const role = !c ? null : c.ownerId === uid ? 'owner' : (c.members[0]?.role as Role | undefined) ?? null;
  if (!c || !role) throw notFound('Company');
  req.companyId = c.id;
  req.role = role;
  next();
}

// tidy accounts + mirror the primary into the old bank/iban/swift columns (old snapshots read those)
function withBanks<T extends { bankAccounts?: BankAccount[] }>(data: T) {
  if (!data.bankAccounts) return data as Omit<T, 'bankAccounts'>;
  const list = data.bankAccounts
    .map((a) => ({ ...a, iban: formatIban(a.iban), swift: a.swift.toUpperCase() }))
    .filter((a) => a.bank || a.iban || a.swift);
  const first = list[0];
  return {
    ...data,
    bankAccounts: list as unknown as Prisma.InputJsonArray,
    bank: first?.bank ?? '',
    iban: first?.iban ?? '',
    swift: first?.swift ?? '',
  };
}

const FIELD_NAMES: Record<string, string> = {
  name: 'name', regNo: 'registry code', vatNo: 'VAT number', address: 'address', email: 'email', phone: 'phone', web: 'website',
  bankAccounts: 'bank accounts', bank: 'bank accounts', iban: 'bank accounts', swift: 'bank accounts', currency: 'currency',
  terms: 'payment terms', taxPct: 'VAT rate', prefix: 'invoice numbering', nextNumber: 'invoice numbering',
  creditPrefix: 'credit note numbering', nextCreditNumber: 'credit note numbering', quotePrefix: 'quote numbering', nextQuoteNumber: 'quote numbering', useReference: 'payment references',
  language: 'invoice language', remindersOn: 'payment reminders', reminderDays: 'payment reminders', accent: 'colour', notes: 'default notes',
};

// autosave -> log at most once per person per 15 min
async function auditCompanyEdit(companyId: string, actor: ReturnType<typeof actorOf>, keys: string[]) {
  const fields = [...new Set(keys.map((k) => FIELD_NAMES[k]).filter(Boolean))];
  if (!fields.length) return;
  const recent = await prisma.auditEvent.findFirst({
    where: { companyId, entity: 'company', userId: actor.id, action: 'updated company details', at: { gt: new Date(Date.now() - 15 * 60e3) } },
  });
  if (recent) {
    const merged = [...new Set([...recent.detail.split(', ').filter(Boolean), ...fields])].join(', ');
    await prisma.auditEvent.update({ where: { id: recent.id }, data: { detail: merged.slice(0, 500), at: new Date() } });
    return;
  }
  await audit(companyId, actor, { action: 'updated company details', entity: 'company', entityId: companyId, detail: fields.join(', ') });
}

companiesRouter.post('/', async (req, res) => {
  const data = withBanks(parse(companyCreateSchema, req.body));
  const row = await prisma.company.create({ data: { ...data, name: data.name, ownerId: req.user!.id } });
  await audit(row.id, actorOf(req), { action: 'created the company', entity: 'company', entityId: row.id, label: row.name });
  res.status(201).json(toCompany(row));
});

const scoped = Router();

scoped.get('/', async (req, res) => {
  res.json(toCompany(await prisma.company.findUniqueOrThrow({ where: { id: req.companyId! } })));
});

scoped.put('/', allow('company.edit'), async (req, res) => {
  const patch = parse(companyUpdateSchema, req.body);
  const row = await prisma.company.update({ where: { id: req.companyId! }, data: withBanks(patch) });
  await auditCompanyEdit(req.companyId!, actorOf(req), Object.keys(patch));
  res.json(toCompany(row));
});

scoped.delete('/', allow('company.delete'), async (req, res) => {
  await prisma.company.delete({ where: { id: req.companyId! } });
  res.status(204).end();
});

// already resized client-side
scoped.put('/logo', allow('company.edit'), async (req, res) => {
  const { dataUrl, width, height } = parse(logoSchema, req.body);
  await saveLogo(req.companyId!, dataUrl, width, height);
  await audit(req.companyId!, actorOf(req), { action: 'changed the logo', entity: 'company', entityId: req.companyId! });
  res.json(toCompany(await prisma.company.findUniqueOrThrow({ where: { id: req.companyId! } })));
});

// sent invoices keep their logo
scoped.delete('/logo', allow('company.edit'), async (req, res) => {
  const row = await prisma.company.update({ where: { id: req.companyId! }, data: { logoHash: null } });
  await audit(req.companyId!, actorOf(req), { action: 'removed the logo', entity: 'company', entityId: req.companyId! });
  res.json(toCompany(row));
});

scoped.use('/clients', writesNeed('invoices.write'), clientsRouter);
scoped.use('/items', writesNeed('invoices.write'), itemsRouter);
scoped.use('/invoices', writesNeed('invoices.write'), invoicesRouter);
scoped.use('/team', teamRouter);
scoped.use('/', overviewRouter);

companiesRouter.use('/:companyId', loadCompany, scoped);
