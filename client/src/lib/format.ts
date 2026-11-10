import { T, formatDate, dueDate, type Company, type Invoice, type Language } from '@smartbills/shared';

// 0 for garbage
export function parseMoney(s: string): number {
  const v = parseFloat(s.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(v) ? Math.max(0, Math.round(v * 100)) : 0;
}
export const centsToInput = (c: number) => (c ? (c / 100).toFixed(2) : '');

export const initials = (s: string) =>
  (s || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
export const hue = (s: string) => [...(s || 'x')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

export function companyLines(c: Company, lang: Language = 'en') {
  const t = T[lang];
  const reg = lang === 'et' ? 'Reg. kood' : t.reg;
  return [c.address, [c.regNo && `${reg} ${c.regNo}`, c.vatNo && `${t.vat} ${c.vatNo}`].filter(Boolean).join(' · ')].filter(Boolean).join('\n');
}

export function dueLabel(inv: Pick<Invoice, 'issued' | 'terms' | 'status'>, today: string) {
  if (inv.status === 'paid') return 'Settled';
  const dd = dueDate(inv.issued, inv.terms);
  if (!dd) return '';
  const days = Math.round((Date.parse(dd) - Date.parse(today)) / 864e5);
  if (days > 0) return `in ${days} day${days > 1 ? 's' : ''}`;
  if (days === 0) return 'today';
  return `${-days} day${days < -1 ? 's' : ''} overdue`;
}

export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d === 1) return 'yesterday';
  if (d < 7) return `${d} days ago`;
  return formatDate(iso);
}

export const firstName = (s: string) => s.trim().split(/\s+/)[0] ?? '';

