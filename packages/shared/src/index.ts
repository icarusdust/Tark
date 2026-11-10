// shared between api + client. money is always integer cents

export type InvoiceStatus = 'draft' | 'sent' | 'paid';

export const ACCENTS = {
  cobalt: '#3243c9',
  emerald: '#127a55',
  plum: '#7b2d8b',
  ember: '#c2410c',
  graphite: '#2b2f3a',
  teal: '#0e7490',
} as const;
export type Accent = keyof typeof ACCENTS;
export const ACCENT_KEYS = Object.keys(ACCENTS) as Accent[];

// templates
export const TEMPLATE_KEYS = ['classic', 'christmas', 'halloween', 'womens-day', 'estonia'] as const;
export type InvoiceTemplate = (typeof TEMPLATE_KEYS)[number];

export interface TemplateInfo {
  label: string;
  // null = use the invoice accent
  color: string | null;
  second: string;
  greeting: string;
  greetingEt: string;
  band: string;
  // [month, day] window when we suggest it
  season: { from: [number, number]; to: [number, number] } | null;
}

export const TEMPLATES: Record<InvoiceTemplate, TemplateInfo> = {
  classic: { label: 'Classic', color: null, second: '#e4e7ee', greeting: '', greetingEt: '', band: '#2b2f3a', season: null },
  christmas: {
    label: 'Christmas', color: '#b3261e', second: '#1f6f4a',
    greeting: 'Season’s greetings, and thank you for a wonderful year.',
    greetingEt: 'Häid pühi ja aitäh meeldiva koostööaasta eest!', band: '#1f6f4a',
    season: { from: [11, 25], to: [12, 31] },
  },
  halloween: {
    label: 'Halloween', color: '#d9581a', second: '#3b2156',
    greeting: 'Happy Halloween, and thank you for your business.',
    greetingEt: 'Head halloweeni ja aitäh koostöö eest!', band: '#3b2156',
    season: { from: [10, 10], to: [10, 31] },
  },
  'womens-day': {
    label: '8 March', color: '#c2185b', second: '#f2c200',
    greeting: 'Happy International Women’s Day!',
    greetingEt: 'Head naistepäeva!', band: '#c2185b',
    season: { from: [2, 25], to: [3, 8] },
  },
  estonia: {
    label: 'Estonian', color: '#0072ce', second: '#000000',
    greeting: 'Aitäh koostöö eest! Thank you for working with us.',
    greetingEt: 'Aitäh koostöö eest!', band: '#0072ce',
    // independence day (24 feb)
    season: { from: [2, 17], to: [2, 24] },
  },
};

export function invoiceColor(inv: { template?: InvoiceTemplate; accent: Accent }): string {
  return TEMPLATES[inv.template ?? 'classic']?.color ?? ACCENTS[inv.accent] ?? ACCENTS.cobalt;
}

export function seasonalTemplates(isoDate: string): InvoiceTemplate[] {
  const m = Number(isoDate.slice(5, 7));
  const d = Number(isoDate.slice(8, 10));
  const key = m * 100 + d;
  return TEMPLATE_KEYS.filter((k) => {
    const s = TEMPLATES[k].season;
    return !!s && key >= s.from[0] * 100 + s.from[1] && key <= s.to[0] * 100 + s.to[1];
  });
}

export const CURRENCIES = ['EUR', 'USD', 'GBP', 'SEK', 'NOK', 'DKK', 'PLN', 'CHF'] as const;
export const TERMS = [
  { value: 0, label: 'Due on receipt' },
  { value: 7, label: 'Net 7' },
  { value: 14, label: 'Net 14' },
  { value: 30, label: 'Net 30' },
  { value: 60, label: 'Net 60' },
] as const;

// accounts
export interface User {
  id: string;
  name: string;
  email: string;
}
export interface CompanySummary {
  id: string;
  name: string;
  accent: Accent;
  invoices: number;
  logoUrl: string | null;
  role: Role;
}

// team / roles
export const ROLES = ['owner', 'admin', 'accountant', 'viewer'] as const;
export type Role = (typeof ROLES)[number];
// one owner per company (the creator), not invitable
export const INVITE_ROLES = ['admin', 'accountant', 'viewer'] as const satisfies readonly Role[];
export type InviteRole = (typeof INVITE_ROLES)[number];

export type Permission =
  | 'invoices.write' // create, edit, send, mark paid, duplicate, delete drafts; manage clients and items
  | 'company.edit' // company details, logo, bank accounts, numbering, defaults
  | 'team.manage' // invite people, change roles, remove members
  | 'company.delete';

const GRANTS: Record<Role, Permission[]> = {
  owner: ['invoices.write', 'company.edit', 'team.manage', 'company.delete'],
  admin: ['invoices.write', 'company.edit', 'team.manage'],
  accountant: ['invoices.write'],
  viewer: [],
};
// everyone can view, this is what else they can do
export const can = (role: Role | null | undefined, p: Permission): boolean => !!role && GRANTS[role].includes(p);

