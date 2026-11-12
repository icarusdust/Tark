import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, LayoutGroup, animate, motion, useInView, useReducedMotion, useScroll, useTransform, type Variants } from 'framer-motion';
import { ACCENTS, TEMPLATES, defaultCompanyFields, todayISO, type ClientSnapshot, type Company, type Invoice, type InvoiceTemplate } from '@smartbills/shared';
import { InvoicePaper } from '../components/invoice/InvoicePaper';
import { Eye } from '../components/invoice/Activity';
import { CompanyBadge } from '../components/AppShell';
import { useMe } from '../lib/queries';
import { SiteFooter } from '../components/SiteFooter';
import { Pricing } from '../components/Pricing';
import { ease } from '../components/ui';

// hero demo data
const demoFrom: Company = {
  logoUrl: null,
  ...defaultCompanyFields(),
  id: 'demo',
  name: 'Niall Studio',
  address: 'Vabriku 12\n10412 Tallinn',
  email: 'billing@nihalstudio.example',
  bank: 'LHV Pank',
  iban: 'EE47 7700 7710 0123 4567',
  bankAccounts: [{ id: 'lhv', bank: 'LHV Pank', iban: 'EE47 7700 7710 0123 4567', swift: 'LHVBEE22' }],
};
const demoTo: ClientSnapshot = { id: null, kind: 'company', name: 'Niall & Partners', contact: 'Eva Tamm', email: 'office@kaskpartners.example', address: 'Narva mnt 7\n10117 Tallinn', vat: 'EE101010101', language: 'et' };
const demoLines = [
  { id: 'a', itemId: null, description: 'Brand identity workshop', qty: 1, rateCents: 120000, parentId: null },
  { id: 'b', itemId: null, description: 'Menu design, per page', qty: 3, rateCents: 35000, parentId: null },
  { id: 'c', itemId: null, description: 'Product photography', qty: 6, rateCents: 8500, parentId: null },
];
const baseInvoice: Invoice = {
  id: 'demo', kind: 'invoice', number: null, status: 'draft', reference: null, language: 'en', creditFor: null, creditNotes: [], creditedCents: 0,
  acceptedAt: null, declinedAt: null, decidedBy: '', decisionNote: '', fromQuote: null, quoteInvoices: [], prepayment: false, prepaidCents: 0, prepaidRefs: [],
  remindersPaused: false, nextReminder: null, recurring: null, currency: 'EUR', issued: todayISO(), terms: 14, clientId: null, from: null, to: null,
  discountPct: 0, taxPct: 24, pricesIncludeVat: true, paidCents: 0, accent: 'cobalt', template: 'classic', notes: 'Thank you for your business.', lines: [],
  sentAt: null, paidAt: null, createdAt: '', updatedAt: '', activity: [], lastEmail: null,
};

// hero loop timings (ms): 3 lines, stamp, opened, hold
const BEATS = [900, 800, 800, 1100, 1300, 3200];

