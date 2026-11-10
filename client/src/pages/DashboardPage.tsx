import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useQueryClient } from '@tanstack/react-query';
import {
  INTERVAL_LABEL, formatDate, formatMoney, todayISO, type AuditEntry, type Dashboard, type DashboardInvoice, type ExportFormat,
  type RecurringProfile,
} from '@smartbills/shared';
import { Icon, PageMotion, PageState, Segmented, SidePanel, Switch, ease, riseItem, staggerList } from '../components/ui';
import { useToast } from '../components/Toast';
import { RepeatPanel } from '../components/invoice/RepeatPanel';
import { api } from '../lib/api';
import { saveBlob } from '../lib/download';
import { timeAgo } from '../lib/format';
import {
  keys, useAppPath, useCan, useCid, useCompany, useDashboard, useDeleteRecurring, useRecentActivity, useRecurring, useToggleRecurring,
  useUpdateRecurring,
} from '../lib/queries';

export function DashboardPage() {
  const { data, error } = useDashboard();
  const company = useCompany().data;
  const [exportOpen, setExportOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  return (
    <PageMotion>
      <div className="page-head">
        <div>
          <h2>Overview</h2>
          <p>{company?.name ?? 'Your company'} at a glance. Amounts are in {data?.currency ?? company?.currency ?? 'EUR'}.</p>
        </div>
        <div className="tools">
          <button type="button" className="btn" onClick={() => setExportOpen(true)}><Icon.export />Export for accountant</button>
        </div>
      </div>

      {!data ? (
        <PageState error={error} />
      ) : (
        <motion.div className="dash" variants={staggerList} initial="hidden" animate="show">
          <Kpis d={data} />
          <motion.section className="sec dash-chart" variants={riseItem}>
            <MonthChart d={data} />
          </motion.section>
          <div className="dash-cols">
            <div className="dash-col">
              <Chase d={data} />
              <RecurringCard />
            </div>
            <div className="dash-col">
              <TopClients d={data} />
              <ActivityCard onAll={() => setHistoryOpen(true)} />
            </div>
          </div>
          {data.otherCurrencies > 0 && (
            <p className="hint">{data.otherCurrencies} invoice{data.otherCurrencies > 1 ? 's' : ''} in other currencies {data.otherCurrencies > 1 ? 'are' : 'is'} not included in these totals.</p>
          )}
        </motion.div>
      )}

      <ExportPanel open={exportOpen} onClose={() => setExportOpen(false)} />
      <HistoryPanel open={historyOpen} onClose={() => setHistoryOpen(false)} />
    </PageMotion>
  );
}

// headline numbers
function Kpis({ d }: { d: Dashboard }) {
  const m = (c: number) => formatMoney(c, d.currency);
  const change = d.billedLastMonth ? Math.round(((d.billedThisMonth - d.billedLastMonth) / Math.abs(d.billedLastMonth)) * 100) : null;
  const navigate = useNavigate();
  const path = useAppPath();
  const tiles: { label: string; value: string; sub: ReactNode; tone?: string; list?: 'unpaid' | 'overdue' | 'paid' }[] = [
    { label: 'Outstanding', value: m(d.outstanding.cents), list: 'unpaid', sub: `${d.outstanding.count} unpaid invoice${d.outstanding.count === 1 ? '' : 's'}` },
    {
      label: 'Overdue', value: m(d.overdue.cents), tone: d.overdue.count ? 'bad' : 'good', list: 'overdue',
      sub: d.overdue.count ? `${d.overdue.count} past the due date` : 'Nothing overdue',
    },
    {
      label: 'Billed this month', value: m(d.billedThisMonth),
      sub: change === null ? 'Nothing billed last month' : <><span className={change >= 0 ? 'up' : 'down'}>{change >= 0 ? '▲' : '▼'} {Math.abs(change)}%</span> vs last month</>,
    },
    { label: 'Paid this month', value: m(d.paidThisMonth), list: 'paid', sub: d.drafts ? `${d.drafts} draft${d.drafts > 1 ? 's' : ''} not sent yet` : 'No drafts waiting' },
  ];
  return (
    <motion.div className="kpis" variants={riseItem}>
      {tiles.map((t, i) => (
        <motion.button
          key={t.label} type="button" className={`kpi ${t.tone ?? ''} ${t.list ? 'link-kpi' : ''}`} disabled={!t.list}
          onClick={() => t.list && navigate(path('invoices'), { state: { list: t.list } })}
          title={t.list ? 'Show these invoices' : undefined}
          initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * i, duration: 0.4, ease }}
        >
          <span className="kpi-label">{t.label}</span>
          <b className="kpi-value">{t.value}</b>
          <span className="kpi-sub">{t.sub}</span>
        </motion.button>
      ))}
    </motion.div>
  );
}

