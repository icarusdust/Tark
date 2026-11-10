import { Link } from 'react-router-dom';
import { SITE } from '../lib/site';

export function SiteFooter({ onLanding = false }: { onLanding?: boolean }) {
  // on the landing page these scroll, elsewhere they link back
  const to = (hash: string) => (onLanding ? hash : `/${hash}`);
  const ids = [SITE.regCode && `Registry code ${SITE.regCode}`, SITE.vatNo && `VAT ${SITE.vatNo}`].filter(Boolean);

  return (
    <footer className="site-foot">
      <div className="sf-top">
        <div className="sf-brand">
          <Link to="/" className="brand"><div className="mark" aria-hidden="true">S</div><h1>{SITE.product}</h1></Link>
          <p>Invoices, reminders and payment references for small businesses in Estonia.</p>
        </div>
        <nav className="sf-col" aria-label="Product">
          <h2>Product</h2>
          <a href={to('#how')}>How it works</a>
          <a href={to('#overview')}>Overview</a>
          <a href={to('#more')}>Features</a>
          <Link to="/signup">Create account</Link>
          <Link to="/login">Log in</Link>
        </nav>
        <nav className="sf-col" aria-label="Legal">
          <h2>Legal</h2>
          <Link to="/privacy">Privacy policy</Link>
          <Link to="/terms">Terms of service</Link>
          <Link to="/privacy#cookies">Cookies</Link>
        </nav>
        <div className="sf-col">
          <h2>Contact</h2>
          {SITE.email && <a href={`mailto:${SITE.email}`}>{SITE.email}</a>}
          <address>
            {SITE.legalName}
            {SITE.address && <><br />{SITE.address}</>}
          </address>
        </div>
      </div>
      <div className="sf-bottom">
        <span>© {new Date().getFullYear()} {SITE.legalName}</span>
        {ids.length > 0 && <span>{ids.join(', ')}</span>}
      </div>
    </footer>
  );
}
