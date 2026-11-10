import { Router, type Request, type Response } from 'express';
import { prisma } from '../db.ts';
import { notFound, parse } from '../http.ts';
import { throttle } from '../auth.ts';
import { publicDecisionSchema } from '../schemas.ts';
import { decideQuoteByToken } from '../services/invoices.ts';
import { toPublicInvoice } from '../mappers.ts';
import { recordOpen, recordView } from '../services/tracking.ts';
import { readLogo } from '../services/logos.ts';

export const publicRouter = Router();

publicRouter.get('/invoices/:token', async (req, res) => {
  const email = await prisma.invoiceEmail.findUnique({
    where: { token: req.params.token },
    include: {
      invoice: {
        include: {
          lines: { orderBy: { position: 'asc' } }, creditFor: { select: { id: true, number: true } },
          quote: { select: { id: true, number: true, fromQuote: { where: { prepayment: true, status: { not: 'draft' } }, select: { number: true } } } },
        },
      },
    },
  });
  if (!email || email.status !== 'sent') throw notFound('Invoice');
  await recordView(email, req.get('user-agent') ?? '').catch((e) => console.error('view tracking failed', e));
  res.set('Cache-Control', 'no-store');
  res.set('X-Robots-Tag', 'noindex');
  res.json({ invoice: toPublicInvoice(email.invoice) });
});

// body: { decision, name, note }
publicRouter.post('/invoices/:token/decision', async (req, res) => {
  throttle(`quote:${req.ip}`);
  const { decision, name, note } = parse(publicDecisionSchema, req.body);
  await decideQuoteByToken(req.params.token, decision, name, note);
  res.status(204).end();
});

// public, emails show them
publicRouter.get('/logos/:hash', async (req, res) => {
  const logo = /^[a-f0-9]{16,64}$/.test(req.params.hash) ? await readLogo(req.params.hash) : null;
  if (!logo) throw notFound('Logo');
  res.set({
    'Content-Type': logo.mime,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'",
  });
  res.end(Buffer.from(logo.data));
});

const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

export async function openPixel(req: Request, res: Response) {
  const token = String(req.params.file ?? '').replace(/\.gif$/i, '');
  if (token) await recordOpen(token, req.get('user-agent') ?? '').catch((e) => console.error('open tracking failed', e));
  res.set({
    'Content-Type': 'image/gif',
    'Content-Length': String(GIF.length),
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    Pragma: 'no-cache',
  });
  res.end(GIF);
}
