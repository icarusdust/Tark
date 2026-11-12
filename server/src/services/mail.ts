import nodemailer from 'nodemailer';
import { T, TEMPLATES, companyBanks, invoiceColor, calcTotals, dateText, dueDate, money, type Invoice } from '@smartbills/shared';

// smtp from .env (mailpit in dev). no SMTP_HOST -> just log to console
const host = process.env.SMTP_HOST;
const port = Number(process.env.SMTP_PORT ?? 587);
const transport = host
  ? nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? '' } : undefined,
    })
  : null;

// railway & co block smtp on cheap plans, brevo's http api gets through
const brevoKey = process.env.BREVO_API_KEY;

// gmail api: sends as your own gmail over https. needs an oauth refresh token (see README)
const gmail = process.env.GMAIL_REFRESH_TOKEN
  ? { clientId: process.env.GMAIL_CLIENT_ID ?? '', clientSecret: process.env.GMAIL_CLIENT_SECRET ?? '', refreshToken: process.env.GMAIL_REFRESH_TOKEN }
  : null;

export const mailConfigured = () => !!(gmail || brevoKey || transport);

export interface OutgoingMail {
  from: string;
  replyTo?: string;
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  html: string;
  text: string;
}

// '"Name" <a@b.c>' -> { name, email }
function party(s: string) {
  const m = s.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return m ? { name: m[1].trim() || undefined, email: m[2].trim() } : { email: s.trim() };
}
const list = (s?: string) => (s ? s.split(',').map((x) => x.trim()).filter(Boolean).map(party) : undefined);

async function sendViaBrevo(mail: OutgoingMail) {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': brevoKey!, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: party(mail.from),
      to: list(mail.to),
      cc: list(mail.cc),
      bcc: list(mail.bcc),
      replyTo: mail.replyTo ? party(mail.replyTo) : undefined,
      subject: mail.subject,
      htmlContent: mail.html,
      textContent: mail.text,
    }),
  });
  if (!res.ok) throw new Error(`brevo ${res.status}: ${await res.text()}`);
}

// non-ascii in headers (ä, õ, emoji in a company name) has to be encoded word style
const word = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`);
const addr = (p: { name?: string; email: string }) => {
  if (!p.name) return p.email;
  const name = p.name.replace(/["\\\r\n]/g, '');
  return `${/^[\x20-\x7e]*$/.test(name) ? `"${name}"` : word(name)} <${p.email}>`;
};
const addrs = (s?: string) => list(s)?.map(addr).join(', ');
// base64 bodies wrapped at 76 like the rfc wants
const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');

export function buildMime(mail: OutgoingMail) {
  const boundary = `sb_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  const headers = [
    ['From', addr(party(mail.from))],
    ['To', addrs(mail.to)],
    ['Cc', addrs(mail.cc)],
    // gmail delivers to bcc and drops the header itself
    ['Bcc', addrs(mail.bcc)],
    ['Reply-To', mail.replyTo ? addr(party(mail.replyTo)) : undefined],
    ['Subject', word(mail.subject)],
    ['MIME-Version', '1.0'],
    ['Content-Type', `multipart/alternative; boundary="${boundary}"`],
  ].filter((h): h is [string, string] => !!h[1]);
  const part = (type: string, body: string) =>
    `--${boundary}\r\nContent-Type: ${type}; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(body)}\r\n`;
  return `${headers.map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n${part('text/plain', mail.text)}${part('text/html', mail.html)}--${boundary}--\r\n`;
}

let gmailToken: { value: string; until: number } | null = null;
async function gmailAccessToken() {
  if (gmailToken && gmailToken.until > Date.now()) return gmailToken.value;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: gmail!.clientId, client_secret: gmail!.clientSecret, refresh_token: gmail!.refreshToken, grant_type: 'refresh_token' }),
  });
  // invalid_grant here = refresh token expired (7 days while the google app is in testing), make a new one
  if (!res.ok) throw new Error(`gmail token ${res.status}: ${await res.text()}`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  gmailToken = { value: j.access_token, until: Date.now() + (j.expires_in - 60) * 1000 };
  return gmailToken.value;
}

