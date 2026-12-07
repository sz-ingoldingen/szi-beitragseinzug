import QRCode from 'qrcode';
import {
  ClubInvoiceSettings,
  DEFAULT_CLUB_INVOICE_SETTINGS,
  InvoiceDocumentData,
  InvoiceItem,
  clubInvoiceSettingsSchema,
} from '../types/invoice';
import { PayerGroup } from './sepaCalculator';

const INVOICE_SETTINGS_STORAGE_KEY = 'szi_club_invoice_settings_v1';

/**
 * Stellt sicher, dass geladene Einstellungen nur gültige Feldtypen enthalten (Fallback pro Feld auf Standard).
 */
export function sanitizeClubInvoiceSettings(raw: unknown): ClubInvoiceSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_CLUB_INVOICE_SETTINGS };
  }
  const source = raw as Record<string, unknown>;
  const result: Record<string, unknown> = { ...DEFAULT_CLUB_INVOICE_SETTINGS };
  const shape = clubInvoiceSettingsSchema.shape;

  for (const key of Object.keys(shape) as Array<keyof ClubInvoiceSettings>) {
    if (key in source && source[key] !== undefined) {
      const parsedField = shape[key].safeParse(source[key]);
      if (parsedField.success) {
        result[key] = parsedField.data;
      }
    }
  }
  return result as unknown as ClubInvoiceSettings;
}

/**
 * Lädt die gespeicherten Rechnungs- und Vereinsstammdaten aus dem LocalStorage
 * oder gibt die Standardwerte zurück.
 */
export function loadClubInvoiceSettings(): ClubInvoiceSettings {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_CLUB_INVOICE_SETTINGS };
  }
  try {
    const raw = window.localStorage.getItem(INVOICE_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CLUB_INVOICE_SETTINGS };
    const parsed = JSON.parse(raw);
    const sanitized = sanitizeClubInvoiceSettings(parsed);
    // Falls noch die alte ungültige Test-IBAN DE44 oder der alte Root-Logo-Pfad gespeichert war, automatisch migrieren
    let migrated = false;
    if (sanitized.iban && sanitized.iban.replace(/\s+/g, '') === 'DE44654500700000000000') {
      sanitized.iban = DEFAULT_CLUB_INVOICE_SETTINGS.iban;
      migrated = true;
    }
    if (sanitized.logoUrl === '/szi_wappen.svg') {
      sanitized.logoUrl = DEFAULT_CLUB_INVOICE_SETTINGS.logoUrl;
      migrated = true;
    }
    if (migrated) {
      try {
        window.localStorage.setItem(INVOICE_SETTINGS_STORAGE_KEY, JSON.stringify(sanitized));
      } catch {
        // Ignorieren falls localStorage schreibgeschützt ist
      }
    }
    return sanitized;
  } catch (err) {
    console.error('[invoiceStorage] Fehler beim Laden der Rechnungseinstellungen:', err);
    return { ...DEFAULT_CLUB_INVOICE_SETTINGS };
  }
}

/**
 * Speichert die Vereins- und Rechnungseinstellungen im LocalStorage.
 */
export function saveClubInvoiceSettings(settings: ClubInvoiceSettings): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(INVOICE_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch (err) {
    console.error('[invoiceStorage] Fehler beim Speichern der Rechnungseinstellungen:', err);
  }
}

/**
 * Formatiert ein Datum im Format DD.MM.YYYY.
 */
