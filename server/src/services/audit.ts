import type { AuditEntry, AuditPage } from '@smartbills/shared';
import { prisma, type Tx } from '../db.ts';

export interface Actor {
  id: string | null;
  name: string;
}
export const SYSTEM: Actor = { id: null, name: 'SmartBills' };
export const actorOf = (req: { user?: { id: string; name: string } }): Actor =>
  req.user ? { id: req.user.id, name: req.user.name } : SYSTEM;

export interface AuditInput {
  action: string;
  entity: AuditEntry['entity'];
  entityId?: string | null;
  label?: string | null;
  detail?: string | null;
}

// never throws - logging must not break the actual action
export async function audit(companyId: string, actor: Actor, e: AuditInput, db: Tx | typeof prisma = prisma) {
  try {
    await db.auditEvent.create({
      data: {
        companyId,
        userId: actor.id,
        actor: actor.name,
        action: e.action,
        entity: e.entity,
        entityId: e.entityId ?? null,
        label: (e.label ?? '').slice(0, 200),
        detail: (e.detail ?? '').slice(0, 500),
      },
    });
  } catch (err) {
    console.error('audit failed', err);
  }
}

// autosave fires constantly, so max one 'edited' per person/invoice per 15 min
export async function auditEdit(companyId: string, actor: Actor, invoiceId: string, label: string) {
  const since = new Date(Date.now() - 15 * 60e3);
  const recent = await prisma.auditEvent.findFirst({
    where: { companyId, entityId: invoiceId, userId: actor.id, action: { in: ['edited', 'created a draft', 'created a credit note'] }, at: { gt: since } },
    select: { id: true },
  });
  if (!recent) await audit(companyId, actor, { action: 'edited', entity: 'invoice', entityId: invoiceId, label });
}

const toEntry = (r: { id: string; actor: string; action: string; entity: string; entityId: string | null; label: string; detail: string; at: Date }): AuditEntry => ({
  id: r.id,
  actor: r.actor,
  action: r.action,
  entity: r.entity as AuditEntry['entity'],
  entityId: r.entityId,
  label: r.label,
  detail: r.detail,
  at: r.at.toISOString(),
});

// newest first, `before` = cursor
export async function listAudit(companyId: string, opts: { before?: string; entityId?: string; limit?: number } = {}): Promise<AuditPage> {
  const limit = Math.min(Math.max(opts.limit ?? 30, 1), 100);
  const rows = await prisma.auditEvent.findMany({
    where: {
      companyId,
      ...(opts.entityId ? { entityId: opts.entityId } : {}),
      ...(opts.before ? { at: { lt: new Date(opts.before) } } : {}),
    },
    orderBy: { at: 'desc' },
    take: limit + 1,
  });
  const page = rows.slice(0, limit);
  return { entries: page.map(toEntry), next: rows.length > limit ? page[page.length - 1].at.toISOString() : null };
}

export const invoiceLabel = (inv: { number: string | null; kind?: string }) =>
  inv.number ?? (inv.kind === 'credit' ? 'a draft credit note' : inv.kind === 'quote' ? 'a draft quote' : 'a draft');