function HeroDemo() {
  const reduce = useReducedMotion();
  const [step, setStep] = useState(reduce ? 5 : 0);
  useEffect(() => {
    if (reduce) return;
    const t = setTimeout(() => setStep((s) => (s + 1) % BEATS.length), BEATS[step]);
    return () => clearTimeout(t);
  }, [step, reduce]);

  // 0 blank, 1-3 lines, 4 stamped, 5 opened
  const sent = step >= 4;
  const inv: Invoice = {
    ...baseInvoice,
    lines: demoLines.slice(0, Math.min(step, 3)),
    status: sent ? 'sent' : 'draft',
    number: sent ? 'INV-2026-014' : null,
  };

  return (
    <div className="demo" aria-label="An invoice being filled in, sent and opened">
      <InvoicePaper inv={inv} from={demoFrom} to={demoTo} reserveRows={3} />
      <AnimatePresence>
        {step >= 5 && (
          <motion.div
            className="notif"
            initial={{ opacity: 0, y: 24, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 380, damping: 24 }}
          >
            <span className="notif-icon"><Eye /></span>
            <span>
              <b>Niall & Partners opened INV-2026-014</b>
              <small>Just now, office@kaskpartners.example</small>
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ledger lines behind the hero
function Ruling() {
  const rows = Array.from({ length: 14 }, (_, i) => i);
  return (
    <svg className="ruling" viewBox="0 0 1200 560" preserveAspectRatio="none" aria-hidden="true">
      {rows.map((i) => (
        <motion.line
          key={i} x1="0" x2="1200" y1={20 + i * 40} y2={20 + i * 40}
          stroke="var(--line)" strokeWidth="1"
          initial={{ pathLength: 0 }} animate={{ pathLength: 1 }}
          transition={{ duration: 1.4, delay: 0.05 * i, ease }}
        />
      ))}
      <motion.line
        x1="96" x2="96" y1="0" y2="560" stroke="var(--accent)" strokeOpacity="0.35" strokeWidth="1.5"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, delay: 0.4, ease }}
      />
    </svg>
  );
}

const headline = ['Make the invoice.', 'Send it.', 'Get paid.'];

// draft -> paid, pinned paper follows the text
interface Stage {
  title: string;
  body: string;
  inv: Partial<Invoice>;
  note?: 'opened' | 'reminder' | 'paid';
}

const STAGES: Stage[] = [
  {
    title: 'Built from your price list',
    body: 'Pick the client, start typing and choose from your items. Split a line into sub-items when you need to. Totals add up in exact cents while you type.',
    inv: {},
  },
  {
    title: 'In your client’s language',
    body: 'Set Estonian or English per client. The invoice, the PDF, the email and the reminders all follow it, with Estonian dates and number formats.',
    inv: { language: 'et' },
  },
  {
    title: 'A number and a viitenumber',
    body: 'Sending gives the invoice the next number in your sequence, with no gaps, and an Estonian reference number that banks accept.',
    inv: { language: 'et', status: 'sent', number: 'INV-2026-014', reference: '20260142' },
  },
  {
    title: 'You see it opened',
    body: 'The invoice is emailed from SmartBills with its own link. You see when the email is opened and when the invoice is viewed online.',
    inv: { language: 'et', status: 'sent', number: 'INV-2026-014', reference: '20260142' },
    note: 'opened',
  },
  {
    title: 'Reminders go out on their own',
    body: 'Choose the days once: a few days before the due date, on the day, a week after. Unpaid invoices get a polite reminder in office hours.',
    inv: { language: 'et', status: 'sent', number: 'INV-2026-014', reference: '20260142' },
    note: 'reminder',
  },
  {
    title: 'Paid, and on the books',
    body: 'Mark it paid and it moves out of your overdue list. At the end of the month, your accountant gets everything in one zip.',
    inv: { language: 'et', status: 'paid', number: 'INV-2026-014', reference: '20260142' },
    note: 'paid',
  },
];

function Lifecycle() {
  const reduce = useReducedMotion();
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLLIElement | null)[]>([]);

  // whichever step is nearest the middle drives the pinned invoice
  useEffect(() => {
    // phones: paper pinned on top, so read the text lower
    const narrow = matchMedia('(max-width: 980px)').matches;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
      },
      { rootMargin: narrow ? '-62% 0px -30% 0px' : '-45% 0px -45% 0px' },
    );
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  const stage = STAGES[active];
  const inv: Invoice = { ...baseInvoice, lines: demoLines, ...stage.inv };
  const lang = inv.language;

  return (
    <section className="life" id="how">
      <h3 className="lp-h">One invoice, from draft to paid</h3>
      <div className="life-grid">
        <ol className="life-steps">
          {STAGES.map((s, i) => (
            <li
              key={s.title} data-i={i} ref={(el) => { refs.current[i] = el; }}
              className={i === active ? 'on' : ''} aria-current={i === active ? 'step' : undefined}
            >
              <span className="life-no" aria-hidden="true">{i + 1}</span>
              <h4>{s.title}</h4>
              <p>{s.body}</p>
            </li>
          ))}
        </ol>
        <div className="life-pin" aria-hidden="true">
          <div className="life-bar">
            <div className="life-lang">
              {(['en', 'et'] as const).map((l) => (
                <span key={l} className={lang === l ? 'on' : ''}>
                  {lang === l && <motion.i layoutId="life-lang" className="life-lang-hl" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
                  <b>{l === 'en' ? 'English' : 'Eesti'}</b>
                </span>
              ))}
            </div>
            <span className="life-status">{active + 1} / {STAGES.length}</span>
          </div>
          <div className={`life-paper stage-${active}`}>
            <InvoicePaper inv={inv} from={demoFrom} to={demoTo} />
            <AnimatePresence mode="wait">
              {stage.note && (
                <motion.div
                  key={stage.note}
                  className={`notif life-note ${stage.note}`}
                  initial={reduce ? false : { opacity: 0, y: 24, scale: 0.92 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.96 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 26 }}
                >
                  {stage.note === 'opened' && (
                    <>
                      <span className="notif-icon"><Eye /></span>
                      <span><b>Niall & Partners opened INV-2026-014</b><small>2 minutes ago, on iPhone</small></span>
                    </>
                  )}
                  {stage.note === 'reminder' && (
                    <>
                      <span className="notif-icon warn">!</span>
                      <span><b>Meeldetuletus: arve INV-2026-014 on tasumata</b><small>Sent automatically, 7 days after the due date</small></span>
                    </>
                  )}
                  {stage.note === 'paid' && (
                    <>
                      <span className="notif-icon">✓</span>
                      <span><b>INV-2026-014 marked as paid</b><small>Overdue list: empty</small></span>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}

// scroll-in animations: play once, reduced motion = final frame
function usePlay() {
  const reduce = useReducedMotion();
  return reduce
    ? ({ initial: false, animate: 'show' } as const)
    : ({ initial: 'hidden', whileInView: 'show', viewport: { once: true, margin: '0px 0px -12% 0px' } } as const);
}
const stagger = (gap = 0.08, delay = 0.1): Variants => ({ hidden: {}, show: { transition: { staggerChildren: gap, delayChildren: delay } } });
const rise: Variants = { hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: { duration: 0.45, ease } } };
const slideIn: Variants = { hidden: { opacity: 0, x: -12 }, show: { opacity: 1, x: 0, transition: { duration: 0.45, ease } } };
const pop: Variants = { hidden: { opacity: 0, scale: 0.6 }, show: { opacity: 1, scale: 1, transition: { type: 'spring', stiffness: 520, damping: 22 } } };

function CountUp({ to }: { to: number }) {
  const ref = useRef<HTMLElement>(null);
  const seen = useInView(ref, { once: true, margin: '0px 0px -12% 0px' });
  const reduce = useReducedMotion();
  const [v, setV] = useState(reduce ? to : 0);
  useEffect(() => {
    if (!seen || reduce) return;
    const c = animate(0, to, { duration: 1.3, ease, onUpdate: (x) => setV(Math.round(x)) });
    return () => c.stop();
  }, [seen, reduce, to]);
  return <b ref={ref}>€{v.toLocaleString('en')}</b>;
}

// cycles while on screen (not with reduced motion)
function useCycle(n: number, ms: number) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref, { margin: '0px 0px -12% 0px' });
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!visible || reduce) return;
    const t = setInterval(() => setI((x) => (x + 1) % n), ms);
    return () => clearInterval(t);
  }, [visible, reduce, n, ms]);
  return { ref, i };
}

// overview, small
const MONTHS = [
  ['May', 52, 40], ['Jun', 61, 55], ['Jul', 38, 47], ['Aug', 44, 36], ['Sep', 70, 58], ['Oct', 83, 49],
] as const;

function OverviewShot() {
  const play = usePlay();
  return (
    <motion.div className="shot" aria-label="The Overview page: unpaid and overdue totals, a monthly chart and invoices to chase" {...play} variants={stagger(0.12, 0.15)}>
      <div className="shot-kpis">
        <div><span>Outstanding</span><CountUp to={8420} /><small>6 unpaid</small></div>
        <div className="bad"><span>Overdue</span><CountUp to={1790} /><small>2 past due</small></div>
        <div><span>Billed this month</span><CountUp to={12960} /><small className="up">Up 18% on September</small></div>
      </div>
      <div className="shot-chart">
        <div className="shot-legend"><span><i className="s1" />Billed</span><span><i className="s2" />Paid</span></div>
        <div className="shot-bars">
          {MONTHS.map(([m, b, p], i) => (
            <div key={m} className="shot-col">
              <div className="shot-pair">
                {/* style height = fallback without animation */}
                <motion.i className="s1" style={{ height: `${b}%` }} variants={{ hidden: { height: '0%' }, show: { height: `${b}%`, transition: { duration: 0.7, ease, delay: 0.25 + i * 0.09 } } }} />
                <motion.i className="s2" style={{ height: `${p}%` }} variants={{ hidden: { height: '0%' }, show: { height: `${p}%`, transition: { duration: 0.7, ease, delay: 0.32 + i * 0.09 } } }} />
              </div>
              <span>{m}</span>
            </div>
          ))}
        </div>
      </div>
      <motion.div className="shot-list" variants={stagger(0.12, 0.9)}>
        <motion.div variants={slideIn}><b>Niall & Partners</b><span className="late">9 days late</span><span className="mono">€1,240.00</span></motion.div>
        <motion.div variants={slideIn}><b>Sun Bakery</b><span className="late">3 days late</span><span className="mono">€550.80</span></motion.div>
        <motion.div variants={slideIn}><b>Northwind Roasters</b><span>Due Friday</span><span className="mono">€2,790.00</span></motion.div>
      </motion.div>
    </motion.div>
  );
}

// feature cards
const REPEAT_DATES = ['1 Nov 2026', '1 Dec 2026', '1 Jan 2027'];
function RepeatArt() {
  const play = usePlay();
  const { ref, i: next } = useCycle(REPEAT_DATES.length, 1600);
  return (
    <motion.div ref={ref} className="art art-repeat" {...play} variants={stagger()}>
      <div className="art-head"><b>Lumi Bakery</b><span>Every month, €595.20</span></div>
      <ol>
        {REPEAT_DATES.map((d, i) => (
          <motion.li key={d} variants={slideIn} className={i === next ? 'next' : i < next ? 'done' : ''}>
            <span>{d}</span>
            {i === next && <motion.em layoutId="repeat-next" transition={{ type: 'spring', stiffness: 420, damping: 32 }}>next</motion.em>}
            {i < next && <em className="made">made ✓</em>}
          </motion.li>
        ))}
      </ol>
    </motion.div>
  );
}

function CreditArt() {
  const play = usePlay();
  return (
    <motion.div className="art art-credit" {...play} variants={stagger(0.15)}>
      <div className="art-doc">
        <motion.b variants={rise}>Credit note CN-2026-001</motion.b>
        <motion.span variants={rise}>Credits invoice INV-2026-011</motion.span>
        <motion.div variants={slideIn} className="art-row"><span>Product photography × 2</span><span className="mono">−€170.00</span></motion.div>
        <motion.div variants={rise} className="art-total">
          <span>Total credit</span>
          <motion.span
            className="mono"
            variants={{ hidden: { opacity: 0, scale: 1.8, rotate: -6 }, show: { opacity: 1, scale: 1, rotate: 0, transition: { type: 'spring', stiffness: 460, damping: 18, delay: 0.15 } } }}
          >
            −€210.80
          </motion.span>
        </motion.div>
      </div>
    </motion.div>
  );
}

function TeamArt() {
  const rows: [string, string, string][] = [['Nihal', 'Owner', 'owner'], ['Niall Raamat', 'Accountant', 'accountant'], ['Jonas', 'Viewer', 'viewer']];
  const play = usePlay();
  return (
    <motion.div className="art art-team" {...play} variants={stagger(0.18)}>
      {rows.map(([n, r, k]) => (
        <motion.div key={n} className="art-member" variants={stagger(0, 0)}>
          <motion.span className="art-av" variants={pop}>{n[0]}</motion.span>
          <motion.b variants={slideIn}>{n}</motion.b>
          <motion.span className={`role-chip ${k}`} variants={pop}>{r}</motion.span>
        </motion.div>
      ))}
    </motion.div>
  );
}

const drop: Variants = { hidden: { opacity: 0, y: -14 }, show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 420, damping: 24 } } };
function ExportArt() {
  const play = usePlay();
  return (
    <motion.div className="art art-export" {...play} variants={stagger(0.22, 0.15)}>
      <b>Niall Studio, October 2026.zip</b>
      <ul>
        <motion.li variants={drop}>invoices.csv</motion.li>
        <motion.li variants={drop}>lines.csv</motion.li>
        <motion.li variants={drop}>pdf/<span>14 invoices, 1 credit note</span></motion.li>
      </ul>
    </motion.div>
  );
}

