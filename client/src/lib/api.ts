import type {
  Client, ClientFields, Company, CompanyFields, Invoice, InvoiceDraftInput, InvoiceStatus, InvoiceSummary, Item, ItemFields,
  AuditPage, Dashboard, ExportFormat, InviteCreated, InvitePreview, InviteRole, Me, MyInvite, PublicInvoice, RecurringInput, RecurringProfile,
  SendInput, Team, AdjustStockInput, ReceiveStockInput, StockMove,
} from '@smartbills/shared';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

let onUnauthorized: () => void = () => {};
// any 401 outside /auth -> back to login
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn;
};

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { 'X-Requested-With': 'smartbills' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      credentials: 'same-origin',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Can’t reach the server. Check your connection and try again.');
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.startsWith('/auth/')) onUnauthorized();
  if (!res.ok) throw new ApiError(res.status, data.error ?? `Request failed (${res.status}).`);
  return data as T;
}

const co = (cid: string) => `/companies/${cid}`;

async function download(url: string, failed: string): Promise<{ blob: Blob; name: string | null }> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { 'X-Requested-With': 'smartbills' }, credentials: 'same-origin' });
  } catch {
    throw new ApiError(0, 'Can’t reach the server. Check your connection and try again.');
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(res.status, data.error ?? `${failed} (${res.status}).`);
  }
  const cd = res.headers.get('Content-Disposition') ?? '';
  const m = /filename\*=UTF-8''([^;]+)/i.exec(cd);
  return { blob: await res.blob(), name: m ? decodeURIComponent(m[1]) : null };
}

