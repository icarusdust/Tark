import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { LANGUAGES, LANGUAGE_LABEL, formatMoney, nameKey, type Client, type ClientFields, type ClientKind } from '@smartbills/shared';
import { Avatar, ConfirmButton, Icon, PageMotion, PageState, SearchBox, Segmented, SidePanel, ease } from '../components/ui';
import { useToast } from '../components/Toast';
import { useAppPath, useCan, useClients, useCompany, useCreateInvoice, useDeleteClient, useSaveClient } from '../lib/queries';

const EMPTY: ClientFields = { kind: 'company', name: '', contact: '', email: '', address: '', vat: '', language: '' };

export function ClientsPage() {
  const { data: clients, error } = useClients();
  const currency = useCompany().data?.currency ?? 'EUR';
  const create = useCreateInvoice();
  const navigate = useNavigate();
  const path = useAppPath();
  const location = useLocation();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Client | 'new' | null>(null);
  const canWrite = useCan('invoices.write');

  // from the invoice's Edit button
  useEffect(() => {
    const id = (location.state as { edit?: string } | null)?.edit;
    if (!id || !clients) return;
    const c = clients.find((x) => x.id === id);
    if (c && canWrite) setEditing(c);
    navigate(location.pathname, { replace: true, state: null });
  }, [clients, location.state, location.pathname, navigate, canWrite]);

  const list = (clients ?? []).filter((c) => !q || nameKey([c.name, c.contact, c.email].join(' ')).includes(nameKey(q)));

  const newInvoiceFor = (c: Client) =>
    create.mutate(c.id, {
      onSuccess: (i) => { navigate(path(`invoices/${i.id}`)); toast(`New draft for ${c.name}`); },
      onError: (e) => toast(e.message),
    });

  return (
    <PageMotion>
      <div className="page-head">
        <div>
          <h2>Clients</h2>
          <p>The people and companies you bill. Pick one on an invoice and their details fill in.</p>
        </div>
        <div className="tools">
          <SearchBox value={q} onChange={setQ} label="Search clients" />
          {canWrite && <button type="button" className="btn primary" onClick={() => setEditing('new')}><Icon.plus />Add client</button>}
        </div>
      </div>

      {!clients ? (
        <PageState error={error} />
      ) : list.length === 0 ? (
        <div className="empty">
          <b>{clients.length ? 'No clients match' : 'No clients yet'}</b>
          {clients.length ? 'Try another name.' : 'Add your first client here, or create one straight from an invoice.'}
        </div>
      ) : (
        <motion.div className="cards" initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.05 } } }}>
          <AnimatePresence initial={false}>
            {list.map((c) => (
              <motion.article
                key={c.id}
                className="ccard"
                layout
                variants={{ hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0 } }}
                exit={{ opacity: 0, scale: 0.95 }}
                whileHover={{ y: -3 }}
                transition={{ duration: 0.4, ease }}
              >
                <div className="top">
                  <Avatar name={c.name} />
                  <div>
                    <b>{c.name}{c.kind === 'person' && <span className="kind-tag">Individual</span>}</b>
                    <div className="sub">{[c.contact, c.email].filter(Boolean).join(' · ') || 'No contact details'}</div>
                    <div className="sub">{c.address}</div>
                  </div>
                </div>
                <div className="stats">
                  <div><small>Invoices</small><span>{c.stats.invoices}</span></div>
                  <div><small>Billed</small><span>{formatMoney(c.stats.billedCents, currency)}</span></div>
                  <div><small>Unpaid</small><span className={c.stats.unpaidCents > 0 ? 'owe' : ''}>{formatMoney(c.stats.unpaidCents, currency)}</span></div>
                </div>
                {canWrite && (
                  <div className="acts">
                    <button type="button" className="btn small primary" onClick={() => newInvoiceFor(c)} disabled={create.isPending}>New invoice</button>
                    <button type="button" className="btn small" onClick={() => setEditing(c)}>Edit</button>
                  </div>
                )}
              </motion.article>
            ))}
          </AnimatePresence>
        </motion.div>
      )}

      <ClientPanel editing={editing} onClose={() => setEditing(null)} />
    </PageMotion>
  );
}

function ClientPanel({ editing, onClose }: { editing: Client | 'new' | null; onClose: () => void }) {
  const save = useSaveClient();
  const del = useDeleteClient();
  const toast = useToast();
  const isNew = editing === 'new';
  const [form, setForm] = useState<ClientFields>(EMPTY);
  const companyLang = useCompany().data?.language ?? 'en';

  useEffect(() => {
    if (editing && editing !== 'new') {
      const { kind, name, contact, email, address, vat, language } = editing;
      setForm({ kind, name, contact, email, address, vat, language });
    } else setForm(EMPTY);
  }, [editing]);

  const submit = () => {
    if (!form.name.trim()) {
      toast('Add a client name first');
      return;
    }
    save.mutate(
      { id: isNew || !editing ? undefined : editing.id, data: form },
      { onSuccess: (c) => { toast(isNew ? `${c.name} added` : 'Client saved'); onClose(); }, onError: (e) => toast(e.message) },
    );
  };

  const person = form.kind === 'person';
  const field = (k: Exclude<keyof ClientFields, 'language' | 'kind'>, label: string, rows?: number) => (
    <motion.label className="f" variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } }}>
      {label}
      {rows ? (
        <textarea className="in" id={`c-${k}`} rows={rows} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
      ) : (
        <input className="in" id={`c-${k}`} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} autoFocus={k === 'name'} />
      )}
    </motion.label>
  );

  return (
    <SidePanel
      open={!!editing}
      onClose={onClose}
      title={isNew ? 'New client' : 'Edit client'}
      sub={isNew ? 'Saved clients appear in the Bill to list on every invoice.' : 'Drafts update right away. Sent invoices keep the details they were sent with.'}
      footer={
        <>
          {!isNew && editing && (
            <ConfirmButton
              label="Delete" confirmLabel="Confirm delete"
              onConfirm={() => del.mutate(editing.id, { onSuccess: () => { toast(`${editing.name} removed`); onClose(); }, onError: (e) => toast(e.message) })}
            />
          )}
          <span className="sp" />
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn primary" onClick={submit} disabled={save.isPending}>{isNew ? 'Add client' : 'Save'}</button>
        </>
      }
    >
      <motion.div className="f" variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } }}>
        Client type
        <Segmented<ClientKind>
          label="Client type" layoutId="client-kind" value={form.kind}
          onChange={(kind) => setForm({ ...form, kind })}
          options={[{ value: 'company', label: 'Company' }, { value: 'person', label: 'Individual' }]}
        />
      </motion.div>
      {field('name', person ? 'Full name' : 'Company name')}
      {!person && field('contact', 'Contact person')}
      {field('email', 'Email')}
      {field('address', 'Address', 3)}
      {!person && field('vat', 'VAT / registry number')}
      {person && (
        <p className="hint" style={{ margin: 0 }}>
          A private person needs no registry code or VAT number. Name and address are enough for an invoice.
        </p>
      )}
      <motion.label className="f" variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } }}>
        Invoice language
        <select className="in" id="c-language" value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value as ClientFields['language'] })}>
          <option value="">Company default ({LANGUAGE_LABEL[companyLang]})</option>
          {LANGUAGES.map((l) => <option key={l} value={l}>{LANGUAGE_LABEL[l]}</option>)}
        </select>
      </motion.label>
    </SidePanel>
  );
}