export const ROLE_INFO: Record<Role, { label: string; summary: string }> = {
  owner: { label: 'Owner', summary: 'Full access, including deleting the company.' },
  admin: { label: 'Admin', summary: 'Everything except deleting the company. Can edit company details and manage the team.' },
  accountant: { label: 'Accountant', summary: 'Creates, sends and marks invoices paid; manages clients and items. Company details are read-only.' },
  viewer: { label: 'Viewer', summary: 'Read-only: sees invoices, clients, items and company details, and can download PDFs.' },
};

export interface TeamMember {
  userId: string;
  name: string;
  email: string;
  role: Role;
  joinedAt: string;
}
export interface TeamInvite {
  id: string;
  email: string;
  role: InviteRole;
  invitedBy: string;
  createdAt: string;
  expiresAt: string;
}
export interface Team {
  members: TeamMember[];
  invites: TeamInvite[];
}
// link is single use + only for that email
export interface InviteCreated {
  invite: TeamInvite;
  link: string;
  emailed: boolean;
}
export interface InvitePreview {
  company: { name: string; accent: Accent; logoUrl: string | null };
  email: string;
  role: InviteRole;
  invitedBy: string;
  status: 'pending' | 'accepted' | 'expired';
  // decides login vs signup
  accountExists: boolean;
}
export interface MyInvite {
  id: string;
  company: { name: string; accent: Accent; logoUrl: string | null };
  role: InviteRole;
  invitedBy: string;
}
export interface Me {
  user: User;
  companies: CompanySummary[];
}

// company
export interface BankAccount {
  id: string;
  bank: string;
  iban: string;
  swift: string;
}
export interface CompanyFields {
  name: string;
  regNo: string;
  vatNo: string;
  address: string;
  email: string;
  phone: string;
  web: string;
  bank: string;
  swift: string;
  iban: string;
  // primary first. bank/iban/swift mirror it for old invoices
  bankAccounts: BankAccount[];
  currency: string;
  terms: number;
  taxPct: number;
  pricesIncludeVat: boolean;
  prefix: string;
  nextNumber: number;
  creditPrefix: string;
  nextCreditNumber: number;
  quotePrefix: string;
  nextQuoteNumber: number;
  // viitenumber
  useReference: boolean;
  language: Language;
  remindersOn: boolean;
  // relative to due date: -3 before, 0 on the day, 7 after
  reminderDays: number[];
  accent: Accent;
  notes: string;
}
export interface Company extends CompanyFields {
  id: string;
  // content-addressed so sent invoices keep their logo
  logoUrl: string | null;
}

// resized in the browser first
export const LOGO_MAX_BYTES = 1_500_000;

export function defaultCompanyFields(): CompanyFields {
  return {
    name: '', regNo: '', vatNo: '', address: '', email: '', phone: '', web: '', bank: '', swift: '', iban: '', bankAccounts: [],
    currency: 'EUR', terms: 14, taxPct: 0, pricesIncludeVat: true, prefix: `INV-${new Date().getFullYear()}-`, nextNumber: 1,
    creditPrefix: `CN-${new Date().getFullYear()}-`, nextCreditNumber: 1, quotePrefix: `Q-${new Date().getFullYear()}-`, nextQuoteNumber: 1, useReference: true, language: 'en',
    remindersOn: false, reminderDays: [-3, 0, 7], accent: 'cobalt',
    notes: 'Thank you for your business.',
  };
}

// clients / items
export type ClientKind = 'company' | 'person';
export const CLIENT_KINDS = ['company', 'person'] as const;

export interface ClientFields {
  kind: ClientKind;
  name: string;
  contact: string;
  email: string;
  address: string;
  vat: string;
  // '' = company default
  language: Language | '';
}
export interface Client extends ClientFields {
  id: string;
  stats: { invoices: number; billedCents: number; unpaidCents: number };
}
// frozen copy on sent invoices
export type ClientSnapshot = ClientFields & { id: string | null };

export interface ItemFields {
  name: string;
  unit: string;
  priceCents: number;
  note: string;
  trackStock: boolean;
  // null = no warning
  lowStockAt: number | null;
}
export interface Item extends ItemFields {
  id: string;
  source: 'manual' | 'invoice';
  usage: number;
  createdAt: string;
  // can go negative
  stockQty: number;
  // avg purchase price, cents excl vat
  costCents: number | null;
}

// stock
export type StockKind = 'sale' | 'return' | 'receive' | 'count' | 'adjust';
export interface StockMove {
  id: string;
  kind: StockKind;
  // negative = out
  qty: number;
  stockAfter: number;
  costCents: number | null;
  invoiceId: string | null;
  label: string;
  note: string;
  actor: string;
  at: string;
}
export interface ReceiveStockInput { qty: number; costCents: number | null; supplier: string; note: string }
// count = set to qty, adjust = +/- qty
export interface AdjustStockInput { mode: 'count' | 'adjust'; qty: number; reason: string }

