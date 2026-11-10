import { asLanguage, calcTotals, companyBanks, dueDate, lineAmounts, parentIdsOf, type Company, type ClientSnapshot, type ExportFormat } from '@smartbills/shared';
import { prisma } from '../db.ts';
import { HttpError } from '../http.ts';
import { toCompany } from '../mappers.ts';
import { makeZip } from './zip.ts';
import { renderInvoicePdf } from './pdf.ts';
import { renderEInvoice } from './einvoice.ts';
import { getInvoice } from './invoices.ts';

// accountant zip: invoices.csv + lines.csv (+ pdfs). no drafts. excel-eu = ; and decimal commas for EE excel
export async function buildExport(opts: {
  companyId: string; from: string; to: string; format: ExportFormat; pdfs: boolean; xml: boolean; sessionToken: string; cookieName: string;
}) {
  if (opts.from > opts.to) throw new HttpError(422, 'The start date is after the end date.');
  const company = await prisma.company.findUniqueOrThrow({ where: { id: opts.companyId } });
  const rows = await prisma.invoice.findMany({
    where: {
      companyId: opts.companyId,
      status: { not: 'draft' },
      // no quotes in the books
      kind: { not: 'quote' },
      issued: { gte: new Date(opts.from + 'T00:00:00Z'), lte: new Date(opts.to + 'T00:00:00Z') },
    },
    include: { lines: { orderBy: { position: 'asc' } }, client: true, creditFor: { select: { number: true } } },
    orderBy: [{ issued: 'asc' }, { number: 'asc' }],
  });
  if (!rows.length) throw new HttpError(404, 'No issued invoices in that period.');

  const eu = opts.format === 'excel-eu';
  const sep = eu ? ';' : ',';
  const num = (cents: number) => {
    const s = (cents / 100).toFixed(2);
    return eu ? s.replace('.', ',') : s;
  };
  const qty = (q: number) => (eu ? String(q).replace('.', ',') : String(q));
  const date = (iso: string | null | undefined) => {
    if (!iso) return '';
    const d = iso.slice(0, 10);
    return eu ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : d;
  };
  const cell = (v: string | number) => {
    const s = String(v);
    return /["\n\r]/.test(s) || s.includes(sep) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = (table: (string | number)[][]) => '﻿' + table.map((r) => r.map(cell).join(sep)).join('\r\n') + '\r\n';

  const invoices: (string | number)[][] = [[
    'Type', 'Number', 'Status', 'Issue date', 'Due date', 'Client', 'Client type', 'Client VAT / reg. no.', 'Client email', 'Currency',
    'Net', 'Discount', 'VAT %', 'VAT', 'Total', 'Prepayment deducted', 'Credited', 'Paid before', 'Balance', 'Payment reference', 'Credits invoice',
    'Sent', 'Paid on', 'Language',
  ]];
  const lines: (string | number)[][] = [['Number', 'Line', 'Description', 'Sub-item of', 'Qty', 'Unit price excl. VAT', 'Excl. VAT', 'VAT', 'Total', 'Currency']];

  for (const r of rows) {
    const snap = (r.toSnapshot as unknown as ClientSnapshot | null) ?? (r.client ? { ...r.client, id: r.client.id } : null);
    const credit = r.kind === 'credit';
    const t = calcTotals({ ...r, kind: credit ? 'credit' : 'invoice', prepaidCents: credit ? 0 : r.prepaidCents });
    const issued = r.issued.toISOString().slice(0, 10);
    const status = credit ? (r.status === 'paid' ? 'Refunded' : 'Issued') : r.status === 'paid' ? 'Paid' : 'Unpaid';
    invoices.push([
      credit ? 'Credit note' : r.prepayment ? 'Prepayment invoice' : 'Invoice', r.number ?? '', status, date(issued), credit ? '' : date(dueDate(issued, r.terms)),
      snap?.name ?? '', snap ? (snap.kind === 'person' ? 'Individual' : 'Company') : '', snap?.vat ?? '', snap?.email ?? '', r.currency,
      num(t.netCents), num(t.discountCents), qty(r.taxPct), num(t.taxCents), num(t.totalCents), num(credit ? 0 : r.prepaidCents),
      num(credit ? 0 : r.creditedCents), num(credit ? 0 : r.paidCents), num(credit ? 0 : r.status === 'paid' ? 0 : t.dueCents),
      r.reference ?? '', r.creditFor?.number ?? '', date(r.sentAt?.toISOString()), date(r.paidAt?.toISOString()), r.language,
    ]);
    const parents = parentIdsOf(r.lines);
    const byId = new Map<string, { description: string }>(r.lines.map((l) => [l.id, l]));
    const sign = credit ? -1 : 1;
    r.lines.forEach((l, i) => {
      if (!l.description.trim() && !l.rateCents) return;
      const isParent = parents.has(l.id);
      const la = lineAmounts(l, r.lines, r.taxPct, r.pricesIncludeVat);
      lines.push([
        r.number ?? '', i + 1, l.description, l.parentId ? byId.get(l.parentId)?.description ?? '' : '',
        isParent ? '' : qty(l.qty), isParent ? '' : num(sign * Math.round(la.unitNet)), isParent ? '' : num(sign * la.netCents), isParent ? '' : num(sign * la.vatCents), isParent ? '' : num(sign * la.grossCents), r.currency,
      ]);
    });
  }

  const files: { name: string; data: Uint8Array | string }[] = [
    { name: 'invoices.csv', data: csv(invoices) },
    { name: 'lines.csv', data: csv(lines) },
  ];

  if (opts.pdfs) {
    for (const r of rows) {
      const from = (r.fromSnapshot as unknown as Company | null) ?? toCompany(company);
      const pdf = await renderInvoicePdf({
        companyId: opts.companyId, invoiceId: r.id, sessionToken: opts.sessionToken, cookieName: opts.cookieName, banks: r.kind === 'credit' ? [] : companyBanks(from), language: asLanguage(r.language),
      });
      const client = ((r.toSnapshot as unknown as ClientSnapshot | null)?.name ?? '').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
      files.push({ name: `pdf/${(r.number ?? r.id).replace(/[\\/:*?"<>|]/g, '_')}${client ? ` - ${client}` : ''}.pdf`, data: pdf });
    }
  }

  if (opts.xml) {
    for (const r of rows) {
      const inv = await getInvoice(opts.companyId, r.id);
      try {
        files.push({ name: `e-invoices/${(r.number ?? r.id).replace(/[\\/:*?"<>|]/g, '_')}.xml`, data: renderEInvoice(inv) });
      } catch {
        // no lines = can't be an e-invoice, still in the csv
      }
    }
  }

  const name = `${company.name} invoices ${opts.from} to ${opts.to}.zip`;
  return { name, zip: makeZip(files), count: rows.length };
}
