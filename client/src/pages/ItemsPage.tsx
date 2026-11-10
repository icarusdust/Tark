import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { formatMoney, nameKey, qtyText, stockLevel, type Item, type ItemFields } from '@smartbills/shared';
import { ConfirmButton, Icon, MoneyInput, PageMotion, PageState, SearchBox, SidePanel, Switch, ease } from '../components/ui';
import { useToast } from '../components/Toast';
import { OptionalQty, StockBadge, StockSection } from '../components/Stock';
import { useCan, useCompany, useDeleteItem, useItems, useSaveItem, useStockChange } from '../lib/queries';

const EMPTY: ItemFields = { name: '', unit: '', priceCents: 0, note: '', trackStock: false, lowStockAt: null };
const WEEK = 7 * 864e5;

export function ItemsPage() {
  const { data: items, error } = useItems();
  const currency = useCompany().data?.currency ?? 'EUR';
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Item | 'new' | null>(null);
  const [lowOnly, setLowOnly] = useState(false);
  const canWrite = useCan('invoices.write');

  const isFresh = (x: Item) => x.source === 'invoice' && Date.now() - Date.parse(x.createdAt) < WEEK;
  const isLow = (x: Item) => ['low', 'out'].includes(stockLevel(x));
  const lowCount = (items ?? []).filter(isLow).length;
  const list = (items ?? [])
    .filter((x) => !lowOnly || isLow(x))
    .filter((x) => !q || nameKey(`${x.name} ${x.unit}`).includes(nameKey(q)))
    .sort((a, b) => Number(isFresh(b)) - Number(isFresh(a)) || a.name.localeCompare(b.name));
  const maxUse = Math.max(1, ...(items ?? []).map((x) => x.usage));

  return (
    <PageMotion>
      <div className="page-head">
        <div>
          <h2>Items</h2>
          <p>Your price list. New descriptions you bill on an invoice are added here automatically.</p>
        </div>
        <div className="tools">
          <SearchBox value={q} onChange={setQ} label="Search items" />
          {canWrite && <button type="button" className="btn primary" onClick={() => setEditing('new')}><Icon.plus />Add item</button>}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {(lowCount > 0 || lowOnly) && (
          <motion.div key="low" className="notice low-stock" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
            <p>
              {lowCount === 0 ? 'Nothing is running low any more.' : <><b>{lowCount} item{lowCount > 1 ? 's' : ''}</b> {lowCount > 1 ? 'are' : 'is'} running low or out of stock.</>}
            </p>
            <button type="button" className="btn small" onClick={() => setLowOnly(!lowOnly)}>{lowOnly ? 'Show all items' : 'Show them'}</button>
          </motion.div>
        )}
      </AnimatePresence>

      {!items ? (
        <PageState error={error} />
      ) : (
        <div className="ilist">
          <div className="ihead"><span>Item</span><span className="unit">Unit</span><span className="r">Price</span><span className="stk">Stock</span><span className="used">Used</span><span /></div>
          {list.length === 0 && (
            <div className="empty" style={{ border: 0, borderRadius: 0 }}>
              <b>{items.length ? 'No items match' : 'No items yet'}</b>
              {items.length ? 'Try another word.' : 'Add one here, or type a new line on an invoice.'}
            </div>
          )}
          <motion.div initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.04 } } }}>
            <AnimatePresence initial={false}>
              {list.map((x) => (
                <motion.div
                  key={x.id}
                  className="irow"
                  layout="position"
                  variants={{ hidden: { opacity: 0, x: -12 }, show: { opacity: 1, x: 0 } }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.35, ease }}
                >
                  <div className="nm">
                    <b>{x.name}{isFresh(x) && <span className="fresh">From invoice</span>}</b>
                    <span>{x.note}</span>
                    {x.trackStock && <span className="stk-inline"><StockBadge item={x} /></span>}
                  </div>
                  <span className="unit">{x.unit || '—'}</span>
                  <span className="r">{formatMoney(x.priceCents, currency)}</span>
                  <span className="stk">{x.trackStock ? <StockBadge item={x} /> : <span className="muted">—</span>}</span>
                  <div className="used">
                    <span style={{ fontFamily: 'var(--f-mono)', fontSize: 12.5 }}>{x.usage}×</span>
                    <div className="usebar">
                      <motion.i
                        style={{ width: `${(x.usage / maxUse) * 100}%` }}
                        initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.9, ease, delay: 0.2 }}
                      />
                    </div>
                  </div>
                  {canWrite ? <button type="button" className="btn small" onClick={() => setEditing(x)}>Edit</button> : <span />}
                </motion.div>
              ))}
            </AnimatePresence>
          </motion.div>
        </div>
      )}

      <ItemPanel editing={editing} onClose={() => setEditing(null)} />
    </PageMotion>
  );
}

