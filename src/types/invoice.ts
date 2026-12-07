import { z } from 'zod';

export type TaxExemptionType = 'freistellung' | 'feststellung_60a';

const ALLOWED_HTTPS_LOGO_HOST_RE = /^sz-ingoldingen\.github\.io$/i;

/**
 * Validiert, dass eine Logo-URL keine externen Tracking-Hosts oder unsichere Protokolle (z. B. javascript:) nutzt.
 * Erlaubt sind leere Strings, relative App-Pfade, sichere Raster-Data-URLs oder die GitHub-Pages-Origin (kompatibel zu img-src 'self' data:).
 */
export function isSafeLogoUrl(url: string): boolean {
  const clean = (url || '').trim();
  if (!clean) return true;
  if (/[\r\n\t\s"'<>]/.test(clean)) return false;
  if (/^(\/(?!\/)|\.\/)/.test(clean)) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(clean)) {
    return true;
  }
  try {
    const parsed = new URL(clean);
    return parsed.protocol === 'https:' && ALLOWED_HTTPS_LOGO_HOST_RE.test(parsed.hostname);
  } catch {
    return false;
  }
}

export function isValidOptionalEmail(value: string): boolean {
  const clean = (value || '').trim();
  if (!clean) return true;
  return /^[^\s@<>"',;\r\n]+@[^\s@<>"',;\r\n]+\.[^\s@<>"',;\r\n]+$/.test(clean);
}

export interface ClubInvoiceSettings {
  clubName: string;
  department: string;
  addressLine1: string;
  addressLine2: string;
  email: string;
  website: string;
  phone: string;
  bankName: string;
  iban: string;
  bic: string;
  creditorId: string;
  taxNumber: string;
  registrationCourt: string;
  registrationNumber: string;
  presidentName: string;
  treasurerName: string;
  defaultPaymentTermDays: number;
  invoiceFee: number;
  subjectTemplate: string;
  introText: string;
  outroText: string;
  logoUrl: string;
  // Erweiterte Angaben für amtliche Zuwendungsbestätigungen & Verzichtserklärungen
  taxOfficeName: string;
  taxOfficeNumber: string;
  taxExemptionType: TaxExemptionType;
  taxExemptionDate: string;
  taxAssessmentPeriod: string;
  charitablePurpose: string;
  nonDeductibleMembershipFees: boolean;
  receiptPlace: string;
  waiverRecipientEmail: string;
}

export const clubInvoiceSettingsSchema = z.object({
  clubName: z.string(),
  department: z.string(),
  addressLine1: z.string(),
  addressLine2: z.string(),
  email: z.string().refine(isValidOptionalEmail, 'Ungültige E-Mail-Adresse'),
  website: z.string(),
  phone: z.string(),
  bankName: z.string(),
  iban: z.string(),
  bic: z.string(),
  creditorId: z.string(),
  taxNumber: z.string(),
  registrationCourt: z.string(),
  registrationNumber: z.string(),
  presidentName: z.string(),
  treasurerName: z.string(),
  defaultPaymentTermDays: z.number().int().min(1).max(365),
  invoiceFee: z.number().min(0),
  subjectTemplate: z.string(),
  introText: z.string(),
  outroText: z.string(),
  logoUrl: z.string().refine(isSafeLogoUrl, 'Unsichere oder externe Logo-URL nicht erlaubt'),
  taxOfficeName: z.string(),
  taxOfficeNumber: z.string(),
  taxExemptionType: z.enum(['freistellung', 'feststellung_60a']),
  taxExemptionDate: z.string(),
  taxAssessmentPeriod: z.string(),
  charitablePurpose: z.string(),
  nonDeductibleMembershipFees: z.boolean(),
  receiptPlace: z.string(),
  waiverRecipientEmail: z.string().refine(isValidOptionalEmail, 'Ungültige Rückmelde-E-Mail-Adresse'),
});

export interface InvoiceItem {
  memberId: string;
  memberName: string;
  status: string;
  description: string;
  amount: number;
}

export interface InvoiceDocumentData {
  invoiceNumber: string;
  invoiceDate: string; // ISO oder DD.MM.YYYY
  dueDate: string;     // ISO oder DD.MM.YYYY
  payerId: string;
  payerName: string;
  street: string;
  zipCity: string;
  email?: string;
  phone?: string;
  isFamily: boolean;
  memberCount: number;
  items: InvoiceItem[];
  totalAmount: number;
  remittanceInfo: string;
  epcQrData?: string;
}

export const DEFAULT_CLUB_INVOICE_SETTINGS: ClubInvoiceSettings = {
  clubName: 'Schalmeienzug Ingoldingen e.V.',
  department: 'Kassier & Beitragsverwaltung',
  addressLine1: 'Winterstetter Str. 2',
  addressLine2: '88456 Ingoldingen',
  email: 'info@schalmeienzug-ingoldingen.de',
  website: 'www.schalmeienzug-ingoldingen.de',
  phone: '',
  bankName: 'Kreissparkasse Biberach',
  iban: 'DE98654500700000000000', // Kreissparkasse Biberach (valide IBAN mit Prüfziffer 98)
  bic: 'SOLADES1BCR',
  creditorId: 'DE98ZZZ09999999999',
  taxNumber: 'Steuernummer: 54001/12345 (Gemeinnützig gem. Freistellungsbescheid FA Biberach)',
  registrationCourt: 'Amtsgericht Ulm',
  registrationNumber: 'VR 640321',
  presidentName: 'Markus Weber (1. Vorstand)',
  treasurerName: 'Kassier',
  defaultPaymentTermDays: 14,
  invoiceFee: 5.0,
  subjectTemplate: 'Mitgliedsbeitrag {year}',
  introText: 'Sehr geehrte Damen und Herren,\n\nhiermit stellen wir Ihnen den satzungsgemäßen Mitgliedsbeitrag für das Beitragsjahr {year} in Rechnung:',
  outroText: 'Bitte überweisen Sie den fälligen Gesamtbetrag bis zum {dueDate} auf das unten angegebene Vereinskonto unter Angabe des Verwendungszwecks.',
  logoUrl: './szi_wappen.svg',
  taxOfficeName: 'Finanzamt Biberach',
  taxOfficeNumber: '54001/12345',
  taxExemptionType: 'freistellung',
  taxExemptionDate: '15.05.2024',
  taxAssessmentPeriod: '2021 bis 2023',
  charitablePurpose: 'Förderung von Kunst und Kultur sowie des traditionellen Brauchtums',
  nonDeductibleMembershipFees: true,
  receiptPlace: 'Ingoldingen',
  waiverRecipientEmail: 'kassier@schalmeienzug-ingoldingen.de',
};