export type StockLevel = 'none' | 'ok' | 'low' | 'out';
export function stockLevel(i: Pick<Item, 'trackStock' | 'stockQty' | 'lowStockAt'>): StockLevel {
  if (!i.trackStock) return 'none';
  if (i.stockQty <= 0) return 'out';
  if (i.lowStockAt !== null && i.stockQty <= i.lowStockAt) return 'low';
  return 'ok';
}

// avoid 0.30000000000000004
export const qtyText = (n: number) => String(Math.round(n * 1000) / 1000);

// invoices
export interface InvoiceLine {
  id: string;
  itemId: string | null;
  description: string;
  qty: number;
  rateCents: number;
  // sub-item -> parent line id (one level)
  parentId: string | null;
}

export type ActivityType =
  | 'sent' | 'emailed' | 'opened' | 'viewed' | 'paid' | 'unpaid' | 'failed' | 'reminded' | 'credited' | 'accepted' | 'declined'
  | 'audit';
export interface Activity {
  id: string;
  type: ActivityType;
  detail: string;
  at: string;
  by?: string;
}
export interface EmailStatus {
  to: string;
  status: 'sending' | 'sent' | 'failed';
  sentAt: string | null;
  openedAt: string | null;
  lastOpenedAt: string | null;
  openCount: number;
  viewedAt: string | null;
  viewCount: number;
}

export type InvoiceKind = 'invoice' | 'credit' | 'quote';
export interface InvoiceRef {
  id: string;
  number: string | null;
}
export interface Invoice {
  id: string;
  // credit: counts against the invoice it credits
  // quote: own numbering, never owed. terms = days valid
  kind: InvoiceKind;
  acceptedAt: string | null;
  declinedAt: string | null;
  // client's typed name, or whoever recorded it
  decidedBy: string;
  decisionNote: string;
  fromQuote: InvoiceRef | null;
  // prepayments included
  quoteInvoices: (InvoiceRef & { status: InvoiceStatus; prepayment: boolean; totalCents: number })[];
  prepayment: boolean;
  // prepayments deducted on the final invoice (incl vat)
  prepaidCents: number;
  prepaidRefs: string[];
  // set on send so numbers never have gaps
  number: string | null;
  status: InvoiceStatus;
  reference: string | null;
  language: Language;
  creditFor: InvoiceRef | null;
  // incl drafts
  creditNotes: (InvoiceRef & { status: InvoiceStatus; totalCents: number })[];
  creditedCents: number;
  remindersPaused: boolean;
  nextReminder: string | null;
  recurring: RecurringSummary | null;
  currency: string;
  issued: string; // YYYY-MM-DD
  terms: number;
  clientId: string | null;
  // null on drafts (live data), frozen once sent
  from: Company | null;
  to: ClientSnapshot | null;
  discountPct: number;
  taxPct: number;
  // vat taken out of the prices, not added
  pricesIncludeVat: boolean;
  paidCents: number;
  accent: Accent;
  template: InvoiceTemplate;
  notes: string;
  lines: InvoiceLine[];
  sentAt: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
  activity: Activity[];
  lastEmail: EmailStatus | null;
}

// what the editor PUTs
export type InvoiceDraftInput = Pick<
  Invoice,
  'currency' | 'issued' | 'terms' | 'clientId' | 'discountPct' | 'taxPct' | 'paidCents' | 'accent' | 'template' | 'notes' | 'lines' | 'language'
  | 'pricesIncludeVat'
>;

export interface SendInput {
  to: string;
  cc: string;
  subject: string;
  message: string;
  copyMe: boolean;
  // number the client showed in the email text, server swaps it if it gives another
  expectedNumber: string | null;
}

export interface InvoiceSummary {
  id: string;
  kind: InvoiceKind;
  prepayment: boolean;
  quoteState: QuoteState | null;
  number: string | null;
  status: InvoiceStatus;
  currency: string;
  issued: string;
  clientName: string | null;
  totalCents: number;
  dueCents: number;
  // empty for drafts + credit notes
  dueDate: string;
  updatedAt: string;
  emailedAt: string | null;
  openedAt: string | null;
  viewedAt: string | null;
}

export interface PublicInvoice {
  invoice: Invoice;
}

// money
export interface Totals {
  // as entered (incl vat when prices include it)
  subCents: number;
  discountCents: number;
  // after discount
  netCents: number;
  taxCents: number;
  totalCents: number;
  dueCents: number;
}

type TotalsLine = Pick<InvoiceLine, 'id' | 'qty' | 'rateCents'> & { parentId?: string | null };
type TotalsInput = Pick<Invoice, 'discountPct' | 'taxPct' | 'paidCents'> & {
  lines: TotalsLine[];
  kind?: InvoiceKind;
  creditedCents?: number;
  prepaidCents?: number;
  pricesIncludeVat?: boolean;
};

export const lineCents = (l: Pick<InvoiceLine, 'qty' | 'rateCents'>): number =>
  Math.round(safe(l.qty) * safe(l.rateCents));

// parents bill their children, own qty x rate ignored
export const parentIdsOf = (lines: { parentId?: string | null }[]): Set<string> =>
  new Set(lines.map((l) => l.parentId).filter((x): x is string => !!x));