// billed vs paid, 12 months
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });
const monthName = (ym: string, long = false) =>
  long
    ? new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(ym + '-15T12:00:00Z'))
    : MONTH.format(new Date(ym + '-15T12:00:00Z'));

// axis ticks: €1.2k
function compact(cents: number, currency: string) {
  try {
    return new Intl.NumberFormat('en-IE', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(cents / 100);
  } catch {
    return String(Math.round(cents / 100));
  }
}

function niceMax(v: number) {
  if (v <= 0) return 100_00;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((x) => x >= v)!;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, w };
}

function MonthChart({ d }: { d: Dashboard }) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const [hover, setHover] = useState<number | null>(null);
  const { ref, w } = useWidth<HTMLDivElement>();
  const H = 220;
  const pad = { l: 52, r: 8, t: 12, b: 26 };
  const max = niceMax(Math.max(...d.months.flatMap((m) => [m.billedCents, m.paidCents])));
  const iw = Math.max(200, w) - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const band = iw / d.months.length;
  const bar = Math.min(24, Math.max(4, (band - 10) / 2 - 1));
  const y = (v: number) => pad.t + ih - (Math.max(0, v) / max) * ih;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => k * max);
  const m = (c: number) => formatMoney(c, d.currency);
  const narrow = w < 520;

  // rounded top, square base
  const col = (x: number, v: number) => {
    const top = y(v);
    const base = pad.t + ih;
    const h = base - top;
    if (h <= 0.5) return '';
    const r = Math.min(4, h, bar / 2);
    return `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + bar - r}Q${x + bar},${top} ${x + bar},${top + r}V${base}Z`;
  };

  const h = hover === null ? null : d.months[hover];

  return (
    <>
      <div className="chart-head">
        <h3>Billed and paid, last 12 months</h3>
        <div className="legend" aria-hidden={view === 'table'}>
          <span><i className="sw s1" />Billed</span>
          <span><i className="sw s2" />Paid</span>
        </div>
        <Segmented<'chart' | 'table'>
          label="Show as" layoutId="chart-view" value={view} onChange={setView}
          options={[{ value: 'chart', label: 'Chart' }, { value: 'table', label: 'Table' }]}
        />
      </div>
      <div ref={ref}>
      <AnimatePresence mode="wait" initial={false}>
        {view === 'chart' ? (
          <motion.div key="chart" className="chart" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseLeave={() => setHover(null)}>
            <svg width="100%" height={H} viewBox={`0 0 ${Math.max(200, w)} ${H}`} role="img" aria-label="Billed and paid per month for the last 12 months. Switch to Table for the numbers.">
              {ticks.map((t) => (
                <g key={t}>
                  <line className="grid" x1={pad.l} x2={pad.l + iw} y1={y(t)} y2={y(t)} />
                  <text className="tick" x={pad.l - 8} y={y(t)} dy="0.32em" textAnchor="end">{compact(t, d.currency)}</text>
                </g>
              ))}
              {d.months.map((mo, i) => {
                const x0 = pad.l + i * band + (band - (bar * 2 + 2)) / 2;
                return (
                  <g key={mo.month} className={hover !== null && hover !== i ? 'dim' : ''}>
                    {hover === i && <rect className="band" x={pad.l + i * band} y={pad.t} width={band} height={ih} rx={6} />}
                    <motion.path
                      className="bar s1" d={col(x0, mo.billedCents)}
                      initial={{ opacity: 0, scaleY: 0 }} animate={{ opacity: 1, scaleY: 1 }}
                      style={{ originY: 1 }} transition={{ delay: 0.03 * i, duration: 0.5, ease }}
                    />
                    <motion.path
                      className="bar s2" d={col(x0 + bar + 2, mo.paidCents)}
                      initial={{ opacity: 0, scaleY: 0 }} animate={{ opacity: 1, scaleY: 1 }}
                      style={{ originY: 1 }} transition={{ delay: 0.03 * i + 0.08, duration: 0.5, ease }}
                    />
                    {(!narrow || i % 2 === 1) && (
                      <text className="tick" x={pad.l + i * band + band / 2} y={H - 8} textAnchor="middle">{monthName(mo.month)}</text>
                    )}
                    <rect
                      x={pad.l + i * band} y={0} width={band} height={H} fill="transparent"
                      onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                      tabIndex={0} aria-label={`${monthName(mo.month, true)}: billed ${m(mo.billedCents)}, paid ${m(mo.paidCents)}`}
                    />
                  </g>
                );
              })}
              <line className="axis" x1={pad.l} x2={pad.l + iw} y1={pad.t + ih} y2={pad.t + ih} />
            </svg>
            <AnimatePresence>
              {h && hover !== null && (
                <motion.div
                  key="tip" className="chart-tip"
                  style={{ left: Math.min(Math.max(pad.l + hover * band + band / 2, 90), Math.max(200, w) - 90) }}
                  initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}
                >
                  <b>{monthName(h.month, true)}</b>
                  <span><i className="sw s1" />Billed <em>{m(h.billedCents)}</em></span>
                  <span><i className="sw s2" />Paid <em>{m(h.paidCents)}</em></span>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        ) : (
          <motion.div key="table" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="chart-table-wrap">
            <table className="chart-table">
              <thead><tr><th>Month</th><th>Billed</th><th>Paid</th></tr></thead>
              <tbody>
                {[...d.months].reverse().map((mo) => (
                  <tr key={mo.month}><td>{monthName(mo.month, true)}</td><td>{m(mo.billedCents)}</td><td>{m(mo.paidCents)}</td></tr>
                ))}
              </tbody>
            </table>
          </motion.div>
        )}
      </AnimatePresence>
      </div>
      <p className="hint" style={{ marginTop: 6 }}>Billed by issue date, after credit notes. Paid by the date an invoice was marked paid.</p>
    </>
  );
}

