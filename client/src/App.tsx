import { Navigate, Route, Routes } from 'react-router-dom';
import { AppHome, RequireAuth } from './lib/auth';
import { AppShell } from './components/AppShell';
import { Landing } from './pages/Landing';
import { AuthPage } from './pages/AuthPage';
import { Onboarding } from './pages/Onboarding';
import { PublicInvoicePage } from './pages/PublicInvoicePage';
import { PrintInvoicePage } from './pages/PrintInvoicePage';
import { InvitePage } from './pages/InvitePage';
import { ForgotPage, ResetPage } from './pages/ResetPages';
import { PrivacyPage, TermsPage } from './pages/LegalPages';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/signup" element={<AuthPage mode="signup" />} />
      <Route path="/i/:token" element={<PublicInvoicePage />} />
      <Route path="/invite/:token" element={<InvitePage />} />
      <Route path="/forgot" element={<ForgotPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/terms" element={<TermsPage />} />
      <Route path="/reset/:token" element={<ResetPage />} />
      <Route path="/print/:companyId/:id" element={<RequireAuth><PrintInvoicePage /></RequireAuth>} />
      <Route path="/onboarding" element={<RequireAuth><Onboarding /></RequireAuth>} />
      <Route path="/app" element={<RequireAuth><AppHome /></RequireAuth>} />
      <Route path="/app/:companyId/*" element={<RequireAuth><AppShell /></RequireAuth>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
