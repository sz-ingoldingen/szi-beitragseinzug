import { PDFDocument, PDFPage, PDFFont, StandardFonts, rgb } from 'pdf-lib';
import {
  DONATION_TYPE_LABELS,
  DONATION_TYPE_SHORT_LABELS,
  DonationEntry,
  WaiverLinkPayload,
} from '../types/donations';
import { ClubInvoiceSettings } from '../types/invoice';
import { formatDateGerman } from './invoiceStorage';
import {
  formatActivityAndPeriod,
  formatClaimBasis,
  formatClubLegalName,
  formatWaiverDeclarationText,
  getReceiptValidationErrors,
  numberToGermanCurrencyWords,
} from './donationParser';
import { formatDateToGerman, normalizeBankIdentifier } from './sepaCalculator';

const WINANSI_TRANSLITERATION_MAP: Record<string, string> = {
  ł: 'l',
  Ł: 'L',
  ś: 's',
  Ś: 'S',
  ć: 'c',
  Ć: 'C',
  ń: 'n',
  Ń: 'N',
  ź: 'z',
  Ź: 'Z',
  ż: 'z',
  Ż: 'Z',
  ą: 'a',
  Ą: 'A',
  ę: 'e',
  Ę: 'E',
  ğ: 'g',
  Ğ: 'G',
  ş: 's',
  Ş: 'S',
  ı: 'i',
  İ: 'I',
  č: 'c',
  Č: 'C',
  ř: 'r',
  Ř: 'R',
  ě: 'e',
  Ě: 'E',
  ů: 'u',
  Ů: 'U',
  š: 's',
  Š: 'S',
  ž: 'z',
  Ž: 'Z',
  đ: 'd',
  Đ: 'D',
  ő: 'o',
  Ő: 'O',
  ű: 'u',
  Ű: 'U',
  ă: 'a',
  Ă: 'A',
  ț: 't',
  Ț: 'T',
  ș: 's',
  Ș: 'S',
  Œ: 'OE',
  œ: 'oe',
  Ÿ: 'Y',
};

function transliterateNonWinAnsiChar(ch: string): string {
  if (/^[\x20-\x7E\xA0-\xFF\u20AC]$/.test(ch)) {
    return ch;
  }
  if (ch in WINANSI_TRANSLITERATION_MAP) {
    return WINANSI_TRANSLITERATION_MAP[ch];
  }
  const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return /^[\x20-\x7E]+$/.test(base) ? base : '';
}

/**
 * Transliteriert oder entfernt Zeichen außerhalb von WinAnsi (StandardFonts.Helvetica),
 * damit Namen mit Sonderzeichen (z. B. ł, ś, ğ, ş, č) lesbar bleiben und pdf-lib niemals abstürzt.
 */
export function sanitizeForWinAnsi(input: string): string {
  const normalized = (input || '')
    .normalize('NFC')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/\s{2,}/g, ' ');

  return Array.from(normalized).map(transliterateNonWinAnsiChar).join('');
}

function drawCheckboxCross(
  page: PDFPage,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  padding = 0.5
): void {
  const x1 = xMin - padding;
  const x2 = xMax + padding;
  const y1 = yMin - padding;
  const y2 = yMax + padding;
  const color = rgb(0, 0, 0);
  page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 1.1, color });
  page.drawLine({ start: { x: x1, y: y2 }, end: { x: x2, y: y1 }, thickness: 1.1, color });
}

function drawCheckbox(
  page: PDFPage,
  x: number,
  y: number,
  size: number,
  checked: boolean
): void {
  page.drawRectangle({
    x,
    y,
    width: size,
    height: size,
    borderWidth: 1,
    borderColor: rgb(0, 0, 0),
    color: rgb(1, 1, 1),
  });
  if (checked) {
    drawCheckboxCross(page, x + 1.5, x + size - 1.5, y + 1.5, y + size - 1.5, 0);
  }
}

function truncateToWidth(text: string, font: PDFFont, size: number, maxWidth: number): string {
  let clean = sanitizeForWinAnsi(text).trim();
  if (!clean) return '';
  if (font.widthOfTextAtSize(clean, size) <= maxWidth) return clean;
  while (clean.length > 1 && font.widthOfTextAtSize(`${clean}...`, size) > maxWidth) {
    clean = clean.slice(0, -1);
  }
  return `${clean.trim()}...`;
}