// scales a full-size invoice to the column width
function ScaledPaper({ children, width = 760 }: { children: ReactNode; width?: number }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ s: 0.6, h: 600 });
  useEffect(() => {
    const measure = () => {
      const w = outer.current?.clientWidth ?? width;
      const s = Math.min(1, w / width);
      setBox({ s, h: (inner.current?.offsetHeight ?? 0) * s });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (outer.current) ro.observe(outer.current);
    if (inner.current) ro.observe(inner.current);
    return () => ro.disconnect();
  }, [width]);
  return (
    // room for the shadow
    <div ref={outer} className="scaled" style={{ height: box.h + 28 }}>
      <div ref={inner} style={{ width, transform: `scale(${box.s})`, transformOrigin: 'top left' }}>{children}</div>
    </div>
  );
}

const SHOW_TEMPLATES: { key: InvoiceTemplate; hint: string }[] = [
  { key: 'classic', hint: 'All year, in your colour' },
  { key: 'christmas', hint: 'December' },
  { key: 'halloween', hint: 'October' },
  { key: 'womens-day', hint: '8 March' },
  { key: 'estonia', hint: 'Independence Day, and in Estonian' },
];

// cycles until someone clicks a tab
function TemplatesShowcase() {
  const { ref, i } = useCycle(SHOW_TEMPLATES.length, 3200);
  const [picked, setPicked] = useState<number | null>(null);
  const on = picked ?? i;
  const inv: Invoice = { ...baseInvoice, lines: demoLines, status: 'sent', number: 'INV-2026-014', reference: '2026014' };
  return (
    <div ref={ref} className="tpl-show-body">
      <div className="tpl-tabs" role="tablist" aria-label="Invoice templates">
        {SHOW_TEMPLATES.map((t, k) => {
          const info = TEMPLATES[t.key];
          return (
            <button
              key={t.key} type="button" role="tab" aria-selected={k === on} className={`tpl-tab ${k === on ? 'on' : ''}`}
              onClick={() => setPicked(k)}
            >
              {k === on && <motion.span layoutId="tpl-tab-hl" className="tpl-tab-hl" transition={{ type: 'spring', stiffness: 380, damping: 32 }} />}
              <i style={{ background: info.color ?? ACCENTS.cobalt }} />
              <span><b>{info.label}</b><small>{t.hint}</small></span>
            </button>
          );
        })}
      </div>
      <div className="tpl-stage">
        {/* stacked + cross-faded so the height never changes */}
        <div className="scaled-wrap">
          <ScaledPaper>
            <div className="tpl-stack">
              {SHOW_TEMPLATES.map((t, k) => (
                <div key={t.key} className={`tpl-layer ${k === on ? 'on' : ''}`} aria-hidden={k !== on}>
                  <InvoicePaper inv={{ ...inv, template: t.key, language: t.key === 'estonia' ? 'et' : 'en' }} from={demoFrom} to={demoTo} forClient />
                </div>
              ))}
            </div>
          </ScaledPaper>
        </div>
      </div>
    </div>
  );
}