export const api = {
  auth: {
    me: () => request<Me>('GET', '/auth/me'),
    signup: (b: { name: string; email: string; password: string }) => request<Me>('POST', '/auth/signup', b),
    login: (b: { email: string; password: string }) => request<Me>('POST', '/auth/login', b),
    logout: () => request<void>('POST', '/auth/logout'),
    forgot: (email: string) => request<void>('POST', '/auth/forgot', { email }),
    resetInfo: (token: string) => request<{ email: string }>('GET', `/auth/reset/${encodeURIComponent(token)}`),
    reset: (token: string, password: string) => request<Me>('POST', '/auth/reset', { token, password }),
  },
  companies: {
    create: (fields: CompanyFields) => request<Company>('POST', '/companies', fields),
    get: (cid: string) => request<Company>('GET', co(cid)),
    update: (cid: string, patch: Partial<CompanyFields>) => request<Company>('PUT', co(cid), patch),
    remove: (cid: string) => request<void>('DELETE', co(cid)),
    uploadLogo: (cid: string, logo: { dataUrl: string; width: number; height: number }) => request<Company>('PUT', `${co(cid)}/logo`, logo),
    removeLogo: (cid: string) => request<Company>('DELETE', `${co(cid)}/logo`),
  },
  clients: {
    list: (cid: string) => request<Client[]>('GET', `${co(cid)}/clients`),
    create: (cid: string, c: ClientFields) => request<Client>('POST', `${co(cid)}/clients`, c),
    update: (cid: string, id: string, c: ClientFields) => request<Client>('PUT', `${co(cid)}/clients/${id}`, c),
    remove: (cid: string, id: string) => request<void>('DELETE', `${co(cid)}/clients/${id}`),
  },
  items: {
    list: (cid: string) => request<Item[]>('GET', `${co(cid)}/items`),
    create: (cid: string, i: ItemFields) => request<Item>('POST', `${co(cid)}/items`, i),
    update: (cid: string, id: string, i: ItemFields) => request<Item>('PUT', `${co(cid)}/items/${id}`, i),
    remove: (cid: string, id: string) => request<void>('DELETE', `${co(cid)}/items/${id}`),
    stock: (cid: string, id: string) => request<StockMove[]>('GET', `${co(cid)}/items/${id}/stock`),
    receive: (cid: string, id: string, b: ReceiveStockInput) => request<Item>('POST', `${co(cid)}/items/${id}/stock/receive`, b),
    adjust: (cid: string, id: string, b: AdjustStockInput) => request<Item>('POST', `${co(cid)}/items/${id}/stock/adjust`, b),
    ensure: (cid: string, name: string, priceCents: number) =>
      request<{ item: Item; created: boolean }>('POST', `${co(cid)}/items/ensure`, { name, priceCents }),
  },
  invoices: {
    list: (cid: string) => request<InvoiceSummary[]>('GET', `${co(cid)}/invoices`),
    get: (cid: string, id: string) => request<Invoice>('GET', `${co(cid)}/invoices/${id}`),
    create: (cid: string, clientId?: string | null, kind: 'invoice' | 'quote' = 'invoice') => request<Invoice>('POST', `${co(cid)}/invoices`, { clientId: clientId ?? null, kind }),
    decision: (cid: string, id: string, decision: 'accepted' | 'declined' | 'open', note = '') => request<Invoice>('POST', `${co(cid)}/invoices/${id}/decision`, { decision, note }),
    fromQuote: (cid: string, id: string, type: 'final' | 'prepayment', pct = 30) => request<Invoice>('POST', `${co(cid)}/invoices/${id}/invoice`, { type, pct }),
    update: (cid: string, id: string, input: InvoiceDraftInput) => request<Invoice>('PUT', `${co(cid)}/invoices/${id}`, input),
    setStatus: (cid: string, id: string, status: InvoiceStatus) => request<Invoice>('POST', `${co(cid)}/invoices/${id}/status`, { status }),
    send: (cid: string, id: string, input: SendInput) => request<Invoice>('POST', `${co(cid)}/invoices/${id}/send`, input),
    // errors still come back as json
    pdf: async (cid: string, id: string): Promise<Blob> => {
      let res: Response;
      try {
        res = await fetch(`/api${co(cid)}/invoices/${id}/pdf`, { headers: { 'X-Requested-With': 'smartbills' }, credentials: 'same-origin' });
      } catch {
        throw new ApiError(0, 'Can’t reach the server. Check your connection and try again.');
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new ApiError(res.status, data.error ?? `PDF failed (${res.status}).`);
      }
      return res.blob();
    },
    duplicate: (cid: string, id: string) => request<Invoice>('POST', `${co(cid)}/invoices/${id}/duplicate`),
    einvoice: (cid: string, id: string) => download(`/api${co(cid)}/invoices/${id}/einvoice`, 'E-invoice failed'),
    credit: (cid: string, id: string) => request<Invoice>('POST', `${co(cid)}/invoices/${id}/credit`),
    setRemindersPaused: (cid: string, id: string, paused: boolean) => request<Invoice>('PUT', `${co(cid)}/invoices/${id}/reminders`, { paused }),
    repeat: (cid: string, id: string, input: RecurringInput) => request<RecurringProfile>('POST', `${co(cid)}/invoices/${id}/recurring`, input),
    remove: (cid: string, id: string) => request<void>('DELETE', `${co(cid)}/invoices/${id}`),
  },
  overview: {
    dashboard: (cid: string) => request<Dashboard>('GET', `${co(cid)}/dashboard`),
    activity: (cid: string, opts: { before?: string | null; entityId?: string; limit?: number } = {}) => {
      const q = new URLSearchParams();
      if (opts.before) q.set('before', opts.before);
      if (opts.entityId) q.set('entityId', opts.entityId);
      if (opts.limit) q.set('limit', String(opts.limit));
      const qs = q.toString();
      return request<AuditPage>('GET', `${co(cid)}/activity${qs ? `?${qs}` : ''}`);
    },
    // errors still come back as json
    exportZip: async (cid: string, p: { from: string; to: string; format: ExportFormat; pdfs: boolean; xml: boolean }) => {
      const q = new URLSearchParams({ from: p.from, to: p.to, format: p.format, pdfs: p.pdfs ? '1' : '0', xml: p.xml ? '1' : '0' });
      return download(`/api${co(cid)}/export?${q}`, 'Export failed');
    },
  },
  recurring: {
    list: (cid: string) => request<RecurringProfile[]>('GET', `${co(cid)}/recurring`),
    update: (cid: string, id: string, input: RecurringInput) => request<RecurringProfile>('PUT', `${co(cid)}/recurring/${id}`, input),
    pause: (cid: string, id: string) => request<RecurringProfile>('POST', `${co(cid)}/recurring/${id}/pause`),
    resume: (cid: string, id: string) => request<RecurringProfile>('POST', `${co(cid)}/recurring/${id}/resume`),
    useTemplate: (cid: string, id: string, invoiceId: string) => request<RecurringProfile>('POST', `${co(cid)}/recurring/${id}/template`, { invoiceId }),
    remove: (cid: string, id: string) => request<void>('DELETE', `${co(cid)}/recurring/${id}`),
  },
  team: {
    get: (cid: string) => request<Team>('GET', `${co(cid)}/team`),
    invite: (cid: string, b: { email: string; role: InviteRole }) => request<InviteCreated>('POST', `${co(cid)}/team/invites`, b),
    resend: (cid: string, id: string) => request<InviteCreated>('POST', `${co(cid)}/team/invites/${id}/resend`),
    revoke: (cid: string, id: string) => request<void>('DELETE', `${co(cid)}/team/invites/${id}`),
    setRole: (cid: string, userId: string, role: InviteRole) => request<Team>('PUT', `${co(cid)}/team/members/${userId}`, { role }),
    remove: (cid: string, userId: string) => request<void>('DELETE', `${co(cid)}/team/members/${userId}`),
  },
  invites: {
    preview: (token: string) => request<InvitePreview>('GET', `/invites/token/${encodeURIComponent(token)}`),
    acceptToken: (token: string) => request<{ companyId: string; me: Me }>('POST', `/invites/token/${encodeURIComponent(token)}/accept`),
    mine: () => request<MyInvite[]>('GET', '/invites/mine'),
    accept: (id: string) => request<{ companyId: string; me: Me }>('POST', `/invites/${id}/accept`),
    decline: (id: string) => request<void>('POST', `/invites/${id}/decline`),
  },
  public: {
    invoice: (token: string) => request<PublicInvoice>('GET', `/public/invoices/${encodeURIComponent(token)}`),
    decide: (token: string, decision: 'accepted' | 'declined', name: string, note: string) =>
      request<void>('POST', `/public/invoices/${encodeURIComponent(token)}/decision`, { decision, name, note }),
  },
};
