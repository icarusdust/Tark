# SmartBills

An animated invoice generator: a React client and an Express API backed by PostgreSQL.

- **Landing page → sign up → set up your company → first invoice.** A new account goes straight into a three-step company setup with a live letterhead preview. When you finish, the invoice editor opens on your first draft.
- **Several companies per account.** Each company has its own clients, items, numbering and invoices. Switch between them from the top bar, or use "Add a company" there.
- **Send invoices by email** from the app. Each email links to an online copy of the invoice.
- **Open and view tracking.** The invoice shows when the email was opened and when the invoice was viewed online, and you get a notice if you have the invoice open when it happens.
- **Clients, Items and Company pages** work as before, now per company.
- **Company logos.** Upload a logo on the Company page or during setup. It appears on the invoice, in the email, on the online invoice and in the company switcher.

## Stack

| Part | Tech |
|---|---|
| Client | React 18, TypeScript, Vite, Framer Motion, TanStack Query, React Router |
| API | Node.js, Express 5, Zod validation, Nodemailer, run with `tsx` |
| Database | PostgreSQL 16 through Prisma |
| Dev mail | Mailpit (catches every email locally; inbox at http://localhost:8025) |
| Shared | `packages/shared`: types and the money/totals logic, used by both sides |

## Getting started

You need **Node.js 20.6+** and **Docker**.

```bash
npm install
cp server/.env.example server/.env

npm run db:up                         # PostgreSQL + Mailpit in Docker
npm run db:migrate -- --name init     # create the tables
npm run db:seed                       # optional: demo account with two companies

npm run dev                           # API on :4100, app on http://localhost:5173
```

Open http://localhost:5173. Either create an account, or log in with the demo:

- **Email:** `demo@smartbills.test` (owner of two companies)
- **Email:** `accountant@smartbills.test` (accountant in Nihal Studio, to try roles)
- **Password:** `smartbills-demo` for both

Emails you send land in **Mailpit** at http://localhost:8025. Opening one there should load the tracking image, and clicking "View invoice" records a view. The invoice in the app shows both within about 20 seconds.

### Adding logos to an existing v2 database

If you already ran v2, add the new table and column without losing data:

```bash
npm run db:migrate -- --name logos
```

### Upgrading from the first version

The database now has accounts and companies, so the old tables don't carry over. Start fresh:

```bash
rm -rf server/prisma/migrations
npm run db:fresh                      # drops the database, creates the tables, seeds the demo
```

## How it works

### Accounts and companies

- Passwords are hashed with scrypt.
- Sessions use a random token in an HttpOnly, SameSite=Lax cookie. Only a SHA-256 hash of the token is stored in the database. Sessions last 30 days and renew while you use the app.
- Every state-changing API call must carry an `X-Requested-With: smartbills` header. Other websites can't send that header without permission, which blocks cross-site request forgery.
- Login and sign-up are rate-limited per IP address and email.
- All company data lives under `/api/companies/:companyId/...`, and a middleware checks that you own the company or are a member of it, and works out your role. A company you're not in returns 404.

### Team and roles

The person who creates a company is its **owner**. On the **Team** page, the owner or an admin invites others by email:

| | Owner | Admin | Accountant | Viewer |
|---|---|---|---|---|
| View invoices, clients, items, company details; download PDFs | ✓ | ✓ | ✓ | ✓ |
| Create, edit, send invoices; mark paid; manage clients and items | ✓ | ✓ | ✓ | |
| Edit company details, logo, bank accounts | ✓ | ✓ | | |
| Invite people and change roles | ✓ | ✓ | | |
| Delete the company | ✓ | | | |

- The API enforces these rules (403 otherwise); the app hides or disables what your role can't do.
- An invitation link works once, for 14 days, and only for an account with the invited email. Only a SHA-256 hash of the link's token is stored. If the person has no account yet, the link takes them through sign-up first.
- Pending invitations also appear on onboarding and in the company switcher, for someone who signed up without the link.
- Without SMTP set up, the Team page shows the link so you can send it yourself.
- Anyone but the owner can leave a company from the Team page.
- Visiting `/app` opens the company you used last, or onboarding if you have none yet.

### Sending

`POST /api/companies/:cid/invoices/:id/send` with `{ to, cc, subject, message, copyMe }`:

1. If the invoice is a draft, it is **finalised first** in its own transaction: checked for completeness, given the next number, and the company and client details are frozen.
2. An `InvoiceEmail` row is created with a random token.
3. The email is sent from `MAIL_FROM` with the display name "*Company* via SmartBills". **Reply-To** is set to the company's email, so replies go to you.
4. If sending fails, the invoice stays issued, a "failed" event appears on its timeline and the API returns 502 with the reason. Use "Send again" to retry.

You can send a sent or paid invoice again. Each email gets its own token and its own tracking. "Mark as sent without email" is still available for invoices you deliver another way.

### Tracking

Each email carries two tracking points:

| Signal | How | Reliability |
|---|---|---|
| **Opened** | a 1×1 image at `/t/o/<token>.gif` | A strong hint, not proof. Some mail apps block images, so a real open may not be recorded. Apple Mail Privacy Protection and some security scanners load images without a person opening the email, so an open may be recorded early. Gmail loads images through its own proxy, so you see "via Gmail" rather than a device. |
| **Viewed online** | the "View invoice" link opens `/i/<token>` | Reliable: a person clicked the link. |

Repeat opens or views within 30 minutes raise the count but don't add another timeline entry. The editor checks sent invoices every 20 seconds.

**Privacy:** in the EU, tracking whether an email was opened can need consent under the ePrivacy rules, and GDPR applies. For business-to-business invoices it is usually covered by legitimate interest, but check with your own adviser. Removing the `<img>` line in `server/src/services/mail.ts` turns off open tracking and keeps view tracking.

### Logos

- **In the browser:** the picked image (PNG, JPG, WebP, GIF or SVG) is decoded and its transparent edges are trimmed. It is scaled to fit 800×320 and re-encoded as PNG, or JPEG for large photos. SVGs are turned into images here, so the server never stores markup.
- **On the server:** the file's type is checked from its first bytes (PNG, JPEG or WebP only, up to 1.5 MB). It is stored in the `Logo` table under a hash of its content.
- **Serving:** logos are public at `/api/public/logos/<hash>` with a one-year cache, because emails and the online invoice need them without a login.
- **Changing a logo** only affects drafts and new emails. Old logo files are kept, so a sent invoice still shows the logo it went out with.

### Invoices

- **VAT:** each line shows quantity, price excl. VAT, VAT and total. With **Prices include VAT** (the default for new invoices, set on the Company page and per invoice), the prices you type are what the client pays and VAT is worked out from them; turn it off to add VAT on top. Invoices made before this setting keep VAT on top, so their amounts never change.
- **Money** is stored as integer cents. The same `calcTotals` function runs in the browser for the preview and on the server for the stored totals.
- **Drafts** autosave 600 ms after you stop typing.
- **Numbers** are assigned when an invoice is sent, in a transaction on the company row, so there are never gaps or duplicates within a company.
- **Sent and paid invoices are locked.** You can switch them between Sent and Paid, and duplicate them as a new draft.
- **Items** are saved automatically from invoice lines: when you leave a line with a new description and a rate, and again when the invoice is sent.

### Credit notes

- On a sent or paid invoice, **Create credit note** starts a draft with the same client and lines. Remove lines or lower quantities to credit only part of it.
- Credit notes have their own numbering (`CN-` by default, set on the Company page) and print with negative amounts.
- When a credit note is sent, its amount is deducted from the invoice's balance. A credit note can't credit more than is left on the invoice.

### Payment reference (viitenumber)

When the company has it switched on (default), each invoice gets an Estonian reference number when it is sent: the digits of the invoice number plus the 7-3-1 check digit (`INV-2026-014` → `20260142`). It is printed on the invoice, the PDF, the email and the online invoice.

### Payment reminders

- Switch them on and pick the days on the Company page, for example 3 days before the due date, on the day, and 7 days after.
- Reminders go to the address the invoice was last emailed to, between 9:00 and 18:00 (`APP_TZ`), only while the invoice is unpaid. Each has its own open and view tracking.
- Only the latest due reminder is sent, so an invoice sent late doesn't get several at once. Pause them for one invoice from its Delivery & activity section.

### Repeating invoices

- **Repeat** on an invoice makes a schedule (weekly, monthly, every 3 months, yearly) that copies its client, lines and amounts.
- Each new invoice is left as a draft to check, or sent to the client automatically. Schedules can end after a number of invoices.
- Manage them on the Overview page. **Use this invoice for future ones** on a generated invoice updates the template.

### Background jobs

Repeating invoices and reminders run inside the API every 10 minutes (`server/src/services/jobs.ts`). They only run while the API is running. If you run more than one API server, set `JOBS=off` on all but one.

### Overview, history and export

- **Overview** shows unpaid and overdue totals, billed and paid per month for the last year, invoices to chase, top clients, repeating invoices and recent activity.
- **Activity history** records who did what: invoices created, edited, sent, paid and credited; clients and items; company settings; team changes; exports; and what SmartBills did on its own.
- **Export for accountant** downloads a zip for a period with `invoices.csv`, `lines.csv` and, optionally, a PDF of each document. "Excel, Estonian settings" uses semicolons, decimal commas and dd.mm.yyyy dates so it opens straight in Excel.

### Languages

Invoices, PDFs, emails, reminders and the online invoice can be in **English or Estonian**. Set the company default on the Company page, a language per client on the Clients page, or change it on a single invoice. The app itself stays in English.

### E-invoices (e-arve)

Sent invoices and credit notes have an **E-invoice** button that downloads the document as XML in the European standard EN 16931 (UBL 2.1, Peppol BIS Billing 3.0). Upload it to your e-invoice operator (Omniva, Telema, Fitek and others) or import it into accounting software. The accountant export can include them too (`e-invoices/`).

- Seller and buyer are identified by their 8-digit registry code (scheme 0191) when known, otherwise by email.
- VAT: standard-rated when the invoice has VAT; at 0%, "not subject to VAT" for a seller without a VAT number, or "exempt" for one with.
- Sending through an operator directly (so the e-invoice lands in the buyer's software without you uploading it) needs an agreement with an operator and is not built in yet.

### Password reset

**Forgot password?** on the login page emails a link that works once, for 1 hour. Setting a new password signs out every other session.

## Production

```bash
npm run build                 # builds client/dist
npm run deploy -w server      # apply migrations
npm start                     # API + built app on PORT
```

Set these in `server/.env`:

| Variable | Value |
|---|---|
| `DATABASE_URL` | your PostgreSQL connection string |
| `PUBLIC_URL` | your public https address; used in email links and the tracking image |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | your provider's SMTP (Postmark, Resend, Amazon SES, Mailgun…) |
| `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` | send as your own gmail through the gmail api (works where smtp is blocked). set `MAIL_FROM` to that gmail. while the google app is in testing the refresh token lasts 7 days |
| `BREVO_API_KEY` | send through Brevo's http api instead of smtp (for hosts that block smtp, e.g. railway's cheaper plans). `MAIL_FROM` must be a sender verified in Brevo |
| `MAIL_FROM` | an address on a domain where you've set up **SPF and DKIM**. Without them, invoices will land in spam. |

Run it behind HTTPS. In production, cookies are marked `Secure` and the app trusts one proxy hop.

## API

All routes below need a session, except `/api/auth/*` and `/api/public/*`. `:cid` is a company id.

| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/signup` · `/api/auth/login` · `/api/auth/logout` | sign-up and login return `{ user, companies }` |
| GET | `/api/auth/me` | 401 when logged out |
| POST | `/api/companies` | create a company (only `name` is required) |
| GET / PUT / DELETE | `/api/companies/:cid` | DELETE removes the company and everything in it |
| GET / POST / PUT / DELETE | `/api/companies/:cid/clients[/:id]` | |
| GET / POST / PUT / DELETE | `/api/companies/:cid/items[/:id]` | plus `POST …/items/ensure` |
| GET / POST | `/api/companies/:cid/invoices` | |
| GET / PUT / DELETE | `/api/companies/:cid/invoices/:id` | PUT and DELETE work on drafts only |
| POST | `/api/companies/:cid/invoices/:id/status` | `{ status }` |
| POST | `/api/companies/:cid/invoices/:id/send` | finalise if draft, then email |
| POST | `/api/companies/:cid/invoices/:id/duplicate` | |
| GET | `/api/public/invoices/:token` | the online invoice; records a view |
| PUT / DELETE | `/api/companies/:cid/logo` | PUT `{ dataUrl, width, height }`; DELETE removes the logo |
| GET | `/api/public/logos/:hash` | logo image (public, cached) |
| GET | `/t/o/:token.gif` | open-tracking image |
| GET | `/api/companies/:cid/team` | members and pending invitations |
| POST | `/api/companies/:cid/team/invites` | `{ email, role }`; returns `{ invite, link, emailed }` |
| POST / DELETE | `/api/companies/:cid/team/invites/:id[/resend]` | new link, or withdraw |
| PUT / DELETE | `/api/companies/:cid/team/members/:userId` | PUT `{ role }`; DELETE removes them (or yourself: leave) |
| GET | `/api/invites/token/:token` | public preview for the invitation page |
| POST | `/api/invites/token/:token/accept` | join the company |
| GET | `/api/invites/mine` | pending invitations for your email |
| POST | `/api/auth/forgot` · `/api/auth/reset` | `{ email }` · `{ token, password }` |
| POST | `/api/companies/:cid/invoices/:id/credit` | start a credit note |
| PUT | `/api/companies/:cid/invoices/:id/reminders` | `{ paused }` |
| POST | `/api/companies/:cid/invoices/:id/recurring` | `{ interval, nextRun, autoSend, endAfter }` |
| GET / PUT / DELETE | `/api/companies/:cid/recurring[/:id]` | plus `POST …/:id/pause`, `…/resume`, `…/template` |
| GET | `/api/companies/:cid/invoices/:id/einvoice` | EN 16931 XML of an issued invoice or credit note |
| GET | `/api/companies/:cid/dashboard` | Overview numbers |
| GET | `/api/companies/:cid/activity` | `?before=&entityId=&limit=` |
| GET | `/api/companies/:cid/export` | `?from=&to=&format=excel-eu|csv&pdfs=0|1&xml=0|1` → zip |
| POST | `/api/invites/:id/accept` · `/api/invites/:id/decline` | |

## Next steps

- **PDF attachment**: render the invoice with Playwright and attach it to the email.