async function sendViaGmail(mail: OutgoingMail) {
  const raw = Buffer.from(buildMime(mail), 'utf8').toString('base64url');
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { authorization: `Bearer ${await gmailAccessToken()}`, 'content-type': 'application/json' },
    body: JSON.stringify({ raw }),
  });
  if (res.status === 401) gmailToken = null;
  if (!res.ok) throw new Error(`gmail ${res.status}: ${await res.text()}`);
}

export async function sendMail(mail: OutgoingMail) {
  if (gmail) return sendViaGmail(mail);
  if (brevoKey) return sendViaBrevo(mail);
  if (!transport) {
    console.log(`\n✉  Email (SMTP_HOST not set, printing instead)\nTo: ${mail.to}${mail.cc ? `\nCc: ${mail.cc}` : ''}\nSubject: ${mail.subject}\n\n${mail.text}\n`);
    return;
  }
  await transport.sendMail(mail);
}

export const publicUrl = () => (process.env.PUBLIC_URL ?? 'http://localhost:5173').replace(/\/$/, '');

// 'X via SmartBills <invoices@domain>', replies go to the company
export function senderHeader(companyName: string) {
  const address = process.env.MAIL_FROM ?? 'invoices@smartbills.local';
  const name = `${companyName} via SmartBills`.replace(/["\\\r\n]/g, '');
  return `"${name}" <${address}>`;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const paragraphs = (s: string) =>
  s.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');

export function renderInvoiceEmail(opts: { invoice: Invoice; subject: string; message: string; token: string; baseUrl: string }) {
  const { invoice: inv, message, token, baseUrl } = opts;
  const lang = inv.language ?? 'en';
  const t = T[lang];
  const credit = inv.kind === 'credit';
  const quote = inv.kind === 'quote';
  const noPay = credit || quote;
  const from = inv.from!;
  const accent = invoiceColor(inv);
  const tpl = TEMPLATES[inv.template] ?? TEMPLATES.classic;
  const greeting = lang === 'et' ? tpl.greetingEt : tpl.greeting;
  const totals = calcTotals(inv);
  const paid = inv.status === 'paid';
  const amount = money(credit ? -totals.totalCents : paid || quote ? totals.totalCents : totals.dueCents, inv.currency, lang);
  const due = inv.terms ? dateText(dueDate(inv.issued, inv.terms), lang) : t.onReceipt;
  const viewUrl = `${baseUrl}/i/${token}`;
  const pixelUrl = `${baseUrl}/t/o/${token}.gif`;
  const banks = noPay ? [] : companyBanks(from).map((b) => [b.bank, b.iban && `IBAN ${b.iban}`, b.swift && `BIC ${b.swift}`].filter(Boolean).join(' · '));
  const amountLabel = credit ? t.creditAmount : quote ? t.quoteAmount : paid ? t.totalPaidEmail : t.amountDue;
  const docLabel = credit ? t.creditNote : quote ? t.quote : inv.prepayment ? t.prepaymentInvoice : t.invoice;
  const button = quote ? t.viewQuote : `${credit ? t.viewCredit : t.viewInvoice} ${inv.number ?? ''}`.trim();
  const reference = inv.reference ?? inv.number ?? '';
  const rightCell = credit
    ? (inv.creditFor?.number ? `<div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#6a7083">${esc(t.invoice)}</div><div style="font-size:15px;font-weight:600">${esc(inv.creditFor.number)}</div>` : '')
    : `<div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#6a7083">${esc(quote ? t.validUntil : t.due)}</div><div style="font-size:15px;font-weight:600">${esc(quote ? dateText(dueDate(inv.issued, inv.terms), lang) : due)}</div>`;

  const html = `<!doctype html>
<html lang="${lang}"><body style="margin:0;padding:0;background:#eef0f5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef0f5;padding:32px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:10px;overflow:hidden;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1a1d28">
<tr><td style="height:6px;background:${accent}"></td></tr>
${greeting && !credit ? `<tr><td style="padding:10px 32px;background:${tpl.band};color:#ffffff;font-size:13px;font-weight:600;letter-spacing:.02em">${esc(greeting)}</td></tr>` : ''}
<tr><td style="padding:28px 32px 8px">
  ${from.logoUrl ? `<img src="${baseUrl}${from.logoUrl}" alt="${esc(from.name)}" height="48" style="display:block;max-height:48px;max-width:200px;height:auto;width:auto;border:0;margin:0 0 12px">` : ''}
  <div style="font-size:15px;font-weight:700">${esc(from.name)}</div>
  <div style="font-size:13px;color:#6a7083">${esc(docLabel)} ${esc(inv.number ?? '')}</div>
</td></tr>
<tr><td style="padding:12px 32px 4px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f6f9;border-radius:8px">
  <tr>
    <td style="padding:16px 18px">
      <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#6a7083">${esc(amountLabel)}</div>
      <div style="font-size:26px;font-weight:800;color:${accent}">${esc(amount)}</div>
    </td>
    <td style="padding:16px 18px" align="right">${rightCell}</td>
  </tr></table>
</td></tr>
<tr><td style="padding:20px 32px 6px;font-size:15px;line-height:1.55">${paragraphs(message)}</td></tr>
<tr><td style="padding:4px 32px 28px">
  <a href="${viewUrl}" style="display:inline-block;background:${accent};color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:8px">${esc(button)}</a>
</td></tr>
<tr><td style="padding:16px 32px 24px;border-top:1px solid #e4e7ee;font-size:12px;color:#6a7083;line-height:1.5">
  ${esc(from.name)}${from.address ? ` · ${esc(from.address).replace(/\n/g, ', ')}` : ''}<br>
  ${banks.map((b) => `${esc(b)}<br>`).join('')}${noPay ? '' : `${esc(t.reference)}: ${esc(reference)}`}
</td></tr>
</table>
</td></tr></table>
<img src="${pixelUrl}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0">
</body></html>`;

  const text = [
    message,
    '',
    credit ? `${docLabel} ${inv.number}: ${amount}` : `${docLabel} ${inv.number}: ${amount}, ${t.due.toLowerCase()} ${due}`,
    `${t.viewOnline}: ${viewUrl}`,
    '',
    ...(banks.length ? [t.payTo(from.name), ...banks.map((b) => `  ${b}`)] : []),
    ...(noPay ? [] : [`${t.reference}: ${reference}`]),
  ].join('\n');

  return { html, text };
}

// always english
export function renderResetEmail(name: string, link: string) {
  const subject = 'Reset your SmartBills password';
  const text = `Hi ${name},\n\nSomeone (hopefully you) asked to reset the password for your SmartBills account.\n\nChoose a new password: ${link}\n\nThe link works once, for 1 hour. If you didn't ask for this, ignore this email; your password stays the same.`;
  const html = `<!doctype html><html><body style="margin:0;padding:32px 12px;background:#eef0f5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fff;border-radius:10px;overflow:hidden;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1a1d28">
<tr><td style="height:6px;background:#3243c9"></td></tr>
<tr><td style="padding:28px 32px 6px;font-size:20px;font-weight:700">Reset your password</td></tr>
<tr><td style="padding:6px 32px 0;font-size:15px;line-height:1.55">Hi ${esc(name)}, someone (hopefully you) asked to reset the password for your SmartBills account.</td></tr>
<tr><td style="padding:22px 32px 8px"><a href="${link}" style="display:inline-block;background:#3243c9;color:#fff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:8px">Choose a new password</a></td></tr>
<tr><td style="padding:10px 32px 26px;font-size:12px;color:#6a7083;line-height:1.5">The link works once, for 1 hour. If you didn’t ask for this, ignore this email; your password stays the same.</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}
