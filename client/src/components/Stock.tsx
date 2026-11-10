import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { formatDate, formatMoney, qtyText, stockLevel, type Item, type StockMove } from '@smartbills/shared';
import { MoneyInput, Segmented, ease } from './ui';
import { useToast } from './Toast';
import { useCan, useStockChange, useStockHistory } from '../lib/queries';

export function StockBadge({ item }: { item: Pick<Item, 'trackStock' | 'stockQty' | 'lowStockAt' | 'unit'> }) {
  const level = stockLevel(item);
  const qty = `${qtyText(item.stockQty)}${item.unit ? ` ${item.unit}` : ''}`;
  return (
    <span className={`stock-badge ${level}`}>
      {level === 'out' ? (item.stockQty < 0 ? `${qty} (oversold)` : 'Out of stock') : level === 'low' ? `Low · ${qty}` : qty}
    </span>
  );
}

// empty -> null, accepts a decimal comma
export function OptionalQty({ id, value, onValue, placeholder, allowNegative = false, autoFocus }: {
  id: string; value: number | null; onValue: (v: number | null) => void; placeholder?: string; allowNegative?: boolean; autoFocus?: boolean;
}) {
  const [text, setText] = useState(value === null ? '' : String(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(value === null ? '' : String(value));
  }, [value, focused]);
  return (
    <input
      className="in num" id={id} inputMode="decimal" value={text} placeholder={placeholder} autoFocus={autoFocus}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onChange={(e) => {
        setText(e.target.value);
        const t = e.target.value.replace(',', '.').trim();
        const n = Number(t);
        onValue(t === '' || t === '-' || !Number.isFinite(n) || (!allowNegative && n < 0) ? null : n);
      }}
    />
  );
}

const MOVE_TEXT: Record<StockMove['kind'], (m: StockMove) => string> = {
  sale: (m) => `Sold on ${m.label}`,
  return: (m) => `Credited on ${m.label}`,
  receive: (m) => (m.label ? `Delivery from ${m.label}` : 'Delivery'),
  count: (m) => (m.label ? `Counted · ${m.label}` : 'Counted'),
  adjust: (m) => (m.label ? `Corrected · ${m.label}` : 'Corrected'),
};
const REASONS = ['Damaged', 'Used ourselves', 'Lost', 'Found', 'Returned to supplier'];

