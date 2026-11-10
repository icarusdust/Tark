import { useEffect, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { formatDate } from '@smartbills/shared';
import { SITE } from '../lib/site';
import { SiteFooter } from '../components/SiteFooter';

function LegalShell({ title, intro, sections }: { title: string; intro: ReactNode; sections: { id: string; title: string; body: ReactNode }[] }) {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [hash, title]);

  return (
    <div className="lp legal">
      <header className="lp-nav">
        <Link to="/" className="brand"><div className="mark" aria-hidden="true">S</div><h1>{SITE.product}</h1></Link>
        <div className="right"><Link to="/login" className="btn ghost">Log in</Link></div>
      </header>
      <article className="legal-doc">
        <h2>{title}</h2>
        <p className="legal-date">Last updated {formatDate(SITE.legalUpdated)}</p>
        <div className="legal-intro">{intro}</div>
        <nav className="legal-toc" aria-label="On this page">
          <ol>{sections.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.title}</a></li>)}</ol>
        </nav>
        {sections.map((s) => (
          <section key={s.id} id={s.id}>
            <h3>{s.title}</h3>
            {s.body}
          </section>
        ))}
      </article>
      <SiteFooter />
    </div>
  );
}

const Mail = () => <a href={`mailto:${SITE.email}`}>{SITE.email}</a>;
const company = () => [SITE.legalName, SITE.regCode && `registry code ${SITE.regCode}`, SITE.address].filter(Boolean).join(', ');

export function PrivacyPage() {
  return (
    <LegalShell
      title="Privacy policy"
      intro={
        <p>
          This explains what personal data {SITE.product} handles, why, and what you can ask us to do with it.
          {' '}{SITE.product} is run by {company()}.
        </p>
      }
      sections={[
        {
          id: 'roles', title: 'Who is responsible',
          body: (
            <>
              <p><b>Your account.</b> For your own account (your name, email and login), {SITE.legalName} is the controller.</p>
              <p>
                <b>What you put in.</b> The companies, clients, items and invoices you enter belong to your business. For that data your business is the
                controller and we are its processor: we store and send it only to run {SITE.product} for you.
              </p>
            </>
          ),
        },
        {
          id: 'data', title: 'What we collect',
          body: (
            <ul>
              <li><b>Account:</b> your name, email address and password. We store passwords only in scrambled (hashed) form, never as plain text.</li>
              <li><b>Company and invoice data:</b> what you enter, such as company details, bank accounts, logos, clients, items and invoices.</li>
              <li><b>Team:</b> the email addresses of people you invite, and their roles.</li>
              <li><b>Emails sent from {SITE.product}:</b> recipient addresses, the message, and when it was sent.</li>
              <li><b>Opens and views:</b> when an invoice email is opened or the online invoice is viewed, the time and a rough description of the device or mail app (for example “iPhone” or “via Gmail”). See <a href="#tracking">Email tracking</a>.</li>
              <li><b>Activity history:</b> who in your company did what, and when.</li>
              <li><b>Security:</b> IP addresses, kept briefly to limit login attempts.</li>
            </ul>
          ),
        },
        {
          id: 'why', title: 'Why we use it',
          body: (
            <ul>
              <li><b>To provide the service</b> you signed up for: storing your invoices, sending them, reminders and exports (performance of a contract).</li>
              <li><b>To keep accounts secure</b>, for example by limiting login attempts (legitimate interest).</li>
              <li><b>To tell you about your account</b>, such as password reset emails and invitations (performance of a contract).</li>
            </ul>
          ),
        },
        {
          id: 'tracking', title: 'Email tracking',
          body: (
            <>
              <p>
                Invoice emails contain a small image and a personal link. When the recipient’s mail app loads the image, or they open the link,
                the sender sees that the email was opened or the invoice was viewed. This helps businesses know an invoice arrived and avoid
                unnecessary reminders.
              </p>
              <p>
                If you received an invoice through {SITE.product} and have questions about this, contact the business that sent it. You can also
                block images in your mail app; the invoice still works.
              </p>
            </>
          ),
        },
        {
          id: 'cookies', title: 'Cookies',
          body: (
            <>
              <p>{SITE.product} uses one cookie, and only after you log in:</p>
              <ul>
                <li><b>sb_session</b> keeps you logged in for up to 30 days. It’s needed for the service to work, so it doesn’t require consent.</li>
              </ul>
              <p>Your browser also remembers which company you opened last. We don’t use analytics, advertising or tracking cookies.</p>
            </>
          ),
        },
        {
          id: 'sharing', title: 'Who we share it with',
          body: (
            <>
              <p>We don’t sell personal data. We use these service providers, under data processing agreements:</p>
              <ul>
                <li>Hosting and database: {SITE.hosting}.</li>
                <li>Sending emails: {SITE.emailProvider}.</li>
              </ul>
              <p>Invoices you send go to the recipients you choose.</p>
            </>
          ),
        },
        {
          id: 'retention', title: 'How long we keep it',
          body: (
            <>
              <p>
                We keep your data while your account is open. Businesses in Estonia must usually keep accounting records, including issued invoices,
                for 7 years. That is why sent invoices can’t be deleted in {SITE.product}.
              </p>
              <p>When you close your account, we delete your data within 30 days, unless you ask us to export it first or the law requires us to keep it.</p>
            </>
          ),
        },
        {
          id: 'rights', title: 'Your rights',
          body: (
            <>
              <p>
                You can ask to see, correct, export or delete your personal data, or object to how we use it. Write to <Mail />. We answer within one month.
              </p>
              <p>
                If you think we handle your data wrongly, you can complain to the Estonian Data Protection Inspectorate (Andmekaitse Inspektsioon),
                {' '}<a href="https://www.aki.ee" target="_blank" rel="noreferrer">aki.ee</a>.
              </p>
            </>
          ),
        },
        {
          id: 'contact', title: 'Contact',
          body: <p>{company()}. Email: <Mail />.</p>,
        },
      ]}
    />
  );
}

