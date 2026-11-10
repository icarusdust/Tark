import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, motion, useAnimationControls } from 'framer-motion';
import {
  T, TEMPLATES, companyBanks, invoiceColor, calcTotals, dateText, dueDate, dueText, lineAmounts, lineTotalCents, money, parentIdsOf, quoteState, todayISO,
  type ClientSnapshot, type Company, type Invoice, type Language,
} from '@smartbills/shared';
import { Money, ease } from '../ui';
import { companyLines } from '../../lib/format';
import { TemplateDecor } from './TemplateDecor';

const collapse = {
  initial: { height: 0, opacity: 0 },
  animate: { height: 'auto', opacity: 1 },
  exit: { height: 0, opacity: 0 },
  transition: { duration: 0.35, ease },
};

// reserveRows keeps n line slots (faint bars) so the paper doesn't grow while the demo fills in
export function InvoicePaper({ inv, from, to, reserveRows, forClient = false }: {
  inv: Invoice; from: Company; to: ClientSnapshot | null; reserveRows?: number;
  // client copy: no sent/issued stamp
  forClient?: boolean;
}) {
  const ghosts = reserveRows ? Math.max(0, reserveRows - inv.lines.length) : 0;
  const lang: Language = inv.language ?? 'en';
  const L = T[lang];
  const credit = inv.kind === 'credit';
  const quote = inv.kind === 'quote';
  // the public copy has no invoice list, acceptedAt stands in
  const qState = quote ? quoteState({ ...inv, invoiced: (inv.quoteInvoices ?? []).some((q) => !q.prepayment) }, todayISO()) : null;
  const t = calcTotals(inv);
  const paid = inv.status === 'paid';
  const grand = credit || paid || quote ? t.totalCents : t.dueCents;
  const cur = inv.currency;
  const m = (c: number) => money(c, cur, lang);
  const M = (c: number) => <Money cents={c} currency={cur} lang={lang} />;
  const template = credit ? 'classic' : inv.template ?? 'classic';
  const tpl = TEMPLATES[template] ?? TEMPLATES.classic;
  const greeting = lang === 'et' ? tpl.greetingEt : tpl.greeting;
  // only on things that get paid
  const banks = inv.kind === 'invoice' ? companyBanks(from) : [];
  const showVat = inv.taxPct > 0;
  const parents = parentIdsOf(inv.lines);
  const rowClass = (l: Invoice['lines'][number]) =>
    `p-row${l.parentId ? ' child' : ''}${parents.has(l.id) ? ' parent' : ''}`;

  // pulse on change, skip first render
  const grandCtl = useAnimationControls();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    grandCtl.start({ scale: [1, 1.04, 1], transition: { duration: 0.45, ease } });
  }, [grand, grandCtl]);

  const due = inv.terms ? dateText(dueDate(inv.issued, inv.terms), lang) : L.onReceipt;
  // client's copy never says 'sent'
  const stampText = qState
    ? L.quoteStamp[qState]
    : forClient && inv.status === 'sent' ? '' : (credit ? L.creditStamp : L.stamp)[inv.status];
  const stampKey = qState ? `q-${qState}` : inv.status;
  const stampClass = qState ? ({ draft: 'draft', open: 'sent', accepted: 'paid', invoiced: 'paid', declined: 'declined', expired: 'draft' } as const)[qState] : inv.status;
  const title = quote ? L.quote : credit ? L.creditNote : inv.prepayment ? L.prepaymentInvoice : L.invoice;

  return (
    <article
      className={`paper tpl-${template}${credit ? ' credit' : ''}${inv.fromQuote?.number || (credit && inv.creditFor?.number) ? ' has-sub' : ''}`}
      lang={lang}
      style={{ '--inv': invoiceColor(inv), '--inv2': tpl.second } as CSSProperties}
    >
      <TemplateDecor key={template} template={template} />
      <AnimatePresence initial={false}>
        {stampText && (
        <motion.div
          key={stampKey}
          className={`stamp ${stampClass}`}
          initial={{ opacity: 0, scale: 2.4, rotate: -14 }}
          animate={{ opacity: 0.82, scale: 1, rotate: -14 }}
          exit={{ opacity: 0, scale: 0.85, rotate: -14, transition: { duration: 0.15 } }}
          transition={{ type: 'spring', stiffness: 520, damping: 20 }}
        >
          {stampText}
        </motion.div>
        )}
      </AnimatePresence>

      <div className="p-head">
        <div className="p-from">
          <AnimatePresence initial={false} mode="wait">
            {from.logoUrl && (
              <motion.img
                key={from.logoUrl}
                className="p-logo"
                src={from.logoUrl}
                alt={`${from.name} logo`}
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.35, ease }}
              />
            )}
          </AnimatePresence>
          <b>{from.name || 'Your business'}</b>
          <span>{companyLines(from, lang)}</span>
          <span>{[from.email, from.phone].filter(Boolean).join(' · ')}</span>
        </div>
        <div className="p-title">
          <h2>{title}</h2>
          <div className="no">{inv.number ?? L.draftNumber}</div>
          {credit && inv.creditFor?.number && <div className="no credit-for">{L.creditFor(inv.creditFor.number)}</div>}
          {inv.fromQuote?.number && <div className="no credit-for">{L.fromQuote(inv.fromQuote.number)}</div>}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {greeting && (
          <motion.div
            key={template}
            className="p-greet"
            style={{ background: tpl.band }}
            initial={{ opacity: 0, height: 0, marginTop: 0 }}
            animate={{ opacity: 1, height: 'auto', marginTop: 22 }}
            exit={{ opacity: 0, height: 0, marginTop: 0 }}
            transition={{ duration: 0.35, ease }}
          >
            <span>{greeting}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="p-grid">
        <div className="p-to">
          <div className="lbl">{quote ? L.quoteTo : L.billedTo}</div>
          <b className={to ? '' : 'ph'}>{to?.name ?? L.choose}</b>
          {to && <span>{[to.contact && `${L.attn} ${to.contact}`, to.address].filter(Boolean).join('\n')}</span>}
          {to && <span>{[to.email, to.vat && `${L.vat} ${to.vat}`].filter(Boolean).join(' · ')}</span>}
        </div>
        <div className="p-meta">
          <div className="lbl">{L.issued}</div>
          <b>{dateText(inv.issued, lang)}</b>
          {inv.kind === 'invoice' && inv.reference && (
            <>
              <div className="lbl" style={{ marginTop: 10 }}>{L.reference}</div>
              <b className="mono">{inv.reference}</b>
            </>
          )}
        </div>
        <div className="p-meta">
          {credit ? (
            inv.creditFor?.number && (
              <>
                <div className="lbl">{L.invoice}</div>
                <b className="mono">{inv.creditFor.number}</b>
              </>
            )
          ) : quote ? (
            <>
              <div className="lbl">{L.validUntil}</div>
              <b>{dateText(dueDate(inv.issued, inv.terms), lang)}</b>
            </>
          ) : (
            <>
              <div className="lbl">{L.due}</div>
              <b>{due}</b>
              <span className="due-chip">{dueText(inv, todayISO(), lang)}</span>
            </>
          )}
        </div>
      </div>

      <div className={`p-items ${showVat ? 'vat-cols' : ''}`}>
        {showVat ? (
          <div className="ph-row"><span>{L.description}</span><span className="r">{L.qty}</span><span className="r">{L.priceNet}</span><span className="r">{L.vatCol}</span><span className="r">{L.lineTotal}</span></div>
        ) : (
          <div className="ph-row"><span>{L.description}</span><span className="r">{L.qty}</span><span className="r">{L.rate}</span><span className="r">{L.amount}</span></div>
        )}
        {reserveRows ? (
          // fixed slots, rows fill in place
          <>
            {inv.lines.map((l) => (
              <motion.div key={l.id} className={rowClass(l)} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.35, ease }}>
                <LineCells l={l} inv={inv} parents={parents} m={m} M={M} L={L} sign={credit ? -1 : 1} showVat={showVat} />
              </motion.div>
            ))}
            {Array.from({ length: ghosts }, (_, i) => (
              <div key={`ghost-${i}`} className="p-row ghost" aria-hidden="true">
                <div className="pr">
                  <span className="d"><i className="ghost-bar" style={{ width: `${62 - i * 12}%` }} /></span>
                  <span className="r"><i className="ghost-bar" style={{ width: '40%' }} /></span>
                  {showVat && <span className="r"><i className="ghost-bar" style={{ width: '60%' }} /></span>}
                  <span className="r"><i className="ghost-bar" style={{ width: '70%' }} /></span>
                  <span className="r"><i className="ghost-bar" style={{ width: '70%' }} /></span>
                </div>
              </div>
            ))}
          </>
        ) : (
          <AnimatePresence initial={false}>
            {inv.lines.map((l) => (
              <motion.div key={l.id} className={rowClass(l)} {...collapse}>
                <LineCells l={l} inv={inv} parents={parents} m={m} M={M} L={L} sign={credit ? -1 : 1} showVat={showVat} />
              </motion.div>
            ))}
          </AnimatePresence>
        )}
      </div>

      <div className="p-foot">
        <div className="p-notes">
          <div className="lbl">{L.notes}</div>
          {inv.notes}
        </div>
        <div className="totals">
          <AnimatePresence initial={false}>
            {(inv.discountPct > 0 || !showVat) && (
              <TotalRow key="s" label={L.subtotal}>{M(t.subCents)}</TotalRow>
            )}
            {inv.discountPct > 0 && (
              <TotalRow key="d" label={`${L.discount} (${inv.discountPct}%)`}>{M(-t.discountCents)}</TotalRow>
            )}
            {showVat && (
              <TotalRow key="n" label={L.totalNet}>{M(t.netCents)}</TotalRow>
            )}
            {showVat && (
              <TotalRow key="t" label={`${L.tax} ${inv.taxPct}%`}>{M(t.taxCents)}</TotalRow>
            )}
            {!credit && inv.paidCents > 0 && (
              <TotalRow key="p" label={L.paid}>{M(-inv.paidCents)}</TotalRow>
            )}
            {inv.prepaidCents > 0 && (
              <TotalRow key="pp" label={L.lessPrepayment(inv.prepaidRefs.join(', '))}>{M(-inv.prepaidCents)}</TotalRow>
            )}
            {!credit && inv.creditedCents > 0 && (
              <TotalRow key="c" label={`${L.credited}${inv.creditNotes.length ? ` (${inv.creditNotes.filter((c) => c.number).map((c) => c.number).join(', ')})` : ''}`}>
                {M(-inv.creditedCents)}
              </TotalRow>
            )}
          </AnimatePresence>
          <motion.div className="grand" animate={grandCtl}>
            <span>{quote ? L.totalQuote : credit ? L.totalCredit : paid ? L.totalPaid : inv.paidCents || inv.creditedCents || inv.prepaidCents ? L.balanceDue : L.totalDue}</span>
            <span>{M(grand)}</span>
          </motion.div>
        </div>
      </div>

      {/* themed corner art goes here, above the bank details */}
      <div className="decor-slot" aria-hidden="true">
        <TemplateDecor key={template} template={template} part="corner" />
      </div>

      <div className="p-bottom">
      {banks.length > 0 && (
        <footer className="p-footer">
          <div className="lbl">{banks.length > 1 ? L.bankAccounts : L.bankAccount}</div>
          {banks.map((b) => (
            <div className="p-bank" key={b.id}>
              <b>{b.bank || 'Bank'}</b>
              <span className="mono">{b.iban}</span>
              {b.swift && <span className="bic">BIC {b.swift}</span>}
            </div>
          ))}
        </footer>
      )}
      </div>
    </article>
  );
}

function TotalRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <motion.div className="trow" {...collapse}>
      <span className="muted">{label}</span>
      <span>{children}</span>
    </motion.div>
  );
}

type Line = Invoice['lines'][number];

// parents show only their total, children indented
function LineCells({ l, inv, parents, m, M, L, sign, showVat }: {
  l: Line; inv: Invoice; parents: Set<string>; m: (c: number) => string; M: (c: number) => ReactNode;
  L: (typeof T)[Language]; sign: 1 | -1; showVat: boolean;
}) {
  const isParent = parents.has(l.id);
  const qty = l.qty.toLocaleString(L === T.et ? 'et-EE' : 'en-GB');
  const name = <span className={`d ${l.description ? '' : 'empty'}`}>{l.description || (l.parentId ? L.untitledSub : L.untitledItem)}</span>;
  if (!showVat) {
    return (
      <div className="pr">
        {name}
        <span className="r">{isParent ? '' : qty}</span>
        <span className="r">{isParent ? '' : m(l.rateCents)}</span>
        <span className="r">{M(sign * lineTotalCents(l, inv.lines))}</span>
      </div>
    );
  }
  const a = lineAmounts(l, inv.lines, inv.taxPct, inv.pricesIncludeVat);
  return (
    <div className="pr">
      {name}
      <span className="r">{isParent ? '' : qty}</span>
      <span className="r">{isParent ? '' : m(Math.round(a.unitNet))}</span>
      <span className="r vat">{M(sign * a.vatCents)}</span>
      <span className="r">{M(sign * a.grossCents)}</span>
    </div>
  );
}
