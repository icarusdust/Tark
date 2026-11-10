import { AnimatePresence, motion } from 'framer-motion';
import { formatIban, isValidIban, type BankAccount } from '@smartbills/shared';
import { Icon, ease } from './ui';

const newId = () => Math.random().toString(36).slice(2, 10);
export const blankAccount = (): BankAccount => ({ id: newId(), bank: '', iban: '', swift: '' });

// first account = primary (how-to-pay box + first in footers)
export function BankAccountsEditor({ value, onChange, readOnly = false }: { value: BankAccount[]; onChange: (list: BankAccount[]) => void; readOnly?: boolean }) {
  const patch = (id: string, p: Partial<BankAccount>) => onChange(value.map((a) => (a.id === id ? { ...a, ...p } : a)));
  const remove = (id: string) => onChange(value.filter((a) => a.id !== id));
  const makePrimary = (id: string) => {
    const a = value.find((x) => x.id === id);
    if (a) onChange([a, ...value.filter((x) => x.id !== id)]);
  };

  return (
    <div className="banks">
      <AnimatePresence initial={false}>
        {value.map((a, i) => {
          const ibanBad = a.iban.trim().length > 4 && !isValidIban(a.iban);
          return (
            <motion.div
              key={a.id}
              layout
              className={`bank-card ${i === 0 ? 'primary' : ''}`}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.3, ease }}
            >
              <div className="bank-inner">
                <div className="bank-head">
                  {i === 0 ? (
                    <span className="tchip good">Primary</span>
                  ) : readOnly ? <span /> : (
                    <button type="button" className="link" onClick={() => makePrimary(a.id)}>Make primary</button>
                  )}
                  {!readOnly && <button type="button" className="del" aria-label="Remove bank account" onClick={() => remove(a.id)}><Icon.x /></button>}
                </div>
                <div className="grid2">
                  <label className="f">Bank
                    <input className="in" id={`bank-${a.id}`} value={a.bank} placeholder="e.g. LHV Pank" onChange={(e) => patch(a.id, { bank: e.target.value })} />
                  </label>
                  <label className="f">SWIFT / BIC
                    <input className="in mono" id={`swift-${a.id}`} value={a.swift} placeholder="e.g. LHVBEE22" onChange={(e) => patch(a.id, { swift: e.target.value.toUpperCase() })} />
                  </label>
                  <label className="f full">IBAN
                    <input
                      className="in mono"
                      id={`iban-${a.id}`}
                      value={a.iban}
                      placeholder="EE00 0000 0000 0000 0000"
                      onChange={(e) => patch(a.id, { iban: e.target.value })}
                      onBlur={() => a.iban && patch(a.id, { iban: formatIban(a.iban) })}
                      aria-invalid={ibanBad}
                    />
                  </label>
                </div>
                {ibanBad && <p className="field-warn">This IBAN doesn’t pass the bank check. Look for a mistyped digit.</p>}
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
      {value.length === 0 && <p className="hint" style={{ margin: 0 }}>No bank accounts yet. Clients see these in the invoice footer and the “How to pay” box.</p>}
      {!readOnly && value.length < 10 && (
        <div className="add-row">
          <button type="button" className="btn" onClick={() => onChange([...value, blankAccount()])}>
            <Icon.plus />{value.length ? 'Add another account' : 'Add bank account'}
          </button>
        </div>
      )}
    </div>
  );
}