// to chase
function Chase({ d }: { d: Dashboard }) {
  const [tab, setTab] = useState<'overdue' | 'soon'>(d.overdueList.length || !d.dueSoon.length ? 'overdue' : 'soon');
  const list = tab === 'overdue' ? d.overdueList : d.dueSoon;
  return (
    <motion.section className="sec" variants={riseItem}>
      <div className="sec-head">
        <h3>To chase</h3>
        <Segmented<'overdue' | 'soon'>
          label="Which invoices" layoutId="chase-tab" value={tab} onChange={setTab}
          options={[{ value: 'overdue', label: <>Overdue <span className="count">{d.overdue.count}</span></> }, { value: 'soon', label: 'Due this week' }]}
        />
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={tab} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.2 }}>
          {list.length ? (
            <div className="dlist">{list.map((i) => <ChaseRow key={i.id} i={i} currency={d.currency} />)}</div>
          ) : (
            <p className="empty-line">{tab === 'overdue' ? 'Nothing overdue. Nice.' : 'Nothing due in the next 7 days.'}</p>
          )}
        </motion.div>
      </AnimatePresence>
    </motion.section>
  );
}

function ChaseRow({ i, currency }: { i: DashboardInvoice; currency: string }) {
  const navigate = useNavigate();
  const path = useAppPath();
  const late = i.daysOverdue > 0;
  return (
    <motion.button type="button" className="drow" onClick={() => navigate(path(`invoices/${i.id}`))} whileHover={{ x: 3 }}>
      <span className="who">
        <b>{i.clientName ?? 'No client'}</b>
        <small>{i.number} · {i.openedAt ? 'email opened' : 'not opened'}</small>
      </span>
      <span className={`when ${late ? 'late' : ''}`}>
        {late ? `${i.daysOverdue} day${i.daysOverdue > 1 ? 's' : ''} late` : i.daysOverdue === 0 ? 'Due today' : `Due ${formatDate(i.dueDate)}`}
      </span>
      <span className="amt">{formatMoney(i.dueCents, currency)}</span>
    </motion.button>
  );
}

