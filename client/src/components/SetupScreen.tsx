import type { CSSProperties } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ease } from './ui';

export interface SetupStep { label: string }

// full-screen "building your company" moment after onboarding. stage = index of the step in progress, steps.length = done
export function SetupScreen({ name, accent, logo, steps, stage }: {
  name: string; accent: string; logo: string | null; steps: SetupStep[]; stage: number;
}) {
  const reduce = useReducedMotion();
  const done = stage >= steps.length;
  // paper fills in as the steps go
  const progress = Math.min(1, stage / steps.length);
  const rows = [0.92, 0.7, 0.84, 0.56];
  const initial = name.trim().charAt(0).toUpperCase() || 'S';

  return (
    <motion.div
      className="setup" role="status" aria-live="polite" style={{ '--inv': accent } as CSSProperties}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease }}
    >
      <div className="setup-glow" aria-hidden="true" />

      <motion.div
        className="setup-paper" aria-hidden="true"
        initial={{ opacity: 0, y: 40, rotateX: 18, scale: 0.92 }}
        animate={done ? { opacity: 1, y: 0, rotateX: 0, scale: 1.03 } : { opacity: 1, y: [0, -6, 0], rotateX: 0, scale: 1 }}
        transition={done ? { duration: 0.4, ease } : { duration: 0.7, ease, y: reduce ? { duration: 0 } : { duration: 3, repeat: Infinity, ease: 'easeInOut' } }}
      >
        <motion.div className="sp-bar" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.7, delay: 0.2, ease }} />
        <div className="sp-head">
          <motion.div
            className="sp-logo" initial={{ scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 18, delay: 0.45 }}
          >
            {logo ? <img src={logo} alt="" /> : initial}
          </motion.div>
          <div className="sp-name">
            {/* letters drop in one by one */}
            {[...(name || 'Your company')].slice(0, 28).map((ch, i) => (
              <motion.span key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.55 + i * 0.03, duration: 0.25 }}>
                {ch === ' ' ? ' ' : ch}
              </motion.span>
            ))}
          </div>
        </div>
        <div className="sp-rows">
          {rows.map((w, i) => {
            const filled = progress > i / rows.length;
            return (
              <div key={i} className="sp-row">
                <motion.i style={{ width: `${w * 100}%` }} initial={{ scaleX: 0 }} animate={{ scaleX: filled ? 1 : 0.15 }} transition={{ duration: 0.5, ease }} />
                {!filled && !reduce && <span className="sp-shimmer" />}
              </div>
            );
          })}
        </div>
        <div className="sp-total">
          <motion.i initial={{ scaleX: 0 }} animate={{ scaleX: done ? 1 : 0 }} transition={{ duration: 0.45, ease }} />
        </div>
        <motion.div
          className="sp-stamp"
          initial={false}
          animate={done ? { opacity: 1, scale: 1, rotate: -12 } : { opacity: 0, scale: 2.4, rotate: 8 }}
          transition={{ type: 'spring', stiffness: 520, damping: 22 }}
        >
          Ready
        </motion.div>
      </motion.div>

      <motion.h2 key={done ? 'done' : 'busy'} className="setup-title" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease }}>
        {done ? 'All set. Opening your first invoice' : <>Setting up <b>{name || 'your company'}</b></>}
      </motion.h2>

      <ol className="setup-steps">
        {steps.map((s, i) => {
          const state = i < stage ? 'done' : i === stage ? 'now' : 'todo';
          return (
            <motion.li key={s.label} className={state} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.3 + i * 0.08, duration: 0.3, ease }}>
              <span className="st-icon">
                {state === 'done' ? (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <motion.path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.35, ease }} />
                  </svg>
                ) : state === 'now' ? <span className="st-ring" /> : null}
              </span>
              {s.label}
            </motion.li>
          );
        })}
      </ol>
    </motion.div>
  );
}