function splitLongWord(word: string, font: PDFFont, size: number, maxWidth: number): string[] {
  if (font.widthOfTextAtSize(word, size) <= maxWidth) return [word];
  const parts: string[] = [];
  let rest = word;
  while (rest.length > 1 && font.widthOfTextAtSize(rest, size) > maxWidth) {
    let cut = rest.length - 1;
    while (cut > 1 && font.widthOfTextAtSize(`${rest.slice(0, cut)}-`, size) > maxWidth) {
      cut--;
    }
    parts.push(`${rest.slice(0, cut)}-`);
    rest = rest.slice(cut);
  }
  if (rest) parts.push(rest);
  return parts;
}

function wrapWords(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const clean = sanitizeForWinAnsi(text).trim();
  if (!clean) return [];
  const words = clean
    .split(/\s+/)
    .flatMap(word => splitLongWord(word, font, size, maxWidth));
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawWrappedText(
  page: PDFPage,
  text: string,
  options: {
    x: number;
    y: number;
    maxWidth: number;
    lineHeight: number;
    font: PDFFont;
    size: number;
    maxLines?: number;
    color?: ReturnType<typeof rgb>;
  }
): number {
  const lines = wrapWords(text, options.font, options.size, options.maxWidth);
  const limited = options.maxLines ? lines.slice(0, options.maxLines) : lines;
  limited.forEach((line, idx) => {
    page.drawText(line, {
      x: options.x,
      y: options.y - idx * options.lineHeight,
      font: options.font,
      size: options.size,
      color: options.color ?? rgb(0, 0, 0),
    });
  });
  return limited.length;
}

/**
 * Passt Schriftgröße automatisch an, damit lange deutsche Zahlwörter ohne Überlauf und ohne abgeschnittene Cent-Angaben
 * vollständig in die Zelle passen.
 */
function drawFittedWrappedText(
  page: PDFPage,
  text: string,
  options: {
    x: number;
    y: number;
    maxWidth: number;
    font: PDFFont;
    preferredSize: number;
    minSize: number;
    maxLines: number;
  }
): void {
  const clean = sanitizeForWinAnsi(text).trim();
  if (!clean) return;
  const words = clean.split(/\s+/);
  let size = options.preferredSize;
  let lines = wrapWords(clean, options.font, size, options.maxWidth);

  const hasWideWord = (s: number) =>
    words.some(w => options.font.widthOfTextAtSize(w, s) > options.maxWidth);

  while (size > options.minSize && (lines.length > options.maxLines || hasWideWord(size))) {
    size = Math.round((size - 0.3) * 10) / 10;
    lines = wrapWords(clean, options.font, size, options.maxWidth);
  }

  const lineHeight = size + 1.8;
  lines.slice(0, options.maxLines).forEach((line, idx) => {
    page.drawText(line, {
      x: options.x,
      y: options.y - idx * lineHeight,
      font: options.font,
      size,
      color: rgb(0, 0, 0),
    });
  });
}

/**
 * Übermalt gepunktete Platzhalterlinien weiß und schreibt den Wert sauber eingepasst hinein.
 */
function drawOverDottedField(
  page: PDFPage,
  text: string,
  options: {
    x: number;
    y: number;
    width: number;
    font: PDFFont;
    preferredSize?: number;
    minSize?: number;
  }
): void {
  const clean = sanitizeForWinAnsi(text).trim();
  const preferredSize = options.preferredSize ?? 7.5;
  const minSize = options.minSize ?? 5.5;

  // Weiße Abdeckung genau über den gepunkteten Bereich (ohne den umliegenden Fließtext zu verdecken)
  page.drawRectangle({
    x: options.x - 1,
    y: options.y - 1.5,
    width: options.width + 2,
    height: 8.5,
    color: rgb(1, 1, 1),
  });

  if (!clean) return;

  let size = preferredSize;
  while (size > minSize && options.font.widthOfTextAtSize(clean, size) > options.width) {
    size -= 0.4;
  }

  let output = clean;
  if (options.font.widthOfTextAtSize(output, size) > options.width) {
    while (
      output.length > 3 &&
      options.font.widthOfTextAtSize(`${output}...`, size) > options.width
    ) {
      output = output.slice(0, -1);
    }
    output = `${output.trim()}...`;
  }

  page.drawText(output, {
    x: options.x + 1,
    y: options.y + 0.5,
    font: options.font,
    size,
    color: rgb(0, 0, 0),
  });
}

function stripFinanzamtPrefix(name: string): string {
  return (name || '').replace(/^\s*finanzamt\s+/i, '').trim();
}

function stripFoerderungPrefix(purpose: string): string {
  return (purpose || '').replace(/^\s*f[öo]rderung\s+/i, '').trim();
}

function formatPurposeAfterWirFoerdern(purpose: string): string {
  return (purpose || '')
    .replace(/^\s*f[öo]rderung\s+(?:von|der|des)?\s*/i, '')
    .trim();
}

/**
 * Befüllt eine Seite der offiziellen BMF-Vorlage (Muster_Geldzuwendungen.pdf) für genau eine Zuwendung.
 * Koordinaten sind exakt auf das Layout von public/templates/Muster_Geldzuwendungen.pdf (595 x 842 pt) kalibriert.
 */
export interface ReceiptPdfOptions {
  /** Kennzeichnet die PDF-Ausgabe als unterschriftslose Vorabkopie für den E-Mail-Versand. */
  isPreviewCopy?: boolean;
}

/**
 * Lädt die offizielle BMF-Vorlage (Muster_Geldzuwendungen.pdf) unter Berücksichtigung von BASE_URL.
 */
export async function fetchOfficialReceiptTemplateBytes(
  baseUrl: string = import.meta.env.BASE_URL || '/'
): Promise<ArrayBuffer> {
  const templateUrl = `${baseUrl.replace(/\/$/, '')}/templates/Muster_Geldzuwendungen.pdf`;
  const response = await fetch(templateUrl);
  if (!response.ok) {
    throw new Error(`Vorlage konnte nicht geladen werden (${response.status}).`);
  }
  return response.arrayBuffer();
}

/**
 * Befüllt eine Seite der offiziellen BMF-Vorlage (Anlage 3 Geldzuwendungen) für genau eine Zuwendung.
 */
export function fillOfficialMoneyDonationPage(
  page: PDFPage,
  entry: DonationEntry,
  clubSettings: ClubInvoiceSettings,
  fontRegular: PDFFont,
  fontBold: PDFFont,
  issueDate: string = formatDateGerman(new Date()),
  options?: ReceiptPdfOptions
): void {
  const isWaiver = entry.type !== 'geldspende';
  const effectiveDate = formatDateToGerman(
    isWaiver ? entry.waiverDate : entry.date
  );
  const amountDigits = `${entry.amount.toFixed(2).replace('.', ',')} EUR`;
  const amountWords = numberToGermanCurrencyWords(entry.amount);

  if (entry.receiptNumber?.trim()) {
    page.drawText(sanitizeForWinAnsi(`Beleg-Nr.: ${entry.receiptNumber.trim()}`), {
      x: 86,
      y: 795,
      font: fontRegular,
      size: 8,
      color: rgb(0.35, 0.35, 0.35),
    });
  }
  if (entry.status === 'erledigt') {
    page.drawText('ZWEITSCHRIFT / DUPLIKAT', {
      x: 240,
      y: 795,
      font: fontBold,
      size: 8.5,
      color: rgb(0.65, 0.12, 0.12),
    });
  } else if (options?.isPreviewCopy) {
    page.drawText(sanitizeForWinAnsi('VORABKOPIE (ohne Unterschrift)'), {
      x: 240,
      y: 795,
      font: fontBold,
      size: 8.5,
      color: rgb(0.35, 0.35, 0.35),
    });
  }

  // 1. Aussteller (Bezeichnung und Anschrift der steuerbegünstigten Einrichtung)
  const issuerName = sanitizeForWinAnsi(clubSettings.clubName);
  const issuerAddress = sanitizeForWinAnsi(
    [clubSettings.addressLine1, clubSettings.addressLine2].filter(Boolean).join(', ')
  );
  const issuerNameLines = wrapWords(issuerName, fontBold, 10, 450);
  const issuerNameSize = issuerNameLines.length > 1 ? 8.8 : 10;
  const wrappedIssuerName = wrapWords(issuerName, fontBold, issuerNameSize, 450).slice(0, 2);
  let issuerY = 749;
  for (const line of wrappedIssuerName) {
    page.drawText(line, {
      x: 86,
      y: issuerY,
      font: fontBold,
      size: issuerNameSize,
      color: rgb(0, 0, 0),
    });
    issuerY -= issuerNameSize + 2;
  }
  drawFittedWrappedText(page, issuerAddress, {
    x: 86,
    y: Math.min(736, issuerY - 1),
    maxWidth: 450,
    font: fontRegular,
    preferredSize: 9.5,
    minSize: 7.5,
    maxLines: 2,
  });

  // 2. Name und Anschrift des Zuwendenden (sauber innerhalb der Box zwischen y=624..665)
  const donorName = sanitizeForWinAnsi(entry.name);
  const donorStreet = sanitizeForWinAnsi(entry.street);
  const donorZipCity = sanitizeForWinAnsi(entry.zipCity);
  let donorSize = 9.8;
  const buildDonorLines = (size: number) => {
    const subSize = Math.max(7.0, size - 0.6);
    return [
      ...wrapWords(donorName, fontBold, size, 450).map(text => ({ text, font: fontBold, size })),
      ...(donorStreet
        ? wrapWords(donorStreet, fontRegular, subSize, 450).map(text => ({
            text,
            font: fontRegular,
            size: subSize,
          }))
        : []),
      ...(donorZipCity
        ? wrapWords(donorZipCity, fontRegular, subSize, 450).map(text => ({
            text,
            font: fontRegular,
            size: subSize,
          }))
        : []),
    ];
  };
  let donorLines = buildDonorLines(donorSize);
  while (donorSize > 7.4 && donorLines.length > 4) {
    donorSize = Math.round((donorSize - 0.4) * 10) / 10;
    donorLines = buildDonorLines(donorSize);
  }
  let donorY = 660;
  const donorLineStep = donorLines.length > 3 ? 9.2 : 10.5;
  for (const line of donorLines.slice(0, 4)) {
    page.drawText(line.text, {
      x: 86,
      y: donorY,
      font: line.font,
      size: line.size,
      color: rgb(0, 0, 0),
    });
    donorY -= donorLineStep;
  }

  // 3. Betrag in Ziffern | Betrag in Buchstaben | Tag der Zuwendung
  page.drawText(amountDigits, {
    x: 88,
    y: 590,
    font: fontBold,
    size: 10,
    color: rgb(0, 0, 0),
  });
  drawFittedWrappedText(page, amountWords, {
    x: 240,
    y: 595,
    maxWidth: 142,
    font: fontRegular,
    preferredSize: 8.2,
    minSize: 4.2,
    maxLines: 4,
  });
  page.drawText(sanitizeForWinAnsi(effectiveDate), {
    x: 395,
    y: 590,
    font: fontBold,
    size: 10,
    color: rgb(0, 0, 0),
  });

  // 4. Verzicht auf Erstattung von Aufwendungen: Ja / Nein
  if (isWaiver) {
    drawCheckboxCross(page, 377.52, 381.72, 547.0, 553.79, 0.8);
  } else {
    drawCheckboxCross(page, 419.88, 424.08, 547.0, 553.79, 0.8);
  }

  // 5. Steuerbegünstigung: Freistellungsbescheid vs. Feststellungsbescheid nach § 60a AO
  const faShort = stripFinanzamtPrefix(clubSettings.taxOfficeName);
  const purposeInline = stripFoerderungPrefix(clubSettings.charitablePurpose);
  const purposeAfterWirFoerdern = formatPurposeAfterWirFoerdern(clubSettings.charitablePurpose);
  const stNr = (
    clubSettings.taxOfficeNumber ||
    clubSettings.taxNumber.replace(/^\s*steuernummer\s*:?\s*/i, '').split(/\s+\(/)[0]
  ).trim();
  const bescheidDate = formatDateToGerman(clubSettings.taxExemptionDate);

  if (clubSettings.taxExemptionType === 'freistellung') {
    drawCheckboxCross(page, 85.08, 89.28, 517.48, 524.27, 0.8);
    drawOverDottedField(page, purposeInline, {
      x: 378,
      y: 518.4,
      width: 155,
      font: fontRegular,
      preferredSize: 7.4,
      minSize: 4.3,
    });
    drawOverDottedField(page, faShort, {
      x: 433,
      y: 509.4,
      width: 92,
      font: fontRegular,
      preferredSize: 7.5,
    });
    drawOverDottedField(page, stNr, {
      x: 115,
      y: 500.3,
      width: 48,
      font: fontRegular,
      preferredSize: 7.2,
      minSize: 4.5,
    });
    drawOverDottedField(page, bescheidDate, {
      x: 183.5,
      y: 500.3,
      width: 33,
      font: fontRegular,
      preferredSize: 6.4,
      minSize: 5.2,
    });
    drawOverDottedField(page, clubSettings.taxAssessmentPeriod, {
      x: 344.5,
      y: 500.3,
      width: 41,
      font: fontRegular,
      preferredSize: 6.8,
      minSize: 5.2,
    });
  } else {
    drawCheckboxCross(page, 85.08, 89.28, 462.52, 469.31, 0.8);
    drawOverDottedField(page, faShort, {
      x: 472.5,
      y: 463.4,
      width: 48,
      font: fontRegular,
      preferredSize: 7.2,
      minSize: 5.5,
    });
    drawOverDottedField(page, stNr, {
      x: 117.5,
      y: 454.4,
      width: 39,
      font: fontRegular,
      preferredSize: 7.0,
      minSize: 4.3,
    });
    drawOverDottedField(page, bescheidDate, {
      x: 219.5,
      y: 454.4,
      width: 24.5,
      font: fontRegular,
      preferredSize: 5.4,
      minSize: 4.6,
    });
    drawOverDottedField(page, purposeAfterWirFoerdern, {
      x: 264.5,
      y: 445.4,
      width: 255,
      font: fontRegular,
      preferredSize: 7.4,
      minSize: 5.5,
    });
  }

  // 6. Zweckbestätigung ("... nur zur Förderung <Zweck> verwendet wird.")
  drawWrappedText(page, purposeInline, {
    x: 86,
    y: 382,
    maxWidth: 440,
    lineHeight: 11,
    font: fontRegular,
    size: 9.2,
    maxLines: 2,
  });

  // 7. Bestätigung: Kein steuerlich ausgeschlossener Mitgliedsbeitrag
  if (clubSettings.nonDeductibleMembershipFees) {
    drawCheckboxCross(page, 85.08, 89.28, 325.0, 331.79, 0.8);
  }

  // 8. Ort & Datum links auf Unterschriftslinie (rechte Seite bleibt frei für handschriftliche Unterschrift!)
  const placeDate = [clubSettings.receiptPlace || '', issueDate].filter(Boolean).join(', ');
  page.drawText(sanitizeForWinAnsi(placeDate), {
    x: 86,
    y: 230,
    font: fontRegular,
    size: 10,
    color: rgb(0, 0, 0),
  });
}

/**
 * Erzeugt ein kombiniertes Sammel-PDF (eine offizielle Seite pro ausgewählter Zuwendung).
 */
export async function generateBatchDonationReceiptsPdf(
  entries: DonationEntry[],
  clubSettings: ClubInvoiceSettings,
  templatePdfBytes: ArrayBuffer | Uint8Array,
  issueDate: string = formatDateGerman(new Date()),
  options?: ReceiptPdfOptions
): Promise<Uint8Array> {
  if (entries.length === 0) {
    throw new Error('Keine Einträge für das Sammel-PDF ausgewählt.');
  }

  for (const entry of entries) {
    const errors = getReceiptValidationErrors(entry, clubSettings);
    if (errors.length > 0) {
      throw new Error(`Pflichtangaben unvollständig bei "${entry.name}": ${errors.join(', ')}`);
    }
  }

  const templateDoc = await PDFDocument.load(templatePdfBytes, { ignoreEncryption: true });
  const outDoc = await PDFDocument.create();
  const fontRegular = await outDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await outDoc.embedFont(StandardFonts.HelveticaBold);

  outDoc.setTitle(`Zuwendungsbestätigungen ${clubSettings.clubName}`);
  outDoc.setCreator('SZI Pauschalen & Spenden');

  for (const entry of entries) {
    const [copiedPage] = await outDoc.copyPages(templateDoc, [0]);
    const page = outDoc.addPage(copiedPage);
    fillOfficialMoneyDonationPage(page, entry, clubSettings, fontRegular, fontBold, issueDate, options);
  }

  return outDoc.save();
}

/**
 * Erzeugt eine einzelne Spendenbescheinigung (1 Seite) nach BMF Anlage 3 für direkten Einzelversand.
 */
export async function generateSingleDonationReceiptPdf(
  entry: DonationEntry,
  clubSettings: ClubInvoiceSettings,
  templatePdfBytes: ArrayBuffer | Uint8Array,
  issueDate: string = formatDateGerman(new Date()),
  options?: ReceiptPdfOptions
): Promise<Uint8Array> {
  return generateBatchDonationReceiptsPdf([entry], clubSettings, templatePdfBytes, issueDate, options);
}

/**
 * Erzeugt einen druckfertigen Auszahlungsbeleg (Sammel-PDF / Eigenbeleg) für alle Auszahlungs-Zeilen.
 */
export async function generatePayoutVoucherPdf(
  payoutEntries: DonationEntry[],
  clubSettings: ClubInvoiceSettings,
  issueDate: string = formatDateGerman(new Date())
): Promise<Uint8Array> {
  if (payoutEntries.length === 0) {
    throw new Error('Keine Auszahlungen vorhanden.');
  }

  const doc = await PDFDocument.create();
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595;
  const pageHeight = 842;
  const marginX = 48;

  let page = doc.addPage([pageWidth, pageHeight]);
  let y = 785;

  const drawHeader = (currentPage: PDFPage, pageNum: number) => {
    currentPage.drawText(sanitizeForWinAnsi(clubSettings.clubName), {
      x: marginX,
      y: 795,
      font: fontBold,
      size: 14,
      color: rgb(0.15, 0.08, 0.13),
    });
    currentPage.drawText(
      sanitizeForWinAnsi(
        `Auszahlungsbeleg / Kassenanweisung Pauschalen (Stand ${issueDate}) • Seite ${pageNum}`
      ),
      {
        x: marginX,
        y: 777,
        font: fontRegular,
        size: 9.5,
        color: rgb(0.35, 0.35, 0.35),
      }
    );
    currentPage.drawLine({
      start: { x: marginX, y: 768 },
      end: { x: pageWidth - marginX, y: 768 },
      thickness: 1,
      color: rgb(0.6, 0.4, 0.8),
    });
  };

  let pageNum = 1;
  drawHeader(page, pageNum);
  y = 746;

  // Tabellenkopf
  const drawTableHeader = (currentPage: PDFPage, topY: number) => {
    currentPage.drawText('Empfänger', { x: marginX, y: topY, font: fontBold, size: 8.5 });
    currentPage.drawText('Art & Tätigkeit', { x: 185, y: topY, font: fontBold, size: 8.5 });
    currentPage.drawText('IBAN', { x: 365, y: topY, font: fontBold, size: 8.5 });
    currentPage.drawText('Betrag', { x: 495, y: topY, font: fontBold, size: 8.5 });
    currentPage.drawLine({
      start: { x: marginX, y: topY - 5 },
      end: { x: pageWidth - marginX, y: topY - 5 },
      thickness: 0.75,
      color: rgb(0.75, 0.75, 0.75),
    });
  };

  drawTableHeader(page, y);
  y -= 20;

  let total = 0;
  for (const entry of payoutEntries) {
    if (y < 140) {
      pageNum++;
      page = doc.addPage([pageWidth, pageHeight]);
      drawHeader(page, pageNum);
      y = 746;
      drawTableHeader(page, y);
      y -= 20;
    }

    total += entry.amount;
    const artShort = DONATION_TYPE_SHORT_LABELS[entry.type];
    const cleanIban = normalizeBankIdentifier(entry.iban) || '— (IBAN fehlt)';
    const amountStr = `${entry.amount.toFixed(2).replace('.', ',')} €`;

    page.drawText(truncateToWidth(entry.name, fontBold, 9, 132), {
      x: marginX,
      y,
      font: fontBold,
      size: 9,
    });
    page.drawText(sanitizeForWinAnsi(entry.date || ''), {
      x: marginX,
      y: y - 11,
      font: fontRegular,
      size: 7.5,
      color: rgb(0.4, 0.4, 0.4),
    });

    page.drawText(sanitizeForWinAnsi(artShort), {
      x: 185,
      y,
      font: fontBold,
      size: 8.2,
    });
    page.drawText(truncateToWidth(entry.activity || '—', fontRegular, 7.8, 172), {
      x: 185,
      y: y - 11,
      font: fontRegular,
      size: 7.8,
      color: rgb(0.25, 0.25, 0.25),
    });

    page.drawText(truncateToWidth(cleanIban, fontRegular, 8, 122), {
      x: 365,
      y,
      font: fontRegular,
      size: 8,
    });
    page.drawText(sanitizeForWinAnsi(amountStr), {
      x: 495,
      y,
      font: fontBold,
      size: 9,
    });

    page.drawLine({
      start: { x: marginX, y: y - 17 },
      end: { x: pageWidth - marginX, y: y - 17 },
      thickness: 0.4,
      color: rgb(0.88, 0.88, 0.88),
    });
    y -= 28;
  }

  // Gesamtsumme & Freigabe-Unterschrift (mit Seitenumbruch-Schutz gegen knappen unteren Rand)
  if (y < 120) {
    pageNum++;
    page = doc.addPage([pageWidth, pageHeight]);
    drawHeader(page, pageNum);
    y = 746;
  }
  y -= 8;
  page.drawText('Gesamtsumme Auszahlungen:', {
    x: 330,
    y,
    font: fontBold,
    size: 10,
  });
  page.drawText(sanitizeForWinAnsi(`${total.toFixed(2).replace('.', ',')} €`), {
    x: 490,
    y,
    font: fontBold,
    size: 11,
  });

  y -= 55;
  page.drawLine({
    start: { x: marginX, y },
    end: { x: 260, y },
    thickness: 0.8,
    color: rgb(0.2, 0.2, 0.2),
  });
  page.drawLine({
    start: { x: 310, y },
    end: { x: pageWidth - marginX, y },
    thickness: 0.8,
    color: rgb(0.2, 0.2, 0.2),
  });
  page.drawText(
    sanitizeForWinAnsi(`${clubSettings.receiptPlace || 'Ort'}, Datum / ${clubSettings.presidentName || '1. Vorstand'}`),
    { x: marginX, y: y - 12, font: fontRegular, size: 8, color: rgb(0.35, 0.35, 0.35) }
  );
  page.drawText(
    sanitizeForWinAnsi(`Datum / Auszahlung geprüft (${clubSettings.treasurerName || 'Kassier'})`),
    { x: 310, y: y - 12, font: fontRegular, size: 8, color: rgb(0.35, 0.35, 0.35) }
  );

  return doc.save();
}

/**
 * Erzeugt die herunterladbare Wahl-/Verzichtserklärung als PDF für den DB-freien Erklärungs-Link.
 */
export async function generateWaiverChoicePdf(
  payload: WaiverLinkPayload,
  choice: 'auszahlung' | 'verzicht' | null,
  personDetails: {
    street: string;
    zipCity: string;
    iban: string;
    signedDate: string;
    signedPlace?: string;
  }
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595, 842]);

  const marginX = 56;
  const contentWidth = 595 - marginX * 2;
  let y = 785;

  const clubLegalName = formatClubLegalName(payload.clubName);
  const clubNameLines = drawWrappedText(page, clubLegalName, {
    x: marginX,
    y,
    maxWidth: contentWidth,
    lineHeight: 17,
    font: fontBold,
    size: 14,
  });
  y -= Math.max(1, clubNameLines) * 17;
  if (payload.clubAddress) {
    const addrLines = drawWrappedText(page, payload.clubAddress, {
      x: marginX,
      y,
      maxWidth: contentWidth,
      lineHeight: 12,
      font: fontRegular,
      size: 9.5,
      color: rgb(0.35, 0.35, 0.35),
    });
    y -= Math.max(1, addrLines) * 12 + 11;
  } else {
    y -= 11;
  }

  const titleLines = drawWrappedText(
    page,
    'Erklärung zur Auszahlung oder zum Verzicht auf die Vergütung',
    {
      x: marginX,
      y,
      maxWidth: contentWidth,
      lineHeight: 16,
      font: fontBold,
      size: 13,
      maxLines: 2,
    }
  );
  y -= Math.max(1, titleLines) * 16 + 10;

  const activityAndPeriod = formatActivityAndPeriod(
    payload.activity,
    payload.billingYear,
    payload.claimDate
  );
  const claimBasisText = formatClaimBasis(payload.claimBasis, payload.claimDate);
  const rawDueDate = (payload.dueDate || '').trim();
  const formattedDueDate = rawDueDate ? formatDateToGerman(rawDueDate) : '';
  const formattedAmount = `${payload.amount.toFixed(2).replace('.', ',')} €`;

  const details: [string, string][] = [
    ['Vorgangs-ID:', payload.entryId],
    ['Empfänger / Ehrenamtliche(r):', payload.name],
    ['Anschrift:', [personDetails.street, personDetails.zipCity].filter(Boolean).join(', ') || '—'],
    ['Art der Pauschale:', DONATION_TYPE_LABELS[payload.type]],
    ['Tätigkeit / Zeitraum:', activityAndPeriod],
    ['Anspruchsgrundlage:', claimBasisText],
    ...(formattedDueDate ? [['Fällig am:', formattedDueDate] as [string, string]] : []),
    ['Anspruchsbetrag:', formattedAmount],
  ];

  for (const [label, val] of details) {
    page.drawText(sanitizeForWinAnsi(label), { x: marginX, y, font: fontBold, size: 9.5 });
    const linesDrawn = drawWrappedText(page, val, {
      x: 225,
      y,
      maxWidth: 314,
      lineHeight: 13,
      font: fontRegular,
      size: 9.5,
      maxLines: 4,
    });
    y -= Math.max(1, linesDrawn) * 13 + 4;
  }

  y -= 12;
  page.drawLine({
    start: { x: marginX, y },
    end: { x: 539, y },
    thickness: 0.8,
    color: rgb(0.7, 0.7, 0.7),
  });
  y -= 24;

  page.drawText('Getroffene Entscheidung (bitte genau eine Option auswählen):', {
    x: marginX,
    y,
    font: fontBold,
    size: 10.5,
  });
  y -= 22;

  const isPayout = choice === 'auszahlung';
  const isWaiver = choice === 'verzicht';
  const isBlank = choice === null;

  const radioGroup = isBlank ? doc.getForm().createRadioGroup('entscheidung') : null;

  if (radioGroup) {
    radioGroup.addOptionToPage('auszahlung', page, {
      x: marginX,
      y: y - 1,
      width: 10.5,
      height: 10.5,
      borderWidth: 1,
      borderColor: rgb(0, 0, 0),
      backgroundColor: rgb(1, 1, 1),
    });
  } else {
    drawCheckbox(page, marginX, y - 1, 10, isPayout);
  }
  page.drawText('Auszahlung auf mein Konto', {
    x: marginX + 18,
    y,
    font: isPayout ? fontBold : fontRegular,
    size: 10.5,
  });
  y -= 16;
  if (isPayout || isBlank) {
    const ibanLine = normalizeBankIdentifier(personDetails.iban) || '________________________________';
    page.drawText(
      sanitizeForWinAnsi(`Bitte überweisen Sie den Betrag auf meine IBAN: ${ibanLine}`),
      { x: marginX + 18, y, font: fontRegular, size: 9.5 }
    );
    y -= 24;
  } else {
    y -= 8;
  }

  if (radioGroup) {
    radioGroup.addOptionToPage('verzicht', page, {
      x: marginX,
      y: y - 1,
      width: 10.5,
      height: 10.5,
      borderWidth: 1,
      borderColor: rgb(0, 0, 0),
      backgroundColor: rgb(1, 1, 1),
    });
  } else {
    drawCheckbox(page, marginX, y - 1, 10, isWaiver);
  }
  page.drawText('Freiwilliger Verzicht auf die Auszahlung (Rückspende)', {
    x: marginX + 18,
    y,
    font: isWaiver ? fontBold : fontRegular,
    size: 10.5,
  });
  y -= 18;

  const waiverLines = drawWrappedText(
    page,
    formatWaiverDeclarationText(payload.amount, payload.clubName),
    {
      x: marginX + 18,
      y,
      maxWidth: contentWidth - 18,
      lineHeight: 14,
      font: fontRegular,
      size: 9.5,
    }
  );

  y -= Math.max(1, waiverLines) * 14 + 44;

  const rawSignedDate = (personDetails.signedDate || '').trim();
  const formattedSignedDate = rawSignedDate ? formatDateToGerman(rawSignedDate) : '';
  const signedPlace = sanitizeForWinAnsi(personDetails.signedPlace || '').trim();
  const signaturePlaceDate = [signedPlace, formattedSignedDate].filter(Boolean).join(', ');

  if (signaturePlaceDate) {
    page.drawText(sanitizeForWinAnsi(signaturePlaceDate), {
      x: marginX,
      y: y + 5,
      font: fontRegular,
      size: 10,
      color: rgb(0, 0, 0),
    });
  }

  page.drawLine({
    start: { x: marginX, y },
    end: { x: 265, y },
    thickness: 0.8,
    color: rgb(0.2, 0.2, 0.2),
  });
  page.drawLine({
    start: { x: 300, y },
    end: { x: 539, y },
    thickness: 0.8,
    color: rgb(0.2, 0.2, 0.2),
  });
  page.drawText('Ort, Datum', {
    x: marginX,
    y: y - 13,
    font: fontRegular,
    size: 8.5,
    color: rgb(0.35, 0.35, 0.35),
  });
  page.drawText('Unterschrift berechtigte Person', {
    x: 300,
    y: y - 13,
    font: fontRegular,
    size: 8.5,
    color: rgb(0.35, 0.35, 0.35),
  });

  if (isWaiver || isBlank) {
    y -= 42;
    page.drawLine({
      start: { x: marginX, y: y + 14 },
      end: { x: 539, y: y + 14 },
      thickness: 0.6,
      color: rgb(0.82, 0.82, 0.82),
    });

    page.drawText(
      sanitizeForWinAnsi(
        isBlank
          ? 'Annahme durch den Verein (nur bei Auswahl "Verzicht")'
          : 'Annahme durch den Verein'
      ),
      {
        x: marginX,
        y,
        font: fontBold,
        size: 10.5,
      }
    );
    y -= 16;
    const acceptLines = drawWrappedText(
      page,
      `Der ${clubLegalName} nimmt den Verzicht an.`,
      {
        x: marginX,
        y,
        maxWidth: contentWidth,
        lineHeight: 13,
        font: fontRegular,
        size: 9.5,
      }
    );

    y -= Math.max(1, acceptLines) * 13 + 35;
    page.drawLine({
      start: { x: marginX, y },
      end: { x: 265, y },
      thickness: 0.8,
      color: rgb(0.2, 0.2, 0.2),
    });
    page.drawLine({
      start: { x: 300, y },
      end: { x: 539, y },
      thickness: 0.8,
      color: rgb(0.2, 0.2, 0.2),
    });
    page.drawText('Ort, Datum', {
      x: marginX,
      y: y - 13,
      font: fontRegular,
      size: 8.5,
      color: rgb(0.35, 0.35, 0.35),
    });
    page.drawText('Unterschrift für den Verein', {
      x: 300,
      y: y - 13,
      font: fontRegular,
      size: 8.5,
      color: rgb(0.35, 0.35, 0.35),
    });
  }

  return doc.save();
}
