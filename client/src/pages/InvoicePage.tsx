import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useQueryClient } from '@tanstack/react-query';
import {
  CURRENCIES, INTERVAL_LABEL, calcTotals, LANGUAGES, LANGUAGE_LABEL, TEMPLATES, TERMS, asLanguage, companyBanks, lineTotalCents, formatDate,
  draftStockNotes, formatInvoiceNumber, formatMoney, nameKey, type Invoice, type InvoiceDraftInput, type InvoiceLine, type InvoiceStatus, type Item,
} from '@smartbills/shared';
import {
  Avatar, ConfirmButton, Icon, MoneyInput, NumberInput, PageMotion, PageState, SearchBox, Segmented, SidePanel, Swatches, Switch,
  ease, riseItem, staggerList,
} from '../components/ui';
import { useToast } from '../components/Toast';
import { InvoicePaper } from '../components/invoice/InvoicePaper';
import { LineRow } from '../components/invoice/LineRow';
import { BillTo } from '../components/invoice/BillTo';
import { ActivityFeed, TrackingSummary } from '../components/invoice/Activity';
import { SendPanel } from '../components/invoice/SendPanel';
import { TemplatePicker } from '../components/invoice/TemplatePicker';
import { RepeatPanel } from '../components/invoice/RepeatPanel';
import { QuoteBar } from '../components/invoice/QuoteBar';
import { InvoiceList, defaultFilters, type ListFilters, type StatusFilter } from '../components/invoice/InvoiceList';
import { saveBlob } from '../lib/download';
import {
  keys, useAppPath, useCan, useCid, useClients, useCompany, useCreateInvoice, useCreateQuote, useCreditNote, useDeleteInvoice, useDuplicateInvoice, useEnsureItem,
  useInvoice, useInvoices, useItems, useRecurringTemplate, useRemindersPaused, useRepeatInvoice, useSetStatus, useUpdateInvoice,
} from '../lib/queries';
import { api } from '../lib/api';

