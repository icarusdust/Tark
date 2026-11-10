import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  can,
  type ClientFields, type Company, type CompanyFields, type CompanySummary, type Invoice, type InvoiceDraftInput, type InvoiceStatus,
  type AdjustStockInput, type InviteRole, type ItemFields, type ReceiveStockInput, type Me, type Permission, type RecurringInput, type Role, type SendInput,
} from '@smartbills/shared';
import { ApiError, api } from './api';
import type { PreparedLogo } from './image';

export const keys = {
  me: ['me'] as const,
  company: (cid: string) => ['company', cid] as const,
  clients: (cid: string) => ['clients', cid] as const,
  items: (cid: string) => ['items', cid] as const,
  invoices: (cid: string) => ['invoices', cid] as const,
  invoice: (cid: string, id: string) => ['invoice', cid, id] as const,
  team: (cid: string) => ['team', cid] as const,
  dashboard: (cid: string) => ['dashboard', cid] as const,
  activity: (cid: string) => ['activity', cid] as const,
  recurring: (cid: string) => ['recurring', cid] as const,
  myInvites: ['my-invites'] as const,
};

// account
export const useMe = () =>
  useQuery({
    queryKey: keys.me,
    queryFn: async (): Promise<Me | null> => {
      try {
        return await api.auth.me();
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 60_000,
    retry: false,
  });

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.auth.logout(),
    onSettled: () => {
      qc.clear();
      qc.setQueryData(keys.me, null);
    },
  });
}

// keep the switcher in sync after create/rename/recolour
type CompanyPatch = Pick<CompanySummary, 'id' | 'name' | 'accent' | 'logoUrl'>;
function patchMeCompany(qc: ReturnType<typeof useQueryClient>, c: CompanyPatch, remove = false) {
  qc.setQueryData<Me | null>(keys.me, (me) => {
    if (!me) return me;
    const exists = me.companies.some((x) => x.id === c.id);
    const companies = remove
      ? me.companies.filter((x) => x.id !== c.id)
      : exists
        ? me.companies.map((x) => (x.id === c.id ? { ...x, name: c.name, accent: c.accent, logoUrl: c.logoUrl } : x))
        : [...me.companies, { id: c.id, name: c.name, accent: c.accent, logoUrl: c.logoUrl, invoices: 0, role: 'owner' as const }];
    return { ...me, companies };
  });
}

export function useCreateCompany() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (fields: CompanyFields) => api.companies.create(fields),
    onSuccess: (c) => patchMeCompany(qc, c),
  });
}

// current company
export function useCid(): string {
  const { companyId } = useParams<{ companyId: string }>();
  return companyId ?? '';
}
export function useAppPath() {
  const cid = useCid();
  return (p = '') => `/app/${cid}/${p}`.replace(/\/$/, '');
}

export function useRole(): Role | null {
  const cid = useCid();
  return useMe().data?.companies.find((c) => c.id === cid)?.role ?? null;
}
export const useCan = (p: Permission) => can(useRole(), p);

export const useCompany = () => {
  const cid = useCid();
  return useQuery({ queryKey: keys.company(cid), queryFn: () => api.companies.get(cid), enabled: !!cid });
};

export function useUpdateCompany() {
  const qc = useQueryClient();
  const cid = useCid();
  return useMutation({
    mutationFn: (patch: Partial<CompanyFields>) => api.companies.update(cid, patch),
    onSuccess: (c) => {
      qc.setQueryData(keys.company(cid), c);
      patchMeCompany(qc, c);
    },
  });
}

// pass cid when there's no :companyId in the url (onboarding)
export function useSetLogo() {
  const qc = useQueryClient();
  const routeCid = useCid();
  return useMutation({
    mutationFn: ({ logo, cid }: { logo: PreparedLogo | null; cid?: string }) => {
      const id = cid ?? routeCid;
      return logo ? api.companies.uploadLogo(id, logo) : api.companies.removeLogo(id);
    },
    onSuccess: (c) => {
      // only the logo changed - don't clobber unsaved form edits
      qc.setQueryData<Company | undefined>(keys.company(c.id), (old) => (old ? { ...old, logoUrl: c.logoUrl } : c));
      patchMeCompany(qc, c);
    },
  });
}

