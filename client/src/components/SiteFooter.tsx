import { Link } from 'react-router-dom';

export function SiteFooter(_: { onLanding?: boolean }) {
  return (
    <footer className="site-foot">
      <Link to="/login" className="btn">Log in</Link>
      <Link to="/signup" className="btn primary">Create account</Link>
    </footer>
  );
}