// loop: waiting, accepted, prepayment, final
function QuoteArt() {
  const play = usePlay();
  const reduce = useReducedMotion();
  const { ref, i } = useCycle(5, 1300);
  const step = reduce ? 3 : Math.min(i, 3);
  const accepted = step >= 1;
  return (
    <motion.div ref={ref} className="art art-quote" {...play} variants={stagger(0.12)}>
      <motion.div className="aq-doc" variants={rise}>
        <div className="aq-head"><b>Quote Q-2026-004</b><span>Valid until 19 Nov</span></div>
        <div className="aq-row"><span>Brand identity workshop</span><span className="mono">€1,200.00</span></div>
        <div className="aq-row"><span>Menu design × 3</span><span className="mono">€1,050.00</span></div>
        <div className="aq-foot">
          <span className="mono aq-total">€2,250.00</span>
          <AnimatePresence mode="wait" initial={false}>
            {accepted ? (
              <motion.span key="ok" className="aq-btn ok" initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 22 }}>
                ✓ Accepted by Eva Tamm
              </motion.span>
            ) : (
              <motion.span key="btn" className="aq-btn" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ scale: 0.92, opacity: 0 }}>Accept quote</motion.span>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
      {/* rows always take space (fade only) so the page doesn't jump */}
      <div className="aq-out">
        <motion.div className="aq-inv" initial={false} animate={{ opacity: step >= 2 ? 1 : 0, x: step >= 2 ? 0 : -10 }} transition={{ duration: 0.35, ease }} aria-hidden={step < 2}>
          <span>Prepayment <b>INV-2026-031</b> · 30%</span><span className="mono">€675.00</span>
        </motion.div>
        <motion.div className="aq-inv" initial={false} animate={{ opacity: step >= 3 ? 1 : 0, x: step >= 3 ? 0 : -10 }} transition={{ duration: 0.35, ease }} aria-hidden={step < 3}>
          <span>Invoice <b>INV-2026-035</b> · less prepayment</span><span className="mono">€1,575.00</span>
        </motion.div>
      </div>
    </motion.div>
  );
}

