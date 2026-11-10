import { dueDate, type Dashboard, type DashboardInvoice } from '@smartbills/shared';
import { prisma } from '../db.ts';
import { daysBetween, localToday } from './clock.ts';

const ym = (d: Date | string) => (typeof d === 'string' ? d : d.toISOString()).slice(0, 7);

function lastMonths(today: string, n: number): string[] {
  const [y, m] = today.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
}

export async function dashboard(companyId: string): Promise<Dashboard> {
  const company = await prisma.company.findUniqueOrThrow({ where: { id: companyId }, select: { currency: true } });
  const cur = company.currency;
  const today = localToday();
  const months = lastMonths(today, 12);
  const since = new Date(months[0] + '-01T00:00:00Z');

  const [issued, drafts] = await Promise.all([
    prisma.invoice.findMany({
      // quotes aren't billed money
      where: { companyId, status: { not: 'draft' }, kind: { not: 'quote' }, OR: [{ issued: { gte: since } }, { status: 'sent', kind: 'invoice' }, { paidAt: { gte: since } }] },
      select: {
        id: true, kind: true, number: true, status: true, currency: true, issued: true, terms: true, totalCents: true, dueCents: true, paidAt: true,
        prepaidCents: true,
        toSnapshot: true, client: { select: { name: true } },
        emails: { where: { status: 'sent', kind: 'invoice' }, orderBy: { createdAt: 'desc' }, take: 1, select: { firstOpenedAt: true } },
      },
    }),
    prisma.invoice.count({ where: { companyId, status: 'draft' } }),
  ]);

  const mine = issued.filter((i) => i.currency === cur);
  const otherCurrencies = new Set(issued.filter((i) => i.currency !== cur).map((i) => i.id)).size;
  const clientName = (i: (typeof issued)[number]) => (i.toSnapshot as { name?: string } | null)?.name ?? i.client?.name ?? null;

  const byMonth = new Map(months.map((m) => [m, { month: m, billedCents: 0, paidCents: 0 }]));
  for (const i of mine) {
    const b = byMonth.get(ym(i.issued));
    // credit notes are negative. prepayment already counted on its own invoice, don't double count
    if (b) b.billedCents += i.totalCents - i.prepaidCents;
    if (i.kind === 'invoice' && i.status === 'paid' && i.paidAt) {
      const p = byMonth.get(ym(i.paidAt));
      if (p) p.paidCents += i.totalCents - i.prepaidCents;
    }
  }

  const open: DashboardInvoice[] = mine
    .filter((i) => i.kind === 'invoice' && i.status === 'sent' && i.dueCents > 0)
    .map((i) => {
      const dd = dueDate(i.issued.toISOString().slice(0, 10), i.terms);
      return {
        id: i.id, number: i.number, clientName: clientName(i), dueCents: i.dueCents, totalCents: i.totalCents,
        dueDate: dd, daysOverdue: daysBetween(dd, today), openedAt: i.emails[0]?.firstOpenedAt?.toISOString() ?? null,
      };
    });
  const overdue = open.filter((i) => i.daysOverdue > 0).sort((a, b) => b.daysOverdue - a.daysOverdue);
  const dueSoon = open.filter((i) => i.daysOverdue <= 0 && i.daysOverdue >= -7).sort((a, b) => b.daysOverdue - a.daysOverdue);

  const thisMonth = months[11];
  const lastMonth = months[10];
  const year = today.slice(0, 4);
  const clients = new Map<string, { name: string; billedCents: number; unpaidCents: number }>();
  for (const i of mine) {
    if (!i.issued.toISOString().startsWith(year)) continue;
    const name = clientName(i) ?? 'No client';
    const c = clients.get(name) ?? { name, billedCents: 0, unpaidCents: 0 };
    c.billedCents += i.totalCents - i.prepaidCents;
    if (i.kind === 'invoice' && i.status === 'sent') c.unpaidCents += Math.max(0, i.dueCents);
    clients.set(name, c);
  }

  return {
    currency: cur,
    otherCurrencies,
    outstanding: { cents: open.reduce((s, i) => s + i.dueCents, 0), count: open.length },
    overdue: { cents: overdue.reduce((s, i) => s + i.dueCents, 0), count: overdue.length },
    billedThisMonth: byMonth.get(thisMonth)!.billedCents,
    billedLastMonth: byMonth.get(lastMonth)!.billedCents,
    paidThisMonth: byMonth.get(thisMonth)!.paidCents,
    drafts,
    months: [...byMonth.values()],
    overdueList: overdue.slice(0, 6),
    dueSoon: dueSoon.slice(0, 6),
    topClients: [...clients.values()].filter((c) => c.billedCents > 0).sort((a, b) => b.billedCents - a.billedCents).slice(0, 5),
  };
}
