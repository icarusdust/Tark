import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useAnimationControls } from 'framer-motion';
import { useQueryClient } from '@tanstack/react-query';
import type { Me } from '@smartbills/shared';
import { api } from '../lib/api';
import { keys, useMe } from '../lib/queries';
import { ease } from '../components/ui';

const floaters = [
  { label: 'Paid', sub: 'INV-2026-012 · €1,488.00', cls: 'paid', x: '8%', y: '14%', d: 0 },
  { label: 'Opened', sub: 'INV-2026-013 · 2 min ago', cls: 'opened', x: '46%', y: '40%', d: 0.6 },
  { label: 'Sent', sub: 'SC-004 · Kohvik Mäe', cls: 'sent', x: '14%', y: '66%', d: 1.2 },
];

export function AuthPage({ mode }: { mode: 'login' | 'signup' }) {
  const me = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const shake = useAnimationControls();
  const st = location.state as { from?: string; email?: string; invite?: string } | null;
  const [form, setForm] = useState({ name: '', email: st?.email ?? '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const signup = mode === 'signup';
  const from = st?.from;

  if (me.data) return <Navigate to={from ?? '/app'} replace />;

  const fail = (msg: string) => {
    setError(msg);
    void shake.start({ x: [0, -10, 10, -6, 6, 0], transition: { duration: 0.42 } });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (signup && !form.name.trim()) return fail('Tell us your name.');
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) return fail('Enter a valid email address.');
    if (signup && form.password.length < 8) return fail('Use at least 8 characters for your password.');
    if (!form.password) return fail('Enter your password.');
    setBusy(true);
    setError('');
    try {
      const result: Me = signup
        ? await api.auth.signup({ name: form.name.trim(), email: form.email.trim(), password: form.password })
        : await api.auth.login({ email: form.email.trim(), password: form.password });
      qc.setQueryData(keys.me, result);
      navigate(from ?? (result.companies.length ? '/app' : '/onboarding'), { replace: true });
    } catch (err) {
      fail((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const input = (k: 'name' | 'email' | 'password', label: string, type = 'text', auto = '') => (
    <label className="f">
      {label}
      <input
        className="in big"
        id={`auth-${k}`}
        type={type}
        autoComplete={auto}
        value={form[k]}
        onChange={(e) => setForm({ ...form, [k]: e.target.value })}
      />
    </label>
  );

  return (
    <div className="auth">
      <motion.div className="auth-main" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5, ease }}>
        <Link to="/" className="brand"><div className="mark" aria-hidden="true">S</div><h1>SmartBills</h1></Link>
        <motion.form className="auth-card" onSubmit={submit} animate={shake} noValidate>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={mode} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.25, ease }}>
              <h2>{signup ? 'Create your account' : 'Welcome back'}</h2>
              <p className="sub">
                {st?.invite
                  ? `Then you’ll join ${st.invite}.`
                  : signup ? 'Next, you’ll set up the company you invoice from.' : 'Log in to your invoices.'}
              </p>
            </motion.div>
          </AnimatePresence>
          <AnimatePresence initial={false}>
            {signup && (
              <motion.div key="name" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}>
                {input('name', 'Your name', 'text', 'name')}
              </motion.div>
            )}
          </AnimatePresence>
          {input('email', 'Email', 'email', 'email')}
          {input('password', signup ? 'Password (8+ characters)' : 'Password', 'password', signup ? 'new-password' : 'current-password')}
          {!signup && <Link to="/forgot" className="forgot">Forgot password?</Link>}
          <AnimatePresence>
            {error && (
              <motion.p className="form-error" role="alert" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                {error}
              </motion.p>
            )}
          </AnimatePresence>
          <motion.button type="submit" className="btn primary big full-w" disabled={busy} whileTap={{ scale: 0.98 }}>
            {busy ? (signup ? 'Creating account…' : 'Logging in…') : signup ? 'Create account' : 'Log in'}
          </motion.button>
          <p className="switch-mode">
            {signup ? 'Already have an account?' : 'New to SmartBills?'}{' '}
            <Link to={signup ? '/login' : '/signup'} state={location.state} onClick={() => setError('')}>
              {signup ? 'Log in' : 'Create an account'}
            </Link>
          </p>
        </motion.form>
      </motion.div>

      <div className="auth-side" aria-hidden="true">
        <motion.h3 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3, duration: 0.6, ease }}>
          Every invoice, from draft to paid, in one place.
        </motion.h3>
        {floaters.map((f) => (
          <motion.div
            key={f.label}
            className={`float-card ${f.cls}`}
            style={{ left: f.x, top: f.y }}
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: [0, -10, 0] }}
            transition={{ opacity: { delay: 0.4 + f.d * 0.4, duration: 0.6 }, y: { delay: f.d, duration: 5, repeat: Infinity, ease: 'easeInOut' } }}
          >
            <b>{f.label}</b>
            <span>{f.sub}</span>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
