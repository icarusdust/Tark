import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { QUOTE_STATE_LABEL, formatDate, formatMoney, nameKey, todayISO, type InvoiceSummary } from '@smartbills/shared';
import { SearchBox, ease } from '../ui';
import { Eye } from './Activity';

export type StatusFilter = 'all' | 'draft' | 'unpaid' | 'overdue' | 'paid' | 'credit' | 'quote';
type Period = 'any' | 'this-month' | 'last-month' | 'this-quarter' | 'this-year' | 'last-year';
type Sort = 'activity' | 'issued' | 'due' | 'amount';

export interface ListFilters {
  q: string;
  status: StatusFilter;
  period: Period;
  client: string;
  sort: Sort;
}
export const defaultFilters = (status: StatusFilter = 'all'): ListFilters => ({ q: '', status, period: 'any', client: '', sort: 'activity' });

const STATUSES: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'draft', label: 'Drafts' },
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'paid', label: 'Paid' },
  { value: 'credit', label: 'Credit notes' },
  { value: 'quote', label: 'Quotes' },
];
const PERIODS: { value: Period; label: string }[] = [
  { value: 'any', label: 'Any date' },
  { value: 'this-month', label: 'This month' },
  { value: 'last-month', label: 'Last month' },
  { value: 'this-quarter', label: 'This quarter' },
  { value: 'this-year', label: 'This year' },
  { value: 'last-year', label: 'Last year' },
];
const SORTS: { value: Sort; label: string }[] = [
  { value: 'activity', label: 'Recently changed' },
  { value: 'issued', label: 'Issue date' },
  { value: 'due', label: 'Due date' },
  { value: 'amount', label: 'Amount' },
];

function range(p: Period, today = todayISO()): [string, string] | null {
  const [y, m] = today.split('-').map(Number);
  const iso = (yy: number, mm: number, dd: number) => new Date(Date.UTC(yy, mm - 1, dd)).toISOString().slice(0, 10);
  const q = Math.floor((m - 1) / 3);
  switch (p) {
    case 'this-month': return [iso(y, m, 1), iso(y, m + 1, 0)];
    case 'last-month': return [iso(y, m - 1, 1), iso(y, m, 0)];
    case 'this-quarter': return [iso(y, q * 3 + 1, 1), iso(y, q * 3 + 4, 0)];
    case 'this-year': return [iso(y, 1, 1), iso(y, 12, 31)];
    case 'last-year': return [iso(y - 1, 1, 1), iso(y - 1, 12, 31)];
    default: return null;
  }
}

const isUnpaid = (s: InvoiceSummary) => s.kind === 'invoice' && s.status === 'sent' && s.dueCents > 0;
const isOverdue = (s: InvoiceSummary, today: string) => isUnpaid(s) && !!s.dueDate && s.dueDate < today;

function matchesStatus(s: InvoiceSummary, f: StatusFilter, today: string) {
  switch (f) {
    case 'draft': return s.status === 'draft';
    case 'unpaid': return isUnpaid(s);
    case 'overdue': return isOverdue(s, today);
    case 'paid': return s.kind === 'invoice' && s.status === 'paid';
    case 'credit': return s.kind === 'credit';
    case 'quote': return s.kind === 'quote';
    default: return true;
  }
}

