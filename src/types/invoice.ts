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
}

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
  logoUrl: '/szi_wappen.svg',
};
