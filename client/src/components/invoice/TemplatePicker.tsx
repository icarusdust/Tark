import { motion } from 'framer-motion';
import { ACCENTS, TEMPLATES, TEMPLATE_KEYS, seasonalTemplates, todayISO, type Accent, type InvoiceTemplate } from '@smartbills/shared';
import { spring } from '../ui';

// in-season template gets a badge
export function TemplatePicker({ value, accent, onChange, disabled }: {
  value: InvoiceTemplate; accent: Accent; onChange: (t: InvoiceTemplate) => void; disabled?: boolean;
}) {
  const inSeason = seasonalTemplates(todayISO());
  return (
    <div className="tpl-grid" role="radiogroup" aria-label="Invoice template">
      {TEMPLATE_KEYS.map((k) => {
        const t = TEMPLATES[k];
        const color = t.color ?? ACCENTS[accent];
        const on = k === value;
        return (
          <motion.button
            key={k}
            type="button"
            role="radio"
            aria-checked={on}
            className={`tpl-card ${on ? 'on' : ''}`}
            onClick={() => onChange(k)}
            disabled={disabled}
            whileHover={disabled ? undefined : { y: -3 }}
            whileTap={disabled ? undefined : { scale: 0.97 }}
          >
            {on && <motion.span layoutId="tpl-ring" className="tpl-ring" transition={spring} />}
            <span className={`tpl-mini tpl-mini-${k}`} style={{ ['--c' as string]: color, ['--c2' as string]: t.second }}>
              <i className="m-bar" />
              <i className="m-title" />
              <i className="m-line" /><i className="m-line short" /><i className="m-line" />
              <i className="m-total" />
            </span>
            <span className="tpl-name">{t.label}</span>
            {inSeason.includes(k) && <span className="tpl-badge">In season</span>}
          </motion.button>
        );
      })}
    </div>
  );
}
