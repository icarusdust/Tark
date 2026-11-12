import { Fragment, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion, useAnimationControls } from 'framer-motion';
import {
  ACCENTS, CURRENCIES, TERMS, defaultCompanyFields, formatInvoiceNumber, type Company, type CompanyFields, companyBanks,
} from '@smartbills/shared';
import { NumberInput, Swatches, ease } from '../components/ui';
import { useToast } from '../components/Toast';
import { companyLines, firstName } from '../lib/format';
import { rememberCompany } from '../lib/auth';
import { keys, useCreateCompany, useLogout, useMe, useSetLogo } from '../lib/queries';
import { api } from '../lib/api';
import { useQueryClient } from '@tanstack/react-query';
import { SetupScreen } from '../components/SetupScreen';
import { LogoUpload } from '../components/LogoUpload';
import { BankAccountsEditor, blankAccount } from '../components/BankAccounts';
import type { PreparedLogo } from '../lib/image';
import { PendingInvites } from '../components/PendingInvites';

const STEPS = [
  { title: 'Your business', sub: 'This is the name and address printed at the top of every invoice.' },
  { title: 'Contact & payment', sub: 'Where clients reach you and where they pay. You can fill this in later.' },
  { title: 'Invoice defaults', sub: 'Used for each new invoice. You can change any of it per invoice.' },
];

