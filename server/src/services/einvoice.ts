import {
  calcTotals, companyBanks, dueDate, lineAmounts, parentIdsOf, type ClientSnapshot, type Company, type Invoice, type InvoiceLine,
} from '@smartbills/shared';
import { HttpError } from '../http.ts';

// e-invoice (EN 16931 / UBL 2.1, peppol bis 3.0) - what omniva/telema/fitek accept
export function renderEInvoice(inv: Invoice): string {
  if (inv.status === 'draft' || !inv.number || !inv.from || !inv.to) {
    throw new HttpError(409, 'Send the invoice first. E-invoices are made from issued invoices, with their final number.');
  }
  const credit = inv.kind === 'credit';
  const from = inv.from;
  const to = inv.to;
  const cur = inv.currency;
  // UBL credit notes use positive amounts, the doc type makes it a credit
  const t = calcTotals({ ...inv, kind: 'invoice', creditedCents: 0, paidCents: credit ? 0 : inv.paidCents });
  const a = (cents: number) => (cents / 100).toFixed(2);
  const amt = (tag: string, cents: number) => `<cbc:${tag} currencyID="${cur}">${a(cents)}</cbc:${tag}>`;

  const cat = taxCategory(inv.taxPct, from);
  const parents = parentIdsOf(inv.lines);
  const byId = new Map(inv.lines.map((l) => [l.id, l]));
  const lines = inv.lines.filter((l) => !parents.has(l.id) && l.description.trim() && l.qty > 0);
  if (!lines.length) throw new HttpError(422, 'This invoice has no lines to put in an e-invoice.');

  const Doc = credit ? 'CreditNote' : 'Invoice';
  const Line = credit ? 'CreditNoteLine' : 'InvoiceLine';
  const qtyTag = credit ? 'CreditedQuantity' : 'InvoicedQuantity';
  const ns = credit ? 'urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2' : 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2';
  const due = inv.terms || !credit ? dueDate(inv.issued, inv.terms) : '';
  const paymentRef = inv.reference ?? inv.number;
  const banks = credit ? [] : companyBanks(from).filter((b) => b.iban.trim());

  // EN 16931 wants net prices. with vat-inclusive prices we split per line and PayableRoundingAmount soaks up the leftover cent
  const incl = !!inv.pricesIncludeVat;
  const nets = lines.map((l) => lineAmounts(l, inv.lines, inv.taxPct, incl));
  const lineExt = nets.reduce((sum, n) => sum + n.netCents, 0);
  const allowance = Math.round((lineExt * (inv.discountPct || 0)) / 100);
  const taxExcl = lineExt - allowance;
  const tax = cat.id === 'S' ? Math.round((taxExcl * inv.taxPct) / 100) : 0;
  const taxIncl = taxExcl + tax;
  const rounding = t.totalCents - taxIncl;
  // paid + prepayments
  const prepaid = credit ? 0 : inv.paidCents + (inv.prepaidCents ?? 0);

  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push(`<${Doc} xmlns="${ns}" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">`);
  out.push('<cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0</cbc:CustomizationID>');
  out.push('<cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID>');
  out.push(tag('cbc:ID', inv.number));
  out.push(tag('cbc:IssueDate', inv.issued));
  if (!credit && due) out.push(tag('cbc:DueDate', due));
  out.push(tag(credit ? 'cbc:CreditNoteTypeCode' : 'cbc:InvoiceTypeCode', credit ? '381' : '380'));
  if (inv.notes.trim()) out.push(tag('cbc:Note', inv.notes.trim()));
  out.push(tag('cbc:DocumentCurrencyCode', cur));
  // peppol needs a buyer ref, contact person is what EE buyers route on
  out.push(tag('cbc:BuyerReference', to.contact?.trim() || to.name));
  if (credit && inv.creditFor?.number) {
    out.push(`<cac:BillingReference><cac:InvoiceDocumentReference>${tag('cbc:ID', inv.creditFor.number)}</cac:InvoiceDocumentReference></cac:BillingReference>`);
  }
  out.push(`<cac:AccountingSupplierParty>${seller(from, cat.id)}</cac:AccountingSupplierParty>`);
  out.push(`<cac:AccountingCustomerParty>${buyer(to, cat.id)}</cac:AccountingCustomerParty>`);

  for (const b of banks) {
    out.push('<cac:PaymentMeans>');
    out.push('<cbc:PaymentMeansCode name="SEPA credit transfer">58</cbc:PaymentMeansCode>');
    out.push(tag('cbc:PaymentID', paymentRef));
    out.push('<cac:PayeeFinancialAccount>');
    out.push(tag('cbc:ID', b.iban.replace(/\s/g, '').toUpperCase()));
    out.push(tag('cbc:Name', from.name));
    if (b.swift.trim()) out.push(`<cac:FinancialInstitutionBranch>${tag('cbc:ID', b.swift.trim().toUpperCase())}</cac:FinancialInstitutionBranch>`);
    out.push('</cac:PayeeFinancialAccount>');
    out.push('</cac:PaymentMeans>');
  }
  if (!credit) out.push(`<cac:PaymentTerms>${tag('cbc:Note', inv.terms ? `Payment within ${inv.terms} days. Reference ${paymentRef}.` : `Due on receipt. Reference ${paymentRef}.`)}</cac:PaymentTerms>`);

  if (allowance > 0) {
    out.push('<cac:AllowanceCharge>');
    out.push('<cbc:ChargeIndicator>false</cbc:ChargeIndicator>');
    out.push(tag('cbc:AllowanceChargeReason', 'Discount'));
    out.push(tag('cbc:MultiplierFactorNumeric', String(inv.discountPct)));
    out.push(amt('Amount', allowance));
    out.push(amt('BaseAmount', lineExt));
    out.push(taxCategoryXml('cac:TaxCategory', cat, inv.taxPct));
    out.push('</cac:AllowanceCharge>');
  }

  out.push('<cac:TaxTotal>');
  out.push(amt('TaxAmount', tax));
  out.push('<cac:TaxSubtotal>');
  out.push(amt('TaxableAmount', taxExcl));
  out.push(amt('TaxAmount', tax));
  out.push(taxCategoryXml('cac:TaxCategory', cat, inv.taxPct, true));
  out.push('</cac:TaxSubtotal>');
  out.push('</cac:TaxTotal>');

  out.push('<cac:LegalMonetaryTotal>');
  out.push(amt('LineExtensionAmount', lineExt));
  out.push(amt('TaxExclusiveAmount', taxExcl));
  out.push(amt('TaxInclusiveAmount', taxIncl));
  if (allowance > 0) out.push(amt('AllowanceTotalAmount', allowance));
  if (prepaid > 0) out.push(amt('PrepaidAmount', prepaid));
  if (rounding !== 0) out.push(amt('PayableRoundingAmount', rounding));
  out.push(amt('PayableAmount', taxIncl + rounding - prepaid));
  out.push('</cac:LegalMonetaryTotal>');

  lines.forEach((l, i) => {
    out.push(`<cac:${Line}>`);
    out.push(tag('cbc:ID', String(i + 1)));
    out.push(`<cbc:${qtyTag} unitCode="C62">${num(l.qty)}</cbc:${qtyTag}>`);
    out.push(amt('LineExtensionAmount', nets[i].netCents));
    out.push('<cac:Item>');
    out.push(tag('cbc:Name', lineName(l, byId).slice(0, 200)));
    out.push(taxCategoryXml('cac:ClassifiedTaxCategory', cat, inv.taxPct));
    out.push('</cac:Item>');
    out.push(`<cac:Price><cbc:PriceAmount currencyID="${cur}">${unitPrice(nets[i].unitNet)}</cbc:PriceAmount></cac:Price>`);
    out.push(`</cac:${Line}>`);
  });

  out.push(`</${Doc}>`);
  return out.join('\n');
}