// 2 sales -> low, delivery -> back up. fixed height
const STOCK_STEPS = [
  { qty: 18, label: 'Ceramic mug · 18 in stock' },
  { qty: 12, label: 'Sold 6 on INV-2026-041' },
  { qty: 3, label: 'Sold 9 on INV-2026-042' },
  { qty: 23, label: 'Delivery from Saviköök OÜ, +20' },
];
function StockArt() {
  const play = usePlay();
  const reduce = useReducedMotion();
  const { ref, i } = useCycle(STOCK_STEPS.length + 1, 1500);
  const step = reduce ? STOCK_STEPS.length - 1 : Math.min(i, STOCK_STEPS.length - 1);
  const qty = STOCK_STEPS[step].qty;
  const low = qty <= 5;
  return (
    <motion.div ref={ref} className="art art-stock" {...play} variants={stagger(0.12)}>
      <motion.div className="as-head" variants={rise}>
        <span><b>Ceramic mug</b><small>Warn at 5 or below</small></span>
        <span className={`as-badge ${low ? 'low' : ''}`}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.b key={qty} initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }} transition={{ duration: 0.25, ease }}>
              {qty}
            </motion.b>
          </AnimatePresence>
          {low ? 'pcs · low' : 'pcs in stock'}
        </span>
      </motion.div>
      <motion.div className="as-bar" variants={rise}>
        <motion.i animate={{ width: `${Math.min(100, (qty / 25) * 100)}%` }} transition={{ duration: 0.6, ease }} className={low ? 'low' : ''} />
      </motion.div>
      <ol className="as-moves">
        {STOCK_STEPS.slice(1).map((s, k) => (
          <motion.li
            key={s.label} initial={false}
            animate={{ opacity: step >= k + 1 ? 1 : 0.25 }} transition={{ duration: 0.3 }}
            className={step === k + 1 ? 'now' : ''}
          >
            <span>{s.label}</span>
            <span className={`mono ${k === 2 ? 'plus' : 'minus'}`}>{k === 2 ? '+20' : k === 0 ? '−6' : '−9'}</span>
          </motion.li>
        ))}
      </ol>
    </motion.div>
  );
}

