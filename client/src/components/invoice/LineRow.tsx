import { useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { formatMoney, nameKey, qtyText, type InvoiceLine, type Item } from '@smartbills/shared';
import { Icon, Money, MoneyInput, NumberInput, ease } from '../ui';

interface Props {
  line: InvoiceLine;
  items: Item[];
  currency: string;
  autoFocus?: boolean;
  onPatch: (patch: Partial<InvoiceLine>) => void;
  onRemove: () => void;
  // on blur of description/rate: link or create the item
  onCommit: () => void;
  // > 0 means the amount is the children's sum
  childCount?: number;
  totalCents: number;
  onAddSub?: () => void;
  stock?: { text: string; short: boolean };
}

export function LineRow({ line, items, currency, autoFocus, onPatch, onRemove, onCommit, childCount = 0, totalCents, onAddSub, stock }: Props) {
  const isChild = !!line.parentId;
  const isParent = childCount > 0;
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const descId = `d-${line.id}`;
  const qtyId = `q-${line.id}`;

  const typed = line.description.trim();
  const q = nameKey(line.description);
  const matches = useMemo(() => items.filter((i) => !q || nameKey(i.name).includes(q)).slice(0, 7), [items, q]);
  const exact = !!q && items.some((i) => nameKey(i.name) === q);
  const linked = (!!line.itemId && items.some((i) => i.id === line.itemId)) || exact;
  const showNewHint = !!q && !exact;
  const show = open && (matches.length > 0 || showNewHint);

  const tag = childCount > 0
    ? { kind: '', text: '' }
    : linked
    ? { kind: 'linked', text: '✓ In your items' }
    : typed
      ? { kind: 'new', text: line.rateCents > 0 ? 'New item' : 'Add a rate to save it' }
      : { kind: '', text: '' };

  useEffect(() => setIdx(0), [q]);

  // keep the dropdown stuck to the input on scroll
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const el = document.getElementById(descId);
      if (el) setRect(el.getBoundingClientRect());
    };
    place();
    addEventListener('scroll', place, true);
    addEventListener('resize', place);
    return () => {
      removeEventListener('scroll', place, true);
      removeEventListener('resize', place);
    };
  }, [open, descId]);

  const pick = (it: Item) => {
    onPatch({ description: it.name, rateCents: it.priceCents, itemId: it.id });
    setOpen(false);
    requestAnimationFrame(() => {
      const qty = document.getElementById(qtyId) as HTMLInputElement | null;
      qty?.focus();
      qty?.select();
    });
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!show || !matches.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setIdx((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      pick(matches[idx]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const commitSoon = () => setTimeout(onCommit, 60);

  return (
    <motion.div
      className={`item-row ${isChild ? 'child' : ''} ${isParent ? 'parent' : ''}`}
      initial={{ height: 0, opacity: 0, x: -14 }}
      animate={{ height: 'auto', opacity: 1, x: 0 }}
      exit={{ height: 0, opacity: 0, x: -14 }}
      transition={{ duration: 0.35, ease }}
    >
      <div className="row-in">
        <input
          id={descId}
          className="in"
          aria-label="Description"
          placeholder={isChild ? 'Sub-item, e.g. red apple' : isParent ? 'Group name' : 'Type or pick an item'}
          autoComplete="off"
          autoFocus={autoFocus}
          value={line.description}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setOpen(true);
            const description = e.target.value;
            const linkedItem = items.find((i) => i.id === line.itemId);
            // renaming unlinks, so the new name can become a new item
            const itemId = linkedItem && nameKey(linkedItem.name) !== nameKey(description) ? null : line.itemId;
            onPatch({ description, itemId });
          }}
          onKeyDown={onKey}
          onBlur={() => {
            setOpen(false);
            commitSoon();
          }}
        />
        {isParent ? (
          <span className="sum-note">Sum of {childCount} sub-item{childCount > 1 ? 's' : ''}</span>
        ) : (
          <>
            <NumberInput id={qtyId} aria-label="Quantity" value={line.qty} onValue={(qty) => onPatch({ qty })} />
            <MoneyInput aria-label="Rate" cents={line.rateCents} onCents={(rateCents) => onPatch({ rateCents })} onBlur={commitSoon} />
          </>
        )}
        <motion.button
          type="button" className="del" whileHover={{ rotate: 90 }} onClick={onRemove}
          aria-label={isParent ? 'Remove line and its sub-items' : 'Remove line'}
        >
          <Icon.x />
        </motion.button>
        <div className="meta">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={tag.text}
              className={`tag ${tag.kind}`}
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 500, damping: 26 }}
            >
              {tag.text}
            </motion.span>
          </AnimatePresence>
          {stock && <span className={`tag stock ${stock.short ? 'short' : ''}`} title={stock.short ? 'Sending will take stock below zero' : undefined}>{stock.text}</span>}
          {onAddSub && (
            <button type="button" className="sub-add" onClick={onAddSub}>
              + Sub-item
            </button>
          )}
          <span className="amt"><Money cents={totalCents} currency={currency} /></span>
        </div>
      </div>

      {createPortal(
        <AnimatePresence>
          {show && rect && (
            <motion.div
              className="suggest"
              role="listbox"
              style={{ left: rect.left, top: rect.bottom + 6, width: Math.max(rect.width, 280) }}
              initial={{ opacity: 0, y: -6, scaleY: 0.96 }}
              animate={{ opacity: 1, y: 0, scaleY: 1 }}
              exit={{ opacity: 0, y: -4, transition: { duration: 0.12 } }}
              transition={{ duration: 0.2, ease }}
            >
              {matches.map((it, k) => (
                <button
                  key={it.id}
                  type="button"
                  role="option"
                  aria-selected={k === idx}
                  className={k === idx ? 'on' : ''}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(it);
                  }}
                >
                  <span>{highlight(it.name, typed)}</span>
                  <span className="p">
                    {formatMoney(it.priceCents, currency)}{it.unit ? ` / ${it.unit}` : ''}
                    {it.trackStock && <em className={`stk ${it.stockQty <= 0 ? 'out' : ''}`}> · {qtyText(it.stockQty)} in stock</em>}
                  </span>
                </button>
              ))}
              {showNewHint && <div className="new">“{typed}” is new. It will be saved to Items once it has a rate.</div>}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </motion.div>
  );
}

function highlight(name: string, q: string): ReactNode {
  if (!q) return name;
  const i = name.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return name;
  return (
    <>
      {name.slice(0, i)}
      <mark>{name.slice(i, i + q.length)}</mark>
      {name.slice(i + q.length)}
    </>
  );
}