interface TaxCat { id: 'S' | 'E' | 'O'; reason?: string }

// single vat rate per invoice: S if vat, else O (no vat no.) or E (has vat no.)
function taxCategory(pct: number, from: Company): TaxCat {
  if (pct > 0) return { id: 'S' };
  if (!from.vatNo.trim()) return { id: 'O', reason: 'Not subject to VAT' };
  return { id: 'E', reason: 'Exempt from VAT' };
}

function taxCategoryXml(wrapper: string, c: TaxCat, pct: number, withReason = false) {
  return `<${wrapper}>${tag('cbc:ID', c.id)}${c.id === 'O' ? '' : tag('cbc:Percent', num(pct))}${withReason && c.reason ? tag('cbc:TaxExemptionReason', c.reason) : ''}<cac:TaxScheme>${tag('cbc:ID', 'VAT')}</cac:TaxScheme></${wrapper}>`;
}

// EE reg codes = 8 digits, peppol scheme 0191
const REG_CODE = /^\d{8}$/;

function seller(c: Company, cat: TaxCat['id']) {
  const reg = c.regNo.replace(/\s/g, '');
  const parts = [
    endpoint(REG_CODE.test(reg) ? reg : null, c.email),
    `<cac:PartyName>${tag('cbc:Name', c.name)}</cac:PartyName>`,
    postal(c.address),
    // category O must not show a vat number
    c.vatNo.trim() && cat !== 'O' ? `<cac:PartyTaxScheme>${tag('cbc:CompanyID', c.vatNo.replace(/\s/g, '').toUpperCase())}<cac:TaxScheme>${tag('cbc:ID', 'VAT')}</cac:TaxScheme></cac:PartyTaxScheme>` : '',
    `<cac:PartyLegalEntity>${tag('cbc:RegistrationName', c.name)}${reg ? `<cbc:CompanyID${REG_CODE.test(reg) ? ' schemeID="0191"' : ''}>${esc(reg)}</cbc:CompanyID>` : ''}</cac:PartyLegalEntity>`,
    c.email || c.phone ? `<cac:Contact>${c.phone ? tag('cbc:Telephone', c.phone) : ''}${c.email ? tag('cbc:ElectronicMail', c.email) : ''}</cac:Contact>` : '',
  ];
  return `<cac:Party>${parts.join('')}</cac:Party>`;
}