// right after signup. an invoice needs a company, so this comes first
export function Onboarding() {
  const me = useMe().data!;
  const [params] = useSearchParams();
  const adding = params.get('new') === '1' || me.companies.length > 0;
  const navigate = useNavigate();
  const toast = useToast();
  const create = useCreateCompany();
  const [logo, setLogo] = useState<PreparedLogo | null>(null);
  const uploadLogo = useSetLogo();
  const logout = useLogout();
  const shake = useAnimationControls();

  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [form, setForm] = useState<CompanyFields>(() => ({ ...defaultCompanyFields(), bankAccounts: [blankAccount()] }));
  const [error, setError] = useState('');
  // null = form, number = setup screen on that step
  const [stage, setStage] = useState<number | null>(null);
  const qc = useQueryClient();

  const set = <K extends keyof CompanyFields>(k: K, v: CompanyFields[K]) => setForm((f) => ({ ...f, [k]: v }));

  const go = (next: number) => {
    if (step === 0 && next > 0 && !form.name.trim()) {
      setError('Add your business name to continue.');
      void shake.start({ x: [0, -10, 10, -6, 6, 0], transition: { duration: 0.42 } });
      document.getElementById('ob-name')?.focus();
      return;
    }
    setError('');
    setDir(next > step ? 1 : -1);
    setStep(next);
  };

  const setupSteps = [
    { label: 'Creating your company' },
    ...(logo ? [{ label: 'Adding your logo' }] : []),
    { label: `Setting up numbering from ${formatInvoiceNumber(form.prefix, form.nextNumber)}` },
    { label: 'Drafting your first invoice' },
  ];

  // everything the invoice page needs is loaded behind the animation, so it opens instantly
  const finish = async () => {
    if (!form.name.trim()) return go(0);
    setError('');
    setStage(0);
    // each step shows for a beat even when the server is quick
    const beat = <T,>(p: Promise<T>) => Promise.all([p, new Promise((r) => setTimeout(r, 650))]).then(([v]) => v);
    let at = 0;
    const next = () => setStage(++at);

    let c: Company;
    try {
      c = await beat(create.mutateAsync({ ...form, name: form.name.trim() }));
    } catch (e) {
      setStage(null);
      setError((e as Error).message);
      void shake.start({ x: [0, -10, 10, -6, 6, 0], transition: { duration: 0.42 } });
      return;
    }
    rememberCompany(c.id);
    next();

    if (logo) {
      try {
        await beat(uploadLogo.mutateAsync({ logo, cid: c.id }));
      } catch (e) {
        toast(`${c.name} is ready, but the logo didn’t upload: ${(e as Error).message} Add it on the Company page.`);
      }
      next();
    }

    try {
      await beat(Promise.all([
        qc.prefetchQuery({ queryKey: keys.company(c.id), queryFn: () => api.companies.get(c.id) }),
        qc.prefetchQuery({ queryKey: keys.clients(c.id), queryFn: () => api.clients.list(c.id) }),
        qc.prefetchQuery({ queryKey: keys.items(c.id), queryFn: () => api.items.list(c.id) }),
      ]));
      next();
      const inv = await beat(api.invoices.create(c.id, null));
      qc.setQueryData(keys.invoice(c.id, inv.id), inv);
      await qc.prefetchQuery({ queryKey: keys.invoices(c.id), queryFn: () => api.invoices.list(c.id) });
      next();
      await new Promise((r) => setTimeout(r, 900)); // let the stamp land
      toast(`${c.name} is ready. Here’s your first invoice.`);
      navigate(`/app/${c.id}/invoices/${inv.id}`, { replace: true });
    } catch {
      // company exists, the invoices page will start the draft itself
      navigate(`/app/${c.id}/invoices`, { replace: true });
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (step < STEPS.length - 1) go(step + 1);
    else void finish();
  };

  const text = (k: keyof CompanyFields, label: string, opts: { full?: boolean; rows?: number; mono?: boolean; auto?: string; ph?: string } = {}) => (
    <label className={`f ${opts.full ? 'full' : ''}`}>
      {label}
      {opts.rows ? (
        <textarea className="in" id={`ob-${k}`} rows={opts.rows} value={String(form[k])} placeholder={opts.ph} onChange={(e) => set(k, e.target.value as never)} />
      ) : (
        <input
          className="in" id={`ob-${k}`} value={String(form[k])} placeholder={opts.ph} autoComplete={opts.auto}
          style={opts.mono ? { fontFamily: 'var(--f-mono)' } : undefined}
          onChange={(e) => set(k, e.target.value as never)}
        />
      )}
    </label>
  );

  const pages: ReactNode[] = [
    <div className="grid2" key="s0">
      {text('name', 'Business name', { full: true, auto: 'organization', ph: 'e.g. Nihal Studio OÜ' })}
      <div className="full"><span className="lbl-plain">Logo (optional)</span><LogoUpload value={logo?.dataUrl ?? null} onChange={setLogo} /></div>
      {text('regNo', 'Registry code')}
      {text('vatNo', 'VAT number')}
      {text('address', 'Address', { full: true, rows: 3, auto: 'street-address' })}
    </div>,
    <div className="grid2" key="s1">
      {text('email', 'Billing email', { auto: 'email', ph: 'Replies from clients go here' })}
      {text('phone', 'Phone', { auto: 'tel' })}
      {text('web', 'Website', { full: true })}
      <div className="full">
        <span className="lbl-plain">Bank accounts</span>
        <BankAccountsEditor value={form.bankAccounts} onChange={(list) => set('bankAccounts', list)} />
      </div>
    </div>,
    <div className="grid2" key="s2">
      <label className="f">Currency
        <select className="in" id="ob-currency" value={form.currency} onChange={(e) => set('currency', e.target.value)}>
          {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </label>
      <label className="f">Payment terms
        <select className="in" id="ob-terms" value={form.terms} onChange={(e) => set('terms', Number(e.target.value))}>
          {TERMS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
      </label>
      <label className="f">Tax / VAT %<NumberInput id="ob-tax" value={form.taxPct} onValue={(v) => set('taxPct', Math.min(100, v))} /></label>
      <span />
      {text('prefix', 'Invoice number prefix')}
      <label className="f">First number<NumberInput id="ob-next" value={form.nextNumber} onValue={(v) => set('nextNumber', Math.max(1, Math.round(v)))} /></label>
      <p className="hint full" style={{ margin: 0 }}>
        Already invoicing elsewhere? Set the first number to continue your sequence. Your first sent invoice will be{' '}
        <b className="mono">{formatInvoiceNumber(form.prefix, form.nextNumber)}</b>.
      </p>
      <div className="full"><span className="lbl-plain">Colour</span><Swatches value={form.accent} onChange={(a) => set('accent', a)} /></div>
    </div>,
  ];

  const preview: Company = { ...form, id: 'preview', logoUrl: logo?.dataUrl ?? null };
  const rows: [string, string][] = (
    [['Email', form.email], ['Phone', form.phone], ...companyBanks(form).map((b) => [b.bank || 'IBAN', b.iban]),
      ['First no.', formatInvoiceNumber(form.prefix, form.nextNumber)]] as [string, string][]
  ).filter((r) => r[1]);

  return (
    <div className="onb">
      <AnimatePresence>
        {stage !== null && (
          <SetupScreen name={form.name.trim()} accent={ACCENTS[form.accent]} logo={logo?.dataUrl ?? null} steps={setupSteps} stage={stage} />
        )}
      </AnimatePresence>
      <header className="onb-bar">
        <Link to={adding ? '/app' : '/'} className="brand"><div className="mark" aria-hidden="true">S</div><h1>SmartBills</h1></Link>
        <div className="right">
          {adding ? (
            <Link to="/app" className="btn ghost">Cancel</Link>
          ) : (
            <button type="button" className="btn ghost" onClick={() => logout.mutate(undefined, { onSettled: () => navigate('/') })}>Log out</button>
          )}
        </div>
      </header>

      <div className="onb-grid">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }}>
          <h2 className="onb-title">
            {adding ? 'Add a company' : <>Welcome, {firstName(me.user.name)}. <span>Let’s set up the company you invoice from.</span></>}
          </h2>

          <PendingInvites />

          <ol className="progress" aria-label="Setup steps">
            {STEPS.map((s, i) => (
              <li key={s.title} className={i <= step ? 'done' : ''}>
                <button type="button" onClick={() => go(i)} aria-current={i === step ? 'step' : undefined}>
                  <span className="track-bar">
                    <motion.span className="fill" initial={false} animate={{ scaleX: i <= step ? 1 : 0 }} transition={{ duration: 0.45, ease }} />
                  </span>
                  <span className="ptitle">{i + 1}. {s.title}</span>
                </button>
              </li>
            ))}
          </ol>

          <motion.form className="sec onb-card" onSubmit={onSubmit} animate={shake} noValidate>
            <AnimatePresence mode="wait" custom={dir} initial={false}>
              <motion.div
                key={step}
                custom={dir}
                variants={{
                  enter: (d: number) => ({ opacity: 0, x: d * 40 }),
                  center: { opacity: 1, x: 0 },
                  exit: (d: number) => ({ opacity: 0, x: d * -40 }),
                }}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.3, ease }}
              >
                <h3>{STEPS[step].title}</h3>
                <p className="hint" style={{ marginTop: -6, marginBottom: 14 }}>{STEPS[step].sub}</p>
                {pages[step]}
              </motion.div>
            </AnimatePresence>

            <AnimatePresence>
              {error && (
                <motion.p className="form-error" role="alert" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                  {error}
                </motion.p>
              )}
            </AnimatePresence>

            <div className="onb-actions">
              {step > 0 && <button type="button" className="btn ghost" onClick={() => go(step - 1)}>Back</button>}
              <span className="grow" />
              {step === 1 && <button type="button" className="btn ghost" onClick={() => go(2)}>Skip for now</button>}
              <motion.button type="submit" className="btn primary" disabled={stage !== null} whileTap={{ scale: 0.97 }}>
                {step < STEPS.length - 1 ? 'Continue' : 'Create company'}
              </motion.button>
            </div>
          </motion.form>
        </motion.div>

        <motion.div className="letter" initial={{ opacity: 0, y: 30, rotateX: 10 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} transition={{ duration: 0.8, delay: 0.15, ease }}>
          <article className="paper" style={{ '--inv': ACCENTS[form.accent] } as CSSProperties}>
            <AnimatePresence mode="wait" initial={false}>
              {logo && <motion.img key={logo.dataUrl} className="p-logo" src={logo.dataUrl} alt="" initial={{ opacity: 0, y: -6, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35, ease }} />}
            </AnimatePresence>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={form.name ? 'named' : 'empty'} className="lname" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                {form.name || 'Your business name'}
              </motion.div>
            </AnimatePresence>
            <div className="ladr">{companyLines(preview) || 'Address appears here'}</div>
            <div className="lrow">
              <AnimatePresence initial={false}>
                {rows.map(([a, b]) => (
                  <Fragment key={`${a}|${b}`}>
                    <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>{a}</motion.span>
                    <motion.span initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>{b}</motion.span>
                  </Fragment>
                ))}
              </AnimatePresence>
            </div>
            <div className="lfoot">
              <span className="lbl">Invoice</span>
              <span className="lbig">{formatInvoiceNumber(form.prefix, form.nextNumber)}</span>
            </div>
          </article>
          <p className="note">Your letterhead, live. It updates as you type.</p>
        </motion.div>
      </div>
    </div>
  );
}