export function useDeleteCompany() {
  const qc = useQueryClient();
  const cid = useCid();
  return useMutation({
    mutationFn: () => api.companies.remove(cid),
    onSuccess: () => patchMeCompany(qc, { id: cid, name: '', accent: 'cobalt', logoUrl: null }, true),
  });
}

// clients
export const useClients = () => {
  const cid = useCid();
  return useQuery({ queryKey: keys.clients(cid), queryFn: () => api.clients.list(cid), enabled: !!cid });
};

export function useSaveClient() {
  const qc = useQueryClient();
  const cid = useCid();
  return useMutation({
    mutationFn: ({ id, data }: { id?: string; data: ClientFields }) => (id ? api.clients.update(cid, id, data) : api.clients.create(cid, data)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.clients(cid) });
      qc.invalidateQueries({ queryKey: keys.invoices(cid) });
    },
  });
}
export function useDeleteClient() {
  const qc = useQueryClient();
  const cid = useCid();
  return useMutation({
    mutationFn: (id: string) => api.clients.remove(cid, id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.clients(cid) });
      qc.invalidateQueries({ queryKey: keys.invoices(cid) });
      qc.invalidateQueries({ queryKey: ['invoice', cid] });
    },
  });
}

// items
export const useItems = () => {
  const cid = useCid();
  return useQuery({ queryKey: keys.items(cid), queryFn: () => api.items.list(cid), enabled: !!cid });
};

export function useSaveItem() {
  const qc = useQueryClient();
  const cid = useCid();
  return useMutation({
    mutationFn: ({ id, data }: { id?: string; data: ItemFields }) => (id ? api.items.update(cid, id, data) : api.items.create(cid, data)),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.items(cid) }),
  });
}
export function useDeleteItem() {
  const qc = useQueryClient();
  const cid = useCid();
  return useMutation({
    mutationFn: (id: string) => api.items.remove(cid, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.items(cid) }),
  });
}
export const useStockHistory = (itemId: string | null) => {
  const cid = useCid();
  return useQuery({ queryKey: ['stock', cid, itemId], queryFn: () => api.items.stock(cid, itemId!), enabled: !!cid && !!itemId });
};
export function useStockChange() {
  const qc = useQueryClient();
  const cid = useCid();
  return useMutation({
    mutationFn: (v: { id: string } & ({ receive: ReceiveStockInput } | { adjust: AdjustStockInput })) =>
      'receive' in v ? api.items.receive(cid, v.id, v.receive) : api.items.adjust(cid, v.id, v.adjust),
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: keys.items(cid) });
      qc.invalidateQueries({ queryKey: ['stock', cid, v.id] });
    },
  });
}

export function useEnsureItem() {
  const qc = useQueryClient();
  const cid = useCid();
  return useMutation({
    mutationFn: ({ name, priceCents }: { name: string; priceCents: number }) => api.items.ensure(cid, name, priceCents),
    onSuccess: (r) => {
      if (r.created) qc.invalidateQueries({ queryKey: keys.items(cid) });
    },
  });
}

// invoices
export const useInvoices = () => {
  const cid = useCid();
  return useQuery({ queryKey: keys.invoices(cid), queryFn: () => api.invoices.list(cid), enabled: !!cid });
};

// sent invoices poll every 20s for opens/views
export const useInvoice = (id: string | undefined) => {
  const cid = useCid();
  return useQuery({
    queryKey: keys.invoice(cid, id ?? ''),
    queryFn: () => api.invoices.get(cid, id!),
    enabled: !!cid && !!id,
    refetchInterval: (q) => (q.state.data && q.state.data.status !== 'draft' ? 20_000 : false),
  });
};