export function TermsPage() {
  return (
    <LegalShell
      title="Terms of service"
      intro={<p>These terms apply when you use {SITE.product}, run by {company()}. By creating an account you agree to them.</p>}
      sections={[
        {
          id: 'service', title: 'The service',
          body: <p>{SITE.product} lets businesses create, send and keep track of invoices and credit notes, invite their team, and export their records.</p>,
        },
        {
          id: 'account', title: 'Your account',
          body: (
            <ul>
              <li>Give a correct email address and keep your password to yourself.</li>
              <li>You are responsible for what happens in your account and in the companies you own, including what people you invite do.</li>
              <li>Tell us straight away at <Mail /> if you think someone else has access to your account.</li>
            </ul>
          ),
        },
        {
          id: 'content', title: 'Your data',
          body: (
            <>
              <p>
                Everything you enter stays yours. You give us permission to store and process it only to run {SITE.product} for you.
                You can export your invoices at any time.
              </p>
              <p>
                You are responsible for your invoices being correct and meeting your legal and tax obligations, and for having the right to send
                emails to the people you invoice.
              </p>
            </>
          ),
        },
        {
          id: 'use', title: 'Acceptable use',
          body: <p>Don’t use {SITE.product} to send spam, fake invoices or anything unlawful, and don’t try to get into other people’s accounts or disrupt the service. We may suspend accounts that do.</p>,
        },
        {
          id: 'availability', title: 'Availability and changes',
          body: <p>We work to keep {SITE.product} running and your data safe, but we can’t promise it will never be interrupted. We may change or improve features. If we make important changes to these terms, we’ll tell you by email first.</p>,
        },
        {
          id: 'liability', title: 'Liability',
          body: <p>To the extent the law allows, we are not liable for indirect losses, such as lost profit, from using or not being able to use {SITE.product}. Nothing in these terms limits liability that can’t be limited by law.</p>,
        },
        {
          id: 'ending', title: 'Closing your account',
          body: <p>You can stop using {SITE.product} at any time; write to <Mail /> to close your account. Export your invoices first: you need to keep them for your accounting.</p>,
        },
        {
          id: 'law', title: 'Law',
          body: <p>These terms are governed by Estonian law. Disputes go to the Harju County Court, unless the law gives you the right to go to another court.</p>,
        },
      ]}
    />
  );
}
