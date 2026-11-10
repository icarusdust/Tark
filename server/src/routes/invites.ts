import { Router } from 'express';
import { requireUser, meFor } from '../auth.ts';
import { acceptInvite, declineInvite, myInvites, previewInvite } from '../services/team.ts';
import { actorOf, audit } from '../services/audit.ts';
import '../types.ts';

export const invitesRouter = Router();

// public, so the invite page can show who invited you
invitesRouter.get('/token/:token', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await previewInvite(req.params.token));
});

invitesRouter.post('/token/:token/accept', requireUser, async (req, res) => {
  const companyId = await acceptInvite(req.user!, { token: req.params.token });
  await audit(companyId, actorOf(req), { action: 'joined the company', entity: 'team' });
  res.json({ companyId, me: await meFor(req.user!) });
});

invitesRouter.get('/mine', requireUser, async (req, res) => {
  res.json(await myInvites(req.user!));
});

invitesRouter.post('/:id/accept', requireUser, async (req, res) => {
  const companyId = await acceptInvite(req.user!, { id: req.params.id });
  await audit(companyId, actorOf(req), { action: 'joined the company', entity: 'team' });
  res.json({ companyId, me: await meFor(req.user!) });
});

invitesRouter.post('/:id/decline', requireUser, async (req, res) => {
  await declineInvite(req.user!, req.params.id);
  res.status(204).end();
});
