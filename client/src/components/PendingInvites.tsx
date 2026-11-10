import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ROLE_INFO, type MyInvite } from '@smartbills/shared';
import { rememberCompany } from '../lib/auth';
import { useAcceptInvite, useDeclineInvite, useMyInvites } from '../lib/queries';
import { CompanyBadge } from './AppShell';
import { useToast } from './Toast';
import { ease } from './ui';

// also on onboarding, so an invited accountant doesn't have to create a company first
export function PendingInvites({ compact = false, onDone }: { compact?: boolean; onDone?: () => void }) {
  const { data } = useMyInvites();
  if (!data?.length) return null;
  return (
    <div className={compact ? 'pinv compact' : 'pinv'}>
      {!compact && <h3 className="pinv-title">You’ve been invited</h3>}
      <AnimatePresence initial={false}>
        {data.map((i, k) => <InviteCard key={i.id} i={i} k={k} compact={compact} onDone={onDone} />)}
      </AnimatePresence>
      {!compact && <p className="hint">Or set up a company of your own below.</p>}
    </div>
  );
}

function InviteCard({ i, k, compact, onDone }: { i: MyInvite; k: number; compact: boolean; onDone?: () => void }) {
  const accept = useAcceptInvite();
  const decline = useDeclineInvite();
  const navigate = useNavigate();
  const toast = useToast();
  const busy = accept.isPending || decline.isPending;
  return (
    <motion.div
      className="pinv-card"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0, transition: { delay: 0.05 * k, duration: 0.35, ease } }}
      exit={{ opacity: 0, height: 0, marginBottom: 0 }}
    >
      <CompanyBadge c={i.company} size={compact ? 26 : 40} />
      <div className="grow">
        <b>{i.company.name}</b>
        <small>{i.invitedBy} · as {ROLE_INFO[i.role].label}</small>
      </div>
      {!compact && (
        <button type="button" className="btn small ghost" disabled={busy} onClick={() => decline.mutate(i.id, { onError: (e) => toast(e.message) })}>
          Decline
        </button>
      )}
      <button
        type="button" className="btn small primary" disabled={busy}
        onClick={() =>
          accept.mutate({ id: i.id }, {
            onSuccess: (r) => {
              onDone?.();
              rememberCompany(r.companyId);
              toast(`Welcome to ${i.company.name}`);
              navigate(`/app/${r.companyId}/overview`);
            },
            onError: (e) => toast(e.message),
          })
        }
      >
        Join
      </button>
    </motion.div>
  );
}