export function StockSection({ item, currency }: { item: Item; currency: string }) {
  const canWrite = useCan('invoices.write');
  const change = useStockChange();
  const history = useStockHistory(item.id);
  const toast = useToast();
  const [form, setForm] = useState<null | 'receive' | 'adjust'>(null);
  const [all, setAll] = useState(false);

  // delivery
  const [inQty, setInQty] = useState<number | null>(null);
  const [cost, setCost] = useState(0);
  const [supplier, setSupplier] = useState('');
  const [note, setNote] = useState('');
  // count / correction
  const [mode, setMode] = useState<'count' | 'adjust'>('count');
  const [adjQty, setAdjQty] = useState<number | null>(null);
  const [reason, setReason] = useState('');

  const open = (f: 'receive' | 'adjust') => {
    setForm(form === f ? null : f);
    setInQty(null); setCost(item.costCents ?? 0); setSupplier(''); setNote('');
    setMode('count'); setAdjQty(null); setReason('');
  };
  const unit = item.unit ? ` ${item.unit}` : '';

  const receive = () => {
    if (!inQty || inQty <= 0) return toast('Enter how many arrived');
    change.mutate(
      { id: item.id, receive: { qty: inQty, costCents: cost > 0 ? cost : null, supplier, note } },
      { onSuccess: (x) => { toast(`+${qtyText(inQty)}${unit} received. ${qtyText(x.stockQty)}${unit} in stock.`); setForm(null); }, onError: (e) => toast(e.message) },
    );
  };
  const adjust = () => {
    if (adjQty === null || (mode === 'adjust' && adjQty === 0)) return toast(mode === 'count' ? 'Enter how many you counted' : 'Enter how many to add or remove');
    if (mode === 'adjust' && !reason.trim()) return toast('Add a reason, so the history explains it');
    change.mutate(
      { id: item.id, adjust: { mode, qty: adjQty, reason } },
      { onSuccess: (x) => { toast(`Stock is now ${qtyText(x.stockQty)}${unit}`); setForm(null); }, onError: (e) => toast(e.message) },
    );
  };

  const moves = history.data ?? [];
  const shown = all ? moves : moves.slice(0, 6);
  const value = item.costCents !== null && item.stockQty > 0 ? Math.round(item.costCents * item.stockQty) : null;

  return (
    <div className="stock-box">
      <div className="stock-now">
        <div>
          <small>In stock</small>
          <motion.b key={item.stockQty} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease }}>
            {qtyText(item.stockQty)}<span>{unit}</span>
          </motion.b>
        </div>
        {stockLevel(item) !== 'ok' && <StockBadge item={{ ...item, unit: '' }} />}
      </div>
      {item.costCents !== null && (
        <p className="stock-cost">
          Average purchase price <b>{formatMoney(item.costCents, currency)}</b>
          {value !== null && <> · stock value <b>{formatMoney(value, currency)}</b></>}
        </p>
      )}

      {canWrite && (
        <div className="stock-actions">
          <button type="button" className={`btn small ${form === 'receive' ? 'primary' : ''}`} onClick={() => open('receive')}>+ Add delivery</button>
          <button type="button" className={`btn small ${form === 'adjust' ? 'primary' : ''}`} onClick={() => open('adjust')}>Count or correct</button>
        </div>
      )}

      <AnimatePresence initial={false} mode="wait">
        {form === 'receive' && (
          <motion.div key="receive" className="stock-form" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22, ease }}>
            <div className="grid2">
              <label className="f">Quantity received<OptionalQty id="s-in" value={inQty} onValue={setInQty} placeholder={`e.g. 20${unit}`} autoFocus /></label>
              <label className="f">Price paid per unit<MoneyInput id="s-cost" cents={cost} onCents={setCost} /></label>
              <label className="f full">Supplier<input className="in" id="s-supplier" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Optional" /></label>
              <label className="f full">Note<input className="in" id="s-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Delivery note number, batch…" /></label>
            </div>
            <p className="hint" style={{ margin: 0 }}>The price is excl. VAT and updates the average purchase price. Leave it at 0 if you don’t know it.</p>
            <div className="stock-form-btns">
              <button type="button" className="btn small" onClick={() => setForm(null)}>Cancel</button>
              <button type="button" className="btn small primary" onClick={receive} disabled={change.isPending}>Add to stock</button>
            </div>
          </motion.div>
        )}
        {form === 'adjust' && (
          <motion.div key="adjust" className="stock-form" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22, ease }}>
            <Segmented<'count' | 'adjust'>
              label="Kind of change" layoutId="stock-mode" value={mode} onChange={(m) => { setMode(m); setAdjQty(null); }}
              options={[{ value: 'count', label: 'I counted' }, { value: 'adjust', label: 'Add or remove' }]}
            />
            <label className="f">
              {mode === 'count' ? 'How many are there now?' : 'How many to add (e.g. 3) or remove (e.g. −2)?'}
              <OptionalQty id="s-adj" value={adjQty} onValue={setAdjQty} allowNegative={mode === 'adjust'} placeholder={mode === 'count' ? qtyText(item.stockQty) : '-2'} autoFocus />
            </label>
            {mode === 'count' && adjQty !== null && adjQty !== item.stockQty && (
              <p className="hint" style={{ margin: 0 }}>
                That’s {adjQty > item.stockQty ? '+' : ''}{qtyText(adjQty - item.stockQty)}{unit} compared with SmartBills’ count.
              </p>
            )}
            <label className="f">
              Reason{mode === 'count' ? ' (optional)' : ''}
              <input className="in" id="s-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={mode === 'count' ? 'Monthly count' : 'Damaged, used ourselves…'} />
            </label>
            {mode === 'adjust' && (
              <div className="reason-chips">
                {REASONS.map((r) => <button key={r} type="button" className={`chip ${reason === r ? 'on' : ''}`} onClick={() => setReason(r)}>{r}</button>)}
              </div>
            )}
            <div className="stock-form-btns">
              <button type="button" className="btn small" onClick={() => setForm(null)}>Cancel</button>
              <button type="button" className="btn small primary" onClick={adjust} disabled={change.isPending}>Save</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="stock-hist">
        <h4>Stock history</h4>
        {history.isLoading ? (
          <p className="hint" style={{ margin: 0 }}>Loading…</p>
        ) : !moves.length ? (
          <p className="hint" style={{ margin: 0 }}>No changes yet. Deliveries, counts and sent invoices show up here.</p>
        ) : (
          <ol>
            {shown.map((m) => (
              <li key={m.id} className={`mv-${m.kind}`}>
                <span className="what">
                  <b>{MOVE_TEXT[m.kind](m)}</b>
                  <small>{formatDate(m.at.slice(0, 10))}{m.actor ? ` · ${m.actor}` : ''}{m.note ? ` · ${m.note}` : ''}</small>
                </span>
                <span className={`q ${m.qty < 0 ? 'minus' : 'plus'}`}>{m.qty > 0 ? '+' : '−'}{qtyText(Math.abs(m.qty))}</span>
                <span className="after">{qtyText(m.stockAfter)}</span>
              </li>
            ))}
          </ol>
        )}
        {moves.length > 6 && (
          <button type="button" className="link" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${moves.length}`}</button>
        )}
      </div>
    </div>
  );
}