// top clients
function TopClients({ d }: { d: Dashboard }) {
  const max = Math.max(1, ...d.topClients.map((c) => c.billedCents));
  return (
    <motion.section className="sec" variants={riseItem}>
      <h3>Top clients this year</h3>
      {d.topClients.length ? (
        <div className="tclients">
          {d.topClients.map((c, i) => (
            <div key={c.name} className="tc">
              <span className="nm">{c.name}</span>
              <span className="v">{formatMoney(c.billedCents, d.currency)}</span>
              <div className="tc-bar" aria-hidden="true">
                <motion.i initial={{ scaleX: 0 }} animate={{ scaleX: c.billedCents / max }} transition={{ delay: 0.1 + i * 0.06, duration: 0.7, ease }} />
              </div>
              {c.unpaidCents > 0 && <small>{formatMoney(c.unpaidCents, d.currency)} unpaid</small>}
            </div>
          ))}
        </div>
      ) : (
        <p className="empty-line">No invoices issued this year yet.</p>
      )}
    </motion.section>
  );
}

// repeating
function RecurringCard() {
  const { data } = useRecurring();
  const canWrite = useCan('invoices.write');
  const toggle = useToggleRecurring();
  const del = useDeleteRecurring();
  const update = useUpdateRecurring();
  const toast = useToast();
  const [editing, setEditing] = useState<RecurringProfile | null>(null);

  return (
    <motion.section className="sec" variants={riseItem}>
      <h3>Repeating invoices</h3>
      {!data?.length ? (
        <p className="empty-line">None yet. Open an invoice and choose <b>Repeat</b> to bill a client on a schedule.</p>
      ) : (
        <div className="rlist">
          <AnimatePresence initial={false}>
            {data.map((r) => (
              <motion.div key={r.id} className={`rrow ${r.active ? '' : 'off'}`} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                <div className="rrow-in">
                  <span className="who">
                    <b>{r.clientName ?? 'Deleted client'}</b>
                    <small>
                      {INTERVAL_LABEL[r.interval]} · {formatMoney(r.totalCents, r.currency)} · {r.autoSend ? 'sent automatically' : 'draft to review'}
                      {r.endAfter ? ` · ${r.runs}/${r.endAfter}` : ''}
                    </small>
                    {r.lastError && <small className="err">{r.lastError}</small>}
                  </span>
                  <span className="when">{r.active && r.nextRun ? <>Next<br /><b>{formatDate(r.nextRun)}</b></> : r.nextRun ? 'Paused' : 'Finished'}</span>
                  {canWrite && (
                    <span className="acts">
                      <Switch
                        checked={r.active} label={r.active ? 'Pause' : 'Resume'} disabled={toggle.isPending}
                        onChange={(active) => toggle.mutate({ id: r.id, active }, { onSuccess: () => toast(active ? 'Schedule resumed' : 'Schedule paused'), onError: (e) => toast(e.message) })}
                      />
                      <button type="button" className="btn small" onClick={() => setEditing(r)}>Edit</button>
                    </span>
                  )}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
      <RepeatPanel
        open={!!editing}
        onClose={() => setEditing(null)}
        profile={editing}
        clientName={editing?.clientName ?? null}
        clientEmail={editing?.clientEmail ?? null}
        busy={update.isPending}
        error={update.error?.message}
        onSave={(input) => editing && update.mutate({ id: editing.id, input }, { onSuccess: () => { setEditing(null); toast('Schedule saved'); } })}
        onDelete={() => editing && del.mutate(editing.id, { onSuccess: () => { setEditing(null); toast('Schedule deleted. Invoices already made stay.'); }, onError: (e) => toast(e.message) })}
      />
    </motion.section>
  );
}

// activity

export function AuditLine({ e, onOpen }: { e: AuditEntry; onOpen?: (e: AuditEntry) => void }) {
  const clickable = !!onOpen && e.entity === 'invoice' && !!e.entityId && !/deleted/.test(e.action);
  const body = (
    <>
      <span className={`ai ${e.entity}`} aria-hidden="true" />
      <span className="at">
        <span><b>{e.actor}</b> {e.action}{e.label ? <> <b>{e.label}</b></> : null}{e.detail ? <span className="muted"> · {e.detail}</span> : null}</span>
        <time dateTime={e.at} title={new Date(e.at).toLocaleString()}>{timeAgo(e.at)}</time>
      </span>
    </>
  );
  return clickable ? (
    <button type="button" className="aline link-row" onClick={() => onOpen!(e)}>{body}</button>
  ) : (
    <div className="aline">{body}</div>
  );
}

function ActivityCard({ onAll }: { onAll: () => void }) {
  const { data } = useRecentActivity(8);
  const navigate = useNavigate();
  const path = useAppPath();
  return (
    <motion.section className="sec" variants={riseItem}>
      <div className="sec-head">
        <h3>Recent activity</h3>
        <button type="button" className="link" onClick={onAll}>See all</button>
      </div>
      {!data?.entries.length ? (
        <p className="empty-line">Nothing yet. Changes by you and your team show up here.</p>
      ) : (
        <div className="alist">
          {data.entries.map((e) => <AuditLine key={e.id} e={e} onOpen={(x) => navigate(path(`invoices/${x.entityId}`))} />)}
        </div>
      )}
    </motion.section>
  );
}

function HistoryPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const cid = useCid();
  const navigate = useNavigate();
  const path = useAppPath();
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async (before: string | null) => {
    setBusy(true);
    setError('');
    try {
      const page = await api.overview.activity(cid, { before, limit: 40 });
      setEntries((prev) => (before ? [...prev, ...page.entries] : page.entries));
      setNext(page.next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (open) void load(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, cid]);

  const groups: { day: string; items: AuditEntry[] }[] = [];
  for (const e of entries) {
    const day = e.at.slice(0, 10);
    const g = groups[groups.length - 1];
    if (g?.day === day) g.items.push(e);
    else groups.push({ day, items: [e] });
  }
  const dayLabel = (d: string) => (d === todayISO() ? 'Today' : formatDate(d));

  return (
    <SidePanel open={open} onClose={onClose} title="Activity history" sub="Everything people in this company did, and what SmartBills did on its own (reminders, repeating invoices).">
      {groups.map((g) => (
        <motion.div key={g.day} className="agroup" variants={riseItem}>
          <div className="aday">{dayLabel(g.day)}</div>
          {g.items.map((e) => <AuditLine key={e.id} e={e} onOpen={(x) => { onClose(); navigate(path(`invoices/${x.entityId}`)); }} />)}
        </motion.div>
      ))}
      {!busy && !entries.length && !error && <div className="empty"><b>No activity yet</b>Changes show up here as you and your team work.</div>}
      {error && <p className="form-error">{error}</p>}
      {next && (
        <button type="button" className="btn full-w" onClick={() => void load(next)} disabled={busy}>{busy ? 'Loading…' : 'Load older'}</button>
      )}
      {busy && !entries.length && <p className="hint">Loading…</p>}
    </SidePanel>
  );
}

// accountant export
type Preset = 'last-month' | 'this-month' | 'last-quarter' | 'this-quarter' | 'this-year' | 'last-year' | 'custom';
const PRESETS: { value: Preset; label: string }[] = [
  { value: 'last-month', label: 'Last month' },
  { value: 'this-month', label: 'This month' },
  { value: 'last-quarter', label: 'Last quarter' },
  { value: 'this-quarter', label: 'This quarter' },
  { value: 'this-year', label: 'This year' },
  { value: 'last-year', label: 'Last year' },
  { value: 'custom', label: 'Custom dates' },
];

function rangeFor(p: Preset, today = todayISO()): { from: string; to: string } {
  const [y, m] = today.split('-').map(Number);
  const iso = (yy: number, mm: number, dd: number) => new Date(Date.UTC(yy, mm - 1, dd)).toISOString().slice(0, 10);
  const q = Math.floor((m - 1) / 3);
  switch (p) {
    case 'this-month': return { from: iso(y, m, 1), to: iso(y, m + 1, 0) };
    case 'last-month': return { from: iso(y, m - 1, 1), to: iso(y, m, 0) };
    case 'this-quarter': return { from: iso(y, q * 3 + 1, 1), to: iso(y, q * 3 + 4, 0) };
    case 'last-quarter': return { from: iso(y, q * 3 - 2, 1), to: iso(y, q * 3 + 1, 0) };
    case 'this-year': return { from: iso(y, 1, 1), to: iso(y, 12, 31) };
    case 'last-year': return { from: iso(y - 1, 1, 1), to: iso(y - 1, 12, 31) };
    default: return { from: iso(y, m, 1), to: today };
  }
}

function ExportPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const cid = useCid();
  const toast = useToast();
  const qc = useQueryClient();
  const [preset, setPreset] = useState<Preset>('last-month');
  const [range, setRange] = useState(() => rangeFor('last-month'));
  const [format, setFormat] = useState<ExportFormat>('excel-eu');
  const [pdfs, setPdfs] = useState(true);
  const [xml, setXml] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const choose = (p: Preset) => {
    setPreset(p);
    if (p !== 'custom') setRange(rangeFor(p));
  };

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      const { blob, name } = await api.overview.exportZip(cid, { ...range, format, pdfs, xml });
      saveBlob(blob, name ?? `invoices ${range.from} to ${range.to}.zip`);
      toast('Export downloaded');
      qc.invalidateQueries({ queryKey: keys.activity(cid) });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SidePanel
      open={open} onClose={onClose} title="Export for accountant"
      sub="A zip with every issued invoice and credit note in the period: a summary table, all lines, and the PDFs."
      footer={
        <>
          <span className="sp" />
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn primary" onClick={() => void run()} disabled={busy}>
            {busy ? <><span className="spin" aria-hidden="true" />{pdfs ? 'Making PDFs…' : 'Preparing…'}</> : <><Icon.download />Download zip</>}
          </button>
        </>
      }
    >
      <motion.div className="f" variants={riseItem}>
        Period
        <div className="preset-grid">
          {PRESETS.map((p) => (
            <motion.button key={p.value} type="button" className={`day-chip ${preset === p.value ? 'on' : ''}`} aria-pressed={preset === p.value} onClick={() => choose(p.value)} whileTap={{ scale: 0.95 }}>
              {p.label}
            </motion.button>
          ))}
        </div>
      </motion.div>
      <motion.div className="grid2" variants={riseItem}>
        <label className="f">From
          <input className="in" type="date" value={range.from} onChange={(e) => { setPreset('custom'); setRange({ ...range, from: e.target.value }); }} />
        </label>
        <label className="f">To
          <input className="in" type="date" value={range.to} onChange={(e) => { setPreset('custom'); setRange({ ...range, to: e.target.value }); }} />
        </label>
      </motion.div>
      <motion.div className="f" variants={riseItem}>
        Spreadsheet format
        <label className="check"><input type="radio" name="fmt" checked={format === 'excel-eu'} onChange={() => setFormat('excel-eu')} />Excel, Estonian settings (semicolons, 1234,50, 31.10.2026)</label>
        <label className="check"><input type="radio" name="fmt" checked={format === 'csv'} onChange={() => setFormat('csv')} />Standard CSV (commas, 1234.50, 2026-10-31)</label>
      </motion.div>
      <motion.label className="check" variants={riseItem}>
        <input type="checkbox" checked={pdfs} onChange={(e) => setPdfs(e.target.checked)} />
        Include a PDF of each document (takes about a second each)
      </motion.label>
      <motion.label className="check" variants={riseItem}>
        <input type="checkbox" checked={xml} onChange={(e) => setXml(e.target.checked)} />
        Include e-invoices (EN 16931 XML) for accounting software
      </motion.label>
      <motion.div className="sec soft" variants={riseItem}>
        <h3>In the zip</h3>
        <ul className="zip-list">
          <li><b>invoices.csv</b>: one row per invoice and credit note, with net, VAT, total, balance and reference</li>
          <li><b>lines.csv</b>: every line of every document</li>
          {pdfs && <li><b>pdf/</b>: the documents as your client received them</li>}
          {xml && <li><b>e-invoices/</b>: the same documents as e-invoices, ready to import</li>}
        </ul>
        <p className="hint">Drafts are left out. Dates use the issue date.</p>
      </motion.div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </SidePanel>
  );
}
