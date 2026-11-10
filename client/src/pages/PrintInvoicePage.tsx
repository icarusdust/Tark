import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { InvoicePaper } from '../components/invoice/InvoicePaper';
import { useClients, useCompany, useInvoice } from '../lib/queries';

// what the pdf renderer loads. sets data-print-ready once data, fonts and logo are in
export function PrintInvoicePage() {
  const { id } = useParams<{ id: string }>();
  const inv = useInvoice(id).data;
  const company = useCompany().data;
  const clients = useClients().data;
  const [fonts, setFonts] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-print', '');
    void document.fonts.ready.then(() => setFonts(true));
    return () => document.documentElement.removeAttribute('data-print');
  }, []);

  if (!inv || !company || !clients) return null;
  const locked = inv.status !== 'draft';
  const from = locked && inv.from ? inv.from : company;
  const to = locked && inv.to ? inv.to : clients.find((c) => c.id === inv.clientId) ?? null;

  return (
    <MotionConfig reducedMotion="always">
      <div className="print-page" data-print-ready={fonts ? 'true' : 'false'}>
        <InvoicePaper inv={inv} from={from} to={to} forClient />
      </div>
    </MotionConfig>
  );
}
