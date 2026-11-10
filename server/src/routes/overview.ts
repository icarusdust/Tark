import { Router } from 'express';
import { parse } from '../http.ts';
import { exportSchema, recurringSchema, recurringTemplateSchema } from '../schemas.ts';
import { dashboard } from '../services/dashboard.ts';
import { actorOf, audit, listAudit } from '../services/audit.ts';
import { buildExport } from '../services/export.ts';
import { deleteRecurring, listRecurring, setRecurringActive, updateRecurring, updateTemplate } from '../services/recurring.ts';
import { SESSION_COOKIE, sessionToken } from '../auth.ts';
import { writesNeed } from '../permissions.ts';
import '../types.ts';

// mounted under /api/companies/:cid
export const overviewRouter = Router();

overviewRouter.get('/dashboard', async (req, res) => {
  res.json(await dashboard(req.companyId!));
});

// ?before=&entityId=&limit=
overviewRouter.get('/activity', async (req, res) => {
  const q = req.query as Record<string, string | undefined>;
  res.json(await listAudit(req.companyId!, { before: q.before, entityId: q.entityId, limit: q.limit ? Number(q.limit) : undefined }));
});

// ?from&to&format&pdfs -> zip
overviewRouter.get('/export', async (req, res) => {
  const q = parse(exportSchema, req.query);
  const out = await buildExport({
    companyId: req.companyId!, from: q.from, to: q.to, format: q.format, pdfs: q.pdfs === '1', xml: q.xml === '1',
    sessionToken: sessionToken(req)!, cookieName: SESSION_COOKIE,
  });
  await audit(req.companyId!, actorOf(req), {
    action: 'exported invoices', entity: 'export', label: `${q.from} – ${q.to}`, detail: `${out.count} documents${q.pdfs === '1' ? ', PDFs' : ''}${q.xml === '1' ? ', e-invoices' : ''}`,
  });
  res.set({
    'Content-Type': 'application/zip',
    'Content-Disposition': `attachment; filename="${out.name.replace(/[^\w.\- ]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(out.name)}`,
    'Cache-Control': 'no-store',
  });
  res.end(out.zip);
});

// repeating invoices (created via POST /invoices/:id/recurring)
const recurring = Router();
recurring.use(writesNeed('invoices.write'));

recurring.get('/', async (req, res) => {
  res.json(await listRecurring(req.companyId!));
});
recurring.put('/:id', async (req, res) => {
  res.json(await updateRecurring(req.companyId!, req.params.id, parse(recurringSchema, req.body), actorOf(req)));
});
recurring.post('/:id/pause', async (req, res) => {
  res.json(await setRecurringActive(req.companyId!, req.params.id, false, actorOf(req)));
});
recurring.post('/:id/resume', async (req, res) => {
  res.json(await setRecurringActive(req.companyId!, req.params.id, true, actorOf(req)));
});
// body: { invoiceId }
recurring.post('/:id/template', async (req, res) => {
  const { invoiceId } = parse(recurringTemplateSchema, req.body);
  res.json(await updateTemplate(req.companyId!, req.params.id, invoiceId, actorOf(req)));
});
recurring.delete('/:id', async (req, res) => {
  await deleteRecurring(req.companyId!, req.params.id, actorOf(req));
  res.status(204).end();
});

overviewRouter.use('/recurring', recurring);
