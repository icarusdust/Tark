import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import type { Client, ClientKind, ClientSnapshot } from '@smartbills/shared';
import { Avatar, Segmented, ease } from '../ui';
import { useAppPath, useSaveClient } from '../../lib/queries';
import { useToast } from '../Toast';

const collapse = {
  initial: { height: 0, opacity: 0 },
  animate: { height: 'auto', opacity: 1 },
  exit: { height: 0, opacity: 0 },
  transition: { duration: 0.32, ease },
  style: { overflow: 'hidden' },
};

export function BillTo({ clientId, clients, to, onClient }: {
  clientId: string | null; clients: Client[]; to: ClientSnapshot | null; onClient: (id: string | null) => void;
}) {
  const [creating, setCreating] = useState(false);
  const BLANK = { kind: 'company' as ClientKind, name: '', email: '', address: '', vat: '' };
  const [form, setForm] = useState(BLANK);
  const save = useSaveClient();
  const toast = useToast();
  const navigate = useNavigate();
  const path = useAppPath();

  const known = !clientId || clients.some((c) => c.id === clientId);

  const saveNew = () => {
    if (!form.name.trim()) {
      toast('Add a client name first');
      document.getElementById('nc-name')?.focus();
      return;
    }
    save.mutate(
      { data: { kind: form.kind, name: form.name.trim(), contact: '', email: form.email.trim(), address: form.address.trim(), vat: form.kind === 'company' ? form.vat.trim() : '', language: '' } },
      {
        onSuccess: (c) => {
          onClient(c.id);
          setCreating(false);
          toast(`${c.name} added to Clients`);
        },
        onError: (e) => toast(e.message),
      },
    );
  };

  return (
    <>
      <label className="f">
        Client
        <select
          className="in"
          id="f-client"
          value={creating ? '__new' : clientId ?? ''}
          onChange={(e) => {
            const v = e.target.value;
            if (v === '__new') {
              setForm(BLANK);
              setCreating(true);
              setTimeout(() => document.getElementById('nc-name')?.focus(), 150);
              return;
            }
            setCreating(false);
            onClient(v || null);
          }}
        >
          <option value="">Choose a client…</option>
          {!known && to && <option value={clientId!}>{to.name} (removed)</option>}
          {clients.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
          <option value="__new">+ New client…</option>
        </select>
      </label>

      <AnimatePresence initial={false} mode="popLayout">
        {!creating && to && (
          <motion.div key={`card-${to.id ?? to.name}`} {...collapse}>
            <div className="client-card">
              <Avatar name={to.name} />
              <div className="who">
                <b>{to.name}</b>
                <span>{[to.contact, to.email].filter(Boolean).join(' · ')}</span>
                <span>{to.address}</span>
              </div>
              {clientId && known && (
                <button type="button" className="btn small ghost" onClick={() => navigate(path('clients'), { state: { edit: clientId } })}>
                  Edit
                </button>
              )}
            </div>
          </motion.div>
        )}
        {creating && (
          <motion.div key="new" {...collapse}>
            <div className="newclient">
              <div className="grid2">
                <div className="f full">
                  <Segmented<ClientKind>
                    label="Client type" layoutId="new-client-kind" value={form.kind}
                    onChange={(kind) => setForm({ ...form, kind })}
                    options={[{ value: 'company', label: 'Company' }, { value: 'person', label: 'Individual' }]}
                  />
                </div>
                <label className="f">{form.kind === 'person' ? 'Full name' : 'Company name'}<input className="in" id="nc-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
                <label className="f">Email<input className="in" id="nc-email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
                {form.kind === 'company' && (
                  <label className="f full">VAT / registry number<input className="in" id="nc-vat" value={form.vat} placeholder="e.g. EE101713940" onChange={(e) => setForm({ ...form, vat: e.target.value })} /></label>
                )}
                <label className="f full">Address<textarea className="in" id="nc-address" rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></label>
              </div>
              <div className="add-row">
                <button type="button" className="btn primary small" onClick={saveNew} disabled={save.isPending}>Save client</button>
                <button type="button" className="btn ghost small" onClick={() => setCreating(false)}>Cancel</button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