// randomUUID needs a secure context (https/localhost)
const uid = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `l${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

const toInput = (i: Invoice): InvoiceDraftInput => ({
  currency: i.currency, issued: i.issued, terms: i.terms, clientId: i.clientId, discountPct: i.discountPct,
  taxPct: i.taxPct, paidCents: i.paidCents, accent: i.accent, template: i.template, notes: i.notes, lines: i.lines, language: i.language,
  pricesIncludeVat: i.pricesIncludeVat,
});

// keep filters while moving between invoices
const savedFilters = new Map<string, ListFilters>();

const todayStr = () => new Date().toISOString().slice(0, 10);

const reveal = {
  initial: { height: 0, opacity: 0 },
  animate: { height: 'auto', opacity: 1 },
  exit: { height: 0, opacity: 0 },
  transition: { duration: 0.32, ease },
  style: { overflow: 'hidden' },
};

// open the latest invoice, or start the first one
export function InvoicesIndex() {
  const { data, error } = useInvoices();
  const create = useCreateInvoice();
  const navigate = useNavigate();
  const path = useAppPath();
  const canWrite = useCan('invoices.write');
  const started = useRef(false);
  const { state } = useLocation();
  useEffect(() => {
    if (!data) return;
    if (data.length) navigate(path(`invoices/${data[0].id}`), { replace: true, state });
    else if (canWrite && !started.current) {
      started.current = true;
      create.mutate(null, { onSuccess: (i) => navigate(path(`invoices/${i.id}`), { replace: true }) });
    }
  }, [data, create, navigate, path, canWrite, state]);
  return (
    <PageMotion>
      {data && !data.length && !canWrite ? (
        <div className="empty"><b>No invoices yet</b>You have view-only access. Invoices appear here once someone creates one.</div>
      ) : (
        <PageState error={error} label="Opening your latest invoice…" />
      )}
    </PageMotion>
  );
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export function InvoicePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const path = useAppPath();
  const cid = useCid();
  const toast = useToast();

  const invQ = useInvoice(id);
  const companyQ = useCompany();
  const clients = useClients().data ?? [];
  const items = useItems().data ?? [];
  const invoices = useInvoices().data ?? [];

  const update = useUpdateInvoice();
  const setStatusM = useSetStatus();
  const create = useCreateInvoice();
  const createQuote = useCreateQuote();
  const dup = useDuplicateInvoice();
  const del = useDeleteInvoice();
  const ensure = useEnsureItem();
  const canWrite = useCan('invoices.write');
  const canEditCompany = useCan('company.edit');
  const creditNote = useCreditNote();
  const pauseReminders = useRemindersPaused();
  const repeat = useRepeatInvoice();
  const useAsTemplate = useRecurringTemplate();
  const [repeatOpen, setRepeatOpen] = useState(false);

  const [inv, setInv] = useState<Invoice | null>(null);
  const [save, setSave] = useState<SaveState>('idle');
  const [view, setView] = useState<'edit' | 'preview'>('edit');
  const location = useLocation();
  // from overview (overdue / unpaid)
  const askedFor = (location.state as { list?: StatusFilter } | null)?.list;
  const [listOpen, setListOpen] = useState(!!askedFor);
  const [filters, setFilters] = useState<ListFilters>(() => savedFilters.get(cid) ?? defaultFilters(askedFor));
  useEffect(() => {
    savedFilters.set(cid, filters);
  }, [cid, filters]);
  useEffect(() => {
    if (!askedFor) return;
    setFilters(defaultFilters(askedFor));
    setListOpen(true);
    navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askedFor]);
  const [pickOpen, setPickOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [pickQuery, setPickQuery] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);
  const [focusLine, setFocusLine] = useState<string | null>(null);

  // local editing + debounced autosave
  const invRef = useRef(inv);
  invRef.current = inv;
  const pending = useRef<{ id: string; input: InvoiceDraftInput } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const flush = async () => {
    clearTimeout(timer.current);
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    try {
      await update.mutateAsync(p);
      if (!pending.current) setSave('saved');
    } catch (e) {
      setSave('error');
      toast((e as Error).message);
    }
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;

  useEffect(() => () => void flushRef.current(), []);
  useEffect(() => {
    void flushRef.current();
    setSave('idle');
    setSendOpen(false);
  }, [id]);

  // drafts: editor owns the state, only adopt on load/status change.
  // sent/paid: always adopt so polling shows opens/views
  useEffect(() => {
    const d = invQ.data;
    if (!d) return;
    setInv((prev) => (prev && prev.id === d.id && prev.status === d.status && d.status === 'draft' ? prev : d));
  }, [invQ.data]);

  // toast when the client opens it while you're looking
  const seen = useRef<{ id: string; opens: number; views: number } | null>(null);
  useEffect(() => {
    const d = invQ.data;
    const e = d?.lastEmail;
    if (!d || !e) return;
    const prev = seen.current;
    if (prev && prev.id === d.id) {
      if (e.viewCount > prev.views) toast(`${d.to?.name ?? 'Your client'} is viewing ${d.number}`);
      else if (e.openCount > prev.opens) toast(`${d.to?.name ?? 'Your client'} opened the email for ${d.number}`);
    }
    seen.current = { id: d.id, opens: e.openCount, views: e.viewCount };
  }, [invQ.data, toast]);

  // same for quote answers, and refresh the list pill
  const answered = useRef<{ id: string; answer: string } | null>(null);
  const qc = useQueryClient();
  useEffect(() => {
    const d = invQ.data;
    if (!d || d.kind !== 'quote') return;
    const answer = d.acceptedAt ? `a:${d.acceptedAt}` : d.declinedAt ? `d:${d.declinedAt}` : '';
    const prev = answered.current;
    if (prev && prev.id === d.id && answer && answer !== prev.answer) {
      const who = d.decidedBy || d.to?.name || 'Your client';
      toast(d.acceptedAt ? `🎉 ${who} accepted quote ${d.number}` : `${who} declined quote ${d.number}`);
      void qc.invalidateQueries({ queryKey: keys.invoices(cid) });
    }
    answered.current = { id: d.id, answer };
  }, [invQ.data, toast, qc, cid]);

  const change = (fn: (d: Invoice) => Invoice) => {
    const cur = invRef.current;
    if (!cur || cur.status !== 'draft') return;
    const next = fn(cur);
    invRef.current = next;
    setInv(next);
    pending.current = { id: next.id, input: toInput(next) };
    setSave('saving');
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flushRef.current(), 600);
  };
  const set = <K extends keyof Invoice>(k: K, v: Invoice[K]) => change((d) => ({ ...d, [k]: v }));
  // picking a client also switches language
  const pickClient = (clientId: string | null) => {
    const c = clients.find((x) => x.id === clientId);
    const company = companyQ.data;
    change((d) => ({ ...d, clientId, language: c ? asLanguage(c.language || company?.language) : d.language }));
  };

  // lines
  const patchLine = (lineId: string, patch: Partial<InvoiceLine>) =>
    change((d) => ({ ...d, lines: d.lines.map((l) => (l.id === lineId ? { ...l, ...patch } : l)) }));
  const addLine = (from?: Item) => {
    const line: InvoiceLine = { id: uid(), itemId: from?.id ?? null, description: from?.name ?? '', qty: 1, rateCents: from?.priceCents ?? 0, parentId: null };
    change((d) => ({ ...d, lines: [...d.lines, line] }));
    if (!from) setFocusLine(line.id);
  };
  const addSubLine = (parentId: string) => {
    const line: InvoiceLine = { id: uid(), itemId: null, description: '', qty: 1, rateCents: 0, parentId };
    change((d) => {
      const lastIdx = d.lines.reduce((at, l, i) => (l.id === parentId || l.parentId === parentId ? i : at), -1);
      const lines = [...d.lines];
      lines.splice(lastIdx + 1, 0, line);
      return { ...d, lines };
    });
    setFocusLine(line.id);
  };
  // takes its sub-items with it
  const removeLine = (lineId: string) =>
    change((d) => ({ ...d, lines: d.lines.filter((l) => l.id !== lineId && l.parentId !== lineId) }));

  const commitLine = async (lineId: string) => {
    const line = invRef.current?.lines.find((l) => l.id === lineId);
    if (!line || line.itemId || invRef.current?.status !== 'draft') return;
    const name = line.description.trim();
    if (!name) return;
    const local = items.find((i) => nameKey(i.name) === nameKey(name));
    if (local) {
      patchLine(lineId, { itemId: local.id });
      return;
    }
    if (line.rateCents <= 0) return;
    try {
      const r = await ensure.mutateAsync({ name, priceCents: line.rateCents });
      const now = invRef.current?.lines.find((l) => l.id === lineId);
      if (now && !now.itemId && nameKey(now.description) === nameKey(r.item.name)) patchLine(lineId, { itemId: r.item.id });
      if (r.created) toast(`“${r.item.name}” saved to Items`);
    } catch (e) {
      toast((e as Error).message);
    }
  };

  // status
  const narrow = () => matchMedia('(max-width: 980px)').matches;
  const changeStatus = async (s: InvoiceStatus) => {
    const cur = invRef.current;
    if (!cur) return;
    if (cur.status === 'draft' && s === 'sent') {
      setSendOpen(true);
      return;
    }
    try {
      await setStatusM.mutateAsync({ id: cur.id, status: s });
      toast(cur.kind === 'credit' ? (s === 'paid' ? 'Marked as refunded' : 'Marked as not refunded') : s === 'paid' ? 'Marked as paid' : 'Marked as unpaid');
    } catch (e) {
      toast((e as Error).message);
    }
  };

  // actions
  const starting = create.isPending || createQuote.isPending;
  const newInvoice = () =>
    create.mutate(null, {
      onSuccess: (i) => { navigate(path(`invoices/${i.id}`)); setView('edit'); toast('New draft started'); },
      onError: (e) => toast(e.message),
    });
  const newQuote = () =>
    createQuote.mutate(null, {
      onSuccess: (i) => { setListOpen(false); navigate(path(`invoices/${i.id}`)); setView('edit'); toast('New quote started'); },
      onError: (e) => toast(e.message),
    });
  const duplicate = () =>
    inv && dup.mutate(inv.id, {
      onSuccess: (i) => { setListOpen(false); navigate(path(`invoices/${i.id}`)); setView('edit'); toast('Duplicated as a new draft'); },
      onError: (e) => toast(e.message),
    });
  const remove = () => {
    if (!inv) return;
    pending.current = null;
    clearTimeout(timer.current);
    del.mutate(inv.id, {
      onSuccess: () => { setListOpen(false); navigate(path('invoices'), { replace: true }); toast('Draft deleted'); },
      onError: (e) => toast(e.message),
    });
  };

  const company = companyQ.data;
  if (!inv || !company) {
    return (
      <PageMotion>
        <PageState error={invQ.error || companyQ.error} />
      </PageMotion>
    );
  }

  const locked = inv.status !== 'draft';
  const credit = inv.kind === 'credit';
  const quote = inv.kind === 'quote';
  // only real invoices get paid/reminded/repeated/e-invoiced
  const payable = inv.kind === 'invoice';
  const ro = locked || !canWrite;
  // stock hints on drafts
  const stockNotes = !locked && payable ? draftStockNotes(inv.lines, items) : new Map<string, { text: string; short: boolean }>();
  const statusLabel = (s: InvoiceStatus) => (credit ? { draft: 'Draft', sent: 'Issued', paid: 'Refunded' } : { draft: 'Draft', sent: 'Sent', paid: 'Paid' })[s];

  const startCredit = () =>
    creditNote.mutate(inv.id, {
      onSuccess: (c) => { navigate(path(`invoices/${c.id}`)); setView('edit'); toast('Credit note started. Remove or reduce lines to credit only part.'); },
      onError: (e) => toast(e.message),
    });
  const toggleReminders = () =>
    pauseReminders.mutate({ id: inv.id, paused: !inv.remindersPaused }, {
      onSuccess: (r) => toast(r.remindersPaused ? 'Reminders paused for this invoice' : 'Reminders back on'),
      onError: (e) => toast(e.message),
    });
  const from = locked && inv.from ? inv.from : company;
  const to = locked && inv.to ? inv.to : clients.find((c) => c.id === inv.clientId) ?? null;
  const nextNo = inv.kind === 'credit'
    ? formatInvoiceNumber(company.creditPrefix, company.nextCreditNumber)
    : quote
      ? formatInvoiceNumber(company.quotePrefix, company.nextQuoteNumber)
      : formatInvoiceNumber(company.prefix, company.nextNumber);
  const docName = credit ? 'credit note' : quote ? 'quote' : inv.prepayment ? 'prepayment invoice' : 'invoice';
  const serverInv = invQ.data;

  const downloadPdf = async () => {
    setPdfBusy(true);
    try {
      await flushRef.current(); // the PDF shows what's saved, so save first
      const blob = await api.invoices.pdf(cid, inv.id);
      saveBlob(blob, `${inv.number ?? `Draft ${docName}`}${to ? ` - ${to.name}` : ''}.pdf`);
      toast('PDF downloaded');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setPdfBusy(false);
    }
  };

  const downloadEInvoice = async () => {
    try {
      const { blob, name } = await api.invoices.einvoice(cid, inv.id);
      saveBlob(blob, name ?? `${inv.number}.xml`);
      toast('E-invoice downloaded. Upload it to your e-invoice operator, or import it into accounting software.');
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const pickList = items.filter((x) => !pickQuery || nameKey(x.name).includes(nameKey(pickQuery)));

  return (
    <PageMotion>
      <div className="inv-tools">
        <button type="button" className="btn" onClick={() => setListOpen(true)}>
          <Icon.list /><span className="lbl-hide">All invoices</span>
        </button>
        <Segmented<InvoiceStatus>
          label="Invoice status"
          layoutId="status-thumb"
          tone={inv.status}
          value={inv.status}
          onChange={(s) => void changeStatus(s)}
          options={[
            { value: 'draft', label: statusLabel('draft'), disabled: locked || !canWrite },
            { value: 'sent', label: statusLabel('sent'), disabled: !canWrite },
            // no 'paid' for quotes
            ...(quote ? [] : [{ value: 'paid' as const, label: statusLabel('paid'), disabled: !locked || !canWrite }]),
          ]}
        />
        <SaveIndicator state={!canWrite ? 'viewonly' : locked ? 'locked' : save} />
        <span className="grow" />
        {locked && !quote && (
          <button type="button" className="btn" onClick={() => void downloadEInvoice()} title="EN 16931 e-invoice for accounting software and e-invoice operators">
            <Icon.code /><span className="lbl-hide">E-invoice</span>
          </button>
        )}
        <button type="button" className="btn" onClick={() => void downloadPdf()} disabled={pdfBusy}>
          {pdfBusy ? <span className="spin" aria-hidden="true" /> : <Icon.download />}<span className="lbl-hide">{pdfBusy ? 'Preparing PDF…' : 'Download PDF'}</span>
        </button>
        {canWrite && (
          <>
            {payable && (
              <button type="button" className="btn" onClick={() => setRepeatOpen(true)} disabled={!!inv.recurring?.active}>
                <Icon.repeat /><span className="lbl-hide">{inv.recurring?.active ? 'Repeats' : 'Repeat'}</span>
              </button>
            )}
            {/* both locked while either runs - a second tap on a slow connection opened two drafts back to back */}
            <button type="button" className="btn" onClick={newInvoice} disabled={starting}>
              {create.isPending ? <span className="spin" aria-hidden="true" /> : <Icon.plus />}<span className="lbl-hide">New invoice</span><span className="lbl-mob">Invoice</span>
            </button>
            <button type="button" className="btn" onClick={newQuote} disabled={starting} title="Start a quote: an offer the client can accept online">
              {createQuote.isPending ? <span className="spin" aria-hidden="true" /> : <Icon.plus />}<span className="lbl-hide">New quote</span><span className="lbl-mob">Quote</span>
            </button>
            {!locked && <ConfirmButton label="Delete draft" confirmLabel="Yes, delete" onConfirm={remove} />}
            <motion.button
              type="button"
              className="btn primary"
              onClick={() => setSendOpen(true)}
              whileTap={{ scale: 0.96 }}
            >
              <Icon.send />{locked ? 'Send again' : `Send ${docName}`}
            </motion.button>
          </>
        )}
      </div>

      {!canWrite && (
        <div className="notice readonly">
          <span className="lock" aria-hidden="true">🔒</span>
          <p>You have view-only access to this company. You can read invoices and download PDFs, but not change them.</p>
        </div>
      )}

      <AnimatePresence initial={false} mode="popLayout">
        {credit && (
          <motion.div key="credit" {...reveal}>
            <div className="notice credit">
              <p>
                {locked
                  ? <>Credit note {inv.number}{inv.sentAt ? `, issued ${formatDate(inv.sentAt)}` : ''}. </>
                  : <>Draft credit note. Remove lines or lower quantities to credit only part of the invoice. </>}
                {inv.creditFor && <>It credits <button type="button" className="link" onClick={() => navigate(path(`invoices/${inv.creditFor!.id}`))}>{inv.creditFor.number}</button>.</>}
              </p>
            </div>
          </motion.div>
        )}
        {quote && (
          <motion.div key="quote" {...reveal}>
            <QuoteBar inv={inv} canWrite={canWrite} onOpen={(qid) => { navigate(path(`invoices/${qid}`)); setView('edit'); }} />
          </motion.div>
        )}
        {(inv.fromQuote || inv.prepayment) && (
          <motion.div key="fromquote" {...reveal}>
            <div className="notice from-quote">
              <p>
                {inv.prepayment ? <b>Prepayment invoice</b> : <b>Final invoice</b>}
                {inv.fromQuote && <> for quote <button type="button" className="link" onClick={() => navigate(path(`invoices/${inv.fromQuote!.id}`))}>{inv.fromQuote.number}</button></>}.
                {inv.prepayment
                  ? ' The final invoice deducts it once it’s issued.'
                  : inv.prepaidCents > 0
                    ? <> Prepayment{inv.prepaidRefs.length > 1 ? 's' : ''} {inv.prepaidRefs.join(', ')} ({formatMoney(inv.prepaidCents, inv.currency)}) {inv.prepaidRefs.length > 1 ? 'are' : 'is'} deducted from what’s due.</>
                    : ' Prepayment invoices issued for the quote are deducted when you send it.'}
              </p>
            </div>
          </motion.div>
        )}
        {locked && payable && (
          <motion.div key="locked" {...reveal}>
            <div className="notice">
              <p>
                {inv.number} was issued{inv.sentAt ? ` on ${formatDate(inv.sentAt)}` : ''}
                {inv.status === 'paid' && inv.paidAt ? ` and paid on ${formatDate(inv.paidAt)}` : ''}. It is locked
                {canWrite ? '; duplicate it to make changes, or issue a credit note to cancel or correct it' : ''}.
                {inv.creditNotes.length > 0 && (
                  <span className="credit-links">
                    {' '}Credit notes:{' '}
                    {inv.creditNotes.map((c, i) => (
                      <span key={c.id}>
                        {i > 0 && ', '}
                        <button type="button" className="link" onClick={() => navigate(path(`invoices/${c.id}`))}>{c.number ?? 'draft'}</button>
                        {' '}({formatMoney(c.totalCents, inv.currency)})
                      </span>
                    ))}
                    .
                  </span>
                )}
              </p>
              {canWrite && <button type="button" className="btn" onClick={duplicate}>Duplicate as draft</button>}
              {canWrite && (
                <button type="button" className="btn" onClick={startCredit} disabled={creditNote.isPending || calcTotals({ ...inv, creditedCents: 0, paidCents: 0 }).totalCents <= inv.creditedCents}>
                  {inv.creditNotes.some((c) => c.status === 'draft') ? 'Open credit note draft' : 'Create credit note'}
                </button>
              )}
            </div>
          </motion.div>
        )}
        {inv.recurring && (
          <motion.div key="recurring" {...reveal}>
            <div className="notice recurring">
              <Icon.repeat />
              <p>
                {inv.recurring.active
                  ? <>{INTERVAL_LABEL[inv.recurring.interval]}{inv.recurring.nextRun ? `, next on ${formatDate(inv.recurring.nextRun)}` : ''}. </>
                  : <>Made by a repeating schedule that is now paused or finished. </>}
                <button type="button" className="link" onClick={() => navigate(path('overview'))}>Manage on Overview</button>
              </p>
              {canWrite && (
                <button
                  type="button" className="btn small" disabled={useAsTemplate.isPending}
                  onClick={() => useAsTemplate.mutate({ id: inv.recurring!.id, invoiceId: inv.id }, {
                    onSuccess: () => toast('Future invoices will copy this one'),
                    onError: (e) => toast(e.message),
                  })}
                >
                  Use this invoice for future ones
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="work-wrap">
        <Segmented<'edit' | 'preview'>
          className="vtabs" label="View" layoutId="view-thumb" value={view} onChange={setView}
          options={[{ value: 'edit', label: locked ? 'Details' : 'Edit' }, { value: 'preview', label: 'Preview' }]}
        />
        <div className="work" data-view={view}>
          <motion.div className="editor" variants={staggerList} initial="hidden" animate="show">
            {locked && (
              <motion.div className="sec" variants={riseItem}>
                <h3>Delivery &amp; activity</h3>
                <TrackingSummary email={serverInv?.lastEmail ?? null} />
                {payable && inv.status === 'sent' && (
                  <div className="remind-row">
                    <span>
                      {inv.remindersPaused
                        ? 'Payment reminders are paused for this invoice.'
                        : inv.nextReminder
                          ? <>Next payment reminder: <b>{inv.nextReminder <= todayStr() ? 'today' : formatDate(inv.nextReminder)}</b></>
                          : company.remindersOn
                            ? serverInv?.lastEmail ? 'No more reminders scheduled.' : 'Reminders start once the invoice is emailed.'
                            : 'Automatic payment reminders are off.'}
                    </span>
                    {canWrite && company.remindersOn && (
                      <button type="button" className="btn small" onClick={toggleReminders} disabled={pauseReminders.isPending}>
                        {inv.remindersPaused ? 'Resume' : 'Pause'}
                      </button>
                    )}
                    {!company.remindersOn && canEditCompany && (
                      <button type="button" className="link" onClick={() => navigate(path('settings'))}>Turn on</button>
                    )}
                  </div>
                )}
                <ActivityFeed items={serverInv?.activity ?? []} />
              </motion.div>
            )}

            {!credit && (
              <Sec title="Template" locked={ro}>
                <TemplatePicker value={inv.template} accent={inv.accent} onChange={(t) => set('template', t)} disabled={ro} />
              </Sec>
            )}

            <Sec title="Details" locked={ro}>
              <div className="grid2">
                <label className="f">{credit ? 'Credit note number' : quote ? 'Quote number' : 'Invoice number'}
                  <input className="in" value={inv.number ?? `Assigned when sent (${nextNo})`} readOnly tabIndex={-1} />
                </label>
                <label className="f">Currency
                  <select className="in" value={inv.currency} onChange={(e) => set('currency', e.target.value)}>
                    {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
                  </select>
                </label>
                <label className="f">Issue date
                  <input className="in" type="date" value={inv.issued} onChange={(e) => e.target.value && set('issued', e.target.value)} />
                </label>
                {payable && (
                  <label className="f">Payment terms
                    <select className="in" value={inv.terms} onChange={(e) => set('terms', Number(e.target.value))}>
                      {TERMS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>
                  </label>
                )}
                {quote && (
                  <label className="f">Valid for
                    <select className="in" value={inv.terms} onChange={(e) => set('terms', Number(e.target.value))}>
                      {[7, 14, 30, 60, 90].map((d) => <option key={d} value={d}>{d} days</option>)}
                      {![7, 14, 30, 60, 90].includes(inv.terms) && <option value={inv.terms}>{inv.terms} days</option>}
                    </select>
                  </label>
                )}
                <label className="f">Language
                  <select className="in" value={inv.language} onChange={(e) => set('language', asLanguage(e.target.value))}>
                    {LANGUAGES.map((l) => <option key={l} value={l}>{LANGUAGE_LABEL[l]}</option>)}
                  </select>
                </label>
                {payable && company.useReference && (
                  <label className="f">Payment reference
                    <input className="in mono" value={inv.reference ?? 'Assigned when sent'} readOnly tabIndex={-1} />
                  </label>
                )}
              </div>
            </Sec>

            <Sec title="Bill to" locked={ro || credit}>
              <BillTo clientId={inv.clientId} clients={clients} to={to} onClient={pickClient} />
            </Sec>

            <Sec title="Line items" locked={ro}>
              <div className="items-head"><span>Description</span><span className="num">Qty</span><span className="num">{inv.taxPct > 0 ? (inv.pricesIncludeVat ? 'Price incl. VAT' : 'Price excl. VAT') : 'Price'}</span><span /></div>
              <AnimatePresence initial={false}>
                {inv.lines.map((l) => (
                  <LineRow
                    stock={stockNotes.get(l.id)}
                    key={l.id}
                    line={l}
                    items={items}
                    currency={inv.currency}
                    childCount={inv.lines.filter((c) => c.parentId === l.id).length}
                    totalCents={lineTotalCents(l, inv.lines)}
                    onAddSub={l.parentId ? undefined : () => addSubLine(l.id)}
                    autoFocus={focusLine === l.id}
                    onPatch={(p) => patchLine(l.id, p)}
                    onRemove={() => removeLine(l.id)}
                    onCommit={() => void commitLine(l.id)}
                  />
                ))}
              </AnimatePresence>
              {!ro && (
                <>
                  <div className="add-row">
                    <button type="button" className="btn" onClick={() => addLine()}><Icon.plus />New line</button>
                    <button type="button" className="btn" onClick={() => { setPickQuery(''); setPickOpen(true); }}><Icon.rows />From items</button>
                  </div>
                  <p className="hint">Start typing to pick a saved item. A new description with a rate is saved to Items when you leave the field. Use “+ Sub-item” to split a line, like apple → red apple, green apple.</p>
                </>
              )}
            </Sec>

            <Sec title="Adjustments & notes" locked={ro}>
              <div className="grid2">
                <label className="f">Discount %<NumberInput value={inv.discountPct} onValue={(v) => set('discountPct', Math.min(100, v))} /></label>
                <label className="f">VAT %<NumberInput value={inv.taxPct} onValue={(v) => set('taxPct', Math.min(100, v))} /></label>
                <div className="f full switch-row vat-switch">
                  <div>
                    <b>Prices include VAT</b>
                    <p className="hint" style={{ margin: '2px 0 0' }}>
                      {inv.pricesIncludeVat
                        ? 'The prices you type are what the client pays. VAT is worked out from them and shown on each line.'
                        : 'VAT is added on top of the prices you type.'}
                    </p>
                  </div>
                  <Switch checked={inv.pricesIncludeVat} onChange={(v) => set('pricesIncludeVat', v)} label="Prices include VAT" disabled={ro} />
                </div>
                {payable && <label className="f">Amount already paid<MoneyInput cents={inv.paidCents} onCents={(c) => set('paidCents', c)} /></label>}
                <label className="f full">Notes &amp; payment instructions
                  <textarea className="in" rows={3} value={inv.notes} onChange={(e) => set('notes', e.target.value)} />
                </label>
              </div>
            </Sec>

            <Sec title="Sender & colour" locked={ro}>
              <div className="sender">
                <Avatar name={from.name} />
                <div className="who">
                  <b>{from.name || 'No company name yet'}</b>
                  <span>{from.email}</span>
                  <span>{locked ? 'Frozen with the details it was sent with.' : 'Uses your current company details.'}</span>
                </div>
                <button type="button" className="btn small ghost" onClick={() => navigate(path('settings'))}>Company</button>
              </div>
              {!ro && companyBanks(from).length === 0 && (
                <p className="field-warn" style={{ marginTop: 12 }}>
                  No bank account yet, so the footer can’t tell clients where to pay.{' '}
                  {canEditCompany
                    ? <button type="button" className="link" onClick={() => navigate(path('settings'))}>Add one on the Company page</button>
                    : 'Ask the owner or an admin to add one on the Company page.'}
                </p>
              )}
              {inv.template === 'classic' ? (
                <Swatches value={inv.accent} onChange={(a) => set('accent', a)} disabled={ro} />
              ) : (
                <p className="hint">The {TEMPLATES[inv.template].label} template sets its own colours.</p>
              )}
            </Sec>
          </motion.div>

          <div className="stage">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={inv.id}
                initial={{ opacity: 0, x: 40, rotateY: -10 }}
                animate={{ opacity: 1, x: 0, rotateY: 0 }}
                exit={{ opacity: 0, x: -40, rotateY: 10 }}
                transition={{ duration: 0.4, ease }}
              >
                <InvoicePaper inv={inv} from={from} to={to} />
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>

      <SidePanel
        open={listOpen} onClose={() => setListOpen(false)} side="left" title="Invoices" sub={company.name}
        footer={
          <>
            {canWrite && !credit && <button type="button" className="btn" onClick={duplicate}>Duplicate current</button>}
            {!ro && <ConfirmButton label="Delete draft" confirmLabel="Confirm delete" onConfirm={remove} />}
          </>
        }
      >
        <InvoiceList
          invoices={invoices}
          currentId={inv.id}
          filters={filters}
          onFilters={setFilters}
          onOpen={(sid) => { setListOpen(false); if (sid !== inv.id) navigate(path(`invoices/${sid}`)); }}
        />
      </SidePanel>

      <SidePanel
        open={pickOpen} onClose={() => setPickOpen(false)} title="Add from items" sub="Tap items to add them as lines. You can add several."
        footer={<><span className="sp" /><button type="button" className="btn primary" onClick={() => setPickOpen(false)}>Done</button></>}
      >
        <motion.div variants={riseItem}><SearchBox value={pickQuery} onChange={setPickQuery} label="Search items" /></motion.div>
        {pickList.length === 0 && (
          <div className="empty"><b>No items match</b>Try another word, or add one on the Items page.</div>
        )}
        {pickList.map((x) => (
          <motion.button
            key={x.id} type="button" className="pick" variants={riseItem} whileTap={{ scale: 0.97 }}
            onClick={() => { addLine(x); toast(`Added ${x.name}`); }}
          >
            <div><b>{x.name}</b><span>{x.unit ? `per ${x.unit}` : ''}</span></div>
            <span className="p">{formatMoney(x.priceCents, inv.currency)}</span>
          </motion.button>
        ))}
      </SidePanel>

      <RepeatPanel
        open={repeatOpen}
        onClose={() => setRepeatOpen(false)}
        clientName={to?.name ?? null}
        clientEmail={clients.find((c) => c.id === inv.clientId)?.email || null}
        busy={repeat.isPending}
        error={repeat.error?.message}
        onSave={async (input) => {
          await flushRef.current();
          repeat.mutate({ id: inv.id, input }, {
            onSuccess: (p) => { setRepeatOpen(false); toast(`Repeats ${INTERVAL_LABEL[p.interval].toLowerCase()}, first on ${formatDate(p.nextRun)}`); },
          });
        }}
      />

      <SendPanel
        open={sendOpen}
        onClose={() => setSendOpen(false)}
        inv={inv}
        from={from}
        to={to}
        nextNumber={nextNo}
        beforeSend={() => flushRef.current()}
        onDone={(r) => {
          setSendOpen(false);
          setInv(r);
          if (narrow()) setView('preview');
        }}
      />

    </PageMotion>
  );
}

function Sec({ title, locked, children }: { title: string; locked: boolean; children: ReactNode }) {
  return (
    <motion.div className="sec" variants={riseItem}>
      <h3>{title}</h3>
      <fieldset disabled={locked}>{children}</fieldset>
    </motion.div>
  );
}

function SaveIndicator({ state }: { state: SaveState | 'locked' | 'viewonly' }) {
  const text = { idle: '', saving: 'Saving…', saved: 'Saved', error: 'Not saved', locked: 'Locked', viewonly: 'View only' }[state];
  return (
    <AnimatePresence mode="wait" initial={false}>
      {text && (
        <motion.span
          key={state} className={`saved ${state === 'error' ? 'error' : ''}`}
          initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.2 }}
        >
          {text}
        </motion.span>
      )}
    </AnimatePresence>
  );
}