export function lineTotalCents(line: TotalsLine, lines: TotalsLine[]): number {
  const children = lines.filter((c) => c.parentId === line.id);
  return children.length ? children.reduce((s, c) => s + lineCents(c), 0) : lineCents(line);
}

// sub-items must point at a top-level line and sit right after it, otherwise they become top-level
export function normalizeLines<L extends { id: string; parentId?: string | null }>(lines: L[]): (L & { parentId: string | null })[] {
  const top = new Set(lines.filter((l) => !l.parentId).map((l) => l.id));
  const fixed = lines.map((l) => ({ ...l, parentId: l.parentId && top.has(l.parentId) && l.parentId !== l.id ? l.parentId : null }));
  const out: (L & { parentId: string | null })[] = [];
  for (const l of fixed.filter((x) => !x.parentId)) {
    out.push(l);
    out.push(...fixed.filter((c) => c.parentId === l.id));
  }
  return out;
}

export function calcTotals(inv: TotalsInput): Totals {
  const parents = parentIdsOf(inv.lines);
  const subCents = inv.lines.filter((l) => !parents.has(l.id)).reduce((s, l) => s + lineCents(l), 0);
  const discountCents = Math.round((subCents * safe(inv.discountPct)) / 100);
  const rate = safe(inv.taxPct) / 100;
  let netCents: number;
  let taxCents: number;
  let totalCents: number;
  // incl vat, no discount: total vat = sum of line vat so everything adds up to the cent
  const lineVat = () =>
    inv.lines.filter((l) => !parents.has(l.id)).reduce((sum, l) => sum + lineAmounts(l, [], inv.taxPct, inv.pricesIncludeVat).vatCents, 0);
  if (inv.pricesIncludeVat) {
    totalCents = subCents - discountCents;
    taxCents = discountCents ? Math.round((totalCents * rate) / (1 + rate)) : lineVat();
    netCents = totalCents - taxCents;
  } else {
    netCents = subCents - discountCents;
    // unchanged so old invoices keep their amounts
    taxCents = Math.round(netCents * rate);
    totalCents = netCents + taxCents;
  }
  if (inv.kind === 'credit') {
    // credit notes print negative, 'paid' = refunded
    const t = -totalCents;
    return {
      subCents: -subCents || 0, discountCents: -discountCents || 0, netCents: -netCents || 0, taxCents: -taxCents || 0,
      totalCents: t || 0, dueCents: t + safe(inv.paidCents) || 0,
    };
  }
  // quotes are never owed
  if (inv.kind === 'quote') return { subCents, discountCents, netCents, taxCents, totalCents, dueCents: 0 };
  return { subCents, discountCents, netCents, taxCents, totalCents, dueCents: totalCents - safe(inv.paidCents) - safe(inv.creditedCents) - safe(inv.prepaidCents) };
}

// split for the invoice columns. parents sum their children
export interface LineAmounts {
  // can have fractions with vat-inclusive prices
  unitNet: number;
  netCents: number;
  vatCents: number;
  grossCents: number;
}
export function lineAmounts(line: TotalsLine, lines: TotalsLine[], taxPct: number, pricesIncludeVat = false): LineAmounts {
  const rate = safe(taxPct) / 100;
  const one = (l: TotalsLine): LineAmounts => {
    const entered = lineCents(l);
    if (pricesIncludeVat) {
      const net = Math.round((safe(l.qty) * safe(l.rateCents)) / (1 + rate));
      return { unitNet: safe(l.rateCents) / (1 + rate), netCents: net, vatCents: entered - net, grossCents: entered };
    }
    const vat = Math.round(entered * rate);
    return { unitNet: safe(l.rateCents), netCents: entered, vatCents: vat, grossCents: entered + vat };
  };
  const children = lines.filter((c) => c.parentId === line.id);
  if (!children.length) return one(line);
  return children.map(one).reduce(
    (a, b) => ({ unitNet: 0, netCents: a.netCents + b.netCents, vatCents: a.vatCents + b.vatCents, grossCents: a.grossCents + b.grossCents }),
    { unitNet: 0, netCents: 0, vatCents: 0, grossCents: 0 },
  );
}

export function dueDate(issued: string, terms: number): string {
  if (!issued) return '';
  const d = new Date(issued + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + safe(terms));
  return d.toISOString().slice(0, 10);
}

export function formatMoney(cents: number, currency = 'EUR', locale = 'en-IE'): string {
  const v = safe(cents) / 100;
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(v);
  } catch {
    return `${v.toFixed(2)} ${currency}`;
  }
}

export function formatDate(iso: string | null | undefined, locale = 'en-GB'): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(iso.slice(0, 10) + 'T12:00:00Z'),
  );
}

export function formatInvoiceNumber(prefix: string, n: number): string {
  return `${prefix}${String(n).padStart(3, '0')}`;
}

export const nameKey = (s: string): string => s.trim().replace(/\s+/g, ' ').toLowerCase();

export const todayISO = (): string => new Date().toISOString().slice(0, 10);