// autosave: refresh lists but never overwrite the editor mid-typing
export function useUpdateInvoice() {
  const qc = useQueryClient();
  const cid = useCid();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: InvoiceDraftInput }) => api.invoices.update(cid, id, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.invoices(cid) });
      qc.invalidateQueries({ queryKey: keys.clients(cid) });
      qc.invalidateQueries({ queryKey: keys.items(cid) });
    },
  });
}

function useInvoiceAction<A>(fn: (cid: string, a: A) => Promise<Invoice>) {
  const qc = useQueryClient();
  const cid = useCid();
  return useMutation({
    mutationFn: (a: A) => fn(cid, a),
    onSuccess: (inv) => {
      qc.setQueryData(keys.invoice(cid, inv.id), inv);
      // credit note changes the original's balance
      if (inv.creditFor) qc.invalidateQueries({ queryKey: keys.invoice(cid, inv.creditFor.id) });
      // show up on the quote too
      if (inv.fromQuote) qc.invalidateQueries({ queryKey: keys.invoice(cid, inv.fromQuote.id) });
      qc.invalidateQueries({ queryKey: keys.invoices(cid) });
      qc.invalidateQueries({ queryKey: keys.clients(cid) });
      qc.invalidateQueries({ queryKey: keys.items(cid) });
      qc.invalidateQueries({ queryKey: ['stock', cid] }); // issuing moves stock
      qc.invalidateQueries({ queryKey: keys.company(cid) });
      qc.invalidateQueries({ queryKey: keys.dashboard(cid) });
      qc.invalidateQueries({ queryKey: keys.activity(cid) });
      qc.invalidateQueries({ queryKey: keys.recurring(cid) });
      qc.invalidateQueries({ queryKey: keys.me });
    },
  });
}
export const useCreateInvoice = () => useInvoiceAction((cid, clientId: string | null) => api.invoices.create(cid, clientId));
export const useCreateQuote = () => useInvoiceAction((cid, clientId: string | null) => api.invoices.create(cid, clientId, 'quote'));
export const useQuoteDecision = () =>
  useInvoiceAction((cid, { id, decision }: { id: string; decision: 'accepted' | 'declined' | 'open' }) => api.invoices.decision(cid, id, decision));
export const useInvoiceFromQuote = () =>
  useInvoiceAction((cid, { id, type, pct }: { id: string; type: 'final' | 'prepayment'; pct?: number }) => api.invoices.fromQuote(cid, id, type, pct));
export const useSetStatus = () =>
  useInvoiceAction((cid, { id, status }: { id: string; status: InvoiceStatus }) => api.invoices.setStatus(cid, id, status));
export const useSendInvoice = () =>
  useInvoiceAction((cid, { id, input }: { id: string; input: SendInput }) => api.invoices.send(cid, id, input));
export const useDuplicateInvoice = () => useInvoiceAction((cid, id: string) => api.invoices.duplicate(cid, id));
export const useCreditNote = () => useInvoiceAction((cid, id: string) => api.invoices.credit(cid, id));
export const useRemindersPaused = () =>
  useInvoiceAction((cid, { id, paused }: { id: string; paused: boolean }) => api.invoices.setRemindersPaused(cid, id, paused));

export function useDeleteInvoice() {
  const qc = useQueryClient();
  const cid = useCid();
  return useMutation({
    mutationFn: (id: string) => api.invoices.remove(cid, id),
    onSuccess: (_r, id) => {
      qc.removeQueries({ queryKey: keys.invoice(cid, id) });
      qc.invalidateQueries({ queryKey: keys.invoices(cid) });
      qc.invalidateQueries({ queryKey: keys.clients(cid) });
      qc.invalidateQueries({ queryKey: keys.me });
    },
  });
}

