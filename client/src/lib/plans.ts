// landing page plans - edit here. eur/month excl vat.
// billing isn't wired up yet: EARLY_ACCESS shows the 'free for now' note, flip it when payments work
export const EARLY_ACCESS = true;

// yearly = pay this many months for 12
export const YEARLY_MONTHS_CHARGED = 10;

export interface Plan {
  id: 'free' | 'pro' | 'team';
  name: string;
  tagline: string;
  // 0 = free
  monthly: number;
  featured?: boolean;
  features: string[];
  cta: string;
}

export const PLANS: Plan[] = [
  {
    id: 'free',
    name: 'Free',
    tagline: 'For trying it out and the odd invoice',
    monthly: 0,
    features: [
      '5 invoices a month',
      '1 company, just you',
      'Payment reminders',
      'Viitenumber and Estonian invoices',
      'PDF download and email sending',
      'Your logo on every invoice',
    ],
    cta: 'Start for free',
  },
  {
    id: 'pro',
    name: 'Pro',
    tagline: 'For freelancers and small companies',
    monthly: 9,
    featured: true,
    features: [
      'Unlimited invoices',
      'Up to 2 companies',
      'Quotes clients accept online',
      'Prepayment invoices',
      'Repeating invoices',
      'Credit notes',
      'Stock that follows your invoices',
      'Accountant export and e-invoices',
      'Seasonal templates',
      'Your accountant as a viewer',
    ],
    cta: 'Choose Pro',
  },
  {
    id: 'team',
    name: 'Team',
    tagline: 'For companies with staff or an accountant',
    monthly: 24,
    features: [
      'Everything in Pro',
      'Unlimited companies',
      'Invite your team: Admin, Accountant, Viewer',
      'Full activity history',
      'Priority support',
    ],
    cta: 'Choose Team',
  },
];

export function perMonth(plan: Plan, yearly: boolean) {
  return yearly ? Math.round((plan.monthly * YEARLY_MONTHS_CHARGED * 100) / 12) / 100 : plan.monthly;
}
