import { useEffect, useRef, useState, type ReactNode, type InputHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { animate, motion, useReducedMotion } from 'framer-motion';
import { ACCENT_KEYS, ACCENTS, money, type Accent, type Language } from '@smartbills/shared';
import { centsToInput, hue, initials, parseMoney } from '../lib/format';

export const spring = { type: 'spring', stiffness: 420, damping: 32 } as const;
export const ease: [number, number, number, number] = [0.2, 0.8, 0.2, 1];

// segmented control
export interface SegOption<T extends string> { value: T; label: ReactNode; disabled?: boolean }
export function Segmented<T extends string>(props: {
  options: SegOption<T>[]; value: T; onChange: (v: T) => void; layoutId: string; label: string; tone?: string; className?: string;
}) {
  const { options, value, onChange, layoutId, label, tone, className = '' } = props;
  return (
    <div className={`seg ${className}`} role="group" aria-label={label} data-tone={tone}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" aria-pressed={on} disabled={o.disabled} onClick={() => !on && onChange(o.value)}>
            {on && <motion.span layoutId={layoutId} className="thumb" transition={spring} />}
            <span className="seg-label">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

// animated money
export function Money({ cents, currency, lang = 'en' }: { cents: number; currency: string; lang?: Language }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(cents);
  const current = useRef(cents);
  useEffect(() => {
    if (reduce) {
      current.current = cents;
      setShown(cents);
      return;
    }
    const controls = animate(current.current, cents, {
      duration: 0.6,
      ease,
      onUpdate: (v) => {
        current.current = v;
        setShown(v);
      },
    });
    return () => controls.stop();
  }, [cents, reduce]);
  return <>{money(Math.round(shown), currency, lang)}</>;
}

// inputs that keep raw text while typing
type BaseInput = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>;

export function MoneyInput({ cents, onCents, ...rest }: BaseInput & { cents: number; onCents: (c: number) => void }) {
  const [text, setText] = useState(centsToInput(cents));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(centsToInput(cents));
  }, [cents]);
  return (
    <input
      {...rest}
      className={`in num ${rest.className ?? ''}`}
      inputMode="decimal"
      value={text}
      onFocus={(e) => { focused.current = true; rest.onFocus?.(e); }}
      onChange={(e) => { setText(e.target.value); onCents(parseMoney(e.target.value)); }}
      onBlur={(e) => { focused.current = false; setText(centsToInput(cents)); rest.onBlur?.(e); }}
    />
  );
}

export function NumberInput({ value, onValue, ...rest }: BaseInput & { value: number; onValue: (v: number) => void }) {
  const fmt = (v: number) => (Number.isFinite(v) ? String(v) : '');
  const [text, setText] = useState(fmt(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(fmt(value));
  }, [value]);
  return (
    <input
      {...rest}
      className={`in num ${rest.className ?? ''}`}
      inputMode="decimal"
      value={text}
      onFocus={(e) => { focused.current = true; rest.onFocus?.(e); }}
      onChange={(e) => {
        setText(e.target.value);
        const v = parseFloat(e.target.value.replace(',', '.'));
        onValue(Number.isFinite(v) ? Math.max(0, v) : 0);
      }}
      onBlur={(e) => { focused.current = false; setText(fmt(value)); rest.onBlur?.(e); }}
    />
  );
}

// side panel
// never wait for the exit animation: closed panels stop taking clicks right away, unmount after slide-out (or a timeout if the animation stalls)
export function SidePanel(props: { open: boolean; onClose: () => void; side?: 'left' | 'right'; title: string; sub?: string; children: ReactNode; footer?: ReactNode; }) {
  const { open, onClose, side = 'right', title, sub, children, footer } = props;
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) { setMounted(true); return; }
    const t = setTimeout(() => setMounted(false), 700);
    return () => clearTimeout(t);
  }, [open]);
  useEffect(() => { if (!open) return; const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', onKey); return () => removeEventListener('keydown', onKey); }, [open, onClose]);
  if (!open && !mounted) return null;
  const off = side === 'right' ? '104%' : '-104%';
  const live = { pointerEvents: open ? 'auto' : 'none' } as const;
  return createPortal(
    <>
      <motion.div className="scrim" style={live} onClick={open ? onClose : undefined} aria-hidden="true"
        initial={{ opacity: 0 }} animate={{ opacity: open ? 1 : 0 }} transition={{ duration: 0.2 }} />
      <motion.aside className={`drawer ${side}`} style={live} role="dialog" aria-label={title} aria-hidden={!open}
        initial={{ x: off }} animate={{ x: open ? 0 : off }} transition={{ type: 'spring', stiffness: 320, damping: 34 }}
        onAnimationComplete={() => { if (!open) setMounted(false); }}>
        <h2>{title}</h2>{sub && <p className="sub">{sub}</p>}
        <motion.div className="body" initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.035, delayChildren: 0.08 } } }}>{children}</motion.div>
        {footer && <div className="foot">{footer}</div>}
      </motion.aside>
    </>, document.body);
}
export const riseItem = { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: { duration: 0.4, ease } } };
export const staggerList = { hidden: {}, show: { transition: { staggerChildren: 0.045 } } };

