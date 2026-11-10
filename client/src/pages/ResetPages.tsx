import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion, useAnimationControls } from 'framer-motion';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isEmail } from '@smartbills/shared';
import { api } from '../lib/api';
import { keys } from '../lib/queries';
import { useToast } from '../components/Toast';
import { ease } from '../components/ui';

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="invite-page">
      <Link to="/" className="brand"><div className="mark" aria-hidden="true">S</div><h1>SmartBills</h1></Link>
      <motion.div className="auth-card invite-card" initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.5, ease }}>
        {children}
      </motion.div>
    </div>
  );
}

function ErrorLine({ msg }: { msg: string }) {
  return (
    <AnimatePresence>
      {msg && (
        <motion.p className="form-error" role="alert" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
          {msg}
        </motion.p>
      )}
    </AnimatePresence>
  );
}

export function ForgotPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const shake = useAnimationControls();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isEmail(email)) {
      setError('Enter the email you log in with.');
      void shake.start({ x: [0, -10, 10, -6, 6, 0], transition: { duration: 0.42 } });
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.auth.forgot(email.trim());
      setSent(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell>
      <AnimatePresence mode="wait" initial={false}>
        {sent ? (
          <motion.div key="sent" className="reset-done" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease }}>
            <motion.div className="big-check" initial={{ scale: 0.4, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 16 }} aria-hidden="true">✓</motion.div>
            <h2>Check your email</h2>
            <p className="sub">If <b>{email.trim()}</b> has a SmartBills account, a link to choose a new password is on its way. It works for 1 hour.</p>
            <p className="switch-mode">No email after a few minutes? Check spam, or <button type="button" className="link" onClick={() => setSent(false)}>try again</button>.</p>
            <Link className="btn big full-w" to="/login">Back to log in</Link>
          </motion.div>
        ) : (
          <motion.form key="form" onSubmit={submit} animate={shake} noValidate className="reset-form" initial={{ opacity: 0, y: 10 }} exit={{ opacity: 0, y: -10 }}>
            <h2>Forgot your password?</h2>
            <p className="sub">Enter your email and we’ll send you a link to choose a new one.</p>
            <label className="f">Email
              <input className="in big" id="forgot-email" type="email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <ErrorLine msg={error} />
            <motion.button type="submit" className="btn primary big full-w" disabled={busy} whileTap={{ scale: 0.98 }}>{busy ? 'Sending…' : 'Send reset link'}</motion.button>
            <p className="switch-mode">Remembered it? <Link to="/login">Log in</Link></p>
          </motion.form>
        )}
      </AnimatePresence>
    </Shell>
  );
}

export function ResetPage() {
  const { token = '' } = useParams<{ token: string }>();
  const info = useQuery({ queryKey: ['reset', token], queryFn: () => api.auth.resetInfo(token), retry: false });
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const shake = useAnimationControls();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();

  const fail = (msg: string) => {
    setError(msg);
    void shake.start({ x: [0, -10, 10, -6, 6, 0], transition: { duration: 0.42 } });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return fail('Use at least 8 characters.');
    if (password !== confirm) return fail('The two passwords don’t match.');
    setBusy(true);
    setError('');
    try {
      const me = await api.auth.reset(token, password);
      qc.setQueryData(keys.me, me);
      toast('Password changed. You’re logged in.');
      navigate(me.companies.length ? '/app' : '/onboarding', { replace: true });
    } catch (err) {
      fail((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (info.isLoading) return <Shell><p className="sub">Checking your link…</p></Shell>;
  if (!info.data) {
    return (
      <Shell>
        <h2>This link doesn’t work</h2>
        <p className="sub">{(info.error as Error | null)?.message ?? 'It may be mistyped.'}</p>
        <Link className="btn primary big full-w" to="/forgot">Get a new link</Link>
      </Shell>
    );
  }

  return (
    <Shell>
      <motion.form onSubmit={submit} animate={shake} noValidate className="reset-form">
        <h2>Choose a new password</h2>
        <p className="sub">For <b>{info.data.email}</b>. You’ll be logged out everywhere else.</p>
        <input type="email" autoComplete="username" value={info.data.email} readOnly hidden />
        <label className="f">New password (8+ characters)
          <input className="in big" id="reset-password" type="password" autoComplete="new-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <label className="f">Type it again
          <input className="in big" id="reset-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
        <ErrorLine msg={error} />
        <motion.button type="submit" className="btn primary big full-w" disabled={busy} whileTap={{ scale: 0.98 }}>{busy ? 'Saving…' : 'Save and log in'}</motion.button>
      </motion.form>
    </Shell>
  );
}
