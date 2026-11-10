import type {
  Company as CompanyRow, Invoice as InvoiceRow, InvoiceLine as LineRow, Item as ItemRow, Client as ClientRow,
  InvoiceEmail as EmailRow, InvoiceEvent as EventRow,
} from '@prisma/client';
import { INTERVALS, TEMPLATE_KEYS, asLanguage, dueDate, quoteState, type InvoiceKind } from '@smartbills/shared';
import { localToday } from './services/clock.ts';
import type {
  BankAccount, InvoiceTemplate, Accent, Activity, ActivityType, Client, ClientSnapshot, Company, EmailStatus, Invoice, InvoiceSummary, Item,
  InvoiceStatus, Interval, RecurringSummary,
} from '@smartbills/shared';

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const kindOf = (k: string): InvoiceKind => (k === 'credit' || k === 'quote' ? k : 'invoice');

function parseBanks(v: unknown): BankAccount[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((a): a is Record<string, unknown> => !!a && typeof a === 'object')
    .map((a, i) => ({ id: String(a.id ?? i), bank: String(a.bank ?? ''), iban: String(a.iban ?? ''), swift: String(a.swift ?? '') }));
}

export const logoUrl = (hash: string | null | undefined) => (hash ? `/api/public/logos/${hash}` : null);

export function toCompany(r: CompanyRow): Company {
  return {
    id: r.id, name: r.name, regNo: r.regNo, vatNo: r.vatNo, address: r.address, email: r.email, phone: r.phone, web: r.web,
    bank: r.bank, swift: r.swift, iban: r.iban, bankAccounts: parseBanks(r.bankAccounts), currency: r.currency, terms: r.terms, taxPct: r.taxPct,
    pricesIncludeVat: r.pricesIncludeVat,
    prefix: r.prefix, nextNumber: r.nextNumber, creditPrefix: r.creditPrefix, nextCreditNumber: r.nextCreditNumber, quotePrefix: r.quotePrefix, nextQuoteNumber: r.nextQuoteNumber,
    useReference: r.useReference, language: asLanguage(r.language), remindersOn: r.remindersOn, reminderDays: [...(r.reminderDays ?? [])].sort((a, b) => a - b),
    accent: r.accent as Accent, notes: r.notes, logoUrl: logoUrl(r.logoHash),
  };
}

export function toClientSnapshot(r: ClientRow): ClientSnapshot {
  return {
    id: r.id, kind: r.kind === 'person' ? 'person' : 'company', name: r.name, contact: r.contact, email: r.email, address: r.address, vat: r.vat,
    language: r.language === 'en' || r.language === 'et' ? r.language : '',
  };
}

export function toClient(r: ClientRow, stats: Client['stats']): Client {
  return { ...toClientSnapshot(r), id: r.id, stats };
}

export function toItem(r: ItemRow & { _count?: { lines: number } }): Item {
  return {
    id: r.id, name: r.name, unit: r.unit, priceCents: r.priceCents, note: r.note,
    source: r.source === 'invoice' ? 'invoice' : 'manual', usage: r._count?.lines ?? 0, createdAt: r.createdAt.toISOString(),
    trackStock: r.trackStock, stockQty: r.stockQty, lowStockAt: r.lowStockAt, costCents: r.costCents,
  };
}

export function toEmailStatus(e: EmailRow): EmailStatus {
  return {
    to: e.to,
    status: e.status === 'sent' || e.status === 'failed' ? e.status : 'sending',
    sentAt: iso(e.sentAt),
    openedAt: iso(e.firstOpenedAt),
    lastOpenedAt: iso(e.lastOpenedAt),
    openCount: e.openCount,
    viewedAt: iso(e.firstViewedAt),
    viewCount: e.viewCount,
  };
}

const toActivity = (e: EventRow): Activity => ({
  id: e.id, type: e.type as ActivityType, detail: e.detail, at: e.at.toISOString(), by: e.actor || undefined,
});

type RecurringRow = { id: string; interval: string; nextRun: Date | null; active: boolean };
export const toRecurringSummary = (r: RecurringRow): RecurringSummary => ({
  id: r.id,
  interval: ((INTERVALS as readonly string[]).includes(r.interval) ? r.interval : 'month') as Interval,
  nextRun: r.nextRun ? r.nextRun.toISOString().slice(0, 10) : null,
  active: r.active,
});

type FullInvoiceRow = InvoiceRow & {
  lines: LineRow[];
  events?: EventRow[];
  emails?: EmailRow[];
  creditFor?: { id: string; number: string | null } | null;
  creditNotes?: { id: string; number: string | null; status: InvoiceStatus; totalCents: number }[];
  recurring?: RecurringRow | null;
  quote?: { id: string; number: string | null; fromQuote?: { number: string | null }[] } | null;
  fromQuote?: { id: string; number: string | null; status: InvoiceStatus; prepayment: boolean; totalCents: number }[];
};

