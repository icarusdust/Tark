import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  INTERVALS, INTERVAL_LABEL, formatDate, nextRunDate, todayISO, type Interval, type RecurringInput, type RecurringProfile,
} from '@smartbills/shared';
import { ConfirmButton, Segmented, SidePanel, riseItem } from '../ui';

// with `profile` it edits, without it creates from the open invoice
export function RepeatPanel({ open, onClose, profile, clientName, clientEmail, busy, onSave, onDelete, error }: {
  open: boolean;
  onClose: () => void;
  profile?: RecurringProfile | null;
  clientName: string | null;
  clientEmail: string | null;
  busy: boolean;
  error?: string;
  onSave: (input: RecurringInput) => void;
  onDelete?: () => void;
}) {
  const initial = (): RecurringInput & { ends: boolean } => ({
    interval: profile?.interval ?? 'month',
    nextRun: profile?.nextRun && profile.nextRun >= todayISO() ? profile.nextRun : nextRunDate(todayISO(), 'month'),
    autoSend: profile?.autoSend ?? false,
    endAfter: profile?.endAfter ?? 12,
    ends: profile ? profile.endAfter !== null : false,
  });
  const [f, setF] = useState(initial);
  useEffect(() => {
    if (open) setF(initial());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, profile?.id]);

  const upcoming: string[] = [];
  const anchor = Number(f.nextRun.slice(8, 10));
  for (let d = f.nextRun, i = 0; i < 4 && /^\d{4}-\d{2}-\d{2}$/.test(d); i++) {
    if (f.ends && f.endAfter !== null && i + (profile?.runs ?? 0) >= f.endAfter) break;
    upcoming.push(d);
    d = nextRunDate(d, f.interval, anchor);
  }

  const save = () => onSave({ interval: f.interval, nextRun: f.nextRun, autoSend: f.autoSend && !!clientEmail, endAfter: f.ends ? f.endAfter : null });

  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title={profile ? 'Repeating invoice' : 'Repeat this invoice'}
      sub={`A new invoice for ${clientName ?? 'this client'} with the same lines and amounts, on a schedule.`}
      footer={
        <>
          {profile && onDelete && <ConfirmButton label="Delete" confirmLabel="Delete schedule" onConfirm={onDelete} />}
          <span className="sp" />
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : profile ? 'Save schedule' : 'Start repeating'}</button>
        </>
      }
    >
      <motion.div className="f" variants={riseItem}>
        How often
        <Segmented<Interval>
          label="How often" layoutId="repeat-interval" value={f.interval}
          onChange={(interval) => setF({ ...f, interval })}
          options={INTERVALS.map((i) => ({ value: i, label: INTERVAL_LABEL[i].replace('Every ', '').replace(/^\w/, (c) => c.toUpperCase()) }))}
        />
      </motion.div>
      <motion.label className="f" variants={riseItem}>
        {profile ? 'Next invoice on' : 'First invoice on'}
        <input className="in" type="date" min={todayISO()} value={f.nextRun} onChange={(e) => e.target.value && setF({ ...f, nextRun: e.target.value })} />
      </motion.label>
      <motion.div className="f" variants={riseItem}>
        Ends
        <div className="row-gap">
          <label className="check"><input type="radio" name="ends" checked={!f.ends} onChange={() => setF({ ...f, ends: false })} />Never</label>
          <label className="check">
            <input type="radio" name="ends" checked={f.ends} onChange={() => setF({ ...f, ends: true })} />After
            <input
              className="in num-small" type="number" min={1} max={1000} value={f.endAfter ?? 12} disabled={!f.ends}
              onChange={(e) => setF({ ...f, endAfter: Math.max(1, Math.min(1000, Number(e.target.value) || 1)) })}
            />
            invoices
          </label>
        </div>
      </motion.div>
      <motion.div className="f" variants={riseItem}>
        When it’s made
        <label className="check">
          <input type="radio" name="send" checked={!f.autoSend} onChange={() => setF({ ...f, autoSend: false })} />
          Leave a draft for me to check and send
        </label>
        <label className={`check ${clientEmail ? '' : 'disabled'}`}>
          <input type="radio" name="send" checked={f.autoSend} disabled={!clientEmail} onChange={() => setF({ ...f, autoSend: true })} />
          Send it to {clientEmail ?? 'the client'} automatically
        </label>
        {!clientEmail && <p className="hint" style={{ margin: 0 }}>Add an email to this client to send automatically.</p>}
      </motion.div>
      <motion.div className="sec soft" variants={riseItem}>
        <h3>Coming up</h3>
        <p className="hint" style={{ margin: '-4px 0 8px' }}>
          {f.ends && f.endAfter !== null
            ? (() => {
                const left = Math.max(0, f.endAfter - (profile?.runs ?? 0));
                return left > upcoming.length ? `The next ${upcoming.length} of ${left} invoices.` : `${left === 1 ? 'The only invoice' : `All ${left} invoices`} left in this schedule.`;
              })()
            : `The next ${upcoming.length} dates. It keeps going until you pause or delete it.`}
        </p>
        {upcoming.length ? (
          <ol className="upcoming">
            {upcoming.map((d, i) => (
              <motion.li key={d} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}>
                {formatDate(d)}
              </motion.li>
            ))}
          </ol>
        ) : (
          <p className="hint" style={{ margin: 0 }}>No more invoices with these settings.</p>
        )}
        <p className="hint">Each invoice is made on its date, as long as SmartBills is running that day.</p>
      </motion.div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </SidePanel>
  );
}