// falls back to the old single bank fields
export function companyBanks(c: { bankAccounts?: BankAccount[]; bank?: string; iban?: string; swift?: string }): BankAccount[] {
  const list = (c.bankAccounts ?? []).filter((a) => a.iban.trim() || a.bank.trim());
  if (list.length) return list;
  return c.iban?.trim() ? [{ id: 'primary', bank: c.bank ?? '', iban: c.iban, swift: c.swift ?? '' }] : [];
}

export const formatIban = (s: string): string => s.replace(/\s+/g, '').toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');

// mod 97
export function isValidIban(s: string): boolean {
  const v = s.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(v)) return false;
  const moved = v.slice(4) + v.slice(0, 4);
  let rem = 0;
  for (const ch of moved) {
    const n = ch >= 'A' ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of n) rem = (rem * 10 + Number(d)) % 97;
  }
  return rem === 1;
}

export const isEmail = (s: string): boolean => /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(s.trim());

function safe(n: unknown): number {
  const v = Number(n);
  return Number.isFinite(v) ? v : 0;
}

// viitenumber
// 7-3-1 check digit like the banks do it
export function estonianReference(base: string): string {
  const b = (base.replace(/\D/g, '').replace(/^0+/, '') || '1').slice(-19);
  const weights = [7, 3, 1];
  let sum = 0;
  for (let i = 0; i < b.length; i++) sum += Number(b[b.length - 1 - i]) * weights[i % 3];
  const check = (10 - (sum % 10)) % 10;
  return b + check;
}

export function isEstonianReference(ref: string): boolean {
  const v = ref.replace(/\s/g, '');
  return /^\d{2,20}$/.test(v) && estonianReference(v.slice(0, -1)) === v;
}

// languages
export const LANGUAGES = ['en', 'et'] as const;
export type Language = (typeof LANGUAGES)[number];
export const LANGUAGE_LABEL: Record<Language, string> = { en: 'English', et: 'Eesti' };
export const asLanguage = (v: unknown, fallback: Language = 'en'): Language =>
  (LANGUAGES as readonly unknown[]).includes(v) ? (v as Language) : fallback;