export function toInvoice(r: FullInvoiceRow): Invoice {
  return {
    id: r.id,
    kind: kindOf(r.kind),
    acceptedAt: iso(r.acceptedAt),
    declinedAt: iso(r.declinedAt),
    decidedBy: r.decidedBy,
    decisionNote: r.decisionNote,
    fromQuote: r.quote ? { id: r.quote.id, number: r.quote.number } : null,
    quoteInvoices: (r.fromQuote ?? []).map((q) => ({ id: q.id, number: q.number, status: q.status, prepayment: q.prepayment, totalCents: q.totalCents })),
    prepayment: r.prepayment,
    prepaidCents: r.prepaidCents,
    prepaidRefs: r.prepaidCents && !r.prepayment ? (r.quote?.fromQuote ?? []).map((p) => p.number ?? '').filter(Boolean) : [],
    number: r.number,
    status: r.status,
    reference: r.reference,
    language: asLanguage(r.language),
    creditFor: r.creditFor ? { id: r.creditFor.id, number: r.creditFor.number } : null,
    creditNotes: (r.creditNotes ?? []).map((c) => ({ id: c.id, number: c.number, status: c.status, totalCents: c.totalCents })),
    creditedCents: r.creditedCents,
    remindersPaused: r.remindersPaused,
    nextReminder: null,
    recurring: r.recurring ? toRecurringSummary(r.recurring) : null,
    currency: r.currency,
    issued: r.issued.toISOString().slice(0, 10),
    terms: r.terms,
    clientId: r.clientId,
    from: (r.fromSnapshot as unknown as Company | null) ?? null,
    // old snapshots have no kind -> company
    to: r.toSnapshot ? { kind: 'company', ...(r.toSnapshot as unknown as Omit<ClientSnapshot, 'kind'> & { kind?: ClientSnapshot['kind'] }) } : null,
    discountPct: r.discountPct,
    taxPct: r.taxPct,
    pricesIncludeVat: r.pricesIncludeVat,
    paidCents: r.paidCents,
    accent: r.accent as Accent,
    template: (TEMPLATE_KEYS as readonly string[]).includes(r.template) ? (r.template as InvoiceTemplate) : 'classic',
    notes: r.notes,
    lines: [...r.lines]
      .sort((a, b) => a.position - b.position)
      .map((l) => ({ id: l.id, itemId: l.itemId, description: l.description, qty: l.qty, rateCents: l.rateCents, parentId: l.parentId ?? null })),
    sentAt: iso(r.sentAt),
    paidAt: iso(r.paidAt),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    activity: (r.events ?? []).map(toActivity),
    lastEmail: r.emails?.[0] ? toEmailStatus(r.emails[0]) : null,
  };
}

// public link: strip ids + activity
export function toPublicInvoice(r: FullInvoiceRow): Invoice {
  const inv = toInvoice({ ...r, events: [], emails: [], recurring: null, creditNotes: [] });
  return {
    ...inv, clientId: null, recurring: null, creditFor: inv.creditFor ? { id: '', number: inv.creditFor.number } : null,
    fromQuote: inv.fromQuote ? { id: '', number: inv.fromQuote.number } : null,
    quoteInvoices: [],
    lines: inv.lines.map((l) => ({ ...l, itemId: null })),
  };
}

export function toSummary(r: InvoiceRow & { client: { name: string } | null; emails: EmailRow[]; _count?: { fromQuote: number } }): InvoiceSummary {
  const snap = r.toSnapshot as unknown as ClientSnapshot | null;
  const email = r.emails[0];
  const kind = kindOf(r.kind);
  const issued = r.issued.toISOString().slice(0, 10);
  return {
    id: r.id, kind, prepayment: r.prepayment, number: r.number, status: r.status, currency: r.currency, issued,
    quoteState: kind === 'quote'
      ? quoteState({ status: r.status, issued, terms: r.terms, acceptedAt: iso(r.acceptedAt), declinedAt: iso(r.declinedAt), invoiced: (r._count?.fromQuote ?? 0) > 0 }, localToday())
      : null,
    clientName: snap?.name ?? r.client?.name ?? null, totalCents: r.totalCents, dueCents: r.dueCents,
    // for quotes this is the valid-until date
    dueDate: kind === 'credit' || r.status === 'draft' ? '' : dueDate(issued, r.terms),
    updatedAt: r.updatedAt.toISOString(),
    emailedAt: iso(email?.sentAt), openedAt: iso(email?.firstOpenedAt), viewedAt: iso(email?.firstViewedAt),
  };
}
