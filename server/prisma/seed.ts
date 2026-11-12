// demo: demo@smartbills.test / smartbills-demo (2 companies), accountant@smartbills.test
import { PrismaClient, type Prisma } from '@prisma/client';
import { calcTotals, estonianReference, formatInvoiceNumber, nameKey, nextRunDate, todayISO } from '@smartbills/shared';
import { randomUUID } from 'node:crypto';
import { hashPassword } from '../src/auth.ts';

const prisma = new PrismaClient();
const force = process.argv.includes('--force');

async function main() {
  const users = await prisma.user.count();
  if (users && !force) {
    console.log(`Database already has ${users} user(s). Run with --force to wipe and reseed.`);
    return;
  }
  if (force) {
    await prisma.$transaction([prisma.session.deleteMany(), prisma.company.deleteMany(), prisma.user.deleteMany()]);
  }

  const user = await prisma.user.create({
    data: { name: 'Demo Owner', email: 'demo@smartbills.test', passwordHash: await hashPassword('smartbills-demo') },
  });

  // company 1
  const prefix = 'INV-2026-';
  const studio = await prisma.company.create({
    data: {
      ownerId: user.id,
      name: 'Niall Studio OÜ',
      regNo: '14829301',
      vatNo: 'EE102938475',
      address: 'Vabriku 12\n10412 Tallinn, Estonia',
      email: 'billing@nihalstudio.example',
      phone: '+372 5550 1234',
      web: 'nihalstudio.example',
      bank: 'LHV Pank',
      swift: 'LHVBEE22',
      iban: 'EE28 7700 7710 0123 4567',
      bankAccounts: [
        { id: 'lhv', bank: 'LHV Pank', iban: 'EE28 7700 7710 0123 4567', swift: 'LHVBEE22' },
        { id: 'swed', bank: 'Swedbank', iban: 'EE38 2200 2210 2014 5685', swift: 'HABAEE2X' },
      ],
      currency: 'EUR',
      terms: 14,
      taxPct: 24,
      prefix,
      nextNumber: 14,
      creditPrefix: 'CN-2026-',
      remindersOn: true,
      reminderDays: [-3, 0, 7],
      accent: 'cobalt',
      notes: 'Thank you for your business.',
    },
  });
  const cid = studio.id;

  const [northwind, lumi, kask] = await Promise.all([
    prisma.client.create({ data: { companyId: cid, name: 'Northwind Roasters', contact: 'Maarja Kask', email: 'accounts@northwind.example', address: 'Kalamaja 4\n10415 Tallinn', vat: 'EE100200300' } }),
    prisma.client.create({ data: { companyId: cid, name: 'Sun Bakery', contact: 'Jonas Lepp', email: 'hello@lumi.example', address: 'Telliskivi 60a\n10412 Tallinn' } }),
    prisma.client.create({ data: { companyId: cid, name: 'Niall & Partners', contact: 'Eva Tamm', email: 'office@kaskpartners.example', address: 'Narva mnt 7\n10117 Tallinn', vat: 'EE101010101', language: 'et' } }),
  ]);

  const itemDefs = [
    ['Brand identity workshop (half day)', 'session', 120000, ''],
    ['Menu design, per page', 'page', 35000, ''],
    ['Product photography', 'photo', 8500, 'Edited, web and print'],
    ['Packaging label refresh', 'design', 90000, ''],
    ['Print-ready file prep', 'hour', 6000, ''],
    ['Social media template set', 'set', 48000, ''],
  ] as const;
  const items: { id: string; name: string; priceCents: number }[] = [];
  for (const [name, unit, priceCents, note] of itemDefs) {
    items.push(await prisma.item.create({ data: { companyId: cid, name, nameKey: nameKey(name), unit, priceCents, note } }));
  }
  const line = (i: number, qty: number) => ({ id: randomUUID(), itemId: items[i].id, description: items[i].name, qty, rateCents: items[i].priceCents });

  const companySnap = { ...studio } as Record<string, unknown>;
  delete companySnap.ownerId;
  delete companySnap.createdAt;
  delete companySnap.updatedAt;
  const snap = (c: typeof kask) => ({ id: c.id, name: c.name, contact: c.contact, email: c.email, address: c.address, vat: c.vat, language: c.language });
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3600e3);

  const invoices = [
    { status: 'draft' as const, number: null, issued: todayISO(), terms: 14, client: northwind, lines: [line(0, 1), line(1, 3), line(2, 6)], discountPct: 5, accent: 'cobalt', tracked: false },
    { status: 'sent' as const, number: formatInvoiceNumber(prefix, 13), issued: '2026-10-02', terms: 14, client: kask, lines: [line(5, 1), line(4, 5)], discountPct: 0, accent: 'teal', tracked: true },
    { status: 'paid' as const, number: formatInvoiceNumber(prefix, 12), issued: '2026-09-22', terms: 30, client: lumi, lines: [line(3, 1), line(4, 4)], discountPct: 0, accent: 'emerald', tracked: false },
  ];

  for (const inv of invoices) {
    const t = calcTotals({ lines: inv.lines, discountPct: inv.discountPct, taxPct: 24, paidCents: 0 });
    const sent = inv.status !== 'draft';
    const created = await prisma.invoice.create({
      data: {
        companyId: cid,
        number: inv.number,
        status: inv.status,
        currency: 'EUR',
        issued: new Date(inv.issued + 'T00:00:00Z'),
        terms: inv.terms,
        clientId: inv.client.id,
        fromSnapshot: sent ? (companySnap as Prisma.InputJsonObject) : undefined,
        toSnapshot: sent ? snap(inv.client) : undefined,
        discountPct: inv.discountPct,
        taxPct: 24,
        accent: inv.accent,
        notes: studio.notes,
        totalCents: t.totalCents,
        dueCents: t.dueCents,
        sentAt: sent ? new Date(inv.issued + 'T09:00:00Z') : null,
        reference: sent && inv.number ? estonianReference(inv.number) : null,
        language: inv.client.language === 'et' ? 'et' : 'en',
        paidAt: inv.status === 'paid' ? hoursAgo(72) : null,
        lines: { create: inv.lines.map((l, position) => ({ ...l, position })) },
      },
    });
    if (inv.status === 'paid') {
      await prisma.invoiceEvent.createMany({
        data: [
          { invoiceId: created.id, type: 'sent', detail: `${inv.number}, without email`, at: new Date(inv.issued + 'T09:00:00Z') },
          { invoiceId: created.id, type: 'paid', at: hoursAgo(72) },
        ],
      });
    }
    if (inv.tracked) {
      const email = await prisma.invoiceEmail.create({
        data: {
          invoiceId: created.id, token: randomUUID().replace(/-/g, ''), to: inv.client.email,
          subject: `Invoice ${inv.number} from ${studio.name}`, message: 'Hi Eva,\n\nHere is this month’s invoice.\n\nThank you,\nNiall Studio',
          status: 'sent', sentAt: hoursAgo(26), firstOpenedAt: hoursAgo(25), lastOpenedAt: hoursAgo(3), openCount: 3,
          firstViewedAt: hoursAgo(3), lastViewedAt: hoursAgo(3), viewCount: 1,
        },
      });
      await prisma.invoiceEvent.createMany({
        data: [
          { invoiceId: created.id, emailId: email.id, type: 'emailed', detail: inv.client.email, at: hoursAgo(26) },
          { invoiceId: created.id, emailId: email.id, type: 'opened', detail: `${inv.client.email} · via Gmail`, at: hoursAgo(25) },
          { invoiceId: created.id, emailId: email.id, type: 'opened', detail: `${inv.client.email} · iOS`, at: hoursAgo(3.2) },
          { invoiceId: created.id, emailId: email.id, type: 'viewed', detail: `${inv.client.email} · iOS`, at: hoursAgo(3) },
        ],
      });
    }
  }

  // monthly retainer for lumi
  const retainerLines = [line(5, 1)];
  const firstOfNext = nextRunDate(todayISO().slice(0, 8) + '01', 'month', 1);
  await prisma.recurringInvoice.create({
    data: {
      companyId: cid, clientId: lumi.id, interval: 'month', anchorDay: 1, nextRun: new Date(firstOfNext + 'T00:00:00Z'), autoSend: false,
      template: {
        currency: 'EUR', terms: 14, discountPct: 0, taxPct: 24, accent: 'emerald', template: 'classic', notes: studio.notes, language: 'en',
        lines: retainerLines.map((l) => ({ ...l, parentId: null })),
      },
      sourceNumber: formatInvoiceNumber(prefix, 12),
    },
  });

  // some history for overview
  await prisma.auditEvent.createMany({
    data: [
      { companyId: cid, userId: user.id, actor: user.name, action: 'created the company', entity: 'company', entityId: cid, label: studio.name, at: hoursAgo(24 * 30) },
      { companyId: cid, userId: user.id, actor: user.name, action: 'marked as paid', entity: 'invoice', label: formatInvoiceNumber(prefix, 12), at: hoursAgo(72) },
      { companyId: cid, userId: user.id, actor: user.name, action: 'sent', entity: 'invoice', label: formatInvoiceNumber(prefix, 13), detail: 'to office@kaskpartners.example', at: hoursAgo(26) },
      { companyId: cid, userId: user.id, actor: user.name, action: 'set up a repeating invoice', entity: 'recurring', label: formatInvoiceNumber(prefix, 12), detail: `every month, first on ${firstOfNext}`, at: hoursAgo(2) },
    ],
  });

  // company 2 (for the switcher)
  const shop = await prisma.company.create({
    data: {
      ownerId: user.id, name: 'Saare Ceramics', address: 'Lossi 3\n93815 Kuressaare, Estonia', email: 'hello@saareceramics.example',
      bank: 'Swedbank', iban: 'EE38 2200 2210 2014 5685', swift: 'HABAEE2X', currency: 'EUR', terms: 7, taxPct: 0,
      prefix: 'SC-', nextNumber: 1, accent: 'ember', notes: 'Thank you for supporting a small studio.',
    },
  });
  await prisma.client.create({ data: { companyId: shop.id, name: 'Kohvik Mäe', contact: 'Liis', email: 'liis@kohvikmae.example', address: 'Tallinna 2\nKuressaare' } });
  await prisma.item.create({ data: { companyId: shop.id, name: 'Stoneware mug, set of 6', nameKey: nameKey('Stoneware mug, set of 6'), unit: 'set', priceCents: 14400 } });

  // accountant in niall studio
  const accountant = await prisma.user.create({
    data: { name: 'Niall Raamat', email: 'accountant@smartbills.test', passwordHash: await hashPassword('smartbills-demo') },
  });
  await prisma.companyMember.create({ data: { companyId: studio.id, userId: accountant.id, role: 'accountant' } });

  console.log('Seeded demo@smartbills.test (owner, 2 companies) and accountant@smartbills.test (accountant in Niall Studio). Password for both: smartbills-demo');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
