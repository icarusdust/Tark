import { Router } from 'express';
import { prisma } from '../db.ts';
import { HttpError, parse } from '../http.ts';
import { randomBytes } from 'node:crypto';
import { forgotSchema, loginSchema, resetSchema, signupSchema } from '../schemas.ts';
import { clearThrottle, endSession, hashPassword, meFor, requireUser, sha256, startSession, throttle, verifyPassword } from '../auth.ts';
import { publicUrl, renderResetEmail, sendMail } from '../services/mail.ts';

export const authRouter = Router();

authRouter.post('/signup', async (req, res) => {
  const { name, email, password } = parse(signupSchema, req.body);
  throttle(`signup:${req.ip}`);
  if (await prisma.user.findUnique({ where: { email } })) {
    throw new HttpError(409, 'An account with that email already exists. Log in instead.');
  }
  const user = await prisma.user.create({ data: { name, email, passwordHash: await hashPassword(password) } });
  await startSession(res, user.id);
  res.status(201).json(await meFor(user));
});

authRouter.post('/login', async (req, res) => {
  const { email, password } = parse(loginSchema, req.body);
  const key = `login:${req.ip}:${email}`;
  throttle(key);
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw new HttpError(401, 'That email and password don’t match an account.');
  }
  clearThrottle(key);
  await startSession(res, user.id);
  res.json(await meFor(user));
});

authRouter.post('/logout', async (req, res) => {
  await endSession(req, res);
  res.status(204).end();
});

authRouter.get('/me', requireUser, async (req, res) => {
  res.json(await meFor(req.user!));
});

// password reset
const RESET_MINUTES = 60;

// same response either way so it can't be used to probe accounts
authRouter.post('/forgot', async (req, res) => {
  const { email } = parse(forgotSchema, req.body);
  throttle(`forgot:${req.ip}`);
  throttle(`forgot:${email}`);
  const user = await prisma.user.findUnique({ where: { email } });
  if (user) {
    const token = randomBytes(32).toString('base64url');
    // only newest link works
    await prisma.passwordReset.deleteMany({ where: { userId: user.id, usedAt: null } });
    await prisma.passwordReset.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + RESET_MINUTES * 60e3) } });
    const mail = renderResetEmail(user.name, `${publicUrl()}/reset/${token}`);
    const address = process.env.MAIL_FROM ?? 'invoices@smartbills.local';
    await sendMail({ from: `"SmartBills" <${address}>`, to: user.email, ...mail }).catch((e) => console.error('reset email failed', e));
  }
  res.status(204).end();
});

async function validReset(token: string) {
  const row = await prisma.passwordReset.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
  if (!row || row.usedAt) throw new HttpError(410, 'This reset link has already been used or replaced by a newer one. Ask for a new link.');
  if (row.expiresAt < new Date()) throw new HttpError(410, 'This reset link has expired. Ask for a new one.');
  return row;
}

authRouter.get('/reset/:token', async (req, res) => {
  const row = await validReset(req.params.token);
  res.set('Cache-Control', 'no-store');
  res.json({ email: row.user.email });
});

// kills other sessions
authRouter.post('/reset', async (req, res) => {
  const { token, password } = parse(resetSchema, req.body);
  throttle(`reset:${req.ip}`);
  const row = await validReset(token);
  const passwordHash = await hashPassword(password);
  await prisma.$transaction([
    prisma.user.update({ where: { id: row.userId }, data: { passwordHash } }),
    prisma.passwordReset.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
    prisma.session.deleteMany({ where: { userId: row.userId } }),
  ]);
  await startSession(res, row.userId);
  res.json(await meFor(row.user));
});
