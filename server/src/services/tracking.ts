import { prisma } from '../db.ts';

// repeat opens inside this window only bump the counter
const QUIET = 30 * 60e3;

export async function recordOpen(token: string, userAgent: string) {
  const email = await prisma.invoiceEmail.findUnique({ where: { token } });
  if (!email || email.status !== 'sent') return;
  const now = new Date();
  const newEntry = !email.lastOpenedAt || now.getTime() - email.lastOpenedAt.getTime() > QUIET;
  await prisma.$transaction([
    prisma.invoiceEmail.update({
      where: { id: email.id },
      data: { openCount: { increment: 1 }, firstOpenedAt: email.firstOpenedAt ?? now, lastOpenedAt: now },
    }),
    ...(newEntry
      ? [prisma.invoiceEvent.create({ data: { invoiceId: email.invoiceId, emailId: email.id, type: 'opened', detail: describe(email.to, userAgent) } })]
      : []),
  ]);
}

export async function recordView(email: { id: string; invoiceId: string; to: string; firstViewedAt: Date | null; lastViewedAt: Date | null }, userAgent: string) {
  const now = new Date();
  const newEntry = !email.lastViewedAt || now.getTime() - email.lastViewedAt.getTime() > QUIET;
  await prisma.$transaction([
    prisma.invoiceEmail.update({
      where: { id: email.id },
      data: { viewCount: { increment: 1 }, firstViewedAt: email.firstViewedAt ?? now, lastViewedAt: now },
    }),
    ...(newEntry
      ? [prisma.invoiceEvent.create({ data: { invoiceId: email.invoiceId, emailId: email.id, type: 'viewed', detail: describe(email.to, userAgent) } })]
      : []),
  ]);
}

// gmail etc fetch images via proxy, so don't claim a device
function describe(to: string, ua: string) {
  if (/GoogleImageProxy/i.test(ua)) return `${to} · via Gmail`;
  if (/YahooMailProxy/i.test(ua)) return `${to} · via Yahoo Mail`;
  if (/Outlook|Microsoft Office/i.test(ua)) return `${to} · Outlook`;
  if (/iPhone|iPad/i.test(ua)) return `${to} · iOS`;
  if (/Android/i.test(ua)) return `${to} · Android`;
  return to;
}
