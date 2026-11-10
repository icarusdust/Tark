import { z } from 'zod';
import { ACCENT_KEYS, CLIENT_KINDS, INTERVALS, INVITE_ROLES, LANGUAGES, TEMPLATE_KEYS, isEmail, type Accent } from '@smartbills/shared';

const text = (max = 200) => z.string().trim().max(max);
const accent = z.enum(ACCENT_KEYS as [Accent, ...Accent[]]);
const currency = z.string().regex(/^[A-Z]{3}$/, 'must be a 3-letter currency code');
const pct = z.number().min(0).max(100);
const cents = z.number().int().min(0).max(1e12);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date (YYYY-MM-DD)');
const email = z.string().trim().toLowerCase().max(200).refine(isEmail, 'must be a valid email address');

// accounts
export const signupSchema = z.object({
  name: text(100).min(1, 'is required'),
  email,
  password: z.string().min(8, 'must be at least 8 characters').max(200),
});
export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'is required').max(200),
});

// companies
const companyFields = z.object({
  name: text().min(1, 'is required'),
  regNo: text(60),
  vatNo: text(60),
  address: text(500),
  email: z.string().trim().max(200).refine((s) => !s || isEmail(s), 'must be a valid email address'),
  phone: text(60),
  web: text(),
  bank: text(),
  swift: text(20),
  iban: text(60),
  bankAccounts: z
    .array(z.object({ id: z.string().min(1).max(40), bank: text(), iban: text(60), swift: text(20) }))
    .max(10, 'can have at most 10 accounts'),
  currency,
  terms: z.number().int().min(0).max(365),
  taxPct: pct,
  pricesIncludeVat: z.boolean(),
  prefix: text(30),
  nextNumber: z.number().int().min(1).max(1e9),
  creditPrefix: text(30),
  nextCreditNumber: z.number().int().min(1).max(1e9),
  quotePrefix: text(30),
  nextQuoteNumber: z.number().int().min(1).max(1e9),
  useReference: z.boolean(),
  language: z.enum(LANGUAGES),
  remindersOn: z.boolean(),
  reminderDays: z
    .array(z.number().int().min(-30).max(90))
    .max(8, 'can have at most 8 reminders')
    .transform((d: number[]) => [...new Set(d)].sort((a, b) => a - b)),
  accent,
  notes: text(2000),
});
export const companyCreateSchema = companyFields.partial().required({ name: true });
export const companyUpdateSchema = companyFields.partial();

export const logoSchema = z.object({
  dataUrl: z.string().max(2_100_000, 'is too large'),
  width: z.number().int().min(1).max(4000),
  height: z.number().int().min(1).max(4000),
});

// clients / items
// people have no contact/vat
export const clientSchema = z.object({
  kind: z.enum(CLIENT_KINDS).default('company'),
  name: text().min(1, 'is required'),
  contact: text().default(''),
  email: z.string().trim().max(200).refine((s) => !s || isEmail(s), 'must be a valid email address').default(''),
  address: text(500).default(''),
  vat: text(60).default(''),
  language: z.enum(['', ...LANGUAGES]).default(''),
}).transform((c) => (c.kind === 'person' ? { ...c, contact: '', vat: '' } : c));

export const itemSchema = z.object({
  name: text().min(1, 'is required'),
  unit: text(40).default(''),
  priceCents: cents.default(0),
  note: text(500).default(''),
  trackStock: z.boolean().default(false),
  lowStockAt: z.number().min(0).max(1e9).nullable().default(null),
});

const stockQty = z.number().finite().refine((n) => Math.abs(n) <= 1e9, 'is too large');
export const receiveStockSchema = z.object({
  qty: stockQty.refine((n) => n > 0, 'must be more than 0'),
  costCents: cents.nullable().default(null),
  supplier: text(120).default(''),
  note: text(300).default(''),
});
export const adjustStockSchema = z.object({
  mode: z.enum(['count', 'adjust']),
  qty: stockQty,
  reason: text(200).default(''),
}).refine((a) => a.mode === 'count' ? a.qty >= 0 : a.qty !== 0, { message: 'Enter a quantity', path: ['qty'] });

export const ensureItemSchema = z.object({
  name: text().min(1, 'is required'),
  priceCents: cents,
});

// invoices
const lineSchema = z.object({
  id: z.string().min(8).max(64),
  itemId: z.string().max(64).nullable(),
  description: text(500),
  qty: z.number().min(0).max(1e6),
  rateCents: cents,
  parentId: z.string().max(64).nullable().default(null),
});

export const draftSchema = z.object({
  currency,
  issued: isoDate,
  terms: z.number().int().min(0).max(365),
  clientId: z.string().max(64).nullable(),
  discountPct: pct,
  taxPct: pct,
  paidCents: cents,
  accent,
  template: z.enum(TEMPLATE_KEYS).default('classic'),
  language: z.enum(LANGUAGES).default('en'),
  pricesIncludeVat: z.boolean().default(false),
  notes: text(2000),
  lines: z
    .array(lineSchema)
    .max(200)
    .refine((ls) => new Set(ls.map((l) => l.id)).size === ls.length, 'line ids must be unique'),
});

export const createInvoiceSchema = z.object({ clientId: z.string().max(64).nullable().optional(), kind: z.enum(['invoice', 'quote']).default('invoice') });
export const statusSchema = z.object({ status: z.enum(['draft', 'sent', 'paid']) });

export const sendSchema = z.object({
  to: email,
  cc: z
    .string()
    .max(1000)
    .default('')
    .transform((s) => s.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean))
    .refine((list) => list.length <= 10 && list.every(isEmail), 'must be email addresses separated by commas')
    .transform((list) => list.join(', ')),
  subject: text(300).min(1, 'is required'),
  message: text(5000).default(''),
  copyMe: z.boolean().default(false),
  expectedNumber: z.string().max(100).nullable().default(null),
});

// team
const inviteRole = z.enum(INVITE_ROLES);
export const inviteSchema = z.object({ email, role: inviteRole });
export const roleSchema = z.object({ role: inviteRole });

// password reset
export const forgotSchema = z.object({ email });
export const resetSchema = z.object({
  token: z.string().min(10).max(200),
  password: z.string().min(8, 'must be at least 8 characters').max(200),
});

// reminders, recurring, export
export const remindersPausedSchema = z.object({ paused: z.boolean() });
export const recurringSchema = z.object({
  interval: z.enum(INTERVALS),
  nextRun: isoDate,
  autoSend: z.boolean().default(false),
  endAfter: z.number().int().min(1).max(1000).nullable().default(null),
});
export const recurringTemplateSchema = z.object({ invoiceId: z.string().min(1).max(64) });
export const exportSchema = z.object({
  from: isoDate,
  to: isoDate,
  format: z.enum(['excel-eu', 'csv']).default('excel-eu'),
  pdfs: z.enum(['0', '1']).default('0'),
  xml: z.enum(['0', '1']).default('0'),
});

// quotes
export const quoteDecisionSchema = z.object({
  decision: z.enum(['accepted', 'declined', 'open']),
  note: text(500).default(''),
});
export const fromQuoteSchema = z.object({
  type: z.enum(['final', 'prepayment']),
  pct: z.number().min(1).max(100).default(30),
});
export const publicDecisionSchema = z.object({
  decision: z.enum(['accepted', 'declined']),
  name: text(120).default(''),
  note: text(500).default(''),
});