function ItemPanel({ editing, onClose }: { editing: Item | 'new' | null; onClose: () => void }) {
  const currency = useCompany().data?.currency ?? 'EUR';
  const save = useSaveItem();
  const del = useDeleteItem();
  const toast = useToast();
  const isNew = editing === 'new';
  const stockChange = useStockChange();
  const [form, setForm] = useState<ItemFields>(EMPTY);
  const [startQty, setStartQty] = useState('');
  // stock changes come back via the list
  const { data: items } = useItems();
  const current = editing && editing !== 'new' ? items?.find((i) => i.id === editing.id) ?? editing : null;
  const wasTracked = !!current?.trackStock;

  useEffect(() => {
    if (editing && editing !== 'new') {
      const { name, unit, priceCents, note, trackStock, lowStockAt } = editing;
      setForm({ name, unit, priceCents, note, trackStock, lowStockAt });
    } else setForm(EMPTY);
    setStartQty('');
  }, [editing]);

  const startNum = startQty.trim() === '' ? null : Number(startQty.replace(',', '.'));
  const submit = () => {
    if (!form.name.trim()) {
      toast('Give the item a name');
      return;
    }
    if (startNum !== null && !(Number.isFinite(startNum) && startNum >= 0)) {
      toast('Enter how many you have in stock, or leave it empty');
      return;
    }
    save.mutate(
      { id: isNew || !editing ? undefined : editing.id, data: form },
      {
        onSuccess: async (x) => {
          // as a count so it shows in the history
          if (form.trackStock && !wasTracked && startNum) {
            try {
              await stockChange.mutateAsync({ id: x.id, adjust: { mode: 'count', qty: startNum, reason: 'Starting stock' } });
            } catch (e) {
              toast(`Saved, but the starting stock wasn’t recorded: ${(e as Error).message}`);
              onClose();
              return;
            }
          }
          toast(isNew ? `${x.name} added` : 'Item saved');
          onClose();
        },
        onError: (e) => toast(e.message),
      },
    );
  };
  const rise = { hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } };

  return (
    <SidePanel
      open={!!editing}
      onClose={onClose}
      title={isNew ? 'New item' : 'Edit item'}
      sub={isNew ? 'Items show up as suggestions when you type a line on an invoice.' : 'A new price applies to new lines only. Existing invoices keep their rates.'}
      footer={
        <>
          {!isNew && editing && (
            <ConfirmButton
              label="Delete" confirmLabel="Confirm delete"
              onConfirm={() => del.mutate(editing.id, { onSuccess: () => { toast(`${editing.name} removed`); onClose(); }, onError: (e) => toast(e.message) })}
            />
          )}
          <span className="sp" />
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn primary" onClick={submit} disabled={save.isPending}>{isNew ? 'Add item' : 'Save'}</button>
        </>
      }
    >
      <motion.label className="f" variants={rise}>Item name
        <input className="in" id="i-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus placeholder="What you sell" />
      </motion.label>
      <motion.label className="f" variants={rise}>Unit
        <input className="in" id="i-unit" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="hour, page, piece…" />
      </motion.label>
      <motion.label className="f" variants={rise}>Price
        <MoneyInput id="i-price" cents={form.priceCents} onCents={(priceCents) => setForm((f) => ({ ...f, priceCents }))} />
      </motion.label>
      <motion.label className="f" variants={rise}>Internal note
        <textarea className="in" id="i-note" rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
      </motion.label>

      <motion.div className="sec soft stock-sec" variants={rise}>
        <div className="switch-row">
          <div>
            <b>Track stock</b>
            <p className="hint" style={{ margin: '2px 0 0' }}>Sent invoices take it out of stock, credit notes put it back. Leave off for services.</p>
          </div>
          <Switch checked={form.trackStock} onChange={(trackStock) => setForm({ ...form, trackStock })} label="Track stock" />
        </div>
        <AnimatePresence initial={false}>
          {form.trackStock && (
            <motion.div key="stock" className="stock-fields" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.25, ease }}>
              <div className="grid2">
                {!wasTracked && (
                  <label className="f">In stock now
                    <input className="in" id="i-start" inputMode="decimal" value={startQty} onChange={(e) => setStartQty(e.target.value)} placeholder="0" />
                  </label>
                )}
                <label className="f">Warn at or below
                  <OptionalQty id="i-low" value={form.lowStockAt} placeholder="No warning" onValue={(lowStockAt) => setForm((f) => ({ ...f, lowStockAt }))} />
                </label>
              </div>
              {wasTracked && current && <StockSection item={current} currency={currency} />}
            </motion.div>
          )}
        </AnimatePresence>
        {!form.trackStock && wasTracked && current && (
          <p className="hint" style={{ margin: 0 }}>Saving stops counting stock. The last count ({qtyText(current.stockQty)}) and history are kept if you turn it back on.</p>
        )}
      </motion.div>
    </SidePanel>
  );
}