export const T = {
  en: {
    invoice: 'Invoice', creditNote: 'Credit note', draftNumber: 'Draft · numbered when sent',
    creditFor: (n: string) => `Credits invoice ${n}`,
    billedTo: 'Billed to', issued: 'Issued', due: 'Due', onReceipt: 'On receipt', reference: 'Reference no.',
    description: 'Description', qty: 'Qty', rate: 'Price', amount: 'Amount',
    priceNet: 'Price excl. VAT', vatCol: 'VAT', lineTotal: 'Total', totalNet: 'Total excl. VAT', vatIncluded: 'incl.',
    notes: 'Notes', subtotal: 'Subtotal', discount: 'Discount', tax: 'VAT', paid: 'Paid', credited: 'Credited',
    totalDue: 'Total due', balanceDue: 'Balance due', totalPaid: 'Total paid', totalCredit: 'Total credit', refunded: 'Refunded',
    bankAccount: 'Bank account', bankAccounts: 'Bank accounts', page: 'Page',
    untitledItem: 'Untitled item', untitledSub: 'Untitled sub-item', choose: 'Choose a client',
    attn: 'Attn.', vat: 'VAT', reg: 'Reg.', settled: 'Settled',
    inDays: (d: number) => `in ${d} day${d > 1 ? 's' : ''}`, today: 'today', overdue: (d: number) => `${d} day${d > 1 ? 's' : ''} overdue`,
    stamp: { draft: 'draft', sent: 'sent', paid: 'paid' } as Record<InvoiceStatus, string>,
    creditStamp: { draft: 'draft', sent: 'issued', paid: 'refunded' } as Record<InvoiceStatus, string>,
    // quotes / prepayments
    quote: 'Quote', prepaymentInvoice: 'Prepayment invoice', quoteTo: 'Quote for', validUntil: 'Valid until', totalQuote: 'Total',
    quoteStamp: { draft: 'draft', open: '', accepted: 'accepted', declined: 'declined', expired: 'expired', invoiced: 'accepted' } as Record<QuoteState, string>,
    fromQuote: (n: string) => `Based on quote ${n}`,
    lessPrepayment: (refs: string) => `Less prepayment ${refs}`,
    prepaymentLine: (n: string, pct: number) => `Prepayment for quote ${n} (${pct}%)`,
    acceptQuote: 'Accept quote', declineQuote: 'Decline', yourName: 'Your name', declineReason: 'Reason (optional)',
    acceptedOn: (d: string, by: string) => `Accepted on ${d}${by ? ` by ${by}` : ''}`,
    declinedOn: (d: string, by: string) => `Declined on ${d}${by ? ` by ${by}` : ''}`,
    quoteExpired: (d: string) => `This quote expired on ${d}. Contact us for an updated one.`,
    thanksAccepted: 'Thank you! We have been notified and will be in touch.',
    thanksDeclined: 'Thank you for letting us know.',
    // email
    amountDue: 'Amount due', totalPaidEmail: 'Total paid', creditAmount: 'Credit', viewInvoice: 'View invoice', viewCredit: 'View credit note',
    payTo: (name: string) => `Pay to ${name}:`, viewOnline: 'View it online',
    subject: (n: string, from: string) => `Invoice ${n} from ${from}`,
    creditSubject: (n: string, from: string) => `Credit note ${n} from ${from}`,
    message: (who: string, n: string, amount: string, due: string, from: string) =>
      `Hi ${who},\n\nHere is invoice ${n} for ${amount}, due ${due}. You can view it online with the button below.\n\nThank you,\n${from}`,
    creditMessage: (who: string, n: string, amount: string, inv: string, from: string) =>
      `Hi ${who},\n\nHere is credit note ${n} for ${amount}, which credits invoice ${inv}. You can view it online with the button below.\n\nKind regards,\n${from}`,
    viewQuote: 'View and accept quote', quoteAmount: 'Quote total',
    quoteSubject: (n: string, from: string) => `Quote ${n} from ${from}`,
    quoteMessage: (who: string, n: string, amount: string, until: string, from: string) =>
      `Hi ${who},\n\nHere is our quote ${n} for ${amount}, valid until ${until}. You can view it and accept it online with the button below.\n\nKind regards,\n${from}`,
    hello: 'there',
    reminderSubject: (n: string, late: boolean) => (late ? `Reminder: invoice ${n} is overdue` : `Reminder: invoice ${n} is due soon`),
    reminderMessage: (who: string, n: string, amount: string, due: string, days: number, from: string) =>
      `Hi ${who},\n\n${days < 0
        ? `A friendly reminder that invoice ${n} for ${amount} is due on ${due}.`
        : days === 0
          ? `A friendly reminder that invoice ${n} for ${amount} is due today.`
          : `Our records show that invoice ${n} for ${amount} was due on ${due} and is still open.`
      } If you have already paid, thank you, and please ignore this message.\n\nKind regards,\n${from}`,
  },
  et: {
    invoice: 'Arve', creditNote: 'Kreeditarve', draftNumber: 'Mustand · number antakse saatmisel',
    creditFor: (n: string) => `Krediteerib arvet ${n}`,
    billedTo: 'Arve saaja', issued: 'Kuupäev', due: 'Maksetähtaeg', onReceipt: 'Kohe', reference: 'Viitenumber',
    description: 'Kirjeldus', qty: 'Kogus', rate: 'Hind', amount: 'Summa',
    priceNet: 'Hind KM-ta', vatCol: 'KM', lineTotal: 'Summa', totalNet: 'Summa KM-ta', vatIncluded: 'sh',
    notes: 'Märkused', subtotal: 'Vahesumma', discount: 'Allahindlus', tax: 'Käibemaks', paid: 'Tasutud', credited: 'Krediteeritud',
    totalDue: 'Tasuda', balanceDue: 'Jääk tasuda', totalPaid: 'Tasutud kokku', totalCredit: 'Krediteeritav summa', refunded: 'Tagastatud',
    bankAccount: 'Pangakonto', bankAccounts: 'Pangakontod', page: 'Lk',
    untitledItem: 'Nimetu rida', untitledSub: 'Nimetu alamrida', choose: 'Vali klient',
    attn: 'Kontakt:', vat: 'KMKR', reg: 'Reg.', settled: 'Tasutud',
    inDays: (d: number) => `${d} päeva pärast`, today: 'täna', overdue: (d: number) => `${d} päeva üle tähtaja`,
    stamp: { draft: 'mustand', sent: 'saadetud', paid: 'tasutud' } as Record<InvoiceStatus, string>,
    creditStamp: { draft: 'mustand', sent: 'väljastatud', paid: 'tagastatud' } as Record<InvoiceStatus, string>,
    quote: 'Hinnapakkumine', prepaymentInvoice: 'Ettemaksuarve', quoteTo: 'Pakkumise saaja', validUntil: 'Kehtib kuni', totalQuote: 'Kokku',
    quoteStamp: { draft: 'mustand', open: '', accepted: 'kinnitatud', declined: 'tagasi lükatud', expired: 'aegunud', invoiced: 'kinnitatud' } as Record<QuoteState, string>,
    fromQuote: (n: string) => `Pakkumise ${n} alusel`,
    lessPrepayment: (refs: string) => `Ettemaks ${refs}`,
    prepaymentLine: (n: string, pct: number) => `Ettemaks pakkumise ${n} alusel (${pct}%)`,
    acceptQuote: 'Kinnitan pakkumise', declineQuote: 'Loobun', yourName: 'Teie nimi', declineReason: 'Põhjus (soovi korral)',
    acceptedOn: (d: string, by: string) => `Kinnitatud ${d}${by ? `, ${by}` : ''}`,
    declinedOn: (d: string, by: string) => `Tagasi lükatud ${d}${by ? `, ${by}` : ''}`,
    quoteExpired: (d: string) => `Pakkumine aegus ${d}. Uue pakkumise saamiseks võtke meiega ühendust.`,
    thanksAccepted: 'Aitäh! Saime teate kätte ja võtame teiega peagi ühendust.',
    thanksDeclined: 'Aitäh, et andsite teada.',
    amountDue: 'Tasuda', totalPaidEmail: 'Tasutud', creditAmount: 'Kreedit', viewInvoice: 'Vaata arvet', viewCredit: 'Vaata kreeditarvet',
    payTo: (name: string) => `Makse saaja ${name}:`, viewOnline: 'Vaata veebis',
    subject: (n: string, from: string) => `Arve ${n} – ${from}`,
    creditSubject: (n: string, from: string) => `Kreeditarve ${n} – ${from}`,
    message: (who: string, n: string, amount: string, due: string, from: string) =>
      `Tere${who ? ` ${who}` : ''}!\n\nSaadame arve ${n} summas ${amount}, maksetähtaeg ${due}. Arvet saab vaadata allolevalt nupult.\n\nTänades\n${from}`,
    creditMessage: (who: string, n: string, amount: string, inv: string, from: string) =>
      `Tere${who ? ` ${who}` : ''}!\n\nSaadame kreeditarve ${n} summas ${amount}, mis krediteerib arvet ${inv}. Kreeditarvet saab vaadata allolevalt nupult.\n\nParimate soovidega\n${from}`,
    viewQuote: 'Vaata ja kinnita pakkumist', quoteAmount: 'Pakkumise summa',
    quoteSubject: (n: string, from: string) => `Hinnapakkumine ${n} – ${from}`,
    quoteMessage: (who: string, n: string, amount: string, until: string, from: string) =>
      `Tere${who ? ` ${who}` : ''}!\n\nSaadame hinnapakkumise ${n} summas ${amount}, mis kehtib kuni ${until}. Pakkumist saab vaadata ja kinnitada allolevalt nupult.\n\nParimate soovidega\n${from}`,
    hello: '',
    reminderSubject: (n: string, late: boolean) => (late ? `Meeldetuletus: arve ${n} on tasumata` : `Meeldetuletus: arve ${n} maksetähtaeg läheneb`),
    reminderMessage: (who: string, n: string, amount: string, due: string, days: number, from: string) =>
      `Tere${who ? ` ${who}` : ''}!\n\n${days < 0
        ? `Tuletame sõbralikult meelde, et arve ${n} summas ${amount} maksetähtaeg on ${due}.`
        : days === 0
          ? `Tuletame sõbralikult meelde, et arve ${n} summas ${amount} maksetähtaeg on täna.`
          : `Meie andmetel on arve ${n} summas ${amount} maksetähtaeg (${due}) möödunud ja arve on tasumata.`
      } Kui olete arve juba tasunud, siis täname ja palume seda kirja mitte arvestada.\n\nParimate soovidega\n${from}`,
  },
} as const;
export type InvoiceText = (typeof T)['en'];

