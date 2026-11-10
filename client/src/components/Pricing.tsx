import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { EARLY_ACCESS, PLANS, YEARLY_MONTHS_CHARGED, perMonth } from '../lib/plans';
import { Segmented, ease } from './ui';

const euro = (n: number) =>
  `€${n.toLocaleString('en', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

// content lives in lib/plans.ts
export function Pricing({ signedIn }: { signedIn: boolean }) {
  const [period, setPeriod] = useState<'month' | 'year'>('month');
  const yearly = period === 'year';
  const reduce = useReducedMotion();
  const play = reduce
    ? ({ initial: false, animate: 'show' } as const)
    : ({ initial: 'hidden', whileInView: 'show', viewport: { once: true, margin: '0px 0px -10% 0px' } } as const);

  return (
    <section className="lp-sec pricing" id="pricing">
      <div className="pricing-head">
        <h3 className="lp-h">Simple prices, no surprises</h3>
        <Segmented<'month' | 'year'>
          label="Billing period" layoutId="pricing-period" value={period} onChange={setPeriod}
          options={[
            { value: 'month', label: 'Monthly' },
            { value: 'year', label: <>Yearly <em className="save">{12 - YEARLY_MONTHS_CHARGED} months free</em></> },
          ]}
        />
      </div>

      {EARLY_ACCESS && (
        <p className="early">
          <b>Early access:</b> every plan is free while SmartBills is new. We’ll tell you well before paid plans start.
        </p>
      )}

      <motion.div className="plans" {...play} variants={{ hidden: {}, show: { transition: { staggerChildren: 0.1 } } }}>
        {PLANS.map((p) => {
          const price = perMonth(p, yearly);
          return (
            <motion.article
              key={p.id}
              className={`plan ${p.featured ? 'featured' : ''}`}
              variants={{ hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0, transition: { duration: 0.5, ease } } }}
            >
              {p.featured && <span className="plan-badge">Most popular</span>}
              <h4>{p.name}</h4>
              <p className="plan-tag">{p.tagline}</p>
              <div className="plan-price">
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.b
                    key={`${p.id}-${price}`}
                    initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22, ease }}
                  >
                    {euro(price)}
                  </motion.b>
                </AnimatePresence>
                <span>{p.monthly ? <>/ month<br />+ VAT</> : <>forever</>}</span>
              </div>
              <p className="plan-bill">
                {!p.monthly ? 'No card needed' : yearly ? `${euro(price * 12)} billed yearly` : 'Billed monthly, cancel any time'}
              </p>
              <Link to={signedIn ? '/app' : '/signup'} className={`btn ${p.featured ? 'primary' : ''} plan-cta`}>
                {signedIn ? 'Open SmartBills' : p.cta}
              </Link>
              <ul>
                {p.features.map((f) => <li key={f}>{f}</li>)}
              </ul>
            </motion.article>
          );
        })}
      </motion.div>
      <p className="plans-note">Prices exclude VAT (24%). All plans include invoices in English and Estonian, PDF downloads and your data export.</p>
    </section>
  );
}
