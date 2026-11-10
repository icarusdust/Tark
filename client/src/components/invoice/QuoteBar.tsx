import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  PREPAYMENT_PCTS, QUOTE_STATE_LABEL, calcTotals, dueDate, formatDate, formatMoney, quoteState, todayISO, type Invoice,
} from '@smartbills/shared';
import { useInvoiceFromQuote, useQuoteDecision } from '../../lib/queries';
import { useToast } from '../Toast';
import { ease } from '../ui';

export function QuoteBar({ inv, canWrite, onOpen }: { inv: Invoice; canWrite: boolean; onOpen: (id: string) => void }) {
  const toast = useToast();
  const decide = useQuoteDecision();
  const fromQuote = useInvoiceFromQuote();
  const [pct, setPct] = useState<number>(30);
  const [prepayOpen, setPrepayOpen] = useState(false);

  const finals = inv.quoteInvoices.filter((q) => !q.prepayment);
  const prepayments = inv.quoteInvoices.filter((q) => q.prepayment);
  const state = quoteState({ ...inv, invoiced: finals.length > 0 }, todayISO());
  const until = dueDate(inv.issued, inv.terms);
  const total = calcTotals(inv).totalCents;

  const answer = (decision: 'accepted' | 'declined' | 'open') =>
    decide.mutate({ id: inv.id, decision }, {
      onSuccess: () => toast(decision === 'accepted' ? 'Marked as accepted' : decision === 'declined' ? 'Marked as declined' : 'Quote reopened'),
      onError: (e) => toast(e.message),
    });
  const make = (type: 'final' | 'prepayment') =>
    fromQuote.mutate({ id: inv.id, type, pct }, {
      onSuccess: (n) => {
        setPrepayOpen(false);
        toast(type === 'final' ? 'Invoice drafted from the quote' : `Prepayment invoice for ${pct}% drafted`);
        onOpen(n.id);
      },
      onError: (e) => toast(e.message),
    });

  const text = (() => {
    switch (state) {
      case 'draft': return <>Draft quote. Send it to give it a number and an online <b>Accept</b> button for the client.</>;
      case 'open': return <>Quote {inv.number}, waiting for an answer. Valid until <b>{formatDate(until)}</b>.</>;
      case 'expired': return <>Quote {inv.number} expired on <b>{formatDate(until)}</b> without an answer. Duplicate it to send an updated one.</>;
      case 'accepted': return <>Accepted{inv.acceptedAt ? ` on ${formatDate(inv.acceptedAt.slice(0, 10))}` : ''}{inv.decidedBy ? ` by ${inv.decidedBy}` : ''}.{inv.decisionNote ? ` “${inv.decisionNote}”` : ''}</>;
      case 'declined': return <>Declined{inv.declinedAt ? ` on ${formatDate(inv.declinedAt.slice(0, 10))}` : ''}{inv.decidedBy ? ` by ${inv.decidedBy}` : ''}.{inv.decisionNote ? ` “${inv.decisionNote}”` : ''}</>;
      case 'invoiced': return <>Accepted and invoiced.</>;
    }
  })();

  return (
    <div className={`notice quote q-${state}`}>
      <span className={`qstate ${state}`}>{QUOTE_STATE_LABEL[state]}</span>
      <p>{text}</p>

      {canWrite && state !== 'draft' && (
        <div className="quote-acts">
          {(state === 'open' || state === 'expired') && (
            <>
              <button type="button" className="btn small" onClick={() => answer('accepted')} disabled={decide.isPending}>Mark accepted</button>
              <button type="button" className="btn small" onClick={() => answer('declined')} disabled={decide.isPending}>Mark declined</button>
            </>
          )}
          {(state === 'accepted' || state === 'declined') && (
            <button type="button" className="btn small ghost" onClick={() => answer('open')} disabled={decide.isPending}>Reopen</button>
          )}
          {state !== 'declined' && (
            <>
              <button type="button" className={`btn small ${prepayOpen ? 'primary' : ''}`} onClick={() => setPrepayOpen(!prepayOpen)}>Prepayment invoice</button>
              <button type="button" className="btn small primary" onClick={() => make('final')} disabled={fromQuote.isPending}>
                {finals.length ? 'Create another invoice' : 'Create invoice'}
              </button>
            </>
          )}
        </div>
      )}

      <AnimatePresence initial={false}>
        {prepayOpen && (
          <motion.div
            key="prepay" className="prepay" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22, ease }}
          >
            <span>Ask for</span>
            <div className="pct-chips" role="group" aria-label="Prepayment share">
              {PREPAYMENT_PCTS.map((p) => (
                <button key={p} type="button" className={`chip ${pct === p ? 'on' : ''}`} aria-pressed={pct === p} onClick={() => setPct(p)}>{p}%</button>
              ))}
            </div>
            <span className="muted">= <b>{formatMoney(Math.round((total * pct) / 100), inv.currency)}</b> incl. VAT, deducted from the final invoice.</span>
            <button type="button" className="btn small primary" onClick={() => make('prepayment')} disabled={fromQuote.isPending}>Create</button>
          </motion.div>
        )}
      </AnimatePresence>

      {inv.quoteInvoices.length > 0 && (
        <p className="quote-links">
          Invoices from this quote:{' '}
          {[...prepayments, ...finals].map((q, i) => (
            <span key={q.id}>
              {i > 0 && ', '}
              <button type="button" className="link" onClick={() => onOpen(q.id)}>{q.number ?? 'draft'}</button>
              {' '}({q.prepayment ? 'prepayment, ' : ''}{formatMoney(q.totalCents, inv.currency)}{q.status === 'paid' ? ', paid' : ''})
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