export const money = (cents: number, currency: string, lang: Language = 'en') =>
  formatMoney(cents, currency, lang === 'et' ? 'et-EE' : 'en-IE');

export function dateText(iso: string | null | undefined, lang: Language = 'en'): string {
  if (lang !== 'et') return formatDate(iso);
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
}

// '' when paid or no date
export function dueText(inv: Pick<Invoice, 'issued' | 'terms' | 'status'>, today: string, lang: Language = 'en') {
  const t = T[lang];
  if (inv.status === 'paid') return t.settled;
  const dd = dueDate(inv.issued, inv.terms);
  if (!dd) return '';
  const days = Math.round((Date.parse(dd) - Date.parse(today)) / 864e5);
  if (days > 0) return t.inDays(days);
  if (days === 0) return t.today;
  return t.overdue(-days);
}

// reminders
export const REMINDER_CHOICES = [-7, -3, -1, 0, 1, 3, 7, 14, 30] as const;
export function reminderLabel(day: number): string {
  if (day === 0) return 'On the due date';
  const n = Math.abs(day);
  return `${n} day${n > 1 ? 's' : ''} ${day < 0 ? 'before' : 'after'}`;
}

// recurring
export const INTERVALS = ['week', 'month', 'quarter', 'year'] as const;
export type Interval = (typeof INTERVALS)[number];
export const INTERVAL_LABEL: Record<Interval, string> = { week: 'Every week', month: 'Every month', quarter: 'Every 3 months', year: 'Every year' };

// month steps keep the day, clamped (31 jan -> 28 feb)
export function nextRunDate(iso: string, interval: Interval, anchorDay?: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (interval === 'week') {
    const dt = new Date(Date.UTC(y, m - 1, d + 7));
    return dt.toISOString().slice(0, 10);
  }
  const months = interval === 'month' ? 1 : interval === 'quarter' ? 3 : 12;
  const day = anchorDay ?? d;
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(day, last));
  return first.toISOString().slice(0, 10);
}

