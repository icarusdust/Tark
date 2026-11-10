import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ACCENTS, CURRENCIES, LANGUAGES, LANGUAGE_LABEL, REMINDER_CHOICES, ROLE_INFO, TERMS, addDaysISO, asLanguage, estonianReference, formatDate,
  formatInvoiceNumber, reminderLabel, todayISO, type Company, companyBanks,
} from '@smartbills/shared';
import { useNavigate } from 'react-router-dom';
import { ConfirmButton, NumberInput, PageMotion, PageState, Swatches, Switch, riseItem, staggerList } from '../components/ui';
import { useToast } from '../components/Toast';
import { useCan, useCompany, useDeleteCompany, useRole, useSetLogo, useUpdateCompany } from '../lib/queries';
import { LogoUpload } from '../components/LogoUpload';
import { BankAccountsEditor } from '../components/BankAccounts';
import { companyLines } from '../lib/format';

type TextKey = 'name' | 'regNo' | 'vatNo' | 'address' | 'email' | 'phone' | 'web' | 'bank' | 'swift' | 'iban' | 'prefix' | 'creditPrefix' | 'quotePrefix' | 'notes';

export function CompanyPage() {
  const { data, error } = useCompany();
  const update = useUpdateCompany();
  const setLogo = useSetLogo();
  const del = useDeleteCompany();
  const navigate = useNavigate();
  const toast = useToast();
  const role = useRole();
  const editable = useCan('company.edit');
  const canDelete = useCan('company.delete');
  const [form, setForm] = useState<Company | null>(null);
  const [state, setState] = useState<'' | 'Saving…' | 'Saved'>('');
  const timer = useRef<number | undefined>(undefined);
  // only changed fields, so a stale tab can't overwrite e.g. the number counter
  const pending = useRef<Partial<Company> | null>(null);

  useEffect(() => {
    if (data && !form) setForm(data);
  }, [data, form]);

  const flush = () => {
    clearTimeout(timer.current);
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    update.mutate(p, {
      onSuccess: () => !pending.current && setState('Saved'),
      onError: (e) => { setState(''); toast(e.message); },
    });
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => () => flushRef.current(), []);

  const set = <K extends keyof Company>(k: K, v: Company[K]) => {
    setForm((f) => (f ? { ...f, [k]: v } : f));
    pending.current = { ...pending.current, [k]: v };
    setState('Saving…');
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => flushRef.current(), 600);
  };

  if (!form) return <PageMotion><PageState error={error} /></PageMotion>;

  const text = (k: TextKey, label: string, opts: { full?: boolean; rows?: number; mono?: boolean } = {}) => (
    <label className={`f ${opts.full ? 'full' : ''}`}>
      {label}
      {opts.rows ? (
        <textarea className="in" id={`co-${k}`} rows={opts.rows} value={form[k]} onChange={(e) => set(k, e.target.value)} />
      ) : (
        <input className="in" id={`co-${k}`} value={form[k]} onChange={(e) => set(k, e.target.value)} style={opts.mono ? { fontFamily: 'var(--f-mono)' } : undefined} />
      )}
    </label>
  );

  const rows: [string, string][] = (
    [['Email', form.email], ['Phone', form.phone], ['Web', form.web], ...companyBanks(form).map((b) => [b.bank || 'IBAN', b.iban]),
      ['Next no.', formatInvoiceNumber(form.prefix, form.nextNumber)]] as [string, string][]
  ).filter((r) => r[1]);

  return (
    <PageMotion>
      <div className="page-head">
        <div>
          <h2>Company</h2>
          <p>Who invoices are sent from. Changes apply to drafts right away; sent and paid invoices keep the details they went out with.</p>
        </div>
        <div className="tools"><span className="saved">{state}</span></div>
      </div>

      <AnimatePresence initial={false}>
        {!editable && role && (
          <motion.div key="ro" className="notice readonly" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
            <span className="lock" aria-hidden="true">🔒</span>
            <p>
              You’re <b>{ROLE_INFO[role].label}</b> in {form.name}, so company details are read-only. Only the owner or an admin can change them.
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="company">
        <motion.div className="forms" variants={staggerList} initial="hidden" animate="show">
          <Sec title="Logo">
            {!editable ? (
              data?.logoUrl ? <img className="logo-ro" src={data.logoUrl} alt={`${form.name} logo`} /> : <p className="hint" style={{ margin: 0 }}>No logo.</p>
            ) : (
            <LogoUpload
              value={data?.logoUrl ?? null}
              busy={setLogo.isPending}
              onChange={(logo) =>
                setLogo.mutate({ logo }, {
                  onSuccess: () => toast(logo ? 'Logo updated. New invoices will show it.' : 'Logo removed'),
                  onError: (e) => toast(e.message),
                })
              }
            />
            )}
          </Sec>
          <Sec title="Identity">
            <div className="grid2">
              {text('name', 'Business name', { full: true })}
              {text('regNo', 'Registry code')}
              {text('vatNo', 'VAT number')}
              {text('address', 'Address', { full: true, rows: 2 })}
            </div>
          </Sec>
          <Sec title="Contact">
            <div className="grid2">
              {text('email', 'Billing email')}
              {text('phone', 'Phone')}
              {text('web', 'Website', { full: true })}
            </div>
          </Sec>
          <Sec title="Bank accounts">
            <BankAccountsEditor
              value={form.bankAccounts?.length ? form.bankAccounts : companyBanks(form)}
              onChange={(list) => set('bankAccounts', list)}
              readOnly={!editable}
            />
          </Sec>
          <Sec title="Invoice numbering">
            <div className="grid2">
              {text('prefix', 'Invoice prefix')}
              <label className="f">Next invoice number
                <NumberInput id="co-next" value={form.nextNumber} onValue={(v) => set('nextNumber', Math.max(1, Math.round(v)))} />
              </label>
              {text('creditPrefix', 'Credit note prefix')}
              <label className="f">Next credit note number
                <NumberInput id="co-next-credit" value={form.nextCreditNumber} onValue={(v) => set('nextCreditNumber', Math.max(1, Math.round(v)))} />
              </label>
              {text('quotePrefix', 'Quote prefix')}
              <label className="f">Next quote number
                <NumberInput id="co-next-quote" value={form.nextQuoteNumber} onValue={(v) => set('nextQuoteNumber', Math.max(1, Math.round(v)))} />
              </label>
            </div>
            <p className="hint">
              Numbers are given out in order when sent, so issued documents never skip a number. Next: <b className="mono">{formatInvoiceNumber(form.prefix, form.nextNumber)}</b>
              , <b className="mono">{formatInvoiceNumber(form.creditPrefix, form.nextCreditNumber)}</b>
              {' '}and <b className="mono">{formatInvoiceNumber(form.quotePrefix, form.nextQuoteNumber)}</b>.
            </p>
          </Sec>
          <Sec title="Payment reference">
            <div className="switch-row">
              <div>
                <b>Add an Estonian reference number (viitenumber)</b>
                <p className="hint" style={{ margin: '2px 0 0' }}>
                  Made from the invoice number with the 7-3-1 check digit, so banks accept it and you can match payments.
                  {' '}{formatInvoiceNumber(form.prefix, form.nextNumber)} gets <b className="mono">{estonianReference(formatInvoiceNumber(form.prefix, form.nextNumber))}</b>.
                </p>
              </div>
              <Switch checked={form.useReference} onChange={(v) => set('useReference', v)} label="Payment reference" disabled={!editable} />
            </div>
          </Sec>
          <Sec title="Invoice language">
            <div className="grid2">
              <label className="f">Default language
                <select className="in" id="co-language" value={form.language} onChange={(e) => set('language', asLanguage(e.target.value))}>
                  {LANGUAGES.map((l) => <option key={l} value={l}>{LANGUAGE_LABEL[l]}</option>)}
                </select>
              </label>
            </div>
            <p className="hint">Invoices, PDFs and emails are written in this language, unless a client has their own set on the Clients page. You can also change it per invoice.</p>
          </Sec>
          <Sec title="Payment reminders">
            <div className="switch-row">
              <div>
                <b>Email reminders for unpaid invoices</b>
                <p className="hint" style={{ margin: '2px 0 0' }}>Sent to the address the invoice was emailed to, between 9:00 and 18:00. Each invoice can be paused on its own.</p>
              </div>
              <Switch checked={form.remindersOn} onChange={(v) => set('remindersOn', v)} label="Payment reminders" disabled={!editable} />
            </div>
            <AnimatePresence initial={false}>
              {form.remindersOn && (
                <motion.div key="days" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} style={{ overflow: 'hidden' }}>
                  <div className="day-chips" role="group" aria-label="When to remind">
                    {REMINDER_CHOICES.map((d) => {
                      const on = form.reminderDays.includes(d);
                      return (
                        <motion.button
                          key={d} type="button" className={`day-chip ${on ? 'on' : ''} ${d > 0 ? 'late' : ''}`} aria-pressed={on}
                          whileTap={{ scale: 0.94 }}
                          onClick={() => set('reminderDays', on ? form.reminderDays.filter((x) => x !== d) : [...form.reminderDays, d].sort((a, b) => a - b))}
                        >
                          {reminderLabel(d)}
                        </motion.button>
                      );
                    })}
                  </div>
                  <ReminderPreview days={form.reminderDays} terms={form.terms} />
                </motion.div>
              )}
            </AnimatePresence>
          </Sec>
          <Sec title="Defaults for new invoices">
            <div className="grid2">
              <label className="f">Currency
                <select className="in" id="co-currency" value={form.currency} onChange={(e) => set('currency', e.target.value)}>
                  {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
              <label className="f">Payment terms
                <select className="in" id="co-terms" value={form.terms} onChange={(e) => set('terms', Number(e.target.value))}>
                  {TERMS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </label>
              <label className="f">VAT %
                <NumberInput id="co-tax" value={form.taxPct} onValue={(v) => set('taxPct', Math.min(100, v))} />
              </label>
              <span />
              <div className="f full switch-row">
                <div>
                  <b>Prices include VAT</b>
                  <p className="hint" style={{ margin: '2px 0 0' }}>For new invoices: the prices you type are what the client pays, and VAT is shown inside them. Turn off to add VAT on top. Each invoice can be changed too.</p>
                </div>
                <Switch checked={form.pricesIncludeVat} onChange={(v) => set('pricesIncludeVat', v)} label="Prices include VAT" disabled={!editable} />
              </div>
              {text('notes', 'Default notes', { full: true, rows: 3 })}
            </div>
            <Swatches value={form.accent} onChange={(a) => set('accent', a)} disabled={!editable} />
          </Sec>
          {canDelete && (
          <motion.div className="sec danger-zone" variants={riseItem}>
            <h3>Delete company</h3>
            <p className="hint" style={{ marginTop: 0 }}>
              Removes {form.name || 'this company'} with all of its clients, items and invoices, including sent ones. This can’t be undone.
            </p>
            <ConfirmButton
              label="Delete company"
              confirmLabel={`Yes, delete ${form.name || 'it'}`}
              onConfirm={() => {
                pending.current = null;
                clearTimeout(timer.current);
                del.mutate(undefined, {
                  onSuccess: () => { toast(`${form.name} deleted`); navigate('/app', { replace: true }); },
                  onError: (e) => toast(e.message),
                });
              }}
            />
          </motion.div>
          )}
        </motion.div>

        <motion.div className="letter" initial={{ opacity: 0, y: 24, rotateX: 8 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} transition={{ duration: 0.7, ease: [0.2, 0.8, 0.2, 1] }}>
          <article className="paper" style={{ '--inv': ACCENTS[form.accent] } as CSSProperties}>
            {data?.logoUrl && <motion.img key={data.logoUrl} className="p-logo" src={data.logoUrl} alt="" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} />}
            <div className="lname">{form.name || 'Your business name'}</div>
            <div className="ladr">{companyLines(form) || 'Address appears here'}</div>
            <div className="lrow">
              {rows.map(([a, b]) => (
                <Fragment key={`${a}|${b}`}><span>{a}</span><span>{b}</span></Fragment>
              ))}
            </div>
          </article>
          <p className="note">Letterhead preview. This is how your details appear on every draft.</p>
        </motion.div>
      </div>
    </PageMotion>
  );
}

function Sec({ title, children }: { title: string; children: ReactNode }) {
  return (
    <motion.div className="sec" variants={riseItem}>
      <h3>{title}</h3>
      <fieldset disabled={!useCan('company.edit')}>{children}</fieldset>
    </motion.div>
  );
}

function ReminderPreview({ days, terms }: { days: number[]; terms: number }) {
  const due = addDaysISO(todayISO(), terms);
  if (!days.length) return <p className="hint">Pick at least one day.</p>;
  return (
    <p className="hint">
      For an invoice sent today and due {formatDate(due)}, reminders go out on{' '}
      {days.map((d, i) => (
        <span key={d}>{i > 0 && (i === days.length - 1 ? ' and ' : ', ')}<b>{formatDate(addDaysISO(due, d))}</b></span>
      ))}
      , unless it’s marked paid first.
    </p>
  );
}
