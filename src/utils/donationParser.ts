import Papa from 'papaparse';
import {
  ALLOWANCE_LIMITS_2026,
  DONATION_TYPE_LABELS,
  DONATION_TYPE_SHORT_LABELS,
  DonationEntry,
  DonationEntryType,
  DonationTransferExportSettings,
  DonationWorkflowStatus,
  WaiverLinkPayload,
  waiverLinkPayloadSchema,
} from '../types/donations';
import { ClubInvoiceSettings } from '../types/invoice';
import {
  Member,
  formatDateToGerman,
  isInvoicePayer,
  isStandingOrderPayer,
  isValidIBAN,
  normalizeBankIdentifier,
} from './sepaCalculator';

/**
 * Prüft auf eine echte Bank-IBAN (schließt SEPA-Beitragseinzugs-Marker wie "Per Rechnung" oder "Dauerauftrag" aus).
 */
export function isRealSepaIban(iban: string): boolean {
  const clean = normalizeBankIdentifier(iban);
  if (!clean || isInvoicePayer(clean) || isStandingOrderPayer(clean)) {
    return false;
  }
  return isValidIBAN(clean);
}

function sanitizeText(value: string): string {
  return (value || '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

export function createDonationEntryId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `don-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Parst deutsche und internationale Geldbeträge (z. B. "1.250,50 €", "1.200 €", "300.00", "250").
 * Lehnt gemischte ungültige Strings (z. B. "300abc") strikt ab.
 */
export function parseGermanAmount(raw: string): number {
  const cleaned = (raw || '')
    .replace(/[€\s\u00A0]/g, '')
    .replace(/EUR/gi, '')
    .trim();
  if (!cleaned) return NaN;

  let normalized = cleaned;
  const lastComma = normalized.lastIndexOf(',');
  const lastDot = normalized.lastIndexOf('.');

  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      normalized = normalized.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = normalized.replace(/,/g, '');
    }
  } else if (lastComma > -1) {
    // Reines deutsches Format z. B. "1250,50" oder "1,200,50"
    if (/^\d{1,3}(,\d{3})+$/.test(normalized)) {
      normalized = normalized.replace(/,/g, '');
    } else {
      normalized = normalized.replace(',', '.');
    }
  } else if (/^\d{1,3}(\.\d{3})+$/.test(normalized)) {
    // Deutsches Tausender-Format ohne Nachkommastellen (z. B. "1.200" oder "12.500")
    normalized = normalized.replace(/\./g, '');
  }

  if (!/^\d+(?:\.\d+)?$/.test(normalized)) {
    return NaN;
  }

  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return NaN;
  return Math.round(parsed * 100) / 100;
}

/**
 * Erkennt die Art (Übungsleiterpauschale, Ehrenamtspauschale, Geldspende) flexibel aus Textkürzeln.
 */
export function parseDonationType(raw: string): { type: DonationEntryType; recognized: boolean } {
  const norm = (raw || '').toLowerCase().trim();
  if (!norm) return { type: 'ehrenamt', recognized: false };

  if (
    norm.includes('übung') ||
    norm.includes('uebung') ||
    norm === 'ülp' ||
    norm === 'uelp' ||
    norm.includes('26 estg') ||
    norm.includes('nr. 26 ') ||
    norm.endsWith('nr. 26') ||
    norm.includes('trainer') ||
    norm.includes('dirigent') ||
    norm.includes('ausbild')
  ) {
    return { type: 'uebungsleiter', recognized: true };
  }

  if (
    norm.includes('ehrenamt') ||
    norm === 'eap' ||
    norm.includes('26a') ||
    norm.includes('vorstand') ||
    norm.includes('kassier')
  ) {
    return { type: 'ehrenamt', recognized: true };
  }

  if (
    norm.includes('spende') ||
    norm.includes('geld') ||
    norm.includes('zuwendung') ||
    norm.includes('bar') ||
    norm.includes('überweisung') ||
    norm.includes('ueberweisung')
  ) {
    return { type: 'geldspende', recognized: true };
  }

  return { type: 'ehrenamt', recognized: false };
}

export interface ParsedPasteResult {
  entries: DonationEntry[];
  warnings: string[];
}

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/).find(l => l.trim().length > 0) || '';
  if (firstLine.includes('\t')) return '\t';
  if (firstLine.includes(';')) return ';';
  return ',';
}

function normalizeHeaderKey(header: string): string {
  return (header || '')
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]/g, '');
}

const EXACT_HEADER_TOKENS = new Set([
  'name',
  'vorname',
  'nachname',
  'vorundnachname',
  'empfaenger',
  'spender',
  'person',
  'betrag',
  'betrageur',
  'betragineur',
  'betragineuro',
  'summe',
  'summeeur',
  'hoehe',
  'art',
  'typ',
  'kategorie',
  'pauschale',
  'pauschalenart',
  'taetigkeit',
  'zweck',
  'verwendungszweck',
  'beschreibung',
  'grund',
  'datum',
  'eingang',
  'spendeneingang',
  'tag',
  'strasse',
  'strassenr',
  'anschrift',
  'adresse',
  'plz',
  'plzort',
  'ort',
  'stadt',
  'email',
  'emailadresse',
  'mail',
  'iban',
  'bic',
]);

function isHeaderRow(cells: string[]): boolean {
  // Eine echte Datenzeile mit Betrag, Datum oder IBAN ist niemals eine Kopfzeile
  for (const raw of cells) {
    const trimmed = (raw || '').trim();
    if (!trimmed) continue;
    if (!Number.isNaN(parseGermanAmount(trimmed))) return false;
    if (/^\d{1,2}\.\d{1,2}\.\d{4}$/.test(trimmed) || /^\d{4}-\d{1,2}-\d{1,2}$/.test(trimmed)) {
      return false;
    }
    if (isRealSepaIban(trimmed)) return false;
  }

  let matches = 0;
  for (const raw of cells) {
    const k = normalizeHeaderKey(raw);
    if (k && EXACT_HEADER_TOKENS.has(k)) {
      matches++;
    }
  }
  return matches >= 2;
}

/**
 * Parst reinkopierte Tabellenzeilen aus Excel, Google Sheets, LibreOffice oder CSV.
 * Unterstützt minimal 3 Spalten (Name, Betrag, Art) sowie optionale Zusatzspalten.
 */
export function parsePastedDonationRows(rawText: string, defaultDate = ''): ParsedPasteResult {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    return { entries: [], warnings: ['Keine Daten zum Einfügen gefunden.'] };
  }

  const delimiter = detectDelimiter(trimmed);
  const parsed = Papa.parse<string[]>(trimmed, {
    delimiter,
    skipEmptyLines: 'greedy',
  });

  const rows = (parsed.data || []).filter(r => r.some(c => (c || '').trim() !== ''));
  if (rows.length === 0) {
    return { entries: [], warnings: ['Keine gültigen Zeilen erkannt.'] };
  }

  const warnings: string[] = [];
  let startIndex = 0;

  // Spaltenindizes ermitteln
  let colMap = {
    name: 0,
    amount: 1,
    type: 2,
    activity: 3,
    date: 4,
    street: 5,
    zipCity: 6,
    email: 7,
    iban: 8,
    bic: 9,
  };

  if (isHeaderRow(rows[0])) {
    startIndex = 1;
    colMap = {
      name: -1,
      amount: -1,
      type: -1,
      activity: -1,
      date: -1,
      street: -1,
      zipCity: -1,
      email: -1,
      iban: -1,
      bic: -1,
    };
    rows[0].forEach((rawCol, idx) => {
      const k = normalizeHeaderKey(rawCol);
      if (colMap.email === -1 && (k.includes('email') || k.includes('mail'))) {
        colMap.email = idx;
      } else if (colMap.name === -1 && (k === 'name' || k.includes('vorname') || k.includes('empfaenger') || k.includes('spender') || k.includes('person'))) {
        colMap.name = idx;
      } else if (colMap.amount === -1 && (k.includes('betrag') || k.includes('summe') || k.includes('euro') || k.includes('hoehe'))) {
        colMap.amount = idx;
      } else if (colMap.type === -1 && (k === 'art' || k === 'typ' || k.includes('pauschale') || k.includes('kategorie'))) {
        colMap.type = idx;
      } else if (colMap.activity === -1 && (k.includes('taetigkeit') || k.includes('zweck') || k.includes('beschreibung') || k.includes('grund') || k.includes('verwendung'))) {
        colMap.activity = idx;
      } else if (colMap.date === -1 && (k.includes('datum') || k.includes('eingang') || k.includes('tag'))) {
        colMap.date = idx;
      } else if (colMap.street === -1 && (k.includes('strasse') || k.includes('anschrift') || k.includes('adresse'))) {
        colMap.street = idx;
      } else if (colMap.zipCity === -1 && (k.includes('plz') || k.includes('ort') || k.includes('stadt'))) {
        colMap.zipCity = idx;
      } else if (colMap.iban === -1 && k.includes('iban')) {
        colMap.iban = idx;
      } else if (colMap.bic === -1 && k.includes('bic')) {
        colMap.bic = idx;
      }
    });

    if (colMap.name === -1) colMap.name = 0;
    if (colMap.amount === -1) colMap.amount = 1;
    if (colMap.type === -1) colMap.type = 2;
  } else if (rows[0].length >= 3) {
    // Heuristik falls ohne Kopfzeile "Name | Art | Betrag" statt "Name | Betrag | Art" eingefügt wurde
    const c1Num = parseGermanAmount(rows[0][1] || '');
    const c2Num = parseGermanAmount(rows[0][2] || '');
    const c1Type = parseDonationType(rows[0][1] || '');
    if (Number.isNaN(c1Num) && !Number.isNaN(c2Num) && c1Type.recognized) {
      colMap.type = 1;
      colMap.amount = 2;
    }
  }

  const getCell = (row: string[], idx: number): string =>
    idx >= 0 && idx < row.length ? sanitizeText(row[idx] || '') : '';

  const entries: DonationEntry[] = [];
  for (let i = startIndex; i < rows.length; i++) {
    const row = rows[i];
    const name = getCell(row, colMap.name);
    if (!name) {
      warnings.push(`Zeile ${i + 1}: Name fehlt – übersprungen.`);
      continue;
    }

    const rawAmount = getCell(row, colMap.amount);
    const amount = parseGermanAmount(rawAmount);
    if (Number.isNaN(amount)) {
      warnings.push(`Zeile ${i + 1} (${name}): Ungültiger Betrag "${rawAmount}" – mit 0,00 € übernommen.`);
    }

    const rawType = getCell(row, colMap.type);
    const { type, recognized } = parseDonationType(rawType);
    if (!recognized && rawType) {
      warnings.push(`Zeile ${i + 1} (${name}): Art "${rawType}" nicht eindeutig – als Ehrenamtspauschale gesetzt.`);
    }

    const rawDate = getCell(row, colMap.date);
    const formattedDate = rawDate ? formatDateToGerman(rawDate) : defaultDate;
    const status: DonationWorkflowStatus = type === 'geldspende' ? 'bereit' : 'entwurf';

    entries.push({
      id: createDonationEntryId(),
      name,
      street: getCell(row, colMap.street),
      zipCity: getCell(row, colMap.zipCity),
      email: getCell(row, colMap.email),
      iban: normalizeBankIdentifier(getCell(row, colMap.iban)),
      bic: normalizeBankIdentifier(getCell(row, colMap.bic)),
      type,
      amount: Number.isNaN(amount) ? 0 : amount,
      activity: getCell(row, colMap.activity),
      date: formattedDate,
      waiverDate: '',
      status,
      selected: true,
      notes: '',
    });
  }

  return { entries, warnings };
}

function normalizePersonKey(name: string): string {
  return (name || '')
    .toLowerCase()
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findMatchingMember(entryName: string, members: Member[]): Member | undefined {
  const target = normalizePersonKey(entryName);
  if (!target) return undefined;

  // Exakter Vergleich auf "Vorname Nachname" oder "Nachname Vorname"
  return members.find(m => {
    const full = normalizePersonKey(m.fullName);
    const rev = normalizePersonKey(`${m.lastName} ${m.firstName}`);
    return full === target || rev === target;
  });
}

/**
 * Ergänzt fehlende Adress-, E-Mail- und IBAN-Felder aus einer geladenen Mitgliederliste.
 * Bereits manuell eingetragene Felder werden nicht überschrieben.
 */
export function enrichDonationEntriesFromMembers(
  entries: DonationEntry[],
  members: Member[]
): { entries: DonationEntry[]; matchedCount: number } {
  if (members.length === 0) return { entries, matchedCount: 0 };
  let matchedCount = 0;

  const updated = entries.map(entry => {
    const member = findMatchingMember(entry.name, members);
    if (!member) return entry;

    const cleanMemberIban = normalizeBankIdentifier(member.iban || '');
    const usableIban = isRealSepaIban(cleanMemberIban) ? cleanMemberIban : '';
    const usableBic = usableIban ? normalizeBankIdentifier(member.bic || '') : '';

    let changed = false;
    const next = { ...entry };
    if (!next.street && member.street) {
      next.street = member.street;
      changed = true;
    }
    if (!next.zipCity && member.zipCity) {
      next.zipCity = member.zipCity;
      changed = true;
    }
    if (!next.email && member.email) {
      next.email = member.email;
      changed = true;
    }
    if (!next.iban && usableIban) {
      next.iban = usableIban;
      changed = true;
    }
    if (!next.bic && usableBic) {
      next.bic = usableBic;
      changed = true;
    }
    if (changed) matchedCount++;
    return next;
  });

  return { entries: updated, matchedCount };
}

/**
 * Berechnet Warnungen, falls je Person und Pauschalen-Art der Jahresfreibetrag (ab 2026: 3.300 € / 960 €)
 * überschritten wird.
 */
export function computeAllowanceLimitWarnings(entries: DonationEntry[]): Record<string, string> {
  const totals = new Map<string, { sum: number; type: 'uebungsleiter' | 'ehrenamt'; name: string }>();

  for (const entry of entries) {
    if (entry.type === 'geldspende') continue;
    const yearMatch = (entry.waiverDate || entry.date || '').match(/(\d{4})/);
    const year = yearMatch ? yearMatch[1] : 'gesamt';
    const key = `${normalizePersonKey(entry.name)}|${entry.type}|${year}`;
    const existing = totals.get(key);
    if (existing) {
      existing.sum += entry.amount;
    } else {
      totals.set(key, { sum: entry.amount, type: entry.type, name: entry.name });
    }
  }

  const warningsById: Record<string, string> = {};
  for (const entry of entries) {
    if (entry.type === 'geldspende') continue;
    const yearMatch = (entry.waiverDate || entry.date || '').match(/(\d{4})/);
    const year = yearMatch ? yearMatch[1] : 'gesamt';
    const key = `${normalizePersonKey(entry.name)}|${entry.type}|${year}`;
    const bucket = totals.get(key);
    if (!bucket) continue;
    const limit = ALLOWANCE_LIMITS_2026[entry.type];
    if (bucket.sum > limit) {
      warningsById[entry.id] =
        `Jahresfreibetrag überschritten: ${bucket.sum.toFixed(2).replace('.', ',')} € > ${limit.toLocaleString('de-DE')} € (${DONATION_TYPE_SHORT_LABELS[entry.type]} 2026)`;
    }
  }

  return warningsById;
}

/**
 * Prüft, ob eine Zeile für eine Spendenbescheinigung qualifiziert ist.
 */
export function isReceiptEligible(entry: DonationEntry): boolean {
  if (entry.type === 'geldspende') {
    return entry.status === 'bereit' || entry.status === 'erledigt';
  }
  return entry.status === 'verzicht' || entry.status === 'erledigt';
}

/**
 * Prüft fehlende Pflichtfelder für die offizielle Zuwendungsbestätigung.
 */
export function getReceiptValidationErrors(
  entry: DonationEntry,
  clubSettings: ClubInvoiceSettings
): string[] {
  const errors: string[] = [];
  if (!entry.name.trim()) errors.push('Name fehlt');
  if (!entry.street.trim() || !entry.zipCity.trim()) errors.push('Vollständige Anschrift fehlt');
  if (!(entry.amount > 0)) errors.push('Betrag muss > 0 € sein');
  const effectiveDate = entry.type === 'geldspende' ? entry.date : entry.waiverDate || entry.date;
  if (!effectiveDate.trim()) {
    errors.push(entry.type === 'geldspende' ? 'Spendeneingangsdatum fehlt' : 'Verzichtsdatum fehlt');
  }
  if (!clubSettings.clubName.trim() || !clubSettings.addressLine1.trim() || !clubSettings.addressLine2.trim()) {
    errors.push('Vereinsanschrift in Stammdaten unvollständig');
  }
  if (!clubSettings.taxOfficeName.trim() || !clubSettings.taxOfficeNumber.trim() || !clubSettings.taxExemptionDate.trim()) {
    errors.push('Finanzamtsdaten in Stammdaten unvollständig');
  }
  if (!clubSettings.charitablePurpose.trim()) {
    errors.push('Begünstigter Zweck in Stammdaten fehlt');
  }
  return errors;
}

/**
 * Prüft das gesetzliche Verfallsdatum des Freistellungs- / § 60a-Bescheids (§ 63 Abs. 5 AO).
 */
export function getTaxExemptionValidityWarning(
  clubSettings: ClubInvoiceSettings,
  referenceDate: Date = new Date()
): string | null {
  const normalizedDate = formatDateToGerman(clubSettings.taxExemptionDate || '');
  const match = normalizedDate.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (!match) return null;
  const [, dStr, mStr, yStr] = match;
  const issueDate = new Date(Number(yStr), Number(mStr) - 1, Number(dStr));
  if (Number.isNaN(issueDate.getTime())) return null;

  const maxYears = clubSettings.taxExemptionType === 'feststellung_60a' ? 3 : 5;
  const expiryDate = new Date(issueDate);
  expiryDate.setFullYear(expiryDate.getFullYear() + maxYears);

  if (referenceDate > expiryDate) {
    return `Achtung (§ 63 Abs. 5 AO): Der hinterlegte ${
      clubSettings.taxExemptionType === 'feststellung_60a' ? '§ 60a-Bescheid' : 'Freistellungsbescheid'
    } vom ${normalizedDate} ist älter als ${maxYears} Jahre und wird für Spendenbescheinigungen ggf. nicht mehr anerkannt.`;
  }
  return null;
}

// --- Deutsche Zahl-in-Worten-Konvertierung (für "Betrag in Buchstaben") ---

const UNITS = [
  '',
  'ein',
  'zwei',
  'drei',
  'vier',
  'fünf',
  'sechs',
  'sieben',
  'acht',
  'neun',
];

const TEENS = [
  'zehn',
  'elf',
  'zwölf',
  'dreizehn',
  'vierzehn',
  'fünfzehn',
  'sechzehn',
  'siebzehn',
  'achtzehn',
  'neunzehn',
];

const TENS = [
  '',
  '',
  'zwanzig',
  'dreißig',
  'vierzig',
  'fünfzig',
  'sechzig',
  'siebzig',
  'achtzig',
  'neunzig',
];

function convertBelow1000(n: number, isFinalOne: boolean): string {
  if (n === 0) return '';
  let out = '';
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;

  if (hundreds > 0) {
    out += `${UNITS[hundreds]}hundert`;
  }

  if (rest > 0) {
    if (rest < 10) {
      out += rest === 1 && isFinalOne ? 'eins' : UNITS[rest];
    } else if (rest < 20) {
      out += TEENS[rest - 10];
    } else {
      const ones = rest % 10;
      const tens = Math.floor(rest / 10);
      out += ones > 0 ? `${UNITS[ones]}und${TENS[tens]}` : TENS[tens];
    }
  }

  return out;
}

export function integerToGermanWord(n: number): string {
  if (!Number.isFinite(n) || n < 0) return 'null';
  const intVal = Math.floor(n);
  if (intVal === 0) return 'null';
  if (intVal >= 1_000_000) return String(intVal);

  const thousands = Math.floor(intVal / 1000);
  const remainder = intVal % 1000;

  let result = '';
  if (thousands > 0) {
    result += `${convertBelow1000(thousands, false)}tausend`;
  }
  if (remainder > 0) {
    result += convertBelow1000(remainder, true);
  }
  return result;
}

/**
 * Formatiert einen Euro-Betrag für das amtliche Feld "Betrag der Zuwendung - in Buchstaben -".
 * Beispiel: 300 -> "---dreihundert Euro---", 125.50 -> "---einhundertfünfundzwanzig Euro fünfzig Cent---"
 */
export function numberToGermanCurrencyWords(amount: number): string {
  const safe = Math.max(0, Math.round((amount || 0) * 100));
  const euros = Math.floor(safe / 100);
  const cents = safe % 100;

  const euroWord = euros === 1 ? 'ein Euro' : `${integerToGermanWord(euros)} Euro`;
  if (cents === 0) {
    return `---${euroWord}---`;
  }
  const centWord = cents === 1 ? 'ein Cent' : `${integerToGermanWord(cents)} Cent`;
  return `---${euroWord} ${centWord}---`;
}

// --- Exporte: DocuSign Bulk-Send CSV, Auszahlungs-CSV, SEPA-Überweisungs-CSV ---

/**
 * Erzeugt eine CSV-Datei für den DocuSign Massenversand (Bulk Send) offener Pauschalen.
 */
export function generateDocuSignBulkCsv(
  entries: DonationEntry[],
  clubSettings: ClubInvoiceSettings
): string {
  const targets = entries.filter(e => e.type !== 'geldspende' && e.selected);
  const headers = [
    'Empfaenger::Name',
    'Empfaenger::Email',
    'Art',
    'Rechtsgrundlage',
    'Betrag',
    'Taetigkeit',
    'Anspruchsdatum',
    'Verein',
  ];

  const rows = targets.map(e => [
    sanitizeText(e.name),
    sanitizeText(e.email),
    DONATION_TYPE_SHORT_LABELS[e.type],
    e.type === 'uebungsleiter' ? '§ 3 Nr. 26 EStG' : '§ 3 Nr. 26a EStG',
    `${e.amount.toFixed(2).replace('.', ',')} EUR`,
    sanitizeText(e.activity || DONATION_TYPE_SHORT_LABELS[e.type]),
    formatDateToGerman(e.date),
    sanitizeText(clubSettings.clubName),
  ]);

  const csvBody = Papa.unparse({ fields: headers, data: rows }, { delimiter: ',', quotes: true });
  return `\uFEFF${csvBody}`;
}

/**
 * Erzeugt einen Auszahlungs-Prüfbericht (CSV) für Kassenbuch & Buchhaltung.
 */
export function generatePayoutAuditCsv(entries: DonationEntry[]): string {
  const payouts = entries.filter(e => e.status === 'auszahlung');
  const headers = [
    'Name',
    'Art',
    'Rechtsgrundlage',
    'Tätigkeit / Zweck',
    'Betrag (€)',
    'IBAN',
    'BIC',
    'Datum',
    'Notiz',
  ];

  const rows = payouts.map(e => [
    sanitizeText(e.name),
    DONATION_TYPE_SHORT_LABELS[e.type],
    e.type === 'uebungsleiter' ? '§ 3 Nr. 26 EStG' : e.type === 'ehrenamt' ? '§ 3 Nr. 26a EStG' : 'Spende',
    sanitizeText(e.activity),
    e.amount.toFixed(2).replace('.', ','),
    normalizeBankIdentifier(e.iban),
    normalizeBankIdentifier(e.bic),
    formatDateToGerman(e.date),
    sanitizeText(e.notes),
  ]);

  const csvBody = Papa.unparse({ fields: headers, data: rows }, { delimiter: ';', quotes: true });
  return `\uFEFF${csvBody}`;
}

function formatTransferText(pattern: string, entry: DonationEntry, year: string): string {
  const resolved = sanitizeText(pattern)
    .replace(/\{name\}/gi, sanitizeText(entry.name))
    .replace(/\{art\}/gi, DONATION_TYPE_SHORT_LABELS[entry.type])
    .replace(/\{activity\}/gi, sanitizeText(entry.activity || DONATION_TYPE_SHORT_LABELS[entry.type]))
    .replace(/\{year\}/gi, year)
    .replace(/\s+-\s*$/, '')
    .trim();
  return resolved || `${DONATION_TYPE_SHORT_LABELS[entry.type]} ${entry.name}`;
}

/**
 * Erzeugt die SEPA-Überweisungs-CSV für Auszahlungen (VR-OnlineBanking / Atruvia Überweisungsvorlagen oder Kompaktformat).
 */
export function generatePayoutSepaCsv(
  entries: DonationEntry[],
  clubSettings: ClubInvoiceSettings,
  settings: DonationTransferExportSettings
): string {
  const exportable = entries.filter(
    e => e.status === 'auszahlung' && e.amount > 0 && isRealSepaIban(e.iban)
  );
  const year = String(new Date().getFullYear());
  const senderIban = normalizeBankIdentifier(clubSettings.iban || '');

  if (settings.format === 'compact') {
    const headers = ['Empfänger', 'IBAN', 'BIC', 'Betrag', 'Verwendungszweck'];
    const rows = exportable.map(e => [
      sanitizeText(e.name),
      normalizeBankIdentifier(e.iban),
      normalizeBankIdentifier(e.bic),
      e.amount.toFixed(2).replace('.', ','),
      formatTransferText(settings.purposePattern, e, year).slice(0, 140),
    ]);
    const csvBody = Papa.unparse({ fields: headers, data: rows }, { delimiter: ';', quotes: true });
    return `\uFEFF${csvBody}`;
  }

  const headers = [
    'Vorlagenbezeichnung',
    'IBAN des Auftraggebers',
    'Empfänger',
    'IBAN des Empfängers',
    'BIC',
    'Betrag',
    'Verwendungszweck',
  ];

  const rows = exportable.map(e => [
    formatTransferText(settings.templateNamePattern, e, year).slice(0, 70),
    senderIban,
    sanitizeText(e.name),
    normalizeBankIdentifier(e.iban),
    normalizeBankIdentifier(e.bic),
    e.amount.toFixed(2).replace('.', ','),
    formatTransferText(settings.purposePattern, e, year).slice(0, 140),
  ]);

  const csvBody = Papa.unparse({ fields: headers, data: rows }, { delimiter: ';', quotes: false, newline: '\n' });
  return `\uFEFF${csvBody}`;
}

// --- DB-freier Erklärungs-Link (Base64URL in Hash-Route) ---

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(encoded: string): Uint8Array {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeWaiverLinkPayload(payload: WaiverLinkPayload): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  return toBase64Url(bytes);
}

export function decodeWaiverLinkPayload(token: string): WaiverLinkPayload {
  const bytes = fromBase64Url(token.trim());
  const json = new TextDecoder().decode(bytes);
  const parsed = JSON.parse(json);
  return waiverLinkPayloadSchema.parse(parsed);
}

export function buildWaiverLinkPayload(
  entry: DonationEntry,
  clubSettings: ClubInvoiceSettings
): WaiverLinkPayload {
  return {
    entryId: entry.id,
    name: entry.name,
    street: entry.street,
    zipCity: entry.zipCity,
    email: entry.email,
    iban: entry.iban,
    type: entry.type === 'uebungsleiter' ? 'uebungsleiter' : 'ehrenamt',
    amount: entry.amount,
    activity: entry.activity || DONATION_TYPE_SHORT_LABELS[entry.type],
    claimDate: entry.date,
    clubName: clubSettings.clubName,
    clubAddress: [clubSettings.addressLine1, clubSettings.addressLine2].filter(Boolean).join(', '),
    recipientEmail: clubSettings.waiverRecipientEmail || clubSettings.email || '',
  };
}

export function buildWaiverShareUrl(
  entry: DonationEntry,
  clubSettings: ClubInvoiceSettings,
  baseLocation?: string
): string {
  const payload = buildWaiverLinkPayload(entry, clubSettings);
  const token = encodeWaiverLinkPayload(payload);
  const base =
    baseLocation ||
    (typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://sz-ingoldingen.github.io/szi-beitragseinzug/');
  return `${base}#erklaerung?d=${token}`;
}

export function buildTreasurerEmailHref(
  entry: DonationEntry,
  clubSettings: ClubInvoiceSettings,
  mode: 'direct-link' | 'docusign',
  waiverUrl: string
): string {
  const artLabel = DONATION_TYPE_LABELS[entry.type];
  const amountStr = `${entry.amount.toFixed(2).replace('.', ',')} €`;
  const subject = `${artLabel}: Erklärung zur Auszahlung oder zum Verzicht (${entry.name})`;

  const actionBlock =
    mode === 'docusign'
      ? clubSettings.docusignPowerFormUrl
        ? `Bitte fülle die Erklärung kurz über folgenden DocuSign-Link aus und unterschreibe digital:\n${clubSettings.docusignPowerFormUrl}`
        : `Du erhältst in Kürze eine separate E-Mail von DocuSign zur Auswahl zwischen Auszahlung und Verzicht.`
      : `Bitte öffne folgenden persönlichen Link, wähle „Auszahlung“ oder „Verzicht (Spende)“ aus und sende deine Rückmeldung ab:\n${waiverUrl}`;

  const body = [
    `Hallo ${entry.name},`,
    '',
    `für deine Tätigkeit (${entry.activity || DONATION_TYPE_SHORT_LABELS[entry.type]}) besteht für dich beim ${clubSettings.clubName} ein Anspruch auf:`,
    `• Art: ${artLabel}`,
    `• Betrag: ${amountStr}`,
    entry.date ? `• Anspruchsdatum / Zeitraum: ${entry.date}` : '',
    '',
    `Du kannst frei entscheiden, ob du dir den Betrag auszahlen lassen möchtest oder freiwillig auf die Auszahlung verzichtest (Aufwandsspende mit Spendenbescheinigung).`,
    '',
    actionBlock,
    '',
    `Vielen Dank für dein Engagement!`,
    `Mit musikalischen Grüßen`,
    `${clubSettings.clubName}`,
  ]
    .filter(line => line !== undefined)
    .join('\n');

  const recipient = encodeURIComponent(entry.email || '');
  return `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function getDocuSignTemplateText(clubSettings: ClubInvoiceSettings): string {
  return [
    `ERKLÄRUNG ZUR AUSZAHLUNG ODER ZUM VERZICHT (EHRENAMTS-/ÜBUNGSLEITERPAUSCHALE)`,
    ``,
    `Verein: ${clubSettings.clubName}, ${clubSettings.addressLine1}, ${clubSettings.addressLine2}`,
    ``,
    `Empfänger / Ehrenamtliche(r): [Name], [Anschrift]`,
    `Art der Vergütung: [ ] Übungsleiterpauschale (§ 3 Nr. 26 EStG)   [ ] Ehrenamtspauschale (§ 3 Nr. 26a EStG)`,
    `Tätigkeit / Zeitraum: [Tätigkeit]`,
    `Vereinbarter Anspruchsbetrag: [Betrag] EUR`,
    ``,
    `Ich habe vor Aufnahme meiner Tätigkeit einen vereinbarten Anspruch auf die oben genannte Vergütung erworben und treffe freiwillig folgende Entscheidung:`,
    ``,
    `[ ] AUSZAHLUNG: Bitte überweisen Sie den Betrag auf mein Bankkonto (IBAN: ______________________).`,
    ``,
    `[ ] VERZICHT (AUFWANDSSPENDEN-ABZUG): Ich verzichte hiermit freiwillig, endgültig und unwiderruflich auf die Auszahlung meines fälligen Anspruchs in Höhe von [Betrag] EUR zugunsten des ${clubSettings.clubName} (${clubSettings.charitablePurpose}). Ich bitte um Ausstellung einer Zuwendungsbestätigung nach § 10b EStG.`,
    ``,
    `Hinweis: Ein Verzicht muss zeitnah (i. d. R. innerhalb von 3 Monaten nach Entstehung/Fälligkeit) erklärt werden.`,
    ``,
    `Ort, Datum: _________________________     Unterschrift: _________________________`,
  ].join('\n');
}