export function formatDateGerman(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}.${month}.${year}`;
}

/**
 * Erzeugt den EPC-GiroCode-Payload nach Standard EPC069-12 für SEPA-Überweisungen per Banking-App.
 */
export function generateEpcQrPayload(
  recipientName: string,
  iban: string,
  bic: string,
  amount: number,
  remittanceText: string
): string {
  const cleanIban = (iban || '').replace(/\s+/g, '').toUpperCase();
  const cleanBic = (bic || '').replace(/\s+/g, '').toUpperCase();
  const cleanName = (recipientName || '').trim().slice(0, 70);
  const formattedAmount = `EUR${amount.toFixed(2)}`;
  const cleanRemittance = (remittanceText || '').trim().slice(0, 140);

  const lines = [
    'BCD',
    '002',
    '1',
    'SCT',
    cleanBic,
    cleanName,
    cleanIban,
    formattedAmount,
    '', // Purpose code (optional)
    '', // Structured Reference (optional)
    cleanRemittance, // Unstructured Remittance Text (optional)
  ];

  // Gemäß EPC069-12: Nicht genutzte optionale Zeilen am Ende der Sequenz
  // dürfen weggelassen werden. Das letzte Element darf KEINEN nachfolgenden Zeilenumbruch haben!
  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }

  return lines.join('\n');
}

/**
 * Erzeugt asynchron eine Data-URL (PNG) des GiroCode-QR-Codes.
 * Verwendet Standard-Vorgaben (Fehlerkorrektur M, 4 Module Ruhezone, reines Schwarz-Weiß).
 */
export async function generateQrDataUrl(qrContent: string): Promise<string> {
  if (!qrContent) return '';
  try {
    return await QRCode.toDataURL(qrContent, {
      errorCorrectionLevel: 'M',
      margin: 4, // 4 Module Quiet Zone gemäß EPC/ISO 18004 Vorgabe
      width: 256, // Hohe Auflösung für gestochen scharfen Scan am Bildschirm und im Druck
      color: {
        dark: '#000000', // Reines Schwarz für maximalen Kontrast bei Banking-App Kameras
        light: '#FFFFFF', // Weißer Hintergrund
      },
    });
  } catch (err) {
    console.error('[invoiceStorage] Fehler beim Erzeugen des QR-Codes:', err);
    return '';
  }
}

/**
 * Konvertiert eine PayerGroup in ein vollständiges Rechnungsdokument-Datenobjekt.
 */
export function createInvoiceDataFromPayer(
  payer: PayerGroup,
  clubSettings: ClubInvoiceSettings,
  invoiceDate: Date = new Date(),
  year: number = new Date().getFullYear()
): InvoiceDocumentData {
  const dueDate = new Date(invoiceDate);
  dueDate.setDate(dueDate.getDate() + (clubSettings.defaultPaymentTermDays || 14));

  const invoiceNumber = `RE-${year}-${payer.payerId}`;
  const remittanceInfo = invoiceNumber;

  const items: InvoiceItem[] = payer.members.map(m => ({
    memberId: m.id,
    memberName: m.fullName,
    status: m.status,
    description: m.reason || 'Mitgliedsbeitrag',
    amount: m.fee,
  }));

  const invoiceFee =
    payer.invoiceFee !== undefined
      ? payer.invoiceFee
      : payer.isInvoice && payer.totalAmount > 0
      ? (clubSettings.invoiceFee ?? 5.0)
      : 0;

  if (invoiceFee > 0) {
    items.push({
      memberId: `fee-${payer.payerId}`,
      memberName: payer.payerName,
      status: 'fee',
      description: 'Rechnungsgebühr (§ 1 Abs. 4 Beitragsordnung)',
      amount: invoiceFee,
    });
  }

  const totalAmount =
    payer.invoiceFee !== undefined
      ? payer.totalAmount
      : payer.totalAmount + invoiceFee;

  const epcQrData = generateEpcQrPayload(
    clubSettings.clubName,
    clubSettings.iban,
    clubSettings.bic,
    totalAmount,
    remittanceInfo
  );

  return {
    invoiceNumber,
    invoiceDate: formatDateGerman(invoiceDate),
    dueDate: formatDateGerman(dueDate),
    payerId: payer.payerId,
    payerName: payer.payerName,
    street: payer.street || '',
    zipCity: payer.zipCity || '',
    email: payer.email || '',
    phone: payer.phone || '',
    isFamily: payer.isFamily,
    memberCount: payer.memberCount,
    items,
    totalAmount,
    remittanceInfo,
    epcQrData,
  };
}
