import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { NextFunction, Request, Response } from 'express';
import type { Me, Role } from '@smartbills/shared';
import { prisma } from './db.ts';
import { HttpError } from './http.ts';
import { logoUrl } from './mappers.ts';
import './types.ts';

const scrypt = promisify(scryptCb) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;

const COOKIE = 'sb_session'; // keep in sync with SESSION_COOKIE
const SESSION_DAYS = 30;
const DAY = 864e5;
const secure = process.env.NODE_ENV === 'production';

// passwords (scrypt)
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, saltB64, hashB64] = stored.split('$');
  if (algo !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// sessions
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

// raw token, the pdf renderer reuses it
export const sessionToken = (req: Request) => readCookie(req, COOKIE);
export const SESSION_COOKIE = 'sb_session';

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

function setCookie(res: Response, value: string, maxAgeSec: number) {
  const parts = [`${COOKIE}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAgeSec}`];
  if (secure) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

export async function startSession(res: Response, userId: string) {
  const token = randomBytes(32).toString('base64url');
  await prisma.session.create({ data: { id: sha256(token), userId, expiresAt: new Date(Date.now() + SESSION_DAYS * DAY) } });
  setCookie(res, token, SESSION_DAYS * 86400);
}

export async function endSession(req: Request, res: Response) {
  const token = readCookie(req, COOKIE);
  if (token) await prisma.session.deleteMany({ where: { id: sha256(token) } });
  setCookie(res, '', 0);
}

// sliding sessions: extend when less than half the lifetime is left
export async function requireUser(req: Request, res: Response, next: NextFunction) {
  const token = readCookie(req, COOKIE);
  if (!token) throw new HttpError(401, 'Please log in.');
  const session = await prisma.session.findUnique({ where: { id: sha256(token) }, include: { user: true } });
  if (!session || session.expiresAt < new Date()) {
    if (session) await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    setCookie(res, '', 0);
    throw new HttpError(401, 'Your session has ended. Please log in again.');
  }
  if (session.expiresAt.getTime() - Date.now() < (SESSION_DAYS / 2) * DAY) {
    await prisma.session.update({ where: { id: session.id }, data: { expiresAt: new Date(Date.now() + SESSION_DAYS * DAY) } });
    setCookie(res, token, SESSION_DAYS * 86400);
  }
  req.user = { id: session.user.id, email: session.user.email, name: session.user.name };
  next();
}

// csrf guard: browsers won't send a custom header cross-origin without a preflight, and we never allow one
export function requireAppHeader(req: Request, _res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.get('x-requested-with') === 'smartbills') {
    next();
    return;
  }
  throw new HttpError(403, 'Request blocked.');
}

// naive in-memory throttle (ip + email)
const attempts = new Map<string, { count: number; reset: number }>();
export function throttle(key: string) {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || a.reset < now) {
    attempts.set(key, { count: 1, reset: now + 15 * 60e3 });
    return;
  }
  a.count++;
  if (a.count > 10) throw new HttpError(429, 'Too many attempts. Wait 15 minutes and try again.');
}
export const clearThrottle = (key: string) => attempts.delete(key);

export async function meFor(user: { id: string; email: string; name: string }): Promise<Me> {
  const companies = await prisma.company.findMany({
    where: { OR: [{ ownerId: user.id }, { members: { some: { userId: user.id } } }] },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true, name: true, accent: true, logoHash: true, ownerId: true,
      members: { where: { userId: user.id }, select: { role: true } },
      _count: { select: { invoices: true } },
    },
  });
  return {
    user: { id: user.id, email: user.email, name: user.name },
    companies: companies.map((c) => ({
      id: c.id,
      name: c.name,
      accent: c.accent as Me['companies'][number]['accent'],
      invoices: c._count.invoices,
      logoUrl: logoUrl(c.logoHash),
      role: c.ownerId === user.id ? 'owner' : (c.members[0]?.role as Role),
    })),
  };
}
