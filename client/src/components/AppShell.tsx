import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ACCENTS, ROLE_INFO, type CompanySummary } from '@smartbills/shared';
import { Segmented, ease } from './ui';
import { useToast } from './Toast';
import { rememberCompany } from '../lib/auth';
import { initials } from '../lib/format';
import { useClients, useInvoices, useItems, useLogout, useMe, useMyInvites } from '../lib/queries';
import { InvoicesIndex, InvoicePage } from '../pages/InvoicePage';
import { ClientsPage } from '../pages/ClientsPage';
import { ItemsPage } from '../pages/ItemsPage';
import { CompanyPage } from '../pages/CompanyPage';
import { TeamPage } from '../pages/TeamPage';
import { DashboardPage } from '../pages/DashboardPage';
import { PendingInvites } from './PendingInvites';

type Section = 'overview' | 'invoices' | 'clients' | 'items' | 'settings' | 'team';

export function AppShell() {
  const { companyId = '' } = useParams<{ companyId: string }>();
  const me = useMe().data!;
  const location = useLocation();
  const navigate = useNavigate();
  const company = me.companies.find((c) => c.id === companyId);

  useEffect(() => {
    if (company) rememberCompany(company.id);
  }, [company]);

  const invoices = useInvoices().data;
  const clients = useClients().data;
  const items = useItems().data;

  if (!company) return <Navigate to="/app" replace />;

  const section = (location.pathname.split('/')[3] || 'overview') as Section;
  const count = (n?: number) => (n === undefined ? null : <span className="count">{n}</span>);

  return (
    <>
      <header className="bar">
        <Link to="/app" className="brand" aria-label="SmartBills home">
          <div className="mark" aria-hidden="true">S</div>
        </Link>
        <CompanySwitcher current={company} companies={me.companies} />
        <Segmented<Section>
          className="nav"
          label="Pages"
          layoutId="nav-thumb"
          value={section}
          onChange={(v) => navigate(`/app/${companyId}/${v}`)}
          options={[
            { value: 'overview', label: 'Overview' },
            { value: 'invoices', label: <>Invoices {count(invoices?.length)}</> },
            { value: 'clients', label: <>Clients {count(clients?.length)}</> },
            { value: 'items', label: <>Items {count(items?.length)}</> },
            { value: 'settings', label: 'Company' },
            { value: 'team', label: 'Team' },
          ]}
        />
        <div className="right">
          <UserMenu name={me.user.name} email={me.user.email} />
        </div>
      </header>

      {/* key on company+section so switching company replays the entrance */}
      <Routes location={location} key={`${companyId}:${section}`}>
          <Route index element={<Navigate to="overview" replace />} />
          <Route path="overview" element={<DashboardPage />} />
          <Route path="invoices" element={<InvoicesIndex />} />
          <Route path="invoices/:id" element={<InvoicePage />} />
          <Route path="clients" element={<ClientsPage />} />
          <Route path="items" element={<ItemsPage />} />
          <Route path="settings" element={<CompanyPage />} />
          <Route path="team" element={<TeamPage />} />
          <Route path="*" element={<Navigate to="overview" replace />} />
        </Routes>
    </>
  );
}

// popovers
function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return { open, setOpen, ref };
}

function Pop({ open, children, align = 'left', label }: { open: boolean; children: ReactNode; align?: 'left' | 'right'; label: string }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className={`pop ${align}`}
          role="menu"
          aria-label={label}
          initial={{ opacity: 0, y: -8, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.98, transition: { duration: 0.12 } }}
          transition={{ duration: 0.22, ease }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function CompanyBadge({ c, size = 28 }: { c: Pick<CompanySummary, 'name' | 'accent'> & { logoUrl?: string | null }; size?: number }) {
  if (c.logoUrl) {
    return (
      <span className="cbadge logo" style={{ width: size, height: size }} aria-hidden="true">
        <img src={c.logoUrl} alt="" />
      </span>
    );
  }
  return (
    <span className="cbadge" style={{ width: size, height: size, background: ACCENTS[c.accent] ?? ACCENTS.cobalt }} aria-hidden="true">
      {initials(c.name)}
    </span>
  );
}

function CompanySwitcher({ current, companies }: { current: CompanySummary; companies: CompanySummary[] }) {
  const { open, setOpen, ref } = usePopover();
  const navigate = useNavigate();
  const location = useLocation();
  const section = location.pathname.split('/')[3] || 'invoices';
  const invites = useMyInvites().data?.length ?? 0;

  const go = (id: string) => {
    setOpen(false);
    if (id === current.id) return;
    // same section, but drop the invoice id (belongs to the old company)
    navigate(`/app/${id}/${section === 'invoices' ? 'invoices' : section}`);
  };

  return (
    <div className="switcher" ref={ref}>
      <button type="button" className="switch-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={current.id}
            className="switch-current"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease }}
          >
            <CompanyBadge c={current} />
            <span className="switch-name">{current.name}</span>
          </motion.span>
        </AnimatePresence>
        {invites > 0 && <motion.span className="invite-dot" initial={{ scale: 0 }} animate={{ scale: 1 }} aria-label={`${invites} invitation${invites > 1 ? 's' : ''}`} />}
        <motion.svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" animate={{ rotate: open ? 180 : 0 }} aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </motion.svg>
      </button>
      <Pop open={open} label="Switch company">
        <div className="pop-label">Your companies</div>
        {companies.map((c, i) => (
          <motion.button
            key={c.id}
            type="button"
            role="menuitemradio"
            aria-checked={c.id === current.id}
            className={`pop-item ${c.id === current.id ? 'on' : ''}`}
            onClick={() => go(c.id)}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0, transition: { delay: 0.03 * i } }}
          >
            <CompanyBadge c={c} size={26} />
            <span className="grow">
              <b>{c.name}</b>
              <small>{c.invoices} invoice{c.invoices === 1 ? '' : 's'}{c.role !== 'owner' && ` · ${ROLE_INFO[c.role].label}`}</small>
            </span>
            {c.id === current.id && (
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
            )}
          </motion.button>
        ))}
        {invites > 0 && (
          <>
            <div className="pop-sep" />
            <div className="pop-label">Invitations</div>
            <PendingInvites compact onDone={() => setOpen(false)} />
          </>
        )}
        <div className="pop-sep" />
        <button type="button" role="menuitem" className="pop-item" onClick={() => { setOpen(false); navigate('/onboarding?new=1'); }}>
          <span className="cbadge add" style={{ width: 26, height: 26 }} aria-hidden="true">+</span>
          <span className="grow"><b>Add a company</b></span>
        </button>
      </Pop>
    </div>
  );
}

function UserMenu({ name, email }: { name: string; email: string }) {
  const { open, setOpen, ref } = usePopover();
  const logout = useLogout();
  const navigate = useNavigate();
  const toast = useToast();
  return (
    <div className="switcher" ref={ref}>
      <button type="button" className="user-btn" aria-haspopup="menu" aria-expanded={open} aria-label="Account" onClick={() => setOpen(!open)}>
        {initials(name)}
      </button>
      <Pop open={open} align="right" label="Account">
        <div className="pop-user">
          <b>{name}</b>
          <small>{email}</small>
        </div>
        <div className="pop-sep" />
        <button
          type="button"
          role="menuitem"
          className="pop-item"
          onClick={() => logout.mutate(undefined, { onSettled: () => { navigate('/'); toast('Logged out'); } })}
        >
          <span className="grow"><b>Log out</b></span>
        </button>
      </Pop>
    </div>
  );
}
