import { Router } from 'express';
import { HttpError, parse } from '../http.ts';
import { createInvoiceSchema, draftSchema, fromQuoteSchema, quoteDecisionSchema, recurringSchema, remindersPausedSchema, sendSchema, statusSchema } from '../schemas.ts';
import {
  createCreditNote, createInvoice, deleteInvoice, duplicateInvoice, getInvoice, invoiceFromQuote, listInvoices, sendInvoice, setQuoteDecision,
  setRemindersPaused, setStatus, updateDraft,
} from '../services/invoices.ts';
import { createRecurring } from '../services/recurring.ts';
import { actorOf, auditEdit, invoiceLabel } from '../services/audit.ts';
import { asLanguage, companyBanks } from '@smartbills/shared';
import { prisma } from '../db.ts';
import { toCompany } from '../mappers.ts';
import { renderInvoicePdf } from '../services/pdf.ts';
import { renderEInvoice } from '../services/einvoice.ts';
import { SESSION_COOKIE, sessionToken } from '../auth.ts';
import '../types.ts';

export const invoicesRouter = Router();

invoicesRouter.get('/', async (req, res) => {
  res.json(await listInvoices(req.companyId!));
});

invoicesRouter.post('/', async (req, res) => {
  const { clientId, kind } = parse(createInvoiceSchema, req.body ?? {});
  res.status(201).json(await createInvoice(req.companyId!, clientId, actorOf(req), kind));
});

// body: { decision, note }
invoicesRouter.post('/:id/decision', async (req, res) => {
  const { decision, note } = parse(quoteDecisionSchema, req.body);
  res.json(await setQuoteDecision(req.companyId!, req.params.id, decision, note, actorOf(req)));
});

// body: { type, pct }
invoicesRouter.post('/:id/invoice', async (req, res) => {
  res.status(201).json(await invoiceFromQuote(req.companyId!, req.params.id, parse(fromQuoteSchema, req.body), actorOf(req)));
});

invoicesRouter.get('/:id', async (req, res) => {
  res.json(await getInvoice(req.companyId!, req.params.id));
});

invoicesRouter.put('/:id', async (req, res) => {
  const inv = await updateDraft(req.companyId!, req.params.id, parse(draftSchema, req.body));
  await auditEdit(req.companyId!, actorOf(req), inv.id, invoiceLabel(inv));
  res.json(inv);
});

invoicesRouter.post('/:id/status', async (req, res) => {
  const { status } = parse(statusSchema, req.body);
  res.json(await setStatus(req.companyId!, req.params.id, status, actorOf(req)));
});

invoicesRouter.post('/:id/send', async (req, res) => {
  res.json(await sendInvoice(req.companyId!, req.params.id, parse(sendSchema, req.body), req.user!, actorOf(req)));
});

invoicesRouter.post('/:id/credit', async (req, res) => {
  res.status(201).json(await createCreditNote(req.companyId!, req.params.id, actorOf(req)));
});

// body: { paused }
invoicesRouter.put('/:id/reminders', async (req, res) => {
  const { paused } = parse(remindersPausedSchema, req.body);
  res.json(await setRemindersPaused(req.companyId!, req.params.id, paused, actorOf(req)));
});

invoicesRouter.post('/:id/recurring', async (req, res) => {
  const profile = await createRecurring(req.companyId!, req.params.id, parse(recurringSchema, req.body), actorOf(req));
  res.status(201).json(profile);
});

invoicesRouter.get('/:id/pdf', async (req, res) => {
  const inv = await getInvoice(req.companyId!, req.params.id);
  // frozen sender once sent, live company on drafts
  const from = inv.status !== 'draft' && inv.from
    ? inv.from
    : toCompany(await prisma.company.findUniqueOrThrow({ where: { id: req.companyId! } }));
  const pdf = await renderInvoicePdf({
    // nothing to pay on credit notes/quotes
    banks: inv.kind === 'invoice' ? companyBanks(from) : [],
    language: asLanguage(inv.language),
    companyId: req.companyId!,
    invoiceId: inv.id,
    sessionToken: sessionToken(req)!,
    cookieName: SESSION_COOKIE,
  });
  const name = `${inv.number ?? (inv.kind === 'credit' ? 'Draft credit note' : inv.kind === 'quote' ? 'Draft quote' : 'Draft invoice')}.pdf`;
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="${name.replace(/[^\w.\- ]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    'Cache-Control': 'no-store',
  });
  res.end(pdf);
});

invoicesRouter.get('/:id/einvoice', async (req, res) => {
  const inv = await getInvoice(req.companyId!, req.params.id);
  if (inv.kind === 'quote') throw new HttpError(409, 'Quotes aren’t e-invoices. Create an invoice from it first.');
  const xml = renderEInvoice(inv);
  const name = `${inv.number}.xml`;
  res.set({
    'Content-Type': 'application/xml; charset=utf-8',
    'Content-Disposition': `attachment; filename="${name.replace(/[^\w.\- ]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    'Cache-Control': 'no-store',
  });
  res.send(xml);
});

invoicesRouter.post('/:id/duplicate', async (req, res) => {
  res.status(201).json(await duplicateInvoice(req.companyId!, req.params.id, actorOf(req)));
});

invoicesRouter.delete('/:id', async (req, res) => {
  await deleteInvoice(req.companyId!, req.params.id, actorOf(req));
  res.status(204).end();
});
