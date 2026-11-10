import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Fragment, useState } from 'react';
import { T, calcTotals, companyBanks, dateText, dueDate, invoiceColor, money, quoteState, todayISO, type Invoice } from '@smartbills/shared';
import { api } from '../lib/api';
import { InvoicePaper } from '../components/invoice/InvoicePaper';
import { useToast } from '../components/Toast';
import { ease } from '../components/ui';
import { Splash } from '../lib/auth';

// opening it counts as a view
export function PublicInvoicePage() {
  const { token = '' } = useParams<{ token: string }>();
  const toast = useToast();
  const q = useQuery({ queryKey: ['public', token], queryFn: () => api.public.invoice(token), retry: false, staleTime: Infinity });

  if (q.isLoading) return <Splash label="Opening invoice…" />;
  if (!q.data) {
    return (
      <div className="pub">
        <div className="state">
          <b>This invoice link doesn’t work</b>
          It may have been mistyped. Ask the sender to email the invoice again.
        </div>
      </div>
    );
  }

  const inv = q.data.invoice;
  const from = inv.from!;
  const lang = inv.language ?? 'en';
  const L = { ...T[lang], ...PAGE[lang] };
  const credit = inv.kind === 'credit';
  const quote = inv.kind === 'quote';
  const t = calcTotals(inv);
  const paid = inv.status === 'paid';
  const amount = money(credit ? -t.totalCents : paid || quote ? t.totalCents : t.dueCents, inv.currency, lang);
  const due = inv.terms ? dateText(dueDate(inv.issued, inv.terms), lang) : L.onReceipt;
  const accent = invoiceColor(inv);
  const banks = inv.kind === 'invoice' ? companyBanks(from) : [];
  const doc = quote ? L.quote : credit ? L.creditNote : inv.prepayment ? L.prepaymentInvoice : L.invoice;
  const reference = inv.reference ?? inv.number ?? '';

  const copy = async (value: string, what: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast(`${what} ${L.copied}`);
    } catch {
      toast(L.selectToCopy);
    }
  };

  return (
    <div className="pub">
      <motion.header className="pub-head" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }}>
        <div>
          <span className="lbl-plain">{L.from(doc, inv.number ?? '')}</span>
          <h1>{from.name}</h1>
        </div>
        <div className="pub-amount" style={{ borderColor: accent }}>
          <span className="lbl-plain">{credit ? L.creditAmount : quote ? `${L.validUntil} ${due}` : paid ? L.paid : `${L.due} ${due}`}</span>
          <b style={{ color: accent }}>{amount}</b>
        </div>
      </motion.header>

      <motion.div initial={{ opacity: 0, y: 30, rotateX: 8 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} transition={{ duration: 0.7, delay: 0.1, ease }}>
        <InvoicePaper inv={inv} from={from} to={inv.to} forClient />
      </motion.div>

      {quote && <QuoteAnswer inv={inv} token={token} />}

      {!paid && banks.length > 0 && t.dueCents > 0 && (
        <motion.section className="sec pay" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.35, ease }}>
          <h3>{L.howToPay}</h3>
          <dl>
            <dt>{L.amount}</dt><dd className="mono">{amount}</dd>
            <dt>{L.recipient}</dt><dd>{from.name}</dd>
            {banks.map((b, i) => (
              <Fragment key={b.id}>
                <dt>{b.bank || (banks.length > 1 ? `Account ${i + 1}` : 'IBAN')}</dt>
                <dd className="mono">
                  {b.iban} <button type="button" className="btn small" onClick={() => copy(b.iban.replace(/\s/g, ''), 'IBAN')}>{L.copy}</button>
                  {b.swift && <small className="pay-bic">BIC {b.swift}</small>}
                </dd>
              </Fragment>
            ))}
            <dt>{L.reference}</dt>
            <dd className="mono">{reference} <button type="button" className="btn small" onClick={() => copy(reference, L.reference)}>{L.copy}</button></dd>
          </dl>
        </motion.section>
      )}

      <footer className="pub-foot">
        {L.questions(from.email || from.name)}
        <br />
        <span>{L.sentWith}</span>
      </footer>
    </div>
  );
}