// team
export const useTeam = () => {
  const cid = useCid();
  return useQuery({ queryKey: keys.team(cid), queryFn: () => api.team.get(cid), enabled: !!cid });
};

function useTeamAction<A, R>(fn: (cid: string, a: A) => Promise<R>) {
  const qc = useQueryClient();
  const cid = useCid();
  return useMutation({
    mutationFn: (a: A) => fn(cid, a),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.team(cid) }),
  });
}
export const useInvite = () => useTeamAction((cid, b: { email: string; role: InviteRole }) => api.team.invite(cid, b));
export const useResendInvite = () => useTeamAction((cid, id: string) => api.team.resend(cid, id));
export const useRevokeInvite = () => useTeamAction((cid, id: string) => api.team.revoke(cid, id));
export const useSetMemberRole = () =>
  useTeamAction((cid, { userId, role }: { userId: string; role: InviteRole }) => api.team.setRole(cid, userId, role));
export const useRemoveMember = () => useTeamAction((cid, userId: string) => api.team.remove(cid, userId));

export function useLeaveCompany() {
  const qc = useQueryClient();
  const cid = useCid();
  const me = useMe().data;
  return useMutation({
    mutationFn: () => api.team.remove(cid, me!.user.id),
    onSuccess: () => patchMeCompany(qc, { id: cid, name: '', accent: 'cobalt', logoUrl: null }, true),
  });
}

// my invites
export const useMyInvites = (enabled = true) =>
  useQuery({ queryKey: keys.myInvites, queryFn: () => api.invites.mine(), enabled, staleTime: 30_000 });

export function useAcceptInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ref: { token: string } | { id: string }) => ('token' in ref ? api.invites.acceptToken(ref.token) : api.invites.accept(ref.id)),
    onSuccess: (r) => {
      qc.setQueryData(keys.me, r.me);
      qc.invalidateQueries({ queryKey: keys.myInvites });
    },
  });
}
export function useDeclineInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.invites.decline(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.myInvites }),
  });
}

// overview
export const useDashboard = () => {
  const cid = useCid();
  return useQuery({ queryKey: keys.dashboard(cid), queryFn: () => api.overview.dashboard(cid), enabled: !!cid, refetchInterval: 60_000 });
};

export const useRecentActivity = (limit = 8) => {
  const cid = useCid();
  return useQuery({ queryKey: [...keys.activity(cid), 'recent', limit], queryFn: () => api.overview.activity(cid, { limit }), enabled: !!cid, refetchInterval: 60_000 });
};

export const useRecurring = () => {
  const cid = useCid();
  return useQuery({ queryKey: keys.recurring(cid), queryFn: () => api.recurring.list(cid), enabled: !!cid });
};

function useRecurringAction<A, R>(fn: (cid: string, a: A) => Promise<R>) {
  const qc = useQueryClient();
  const cid = useCid();
  return useMutation({
    mutationFn: (a: A) => fn(cid, a),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.recurring(cid) });
      qc.invalidateQueries({ queryKey: keys.activity(cid) });
      qc.invalidateQueries({ queryKey: ['invoice', cid] });
    },
  });
}
export const useRepeatInvoice = () =>
  useRecurringAction((cid, { id, input }: { id: string; input: RecurringInput }) => api.invoices.repeat(cid, id, input));
export const useUpdateRecurring = () =>
  useRecurringAction((cid, { id, input }: { id: string; input: RecurringInput }) => api.recurring.update(cid, id, input));
export const useToggleRecurring = () =>
  useRecurringAction((cid, { id, active }: { id: string; active: boolean }) => (active ? api.recurring.resume(cid, id) : api.recurring.pause(cid, id)));
export const useRecurringTemplate = () =>
  useRecurringAction((cid, { id, invoiceId }: { id: string; invoiceId: string }) => api.recurring.useTemplate(cid, id, invoiceId));
export const useDeleteRecurring = () => useRecurringAction((cid, id: string) => api.recurring.remove(cid, id));