// two-click delete
export function ConfirmButton({ label, confirmLabel, onConfirm, className = '' }: { label: string; confirmLabel: string; onConfirm: () => void; className?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button type="button" className={`btn danger ${armed ? 'armed' : ''} ${className}`} onClick={() => (armed ? onConfirm() : setArmed(true))}>
      {armed ? confirmLabel : label}
    </button>
  );
}

export function Avatar({ name }: { name: string }) {
  const h = hue(name);
  return (
    <div className="avatar" style={{ background: `hsl(${h} 70% 88%)`, color: `hsl(${h} 60% 28%)` }} aria-hidden="true">
      {initials(name)}
    </div>
  );
}

export function Swatches({ value, onChange, disabled }: { value: Accent; onChange: (a: Accent) => void; disabled?: boolean }) {
  return (
    <div className="swatches" role="group" aria-label="Invoice colour">
      {ACCENT_KEYS.map((k) => (
        <motion.button
          key={k} type="button" className="sw" aria-label={k} aria-pressed={value === k} disabled={disabled}
          style={{ background: ACCENTS[k] }} onClick={() => onChange(k)}
          whileHover={{ scale: 1.12 }} whileTap={{ scale: 0.92 }} animate={{ scale: value === k ? 1.12 : 1 }} transition={spring}
        />
      ))}
    </div>
  );
}

export function PageMotion({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <motion.section className={`page ${className}`} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.35, ease }}>
      {children}
    </motion.section>
  );
}

export function PageState({ error, label = 'Loading…' }: { error?: unknown; label?: string }) {
  if (error) {
    return (
      <div className="state">
        <b>{(error as { status?: number }).status === 0 ? 'Can’t reach the server' : 'This page couldn’t load'}</b>
        {(error as Error).message || 'Check that the API is running on port 4000.'}
      </div>
    );
  }
  return <div className="state">{label}</div>;
}

// icons
const S = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, 'aria-hidden': true } as const;
export const Icon = {
  plus: () => <svg {...S} strokeWidth={2.4}><path d="M12 5v14M5 12h14" /></svg>,
  list: () => <svg {...S}><path d="M4 6h16M4 12h16M4 18h10" /></svg>,
  download: () => <svg {...S}><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></svg>,
  copy: () => <svg {...S}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></svg>,
  search: () => <svg {...S}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>,
  x: () => <svg {...S} width={14} height={14} strokeWidth={2.4}><path d="M6 6l12 12M18 6L6 18" /></svg>,
  rows: () => <svg {...S}><path d="M3 7h18M3 12h18M3 17h12" /></svg>,
  send: () => <svg {...S}><path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4 20-7Z" /></svg>,
  repeat: () => <svg {...S}><path d="M17 2l4 4-4 4" /><path d="M3 11v-1a4 4 0 0 1 4-4h14" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v1a4 4 0 0 1-4 4H3" /></svg>,
  export: () => <svg {...S}><path d="M12 15V3" /><path d="m7 8 5-5 5 5" /><path d="M20 15v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-4" /></svg>,
  code: () => <svg {...S}><path d="m8 8-4 4 4 4" /><path d="m16 8 4 4-4 4" /><path d="m13.5 5-3 14" /></svg>,
  clock: () => <svg {...S}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>,
};

export function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="search">
      <Icon.search />
      <input className="in" placeholder={label} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

// switch
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className={`switch ${checked ? 'on' : ''}`} disabled={disabled} onClick={() => onChange(!checked)}>
      <motion.span className="knob" layout transition={spring} />
    </button>
  );
}