export interface RecurringSummary {
  id: string;
  interval: Interval;
  nextRun: string | null;
  active: boolean;
}
export interface RecurringProfile extends RecurringSummary {
  clientName: string | null;
  clientEmail: string | null;
  totalCents: number;
  currency: string;
  autoSend: boolean;
  // null = forever
  endAfter: number | null;
  runs: number;
  lastRunAt: string | null;
  lastError: string;
  sourceNumber: string | null;
  createdAt: string;
}
export interface RecurringInput {
  interval: Interval;
  nextRun: string;
  autoSend: boolean;
  endAfter: number | null;
}

// activity
export interface AuditEntry {
  id: string;
  actor: string;
  action: string;
  entity: 'invoice' | 'client' | 'item' | 'company' | 'team' | 'recurring' | 'export';
  entityId: string | null;
  // as it was at the time
  label: string;
  detail: string;
  at: string;
}
export interface AuditPage {
  entries: AuditEntry[];
  // cursor, null when done
  next: string | null;
}

// dashboard
export interface DashboardInvoice {
  id: string;
  number: string | null;
  clientName: string | null;
  dueCents: number;
  totalCents: number;
  dueDate: string;
  daysOverdue: number;
  openedAt: string | null;
}
export interface Dashboard {
  // company currency only, others counted separately
  currency: string;
  otherCurrencies: number;
  outstanding: { cents: number; count: number };
  overdue: { cents: number; count: number };
  billedThisMonth: number;
  billedLastMonth: number;
  paidThisMonth: number;
  drafts: number;
  // last 12 months, oldest first
  months: { month: string; billedCents: number; paidCents: number }[];
  overdueList: DashboardInvoice[];
  dueSoon: DashboardInvoice[];
  topClients: { name: string; billedCents: number; unpaidCents: number }[];
}

// export
export type ExportFormat = 'excel-eu' | 'csv';

export function defaultEmail(inv: Invoice, fromName: string, to: { contact: string; name: string } | null) {
  const t = T[inv.language ?? 'en'];
  const lang = inv.language ?? 'en';
  const totals = calcTotals(inv);
  const amount = money(inv.kind === 'credit' ? -totals.totalCents : inv.status === 'paid' ? totals.totalCents : totals.dueCents, inv.currency, lang);
  const due = inv.terms ? dateText(dueDate(inv.issued, inv.terms), lang) : t.onReceipt.toLowerCase();
  const who = (to?.contact || to?.name || '').trim().split(/\s+/)[0] || t.hello;
  const n = inv.number ?? '';
  if (inv.kind === 'quote') {
    const until = dateText(dueDate(inv.issued, inv.terms), lang);
    return { subject: t.quoteSubject(n, fromName), message: t.quoteMessage(who, n, money(totals.totalCents, inv.currency, lang), until, fromName) };
  }
  return inv.kind === 'credit'
    ? { subject: t.creditSubject(n, fromName), message: t.creditMessage(who, n, amount, inv.creditFor?.number ?? '', fromName) }
    : { subject: t.subject(n, fromName), message: t.message(who, n, amount, due, fromName) };
}

export function addDaysISO(iso: string, n: number): string {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// per line: how many in stock, and whether this invoice sells more than that
export function draftStockNotes(lines: Pick<InvoiceLine, 'id' | 'itemId' | 'qty' | 'parentId'>[], items: Pick<Item, 'id' | 'trackStock' | 'stockQty'>[]) {
  const byId = new Map(items.filter((i) => i.trackStock).map((i) => [i.id, i]));
  const parents = parentIdsOf(lines);
  const selling = new Map<string, number>();
  for (const l of lines) {
    if (l.itemId && byId.has(l.itemId) && !parents.has(l.id) && l.qty > 0) selling.set(l.itemId, (selling.get(l.itemId) ?? 0) + l.qty);
  }
  const notes = new Map<string, { text: string; short: boolean }>();
  for (const l of lines) {
    const item = l.itemId ? byId.get(l.itemId) : undefined;
    if (!item || parents.has(l.id)) continue;
    const short = (selling.get(item.id) ?? 0) > item.stockQty + 1e-9;
    notes.set(l.id, {
      short,
      text: short ? (item.stockQty <= 0 ? 'None in stock' : `Only ${qtyText(item.stockQty)} in stock`) : `${qtyText(item.stockQty)} in stock`,
    });
  }
  return notes;
}

// quotes
export type QuoteState = 'draft' | 'open' | 'accepted' | 'declined' | 'expired' | 'invoiced';
export function quoteState(
  q: Pick<Invoice, 'status' | 'issued' | 'terms' | 'acceptedAt' | 'declinedAt'> & { invoiced: boolean },
  today: string,
): QuoteState {
  if (q.status === 'draft') return 'draft';
  if (q.invoiced) return 'invoiced';
  if (q.acceptedAt) return 'accepted';
  if (q.declinedAt) return 'declined';
  const until = dueDate(q.issued, q.terms);
  return until && until < today ? 'expired' : 'open';
}
export const QUOTE_STATE_LABEL: Record<QuoteState, string> = {
  draft: 'Draft', open: 'Waiting for answer', accepted: 'Accepted', declined: 'Declined', expired: 'Expired', invoiced: 'Invoiced',
};
export const PREPAYMENT_PCTS = [20, 30, 50, 100] as const;