function HistoryArt() {
  const play = usePlay();
  return (
    <motion.div className="art art-history" {...play} variants={stagger(0.35, 0.15)}>
      {[['Niall Raamat', 'sent', 'INV-2026-014'], ['SmartBills', 'sent a payment reminder for', 'INV-2026-009'], ['Nihal', 'updated company details', '']].map(([a, b, c]) => (
        <motion.div key={a + b} className="art-line" variants={slideIn}>
          <motion.i variants={pop} /><span><b>{a}</b> {b}{c && <> <b>{c}</b></>}</span>
        </motion.div>
      ))}
    </motion.div>
  );
}

// switcher demo
const demoCompanies = [
  { id: '1', name: 'Niall Studio', accent: 'cobalt' as const, invoices: 42 },
  { id: '2', name: 'Saare Ceramics', accent: 'ember' as const, invoices: 9 },
  { id: '3', name: 'Lepp Consulting', accent: 'teal' as const, invoices: 17 },
];
function SwitcherDemo() {
  const reduce = useReducedMotion();
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (reduce) return;
    const t = setInterval(() => setActive((a) => (a + 1) % demoCompanies.length), 1800);
    return () => clearInterval(t);
  }, [reduce]);
  return (
    <div className="switch-demo" aria-hidden="true">
      <LayoutGroup>
        {demoCompanies.map((c, i) => (
          <div key={c.id} className={`sd-row ${i === active ? 'on' : ''}`}>
            {i === active && <motion.span layoutId="sd-hl" className="sd-hl" transition={{ type: 'spring', stiffness: 380, damping: 32 }} />}
            <CompanyBadge c={c} size={30} />
            <span className="grow"><b>{c.name}</b><small>{c.invoices} invoices</small></span>
          </div>
        ))}
      </LayoutGroup>
      {/* stacked + cross-faded so the row height stays put */}
      <div className="sd-strips">
        {demoCompanies.map((c, i) => (
          <motion.div
            key={c.id}
            className="sd-strip"
            style={{ background: ACCENTS[c.accent] }}
            initial={false}
            animate={{ opacity: i === active ? 1 : 0, y: i === active ? 0 : 6 }}
            transition={{ duration: 0.3, ease }}
            aria-hidden={i !== active}
          >
            {c.name}: its own clients, items and numbering
          </motion.div>
        ))}
      </div>
    </div>
  );
}

