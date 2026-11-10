import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import { ROLE_INFO } from '@smartbills/shared';
import { api } from '../lib/api';
import { rememberCompany } from '../lib/auth';
import { useAcceptInvite, useLogout, useMe } from '../lib/queries';
import { CompanyBadge } from '../components/AppShell';
import { useToast } from '../components/Toast';
import { RoleChip } from './TeamPage';
import { ease } from '../components/ui';

// works logged in or out
export function InvitePage() {
  const { token = '' } = useParams<{ token: string }>();
  const me = useMe();
  const preview = useQuery({ queryKey: ['invite', token], queryFn: () => api.invites.preview(token), retry: false });
  const accept = useAcceptInvite();
  const logout = useLogout();
  const navigate = useNavigate();
  const toast = useToast();
  const back = `/invite/${token}`;

  const p = preview.data;
  const user = me.data?.user;

  const body = () => {
    if (preview.isLoading || me.isLoading) return <p className="sub">Loading the invitation…</p>;
    if (!p) {
      return (
        <>
          <h2>Invitation not found</h2>
          <p className="sub">{(preview.error as Error | null)?.message ?? 'This link isn’t valid.'}</p>
          <Link className="btn" to={user ? '/app' : '/'}>{user ? 'Go to SmartBills' : 'Go to the home page'}</Link>
        </>
      );
    }
    const head = (
      <>
        <motion.div className="inv-badge" initial={{ scale: 0.6, rotate: -8, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 18, delay: 0.1 }}>
          <CompanyBadge c={p.company} size={64} />
        </motion.div>
        <p className="sub center">{p.invitedBy} invited you to join</p>
        <h2 className="center">{p.company.name}</h2>
        <div className="inv-role">
          <RoleChip role={p.role} />
          <span>{ROLE_INFO[p.role].summary}</span>
        </div>
      </>
    );

    if (p.status === 'accepted') {
      return (
        <>
          {head}
          <p className="form-note">This invitation has already been accepted.</p>
          <Link className="btn primary big full-w" to={user ? '/app' : '/login'}>{user ? 'Open SmartBills' : 'Log in'}</Link>
        </>
      );
    }
    if (p.status === 'expired') {
      return (
        <>
          {head}
          <p className="form-note">This invitation has expired. Ask {p.invitedBy} to send a new one.</p>
        </>
      );
    }
    if (!user) {
      const to = p.accountExists ? '/login' : '/signup';
      return (
        <>
          {head}
          <p className="form-note">
            {p.accountExists
              ? <>Log in as <b>{p.email}</b> to accept.</>
              : <>Create your SmartBills account with <b>{p.email}</b> to accept. It takes a few seconds.</>}
          </p>
          <motion.button
            type="button" className="btn primary big full-w" whileTap={{ scale: 0.98 }}
            onClick={() => navigate(to, { state: { from: back, email: p.email, invite: p.company.name } })}
          >
            {p.accountExists ? 'Log in to accept' : 'Create account'}
          </motion.button>
        </>
      );
    }
    if (user.email !== p.email) {
      return (
        <>
          {head}
          <p className="form-note warn">
            You’re logged in as <b>{user.email}</b>, but this invitation is for <b>{p.email}</b>.
          </p>
          <button type="button" className="btn big full-w" onClick={() => logout.mutate(undefined, { onSettled: () => navigate(back, { replace: true }) })}>
            Log out and continue as {p.email}
          </button>
        </>
      );
    }
    return (
      <>
        {head}
        {accept.error && <p className="form-error" role="alert">{accept.error.message}</p>}
        <motion.button
          type="button" className="btn primary big full-w" whileTap={{ scale: 0.98 }} disabled={accept.isPending}
          onClick={() =>
            accept.mutate({ token }, {
              onSuccess: (r) => {
                rememberCompany(r.companyId);
                toast(`Welcome to ${p.company.name}`);
                navigate(`/app/${r.companyId}/overview`, { replace: true });
              },
            })
          }
        >
          {accept.isPending ? 'Joining…' : `Join ${p.company.name}`}
        </motion.button>
        <Link className="switch-mode" to="/app">Not now</Link>
      </>
    );
  };

  return (
    <div className="invite-page">
      <Link to="/" className="brand"><div className="mark" aria-hidden="true">S</div><h1>SmartBills</h1></Link>
      <motion.div className="auth-card invite-card" initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.5, ease }}>
        {body()}
      </motion.div>
    </div>
  );
}
