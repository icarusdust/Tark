import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  LANGUAGE_LABEL, T, invoiceColor, calcTotals, defaultEmail, isEmail, money, type ClientSnapshot, type Company, type Invoice,
} from '@smartbills/shared';
import { SidePanel, riseItem } from '../ui';
import { useToast } from '../Toast';
import { useSendInvoice, useSetStatus } from '../../lib/queries';

interface Props {
  open: boolean;
  onClose: () => void;
  inv: Invoice;
  from: Company;
  to: ClientSnapshot | null;
  nextNumber: string;
  // flush autosave before the server finalises
  beforeSend: () => Promise<void>;
  onDone: (inv: Invoice) => void;
}

export function SendPanel({ open, onClose, inv, from, to, nextNumber, beforeSend, onDone }: Props) {
  const send = useSendInvoice();
  const mark = useSetStatus();
  const toast = useToast();
  const draft = inv.status === 'draft';
  const number = inv.number ?? nextNumber;
  const credit = inv.kind === 'credit';
  const quote = inv.kind === 'quote';
  const L = T[inv.language ?? 'en'];
  const t = calcTotals(inv);
  const amount = money(credit ? -t.totalCents : inv.status === 'paid' || quote ? t.totalCents : t.dueCents, inv.currency, inv.language);
  const doc = credit ? 'credit note' : quote ? 'quote' : inv.prepayment ? 'prepayment invoice' : 'invoice';

  const defaults = () => ({
    to: to?.email ?? '',
    cc: '',
    ...defaultEmail({ ...inv, number }, from.name, to),
    copyMe: false,
  });
  const [form, setForm] = useState(defaults);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setForm(defaults());
      setError('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const busy = send.isPending || mark.isPending;

  const submit = async () => {
    if (!isEmail(form.to)) {
      setError('Enter the client’s email address.');
      document.getElementById('send-to')?.focus();
      return;
    }
    const ccBad = form.cc.split(/[,;\s]+/).filter(Boolean).find((x) => !isEmail(x));
    if (ccBad) {
      setError(`“${ccBad}” isn’t an email address.`);
      return;
    }
    setError('');
    await beforeSend();
    send.mutate(
      { id: inv.id, input: { ...form, expectedNumber: draft ? nextNumber : null } },
      {
        onSuccess: (r) => {
          toast(`${r.number} sent to ${form.to}`);
          onDone(r);
        },
        onError: (e) => setError(e.message),
      },
    );
  };

  const markOnly = async () => {
    await beforeSend();
    mark.mutate(
      { id: inv.id, status: 'sent' },
      {
        onSuccess: (r) => {
          toast(`${r.number} marked as sent`);
          onDone(r);
        },
        onError: (e) => setError(e.message),
      },
    );
  };

  const field = (k: 'to' | 'cc' | 'subject', label: string, placeholder = '') => (
    <motion.label className="f" variants={riseItem}>
      {label}
      <input
        className="in"
        id={`send-${k}`}
        value={form[k]}
        placeholder={placeholder}
        type={k === 'subject' ? 'text' : 'email'}
        multiple={k === 'cc'}
        onChange={(e) => setForm({ ...form, [k]: e.target.value })}
      />
    </motion.label>
  );

  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title={draft ? `Send ${doc}` : 'Send again'}
      sub={draft
        ? `Sending gives this ${doc} the number ${nextNumber} and locks it.${credit ? ' The original invoice’s balance goes down by the same amount.' : quote ? ' The client can accept it online from the email.' : ''} Written in ${LANGUAGE_LABEL[inv.language ?? 'en']}.`
        : 'This sends a new email with its own open and view tracking.'}
      footer={
        <>
          {draft && (
            <button type="button" className="btn ghost" onClick={markOnly} disabled={busy}>
              Mark as sent without email
            </button>
          )}
          <span className="sp" />
          <button type="button" className="btn primary" onClick={submit} disabled={busy}>
            {send.isPending ? 'Sending…' : `Send ${doc}`}
          </button>
        </>
      }
    >
      {field('to', 'To', 'client@example.com')}
      {!to?.email && (
        <motion.p className="hint" variants={riseItem} style={{ margin: 0 }}>
          This client has no email saved. Add one on the Clients page to fill this in next time.
        </motion.p>
      )}
      {field('cc', 'Cc (optional)', 'name@example.com, other@example.com')}
      {field('subject', 'Subject')}
      <motion.label className="f" variants={riseItem}>
        Message
        <textarea className="in" id="send-message" rows={7} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
      </motion.label>
      <motion.label className="check" variants={riseItem}>
        <input type="checkbox" id="send-copy" checked={form.copyMe} onChange={(e) => setForm({ ...form, copyMe: e.target.checked })} />
        Send me a copy
      </motion.label>

      {error && (
        <motion.p className="form-error" role="alert" initial={{ x: 0 }} animate={{ x: [0, -8, 8, -5, 5, 0] }} transition={{ duration: 0.4 }}>
          {error}
        </motion.p>
      )}

      <motion.div className="mail-preview" variants={riseItem} aria-label="Email preview">
        <div className="mp-head">
          <small>From</small> {from.name} via SmartBills
          <br />
          <small>Subject</small> {form.subject || '—'}
        </div>
        <div className="mp-body">
          <div className="mp-bar" style={{ background: invoiceColor(inv) }} />
          <div className="mp-amount" style={{ color: invoiceColor(inv) }}>{amount}</div>
          <p>{form.message.split('\n').slice(0, 4).join(' ').slice(0, 180)}{form.message.length > 180 ? '…' : ''}</p>
          <span className="mp-btn" style={{ background: invoiceColor(inv) }}>{quote ? L.viewQuote : <>{credit ? L.viewCredit : L.viewInvoice} {number}</>}</span>
        </div>
        <p className="hint">You’ll see on this invoice when the email is opened and when the invoice is viewed online.</p>
      </motion.div>
    </SidePanel>
  );
}