export function InvoiceList({ invoices, currentId, filters, onFilters, onOpen }: {
  invoices: InvoiceSummary[];
  currentId: string;
  filters: ListFilters;
  onFilters: (f: ListFilters) => void;
  onOpen: (id: string) => void;
}) {
  const today = todayISO();
  const [more, setMore] = useState(filters.period !== 'any' || !!filters.client || filters.sort !== 'activity');
  const set = <K extends keyof ListFilters>(k: K, v: ListFilters[K]) => onFilters({ ...filters, [k]: v });

  const clients = useMemo(
    () => [...new Set(invoices.map((s) => s.clientName).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b)),
    [invoices],
  );

  // all filters except status, so each status chip can show a count
  const base = useMemo(() => {
    const r = range(filters.period, today);
    const q = nameKey(filters.q);
    return invoices.filter((s) =>
      (!r || (s.issued >= r[0] && s.issued <= r[1]))
      && (!filters.client || s.clientName === filters.client)
      && (!q || nameKey(`${s.number ?? 'draft'} ${s.clientName ?? ''}`).includes(q)));
  }, [invoices, filters.period, filters.client, filters.q, today]);

  const counts = useMemo(
    () => Object.fromEntries(STATUSES.map((st) => [st.value, base.filter((s) => matchesStatus(s, st.value, today)).length])) as Record<StatusFilter, number>,
    [base, today],
  );

  const shown = useMemo(() => {
    const list = base.filter((s) => matchesStatus(s, filters.status, today));
    const by: Record<Sort, (a: InvoiceSummary, b: InvoiceSummary) => number> = {
      activity: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
      issued: (a, b) => b.issued.localeCompare(a.issued) || (b.number ?? '').localeCompare(a.number ?? ''),
      due: (a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'),
      amount: (a, b) => b.totalCents - a.totalCents,
    };
    return [...list].sort(by[filters.sort]);
  }, [base, filters.status, filters.sort, today]);

  // totals per currency
  const totals = useMemo(() => {
    const m = new Map<string, { total: number; unpaid: number }>();
    for (const s of shown) {
      const t = m.get(s.currency) ?? { total: 0, unpaid: 0 };
      if (s.status !== 'draft') t.total += s.totalCents;
      if (isUnpaid(s)) t.unpaid += s.dueCents;
      m.set(s.currency, t);
    }
    return [...m.entries()];
  }, [shown]);

  const active = filters.q || filters.status !== 'all' || filters.period !== 'any' || filters.client;

  return (
    <div className="ilist-wrap">
      <div className="ifilters">
        <SearchBox value={filters.q} onChange={(q) => set('q', q)} label="Number or client" />
        <div className="ichips" role="group" aria-label="Status">
          {STATUSES.map((st) => (
            <motion.button
              key={st.value} type="button" className={`day-chip ${filters.status === st.value ? 'on' : ''} ${st.value === 'overdue' && counts.overdue ? 'warnchip' : ''}`}
              aria-pressed={filters.status === st.value} onClick={() => set('status', st.value)} whileTap={{ scale: 0.95 }}
            >
              {st.label} <span className="count">{counts[st.value]}</span>
            </motion.button>
          ))}
        </div>
        <button type="button" className="link more-filters" aria-expanded={more} onClick={() => setMore(!more)}>
          {more ? 'Fewer filters' : 'More filters'}
        </button>
        <AnimatePresence initial={false}>
          {more && (
            <motion.div
              key="more" className="imore" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.25, ease }}
            >
              <label className="f">Issued
                <select className="in" value={filters.period} onChange={(e) => set('period', e.target.value as Period)}>
                  {PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </select>
              </label>
              <label className="f">Client
                <select className="in" value={filters.client} onChange={(e) => set('client', e.target.value)}>
                  <option value="">All clients</option>
                  {clients.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="f">Sort by
                <select className="in" value={filters.sort} onChange={(e) => set('sort', e.target.value as Sort)}>
                  {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </label>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="isummary">
          <span>
            {shown.length} {shown.length === 1 ? 'document' : 'documents'}
            {totals.map(([cur, t]) => (
              <span key={cur}> · {formatMoney(t.total, cur)} billed{t.unpaid ? <>, <b>{formatMoney(t.unpaid, cur)}</b> unpaid</> : ''}</span>
            ))}
          </span>
          {active && <button type="button" className="link" onClick={() => onFilters(defaultFilters())}>Clear filters</button>}
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="empty"><b>Nothing matches</b>Try another status or period, or clear the filters.</div>
      ) : (
        <div className="icards">
          <AnimatePresence initial={false}>
            {shown.map((s) => {
              const overdue = isOverdue(s, today);
              const days = overdue ? Math.round((Date.parse(today) - Date.parse(s.dueDate)) / 864e5) : 0;
              return (
                <motion.button
                  key={s.id} type="button" layout="position"
                  className={`inv-card ${s.id === currentId ? 'current' : ''}`}
                  onClick={() => onOpen(s.id)}
                  initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
                  whileHover={{ x: 3 }}
                >
                  <span className="n">
                    {s.kind === 'credit' ? 'Credit note ' : s.kind === 'quote' ? 'Quote ' : s.prepayment ? 'Prepayment ' : ''}{s.number ?? 'Draft'} · {formatDate(s.issued)}
                  </span>
                  {s.quoteState ? (
                    <span className={`pill q-${s.quoteState}`}>{QUOTE_STATE_LABEL[s.quoteState].toLowerCase()}</span>
                  ) : (
                    <span className={`pill ${overdue ? 'overdue' : s.status}`}>
                      {overdue ? `${days} day${days > 1 ? 's' : ''} late` : s.kind === 'credit' ? ({ draft: 'draft', sent: 'issued', paid: 'refunded' } as const)[s.status] : s.status}
                    </span>
                  )}
                  <span className="c">{s.clientName ?? 'No client yet'}</span>
                  <span className="t">{formatMoney(s.totalCents, s.currency)}</span>
                  {s.emailedAt && s.status === 'sent' && (
                    <span className={`trk ${s.openedAt ? 'good' : ''}`}>
                      {s.viewedAt ? <><Eye /> Viewed online</> : s.openedAt ? <><Eye /> Opened</> : 'Emailed, not opened yet'}
                    </span>
                  )}
                </motion.button>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
