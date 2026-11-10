import type { Browser } from 'playwright';
import { T, type BankAccount, type Language } from '@smartbills/shared';
import { HttpError } from '../http.ts';
import { publicUrl } from './mail.ts';

// pdf = print view in headless chromium, logged in as the user. setup: npm run pdf:setup
let browserPromise: Promise<Browser> | null = null;
let busy = 0;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
// chromium is the memory hog - close it when no pdf has been made for a while (small hosts have ~0.5gb)
const IDLE_MS = 2 * 60e3;

async function browser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = import('playwright')
      // /dev/shm is tiny in containers, chrome crashes without this
      .then(({ chromium }) => chromium.launch({ args: ['--disable-dev-shm-usage', '--disable-gpu'] }))
      .catch((e) => {
        browserPromise = null;
        throw e;
      });
  }
  return browserPromise;
}

function closeWhenIdle() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (busy || !browserPromise) return;
    const p = browserPromise;
    browserPromise = null;
    void p.then((b) => b.close()).catch(() => {});
  }, IDLE_MS);
}

// defaults to PUBLIC_URL
const appUrl = () => (process.env.RENDER_URL ?? publicUrl()).replace(/\/$/, '');

// 794px = A4 at 96dpi
const VIEWPORT_WIDTH = 1000;
const SCALE = 794 / VIEWPORT_WIDTH;
// keep in sync with .print-page .paper in styles.css
const SIDE_PX = 76;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// bank details + page no. on every page, drawn in the bottom margin. inline styles only - no app css in there
function footerTemplate(banks: BankAccount[], lang: Language) {
  const t = T[lang];
  const font = "font-family: -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif;";
  const rows = banks
    .map((b) => `<div style="display:flex; gap:14px; padding:1.5px 0;">
      <b style="min-width:110px; color:#1a1d28; font-weight:600;">${esc(b.bank || 'Bank')}</b>
      <span style="color:#1a1d28; font-family: Menlo, Consolas, 'DejaVu Sans Mono', monospace; letter-spacing:.02em;">${esc(b.iban)}</span>
      ${b.swift ? `<span style="font-family: Menlo, Consolas, 'DejaVu Sans Mono', monospace;">BIC ${esc(b.swift)}</span>` : ''}
    </div>`)
    .join('');
  const label = banks.length > 1 ? t.bankAccounts : t.bankAccount;
  return `<div style="${font} width:calc(100% - ${2 * Math.round(SIDE_PX * SCALE)}px); margin:0 auto; padding-top:7px; border-top:1px solid #e4e7ee; font-size:8.5px; color:#6a7083; -webkit-print-color-adjust:exact;">
    <div style="display:flex; justify-content:space-between; font-size:7px; text-transform:uppercase; letter-spacing:.1em; font-weight:600; margin-bottom:3px;">
      <span>${banks.length ? label : ''}</span><span>${t.page} <span class="pageNumber"></span> / <span class="totalPages"></span></span>
    </div>
    ${rows}
  </div>`;
}

const footerMarginMm = (banks: BankAccount[]) => (banks.length ? 14 + banks.length * 4.6 : 12);

export async function renderInvoicePdf(opts: {
  companyId: string; invoiceId: string; sessionToken: string; cookieName: string;
  banks: BankAccount[];
  language?: Language;
}) {
  let b: Browser;
  busy++;
  if (idleTimer) clearTimeout(idleTimer);
  try {
    b = await browser();
  } catch (e) {
    busy--;
    console.error(e);
    throw new HttpError(500, 'PDF export needs Chromium. Run "npm run pdf:setup" in the smartbills folder, then restart the app.');
  }

  const base = appUrl();
  const url = new URL(base);
  const context = await b.newContext({ viewport: { width: VIEWPORT_WIDTH, height: 1400 }, colorScheme: 'light' });
  try {
    await context.addCookies([
      { name: opts.cookieName, value: opts.sessionToken, domain: url.hostname, path: '/', httpOnly: true, secure: url.protocol === 'https:', sameSite: 'Lax' },
    ]);
    const page = await context.newPage();
    await page.goto(`${base}/print/${opts.companyId}/${opts.invoiceId}`, { waitUntil: 'networkidle', timeout: 30_000 });
    await page.waitForSelector('[data-print-ready="true"]', { timeout: 15_000 });
    await page.waitForTimeout(700); // let entrance fades settle
    await page.emulateMedia({ media: 'print', colorScheme: 'light' });
    // footer lives in the margin so rows just flow onto the next page
    return await page.pdf({
      format: 'A4',
      printBackground: true,
      scale: SCALE,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: footerTemplate(opts.banks, opts.language ?? 'en'),
      // top margin comes from @page (0 on page 1, 10mm after)
      margin: { top: '0', right: '0', bottom: `${footerMarginMm(opts.banks)}mm`, left: '0' },
    });
  } catch (e) {
    console.error('PDF render failed', e);
    throw new HttpError(500, `Couldn’t create the PDF. Check that the app is reachable at ${base}.`);
  } finally {
    await context.close();
    busy--;
    closeWhenIdle();
  }
}
