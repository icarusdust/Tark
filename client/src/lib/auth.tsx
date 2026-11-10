import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useMe } from './queries';

export const LAST_COMPANY = 'sb.company';
export const rememberCompany = (id: string) => {
  try {
    localStorage.setItem(LAST_COMPANY, id);
  } catch {
    /* ignore */
  }
};
export const lastCompany = () => {
  try {
    return localStorage.getItem(LAST_COMPANY);
  } catch {
    return null;
  }
};

export function Splash({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="splash" role="status">
      <motion.div
        className="mark"
        animate={{ rotate: [-6, 6, -6] }}
        transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
        aria-hidden="true"
      >
        S
      </motion.div>
      <span>{label}</span>
    </div>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { data, isLoading, error } = useMe();
  const location = useLocation();
  if (isLoading) return <Splash />;
  if (error) return <Splash label="Can’t reach the server. Retrying…" />;
  if (!data) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}

// last used company, or onboarding if none
export function AppHome() {
  const me = useMe().data!;
  if (!me.companies.length) return <Navigate to="/onboarding" replace />;
  const last = lastCompany();
  const target = me.companies.find((c) => c.id === last) ?? me.companies[0];
  return <Navigate to={`/app/${target.id}/overview`} replace />;
}