export function Landing() {
  const me = useMe().data;
  const { scrollY } = useScroll();
  const demoY = useTransform(scrollY, [0, 500], [0, -40]);
  const signedIn = !!me;
  const primary = signedIn
    ? <Link to="/app" className="btn primary big">Open SmartBills</Link>
    : <Link to="/signup" className="btn primary big">Create your account</Link>;

  return (
    <div className="lp">
      <header className="lp-nav">
        <Link to="/" className="brand"><div className="mark" aria-hidden="true">S</div><h1>SmartBills</h1></Link>
        <nav className="lp-links">
          <a href="#how">How it works</a>
          <a href="#overview">Overview</a>
          <a href="#more">Features</a>
          <a href="#pricing">Pricing</a>
        </nav>
        <div className="right">
          {signedIn ? (
            <Link to="/app" className="btn primary">Open SmartBills</Link>
          ) : (
            <>
              <Link to="/login" className="btn ghost">Log in</Link>
              <Link to="/signup" className="btn primary">Create account</Link>
            </>
          )}
        </div>
      </header>

      <section className="hero">
        <Ruling />
        <div className="hero-copy">
          <h2 aria-label={headline.join(' ')}>
            {headline.map((line, i) => (
              <span className="hl-line" key={line} aria-hidden="true">
                <motion.span
                  className="hl-inner"
                  initial={{ y: '110%' }}
                  animate={{ y: 0 }}
                  transition={{ duration: 0.8, delay: 0.15 + i * 0.16, ease }}
                >
                  {line}
                </motion.span>
              </span>
            ))}
          </h2>
          <motion.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.7, ease }}>
            Invoicing for small businesses in Estonia. Write invoices in English or Estonian, email them from the app,
            see when they’re opened, and let SmartBills send the reminders.
          </motion.p>
          <motion.div className="hero-cta" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.85, ease }}>
            {primary}
            {!signedIn && <Link to="/login" className="btn big">Log in</Link>}
          </motion.div>
          <motion.ul className="hero-facts" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.1 }}>
            <li>Viitenumber on every invoice</li>
            <li>Invoices in English or Estonian</li>
            <li>Reminders that send themselves</li>
          </motion.ul>
        </div>
        <motion.div
          className="hero-demo"
          style={{ y: demoY }}
          initial={{ opacity: 0, rotateX: 10, y: 40 }}
          animate={{ opacity: 1, rotateX: 0, y: 0 }}
          transition={{ duration: 0.9, delay: 0.3, ease }}
        >
          <HeroDemo />
        </motion.div>
      </section>

      <Lifecycle />

      <section className="lp-sec ov" id="overview">
        <div className="ov-copy">
          <h3 className="lp-h">Your money on one screen</h3>
          <p>
            Overview opens when you log in: what’s unpaid, what’s late and who to chase, how much you billed and were paid each month,
            and your best clients this year.
          </p>
          <p>
            Every change is in the activity history, so you know who sent what, and what SmartBills did on its own.
          </p>
        </div>
        <OverviewShot />
      </section>

      <section className="lp-sec" id="more">
        <h3 className="lp-h">Also in SmartBills</h3>
        <div className="feats">
          <article className="feat wide">
            <div className="feat-copy">
              <h4>Repeating invoices</h4>
              <p>Bill a retainer every week, month, quarter or year. Each one waits as a draft for you to check, or goes straight to the client.</p>
            </div>
            <RepeatArt />
          </article>
          <article className="feat">
            <div className="feat-copy">
              <h4>Credit notes</h4>
              <p>Cancel or correct a sent invoice the proper way. The credit is deducted from what the client owes.</p>
            </div>
            <CreditArt />
          </article>
          <article className="feat">
            <div className="feat-copy">
              <h4>Your accountant, invited</h4>
              <p>Invite people by email as Admin, Accountant or Viewer. An accountant can send invoices without touching your company details.</p>
            </div>
            <TeamArt />
          </article>
          <article className="feat wide">
            <div className="feat-copy">
              <h4>Stock that follows your invoices</h4>
              <p>
                Turn on stock for the things you sell. Sending an invoice takes them out, a credit note puts them back, and deliveries add to it.
                SmartBills warns you before you run out, and the editor shows what’s left as you type a line.
              </p>
            </div>
            <StockArt />
          </article>
          <article className="feat">
            <div className="feat-copy">
              <h4>Month-end in one zip</h4>
              <p>Pick a period and download every invoice and credit note as spreadsheets that open in Estonian Excel, with the PDFs.</p>
            </div>
            <ExportArt />
          </article>
          <article className="feat wide">
            <div className="feat-copy">
              <h4>Who did what</h4>
              <p>A history of every change by you, your team, and SmartBills itself.</p>
            </div>
            <HistoryArt />
          </article>
          <article className="feat wide">
            <div className="feat-copy">
              <h4>Quotes clients accept online</h4>
              <p>
                Send a quote with its own numbering and a valid-until date. The client accepts it with one click and you get an email.
                Then ask for a prepayment, and the final invoice deducts it automatically.
              </p>
            </div>
            <QuoteArt />
          </article>
          <article className="feat">
            <div className="feat-copy">
              <h4>Several companies, one login</h4>
              <p>Each company keeps its own clients, price list, bank accounts, numbering and team. Switch from the top of the page.</p>
            </div>
            <SwitcherDemo />
          </article>
          <article className="feat full tpl-show">
            <div className="feat-copy">
              <h4>Templates for the season</h4>
              <p>Christmas, Halloween, 8 March and an Estonian design with folk ornaments, alongside the classic one. Your logo goes on all of them, and the PDF looks just like this.</p>
            </div>
            <TemplatesShowcase />
          </article>
        </div>
      </section>

      <Pricing signedIn={signedIn} />

      <section className="cta-band">
        <h3>Your first invoice is a few minutes away.</h3>
        <Link to={signedIn ? '/app' : '/signup'} className="btn big light">{signedIn ? 'Open SmartBills' : 'Create your account'}</Link>
      </section>

      <SiteFooter onLanding />
    </div>
  );
}