function QuoteAnswer({ inv, token }: { inv: Invoice; token: string }) {
  const lang = inv.language ?? 'en';
  const L = { ...T[lang], ...PAGE[lang] };
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [declining, setDeclining] = useState(false);
  const [done, setDone] = useState<'accepted' | 'declined' | null>(null);
  const answer = useMutation({
    mutationFn: (d: 'accepted' | 'declined') => api.public.decide(token, d, name, note),
    onSuccess: (_r, d) => { setDone(d); void qc.invalidateQueries({ queryKey: ['public', token] }); },
    onError: (e: Error) => toast(e.message),
  });
  const state = quoteState({ ...inv, invoiced: false }, todayISO());
  const day = (iso: string | null) => (iso ? dateText(iso.slice(0, 10), lang) : '');
  const accent = invoiceColor(inv);

  let body;
  if (done || state === 'accepted' || state === 'invoiced') {
    body = <p className="qa-done ok">{done === 'accepted' ? L.thanksAccepted : L.acceptedOn(day(inv.acceptedAt), inv.decidedBy)}</p>;
    if (done === 'declined') body = <p className="qa-done">{L.thanksDeclined}</p>;
  } else if (state === 'declined') {
    body = <p className="qa-done">{L.declinedOn(day(inv.declinedAt), inv.decidedBy)}</p>;
  } else if (state === 'expired') {
    body = <p className="qa-done">{L.quoteExpired(dateText(dueDate(inv.issued, inv.terms), lang))}</p>;
  } else {
    body = (
      <>
        <label className="f">{L.yourName}
          <input className="in" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </label>
        <AnimatePresence initial={false}>
          {declining && (
            <motion.label key="why" className="f" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
              {L.declineReason}
              <textarea className="in" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </motion.label>
          )}
        </AnimatePresence>
        <div className="qa-btns">
          {!declining ? (
            <>
              <button type="button" className="btn primary big" style={{ background: accent, borderColor: accent }} disabled={answer.isPending || !name.trim()} onClick={() => answer.mutate('accepted')}>
                ✓ {L.acceptQuote}
              </button>
              <button type="button" className="btn ghost" onClick={() => setDeclining(true)}>{L.declineQuote}</button>
            </>
          ) : (
            <>
              <button type="button" className="btn" disabled={answer.isPending} onClick={() => answer.mutate('declined')}>{L.declineQuote}</button>
              <button type="button" className="btn ghost" onClick={() => setDeclining(false)}>{L.back}</button>
            </>
          )}
        </div>
      </>
    );
  }
  return (
    <motion.section className="sec quote-answer" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.35, ease }}>
      <h3>{L.yourAnswer}</h3>
      {body}
    </motion.section>
  );
}

// page-only strings
const PAGE = {
  en: {
    from: (doc: string, n: string) => `${doc} ${n} from`, howToPay: 'How to pay', recipient: 'Recipient', copy: 'Copy', copied: 'copied',
    selectToCopy: 'Select the text to copy it', questions: (who: string) => `Questions? Reply to the email or write to ${who}.`, sentWith: 'Sent with SmartBills',
    yourAnswer: 'Your answer', back: 'Back',
  },
  et: {
    from: (doc: string, n: string) => `${doc} ${n}, saatja`, howToPay: 'Kuidas maksta', recipient: 'Saaja', copy: 'Kopeeri', copied: 'kopeeritud',
    selectToCopy: 'Kopeerimiseks vali tekst', questions: (who: string) => `Küsimused? Vasta e-kirjale või kirjuta: ${who}.`, sentWith: 'Saadetud SmartBillsiga',
    yourAnswer: 'Teie vastus', back: 'Tagasi',
  },
} as const;
