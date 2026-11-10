import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Activity as ActivityItem, EmailStatus } from '@smartbills/shared';
import { timeAgo } from '../../lib/format';
import { ease } from '../ui';

const LABEL: Record<ActivityItem['type'], string> = {
  emailed: 'Emailed',
  opened: 'Email opened',
  viewed: 'Invoice viewed online',
  sent: 'Marked as sent',
  paid: 'Marked as paid',
  unpaid: 'Marked as unpaid',
  failed: 'Email failed',
  reminded: 'Payment reminder sent',
  credited: 'Credit note issued',
  accepted: 'Quote accepted',
  declined: 'Quote declined',
  audit: '',
};

function describe(a: ActivityItem) {
  if (a.type === 'audit') return { title: `${a.by ?? 'Someone'} ${a.detail}`, sub: '' };
  const by = a.by && a.by !== 'SmartBills' ? `by ${a.by}` : a.by === 'SmartBills' ? 'automatically' : '';
  return { title: LABEL[a.type] ?? a.type, sub: [a.detail, by].filter(Boolean).join(' · ') };
}

// keep '5 min ago' fresh
function useNow(ms = 30_000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function TrackingSummary({ email }: { email: EmailStatus | null }) {
  const now = useNow();
  if (!email) return <p className="hint" style={{ marginTop: 0 }}>Not emailed from SmartBills yet.</p>;
  if (email.status === 'failed') return <div className="track"><span className="tchip bad">Last email failed</span></div>;
  return (
    <div className="track">
      <span className="tchip">Emailed {timeAgo(email.sentAt, now)}</span>
      <AnimatePresence mode="popLayout" initial={false}>
        {email.openedAt ? (
          <motion.span key={`o${email.openCount}`} className="tchip good" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 22 }}>
            <Eye /> Opened{email.openCount > 1 ? ` ${email.openCount}×` : ''} · {timeAgo(email.lastOpenedAt, now)}
          </motion.span>
        ) : (
          <motion.span key="wait" className="tchip quiet" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <span className="pulse" aria-hidden="true" /> Not opened yet
          </motion.span>
        )}
        {email.viewedAt && (
          <motion.span key={`v${email.viewCount}`} className="tchip good" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 22 }}>
            Viewed online{email.viewCount > 1 ? ` ${email.viewCount}×` : ''}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}

export function ActivityFeed({ items }: { items: ActivityItem[] }) {
  const now = useNow();
  if (!items.length) return null;
  return (
    <ol className="activity">
      <AnimatePresence initial={false}>
        {items.map((a) => (
          <motion.li
            key={a.id}
            layout
            className={`act ${a.type}`}
            initial={{ opacity: 0, x: -10, height: 0 }}
            animate={{ opacity: 1, x: 0, height: 'auto' }}
            transition={{ duration: 0.35, ease }}
          >
            <span className="dot" aria-hidden="true" />
            <div>
              <b>{describe(a).title}</b>
              {describe(a).sub && <span>{describe(a).sub}</span>}
            </div>
            <time dateTime={a.at} title={new Date(a.at).toLocaleString()}>{timeAgo(a.at, now)}</time>
          </motion.li>
        ))}
      </AnimatePresence>
    </ol>
  );
}

export const Eye = () => (
  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);