// vat field can hold either number, guess by shape
function buyer(c: ClientSnapshot, cat: TaxCat['id']) {
  const id = c.vat.replace(/\s/g, '').toUpperCase();
  const vat = cat !== 'O' && /^[A-Z]{2}[0-9A-Z]{2,13}$/.test(id) ? id : '';
  const reg = REG_CODE.test(id) ? id : '';
  const parts = [
    endpoint(reg || null, c.email),
    `<cac:PartyName>${tag('cbc:Name', c.name)}</cac:PartyName>`,
    postal(c.address),
    vat ? `<cac:PartyTaxScheme>${tag('cbc:CompanyID', vat)}<cac:TaxScheme>${tag('cbc:ID', 'VAT')}</cac:TaxScheme></cac:PartyTaxScheme>` : '',
    `<cac:PartyLegalEntity>${tag('cbc:RegistrationName', c.name)}${reg ? `<cbc:CompanyID schemeID="0191">${reg}</cbc:CompanyID>` : ''}</cac:PartyLegalEntity>`,
    c.contact || c.email ? `<cac:Contact>${c.contact ? tag('cbc:Name', c.contact) : ''}${c.email ? tag('cbc:ElectronicMail', c.email) : ''}</cac:Contact>` : '',
  ];
  return `<cac:Party>${parts.join('')}</cac:Party>`;
}

// endpoint: reg code if we have it, else email
function endpoint(regCode: string | null, email: string) {
  if (regCode) return `<cbc:EndpointID schemeID="0191">${regCode}</cbc:EndpointID>`;
  if (email.trim()) return `<cbc:EndpointID schemeID="EM">${esc(email.trim())}</cbc:EndpointID>`;
  return '';
}

// addresses are free text - first line = street, then look for 'postcode city' + country
export function splitAddress(address: string) {
  const lines = address.split(/\n|,/).map((s) => s.trim()).filter(Boolean);
  let street = lines[0] ?? '';
  let postcode = '';
  let city = '';
  let country = 'EE';
  for (const l of lines.slice(1)) {
    const m = /^(?:EE-?)?(\d{5})\s+(.+)$/i.exec(l);
    if (m) {
      postcode = m[1];
      city = m[2];
    } else if (/^(estonia|eesti)$/i.test(l)) {
      country = 'EE';
    } else if (/^(finland|soome)$/i.test(l)) country = 'FI';
    else if (/^(latvia|läti)$/i.test(l)) country = 'LV';
    else if (/^(lithuania|leedu)$/i.test(l)) country = 'LT';
    else if (!city) city = l;
  }
  const first = /^(\d{5})\s+(.+)$/.exec(street);
  if (first && lines.length === 1) {
    postcode = first[1];
    city = first[2];
    street = '';
  }
  return { street, postcode, city, country };
}

function postal(address: string) {
  const a = splitAddress(address);
  return `<cac:PostalAddress>${a.street ? tag('cbc:StreetName', a.street) : ''}${a.city ? tag('cbc:CityName', a.city) : ''}${a.postcode ? tag('cbc:PostalZone', a.postcode) : ''}<cac:Country>${tag('cbc:IdentificationCode', a.country)}</cac:Country></cac:PostalAddress>`;
}

function lineName(l: InvoiceLine, byId: Map<string, InvoiceLine>) {
  const parent = l.parentId ? byId.get(l.parentId) : undefined;
  return parent?.description.trim() ? `${parent.description.trim()}: ${l.description.trim()}` : l.description.trim();
}

// up to 6 decimals when it came from a vat-inclusive price
const unitPrice = (cents: number) => {
  const v = Number((cents / 100).toFixed(6));
  return Number.isInteger(v * 100) ? v.toFixed(2) : String(v);
};

const num = (n: number) => String(Math.round(n * 10000) / 10000);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
const tag = (name: string, value: string) => `<${name}>${esc(value)}</${name}>`;
