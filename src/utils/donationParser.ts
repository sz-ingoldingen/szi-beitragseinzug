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
import {
  ClubInvoiceSettings,
  DEFAULT_CLUB_INVOICE_SETTINGS,
  isValidOptionalEmail,
} from '../types/invoice';
import {
  Member,
  escapeCsvFormulaCell,
  formatDateToGerman,
  isInactiveMember,
  isInvoicePayer,
  isStandingOrderPayer,
  isValidIBAN,
  normalizeBankIdentifier,
  sanitizeBankCsvCell,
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

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Formatiert den Vereinsnamen für Rechtstexte (z. B. "e.V." -> "e. V.").
 */
export function formatClubLegalName(clubName: string): string {
  const clean = sanitizeText(clubName);
  if (!clean) return 'Schalmeienzug Ingoldingen e. V.';
  return clean.replace(/\be\.V\./g, 'e. V.');
}

/**
 * Extrahiert ein vierstelliges Jahr aus einem Datums- oder Zeitraum-String.
 */
export function extractYearFromDate(value?: string): string {
  const match = (value || '').match(/\b((?:19|20)\d{2})\b/);
  return match ? match[1] : '';
}

/**
 * Formatiert das Feld "Tätigkeit / Zeitraum" (z. B. "1. Vorstand / 2026").
 */
export function formatActivityAndPeriod(
  activity?: string,
  billingYear?: string,
  fallbackDate?: string
): string {
  const cleanActivity = sanitizeText(activity || '');
  const explicitPeriod = sanitizeText(billingYear || '');
  const activityHasYear = /\b(?:19|20)\d{2}\b/.test(cleanActivity);
  const cleanPeriod =
    explicitPeriod || (activityHasYear ? '' : extractYearFromDate(fallbackDate));

  if (cleanActivity && cleanPeriod) {
    const yearAlreadyIncluded = new RegExp(`(?:^|\\D)${escapeRegex(cleanPeriod)}(?:\\D|$)`).test(
      cleanActivity
    );
    return yearAlreadyIncluded ? cleanActivity : `${cleanActivity} / ${cleanPeriod}`;
  }
  return cleanActivity || cleanPeriod || '—';
}

/**
 * Parst ein Datum im Format TT.MM.JJJJ oder YYYY-MM-DD kalendarisch streng (null bei ungültigem Datum).
 */
export function parseCalendarDate(raw: string): Date | null {
  const clean = (raw || '').trim();
  if (!clean) return null;
  let day: number;
  let month: number;
  let year: number;

  const deMatch = clean.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  const isoMatch = clean.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (deMatch) {
    day = Number(deMatch[1]);
    month = Number(deMatch[2]);
    year = Number(deMatch[3]);
  } else if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else {
    return null;
  }

  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > 2100) {
    return null;
  }
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return null;
  }
  return d;
}

/**
 * Prüft, ob ein Datum im Format TT.MM.JJJJ oder YYYY-MM-DD kalendarisch gültig ist.
 */
export function isValidCalendarDateInput(raw: string): boolean {
  return parseCalendarDate(raw) !== null;
}

/**
 * Erkennt lokale Entwicklungs-/Datei-URLs (localhost, 127.0.0.1, file:), die für externe Empfänger nicht erreichbar sind.
 */
export function isLocalOriginUrl(url: string): boolean {
  const clean = (url || '').trim().toLowerCase();
  return (
    clean.startsWith('file:') ||
    /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/.test(clean)
  );
}

/**
 * Formatiert das Feld "Anspruchsgrundlage" aus Beschluss/Vertrag und Datum (z. B. "Ausschussbeschluss vom 23.11.2026").
 */
export function formatClaimBasis(claimBasis?: string, claimDate?: string): string {
  const cleanBasis = sanitizeText(claimBasis || '');
  const rawDate = sanitizeText(claimDate || '');
  const formattedDate = rawDate ? formatDateToGerman(rawDate) : '';

  if (cleanBasis && formattedDate) {
    const alreadyHasDateOrVom =
      /\bvom\b/i.test(cleanBasis) ||
      /\d{1,2}\.\d{1,2}\.\d{4}/.test(cleanBasis) ||
      /\d{4}-\d{1,2}-\d{1,2}/.test(cleanBasis);
    return alreadyHasDateOrVom ? cleanBasis : `${cleanBasis} vom ${formattedDate}`;
  }
  return cleanBasis || formattedDate || '—';
}

/**
 * Erzeugt den einheitlichen Verzichtstext für beide Pauschalen-Arten mit 2 Nachkommastellen.
 */
export function formatWaiverDeclarationText(amount: number, clubName: string): string {
  const safeAmount = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const formattedAmount = `${safeAmount.toFixed(2).replace('.', ',')} €`;
  const legalClubName = formatClubLegalName(clubName);
  const sentenceEnd = legalClubName.endsWith('.') ? '' : '.';
  return `Ich verzichte freiwillig und in voller Höhe auf die Auszahlung meines oben genannten Vergütungsanspruchs von ${formattedAmount} gegenüber dem ${legalClubName}${sentenceEnd} Ich wende den Betrag dem Verein als Spende zu und bitte um eine Zuwendungsbestätigung.`;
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
  'spendenart',
  'zuwendungsart',
  'taetigkeit',
  'abrechnungsjahr',
  'zeitraum',
  'jahr',
  'anspruchsgrundlage',
  'grundlage',
  'beschluss',
  'vertrag',
  'beschlussdatum',
  'vertragsdatum',
  'anspruchsdatum',
  'zweck',
  'verwendungszweck',
  'beschreibung',
  'grund',
  'datum',
  'faellig',
  'faelligam',
  'faelligkeit',
  'faelligkeitsdatum',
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
    billingYear: -1,
    claimBasis: -1,
    dueDate: -1,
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
      billingYear: -1,
      claimBasis: -1,
      dueDate: -1,
    };
    rows[0].forEach((rawCol, idx) => {
      const k = normalizeHeaderKey(rawCol);
      if (colMap.email === -1 && (k.includes('email') || k.includes('mail'))) {
        colMap.email = idx;
      } else if (colMap.iban === -1 && k.includes('iban')) {
        colMap.iban = idx;
      } else if (colMap.bic === -1 && k.includes('bic')) {
        colMap.bic = idx;
      } else if (
        colMap.name === -1 &&
        (k === 'name' ||
          k === 'vorundnachname' ||
          k === 'nachname' ||
          k.includes('vorname') ||
          k.includes('empfaenger') ||
          k.includes('spender') ||
          k.includes('person'))
      ) {
        colMap.name = idx;
      } else if (colMap.amount === -1 && (k.includes('betrag') || k.includes('summe') || k.includes('euro') || k.includes('hoehe'))) {
        colMap.amount = idx;
      } else if (colMap.type === -1 && (k === 'art' || k === 'typ' || k.includes('pauschale') || k.includes('kategorie') || k.includes('spendenart') || k.includes('zuwendungsart'))) {
        colMap.type = idx;
      } else if (colMap.dueDate === -1 && k.includes('faellig')) {
        colMap.dueDate = idx;
      } else if (colMap.date === -1 && (k.includes('datum') || k.includes('eingang') || k.includes('tag'))) {
        colMap.date = idx;
      } else if (colMap.billingYear === -1 && (k === 'jahr' || k.includes('abrechnungsjahr') || k === 'zeitraum')) {
        colMap.billingYear = idx;
      } else if (colMap.claimBasis === -1 && (k.includes('anspruchsgrundlage') || k.includes('grundlage') || k.includes('beschluss') || k.includes('vertrag'))) {
        colMap.claimBasis = idx;
      } else if (colMap.activity === -1 && (k.includes('taetigkeit') || k.includes('zweck') || k.includes('beschreibung') || k.includes('grund') || k.includes('verwendung'))) {
        colMap.activity = idx;
      } else if (colMap.street === -1 && (k.includes('strasse') || k.includes('anschrift') || k.includes('adresse'))) {
        colMap.street = idx;
      } else if (colMap.zipCity === -1 && (k.includes('plz') || k.includes('ort') || k.includes('stadt'))) {
        colMap.zipCity = idx;
      }
    });

    const usedCols = new Set(Object.values(colMap).filter(idx => idx !== -1));
    if (colMap.name === -1 && !usedCols.has(0)) {
      colMap.name = 0;
      usedCols.add(0);
    }
    if (colMap.amount === -1 && !usedCols.has(1)) {
      colMap.amount = 1;
      usedCols.add(1);
    }
    if (colMap.type === -1 && !usedCols.has(2)) {
      colMap.type = 2;
    }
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

  const normalizedDefaultDate = defaultDate ? formatDateToGerman(defaultDate) : '';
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
    const formattedDate = rawDate ? formatDateToGerman(rawDate) : normalizedDefaultDate;
    const rawDueDate = getCell(row, colMap.dueDate);
    const formattedDueDate = rawDueDate ? formatDateToGerman(rawDueDate) : '';
    const rawBillingYear = getCell(row, colMap.billingYear);
    const billingYear =
      type === 'geldspende' ? '' : rawBillingYear || extractYearFromDate(formattedDate);
    const claimBasis = type === 'geldspende' ? '' : getCell(row, colMap.claimBasis);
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
      billingYear,
      claimBasis,
      date: formattedDate,
      dueDate: type === 'geldspende' ? '' : formattedDueDate,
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

function findMatchingMembers(
  entry: DonationEntry,
  members: Member[]
): { member?: Member; ambiguous: boolean; skippedInactive: boolean } {
  const target = normalizePersonKey(entry.name);
  if (!target) return { ambiguous: false, skippedInactive: false };

  // Exakter Vergleich auf "Vorname Nachname" oder "Nachname Vorname"
  const allMatches = members.filter(m => {
    const full = normalizePersonKey(m.fullName);
    const rev = normalizePersonKey(`${m.lastName} ${m.firstName}`);
    return full === target || rev === target;
  });

  if (allMatches.length === 0) {
    return { ambiguous: false, skippedInactive: false };
  }

  const activeMatches = allMatches.filter(m => !isInactiveMember(m));
  if (activeMatches.length === 0) {
    return { ambiguous: false, skippedInactive: true };
  }
  if (activeMatches.length === 1) {
    return { member: activeMatches[0], ambiguous: false, skippedInactive: false };
  }

  // Bei Namensgleichheit nur übernehmen, wenn vorhandene E-Mail-Adresse eindeutig auflöst
  const entryEmail = (entry.email || '').trim().toLowerCase();
  if (entryEmail) {
    const emailMatches = activeMatches.filter(
      m => (m.email || '').trim().toLowerCase() === entryEmail
    );
    if (emailMatches.length === 1) {
      return { member: emailMatches[0], ambiguous: false, skippedInactive: false };
    }
  }

  return { ambiguous: true, skippedInactive: false };
}

/**
 * Ergänzt fehlende Adress-, E-Mail- und IBAN-Felder aus einer geladenen Mitgliederliste.
 * Schließt ausgetretene/verstorbene Mitglieder standardmäßig aus und verhindert Fehlzuordnungen bei Namensgleichheit.
 * Bereits manuell eingetragene Felder werden nicht überschrieben.
 */
export function enrichDonationEntriesFromMembers(
  entries: DonationEntry[],
  members: Member[]
): {
  entries: DonationEntry[];
  matchedCount: number;
  ambiguousNames: string[];
  inactiveSkippedNames: string[];
} {
  if (members.length === 0) {
    return { entries, matchedCount: 0, ambiguousNames: [], inactiveSkippedNames: [] };
  }
  let matchedCount = 0;
  const ambiguousNames: string[] = [];
  const inactiveSkippedNames: string[] = [];

  const updated = entries.map(entry => {
    const { member, ambiguous, skippedInactive } = findMatchingMembers(entry, members);
    if (ambiguous) {
      ambiguousNames.push(entry.name);
      return entry;
    }
    if (skippedInactive) {
      inactiveSkippedNames.push(entry.name);
      return entry;
    }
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

  return {
    entries: updated,
    matchedCount,
    ambiguousNames: Array.from(new Set(ambiguousNames)),
    inactiveSkippedNames: Array.from(new Set(inactiveSkippedNames)),
  };
}

function getAllowanceLimitForYear(
  type: 'uebungsleiter' | 'ehrenamt',
  year: string
): { limit: number; labelYear: string } {
  const numericYear = Number.parseInt(year, 10);
  if (Number.isFinite(numericYear) && numericYear < 2026) {
    return {
      limit: type === 'uebungsleiter' ? 3000 : 840,
      labelYear: String(numericYear),
    };
  }
  return {
    limit: ALLOWANCE_LIMITS_2026[type],
    labelYear: Number.isFinite(numericYear) ? String(numericYear) : '2026',
  };
}

function getAllowanceBucketInfo(
  entry: DonationEntry
): { key: string; year: string } | null {
  if (entry.type === 'geldspende') return null;
  const personKey = normalizePersonKey(entry.name);
  if (!personKey) return null;
  const yearMatch = (entry.billingYear || entry.waiverDate || entry.date || '').match(/(\d{4})/);
  const year = yearMatch ? yearMatch[1] : 'gesamt';
  return { key: `${personKey}|${entry.type}|${year}`, year };
}

/**
 * Berechnet Warnungen, falls je Person und Pauschalen-Art der Jahresfreibetrag (ab 2026: 3.300 € / 960 €, davor 3.000 € / 840 €)
 * überschritten wird.
 */
export function computeAllowanceLimitWarnings(entries: DonationEntry[]): Record<string, string> {
  const totals = new Map<string, { sumCents: number; type: 'uebungsleiter' | 'ehrenamt'; name: string }>();

  for (const entry of entries) {
    const info = getAllowanceBucketInfo(entry);
    if (!info || entry.type === 'geldspende') continue;
    const cents = Math.round(entry.amount * 100);
    const existing = totals.get(info.key);
    if (existing) {
      existing.sumCents += cents;
    } else {
      totals.set(info.key, { sumCents: cents, type: entry.type, name: entry.name });
    }
  }

  const warningsById: Record<string, string> = {};
  for (const entry of entries) {
    const info = getAllowanceBucketInfo(entry);
    if (!info || entry.type === 'geldspende') continue;
    const bucket = totals.get(info.key);
    if (!bucket) continue;
    const { limit, labelYear } = getAllowanceLimitForYear(entry.type, info.year);
    if (bucket.sumCents > Math.round(limit * 100)) {
      const sumEuro = (bucket.sumCents / 100).toFixed(2).replace('.', ',');
      warningsById[entry.id] =
        `Jahresfreibetrag überschritten: ${sumEuro} € > ${limit.toLocaleString('de-DE')} € (${DONATION_TYPE_SHORT_LABELS[entry.type]} ${labelYear})`;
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
 * Filtert die IDs erzeugter Spendenbescheinigungen auf noch existierende, offene und bescheinigungsfähige Einträge.
 */
export function pruneGeneratedReceiptIds(ids: string[], entries: DonationEntry[]): string[] {
  if (ids.length === 0) return ids;
  const byId = new Map(entries.map(e => [e.id, e]));
  const next = ids.filter(id => {
    const entry = byId.get(id);
    return Boolean(entry && isReceiptEligible(entry) && entry.status !== 'erledigt');
  });
  return next.length === ids.length ? ids : next;
}

/**
 * Vergibt fortlaufende Belegnummern (ZB-JJJJ-NNNN) für noch nicht nummerierte Zuwendungen.
 * Bereits vorhandene Belegnummern bleiben für Zweitschriften unverändert erhalten.
 */
export function assignSequentialReceiptNumbers(
  targetIds: string[],
  allEntries: DonationEntry[],
  year: number = new Date().getFullYear()
): { entries: DonationEntry[]; assignedById: Record<string, string> } {
  const yearPrefix = `ZB-${year}-`;
  let maxSeq = 0;
  for (const item of allEntries) {
    const num = (item.receiptNumber || '').trim();
    if (num.startsWith(yearPrefix)) {
      const seq = Number.parseInt(num.slice(yearPrefix.length), 10);
      if (Number.isFinite(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }

  const targetSet = new Set(targetIds);
  const assignedById: Record<string, string> = {};
  const updated = allEntries.map(entry => {
    if (!targetSet.has(entry.id)) return entry;
    const existing = (entry.receiptNumber || '').trim();
    if (existing) {
      assignedById[entry.id] = existing;
      return entry;
    }
    maxSeq += 1;
    const receiptNumber = `${yearPrefix}${String(maxSeq).padStart(4, '0')}`;
    assignedById[entry.id] = receiptNumber;
    return { ...entry, receiptNumber };
  });

  return { entries: updated, assignedById };
}

/**
 * Prüft zeilenbezogene Pflichtfelder für eine offizielle Zuwendungsbestätigung.
 */
export function getEntryReceiptErrors(entry: DonationEntry): string[] {
  const errors: string[] = [];
  if (!entry.name.trim()) errors.push('Name fehlt');
  if (!entry.street.trim() || !entry.zipCity.trim()) errors.push('Vollständige Anschrift fehlt');
  if (!(entry.amount > 0)) errors.push('Betrag muss > 0 € sein');
  if (entry.type === 'geldspende') {
    if (!entry.date.trim()) {
      errors.push('Spendeneingangsdatum fehlt');
    } else if (!isValidCalendarDateInput(entry.date)) {
      errors.push('Spendeneingangsdatum ungültig (TT.MM.JJJJ)');
    }
  } else {
    const waiverParsed = parseCalendarDate(entry.waiverDate);
    if (!entry.waiverDate.trim()) {
      errors.push('Verzichtsdatum fehlt');
    } else if (!waiverParsed) {
      errors.push('Verzichtsdatum ungültig (TT.MM.JJJJ)');
    }

    if (entry.date.trim()) {
      const claimParsed = parseCalendarDate(entry.date);
      if (!claimParsed) {
        errors.push('Beschluss-/Vertragsdatum ungültig (TT.MM.JJJJ)');
      } else if (waiverParsed && waiverParsed < claimParsed) {
        errors.push('Verzichtsdatum liegt vor dem Beschluss-/Vertragsdatum');
      }
    }
  }
  return errors;
}

/**
 * Prüft stammdatenbezogene Pflichtfelder für offizielle Zuwendungsbestätigungen.
 */
export function getClubSettingsReceiptErrors(clubSettings: ClubInvoiceSettings): string[] {
  const errors: string[] = [];
  if (!clubSettings.clubName.trim() || !clubSettings.addressLine1.trim() || !clubSettings.addressLine2.trim()) {
    errors.push('Vereinsanschrift in Stammdaten unvollständig');
  }
  if (!clubSettings.taxOfficeName.trim() || !clubSettings.taxOfficeNumber.trim() || !clubSettings.taxExemptionDate.trim()) {
    errors.push('Finanzamtsdaten in Stammdaten unvollständig');
  } else if (!isValidCalendarDateInput(clubSettings.taxExemptionDate)) {
    errors.push('Bescheiddatum in Stammdaten ungültig (TT.MM.JJJJ)');
  }
  if (
    clubSettings.taxExemptionType === 'freistellung' &&
    !clubSettings.taxAssessmentPeriod.trim()
  ) {
    errors.push('Veranlagungszeitraum in Stammdaten fehlt');
  }
  if (!clubSettings.charitablePurpose.trim()) {
    errors.push('Begünstigter Zweck in Stammdaten fehlt');
  }
  return errors;
}

/**
 * Prüft auf hinterlegte Muster-/Demo-Stammdaten (Dummy-Steuernummer, Platzhalter-IBAN etc.).
 */
export function isPlaceholderClubIban(iban: string): boolean {
  return normalizeBankIdentifier(iban) === DEFAULT_CLUB_INVOICE_SETTINGS.iban;
}

export function isPlaceholderTaxNumber(taxOfficeNumber: string): boolean {
  return (taxOfficeNumber || '').trim() === DEFAULT_CLUB_INVOICE_SETTINGS.taxOfficeNumber;
}

export function getClubPlaceholderWarnings(clubSettings: ClubInvoiceSettings): string[] {
  const warnings: string[] = [];
  if (isPlaceholderTaxNumber(clubSettings.taxOfficeNumber)) {
    warnings.push(`Muster-Steuernummer (${DEFAULT_CLUB_INVOICE_SETTINGS.taxOfficeNumber})`);
  }
  if (isPlaceholderClubIban(clubSettings.iban)) {
    warnings.push(`Muster-IBAN (${DEFAULT_CLUB_INVOICE_SETTINGS.iban})`);
  }
  if (normalizeBankIdentifier(clubSettings.creditorId) === DEFAULT_CLUB_INVOICE_SETTINGS.creditorId) {
    warnings.push(`Muster-Gläubiger-ID (${DEFAULT_CLUB_INVOICE_SETTINGS.creditorId})`);
  }
  if (clubSettings.presidentName.trim() === DEFAULT_CLUB_INVOICE_SETTINGS.presidentName) {
    warnings.push(`Muster-Vorstandsname (${DEFAULT_CLUB_INVOICE_SETTINGS.presidentName})`);
  }
  return warnings;
}

/**
 * Prüft fehlende oder ungültige Pflichtfelder für die offizielle Zuwendungsbestätigung.
 */
export function getReceiptValidationErrors(
  entry: DonationEntry,
  clubSettings: ClubInvoiceSettings
): string[] {
  return [...getEntryReceiptErrors(entry), ...getClubSettingsReceiptErrors(clubSettings)];
}

/**
 * Prüft das gesetzliche Verfallsdatum des Freistellungs- / § 60a-Bescheids (§ 63 Abs. 5 AO).
 */
export function getTaxExemptionValidityWarning(
  clubSettings: ClubInvoiceSettings,
  referenceDate: Date = new Date()
): string | null {
  const rawDate = (clubSettings.taxExemptionDate || '').trim();
  if (!rawDate) return null;

  const issueDate = parseCalendarDate(rawDate);
  if (!issueDate) {
    return `Achtung (§ 63 Abs. 5 AO): Das hinterlegte Bescheiddatum „${rawDate}“ ist ungültig (bitte TT.MM.JJJJ prüfen).`;
  }

  const normalizedDate = formatDateToGerman(rawDate);
  const maxYears = clubSettings.taxExemptionType === 'feststellung_60a' ? 3 : 5;
  const expiryDate = new Date(issueDate);
  expiryDate.setFullYear(expiryDate.getFullYear() + maxYears);

  const normalizedRefDate = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  if (normalizedRefDate > expiryDate) {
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
  if (intVal >= 1_000_000_000) return String(intVal);

  const millions = Math.floor(intVal / 1_000_000);
  const subMillion = intVal % 1_000_000;
  const thousands = Math.floor(subMillion / 1000);
  const remainder = subMillion % 1000;

  const parts: string[] = [];
  if (millions > 0) {
    parts.push(millions === 1 ? 'eine Million' : `${convertBelow1000(millions, false)} Millionen`);
  }

  let belowMillion = '';
  if (thousands > 0) {
    belowMillion += `${convertBelow1000(thousands, false)}tausend`;
  }
  if (remainder > 0) {
    belowMillion += convertBelow1000(remainder, true);
  }
  if (belowMillion) {
    parts.push(belowMillion);
  }

  return parts.join(' ');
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

// --- Exporte: Auszahlungs-CSV, SEPA-Überweisungs-CSV ---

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
    escapeCsvFormulaCell(e.name),
    DONATION_TYPE_SHORT_LABELS[e.type],
    e.type === 'uebungsleiter' ? '§ 3 Nr. 26 EStG' : e.type === 'ehrenamt' ? '§ 3 Nr. 26a EStG' : 'Spende',
    escapeCsvFormulaCell(e.activity),
    e.amount.toFixed(2).replace('.', ','),
    escapeCsvFormulaCell(normalizeBankIdentifier(e.iban)),
    escapeCsvFormulaCell(normalizeBankIdentifier(e.bic)),
    escapeCsvFormulaCell(formatDateToGerman(e.date)),
    escapeCsvFormulaCell(e.notes),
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
  const defaultYear = String(new Date().getFullYear());
  const senderIban = sanitizeBankCsvCell(normalizeBankIdentifier(clubSettings.iban || ''), true);

  if (settings.format === 'compact') {
    const headers = ['Empfänger', 'IBAN', 'BIC', 'Betrag', 'Verwendungszweck'];
    const rows = exportable.map(e => [
      sanitizeBankCsvCell(e.name),
      sanitizeBankCsvCell(normalizeBankIdentifier(e.iban)),
      sanitizeBankCsvCell(normalizeBankIdentifier(e.bic)),
      e.amount.toFixed(2).replace('.', ','),
      sanitizeBankCsvCell(
        formatTransferText(settings.purposePattern, e, extractYearFromDate(e.billingYear) || defaultYear)
      ).slice(0, 140),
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

  const rows = exportable.map(e => {
    const entryYear = extractYearFromDate(e.billingYear) || defaultYear;
    return [
      sanitizeBankCsvCell(formatTransferText(settings.templateNamePattern, e, entryYear), true).slice(0, 70),
      senderIban,
      sanitizeBankCsvCell(e.name, true),
      sanitizeBankCsvCell(normalizeBankIdentifier(e.iban), true),
      sanitizeBankCsvCell(normalizeBankIdentifier(e.bic), true),
      e.amount.toFixed(2).replace('.', ','),
      sanitizeBankCsvCell(formatTransferText(settings.purposePattern, e, entryYear), true).slice(0, 140),
    ];
  });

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
  const compact: Record<string, unknown> = {
    entryId: payload.entryId,
    name: payload.name,
    type: payload.type,
    amount: payload.amount,
    clubName: payload.clubName,
  };
  const optionalKeys = [
    'activity',
    'billingYear',
    'claimBasis',
    'claimDate',
    'dueDate',
    'clubAddress',
    'recipientEmail',
  ] as const;
  for (const key of optionalKeys) {
    const val = payload[key];
    if (val) compact[key] = val;
  }
  const json = JSON.stringify(compact);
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
  // Datenminimierung (Art. 5 Abs. 1 lit. c DSGVO): Anschrift, E-Mail und IBAN werden nicht im URL-Token kodiert.
  return {
    entryId: entry.id,
    name: entry.name,
    type: entry.type === 'uebungsleiter' ? 'uebungsleiter' : 'ehrenamt',
    amount: entry.amount,
    activity: entry.activity || DONATION_TYPE_SHORT_LABELS[entry.type],
    billingYear: entry.billingYear || '',
    claimBasis: entry.claimBasis || '',
    claimDate: entry.date,
    dueDate: entry.dueDate || '',
    clubName: sanitizeText(clubSettings.clubName) || 'Schalmeienzug Ingoldingen e. V.',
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

function formatWaiverMessageContext(
  entry: DonationEntry,
  clubSettings: ClubInvoiceSettings
): {
  artLabel: string;
  amountStr: string;
  activityPeriod: string;
  legalClubName: string;
} {
  return {
    artLabel: DONATION_TYPE_LABELS[entry.type],
    amountStr: `${entry.amount.toFixed(2).replace('.', ',')} €`,
    activityPeriod: formatActivityAndPeriod(
      entry.activity || DONATION_TYPE_SHORT_LABELS[entry.type],
      entry.billingYear,
      entry.date
    ),
    legalClubName: formatClubLegalName(clubSettings.clubName),
  };
}

/**
 * Erzeugt einen kompakten Begleittext inkl. persönlichem Direkt-Link zum Kopieren
 * (z. B. für Messenger oder manuelle E-Mails).
 */
export function buildWaiverShareText(
  entry: DonationEntry,
  clubSettings: ClubInvoiceSettings,
  waiverUrl: string
): string {
  const { artLabel, amountStr, activityPeriod, legalClubName } = formatWaiverMessageContext(
    entry,
    clubSettings
  );

  return [
    `Hallo ${entry.name.trim()},`,
    '',
    `für deine Tätigkeit (${activityPeriod}) besteht beim ${legalClubName} ein Anspruch über ${amountStr} (${artLabel}).`,
    `Bitte wähle über deinen persönlichen Link zwischen Auszahlung oder freiwilligem Verzicht (Rückspende):`,
    waiverUrl,
  ].join('\n');
}

export function buildTreasurerEmailHref(
  entry: DonationEntry,
  clubSettings: ClubInvoiceSettings,
  waiverUrl: string
): string {
  const { artLabel, amountStr, activityPeriod, legalClubName } = formatWaiverMessageContext(
    entry,
    clubSettings
  );
  const claimBasisText = formatClaimBasis(entry.claimBasis, entry.date);
  const dueDateText = entry.dueDate?.trim() ? formatDateToGerman(entry.dueDate.trim()) : '';
  const subject = `${artLabel}: Erklärung zur Auszahlung oder zum Verzicht auf die Vergütung (${entry.name})`;

  const actionBlock = `Bitte öffne folgenden persönlichen Link, wähle genau eine der beiden Optionen („Auszahlung auf mein Konto“ oder „Freiwilliger Verzicht auf die Auszahlung (Rückspende)“) aus und sende deine Rückmeldung ab:\n${waiverUrl}`;

  const body = [
    `Hallo ${entry.name},`,
    '',
    `für deine Tätigkeit (${activityPeriod}) besteht für dich beim ${legalClubName} ein Anspruch auf:`,
    `• Art: ${artLabel}`,
    `• Tätigkeit / Zeitraum: ${activityPeriod}`,
    ...(claimBasisText !== '—' ? [`• Anspruchsgrundlage: ${claimBasisText}`] : []),
    ...(dueDateText ? [`• Fällig am: ${dueDateText}`] : []),
    `• Betrag: ${amountStr}`,
    '',
    `Du kannst frei entscheiden, ob du dir den Betrag auszahlen lassen möchtest oder freiwillig auf die Auszahlung verzichtest (Rückspende mit Zuwendungsbestätigung).`,
    '',
    actionBlock,
    '',
    `Datenschutzhinweis (Art. 13 DSGVO): Verarbeitung ausschließlich zur Abwicklung dieser Pauschale/Zuwendungsbestätigung (Details auf der Erklärungsseite). Hinweis: Standard-E-Mail ist nicht Ende-zu-Ende-verschlüsselt.`,
    '',
    `Vielen Dank für dein Engagement!`,
    `Mit musikalischen Grüßen`,
    `${legalClubName}`,
  ].join('\n');

  return buildMailtoHref(entry.email || '', subject, body);
}

/**
 * Konservative Längen-Obergrenze für mailto:-URIs in älteren Desktop-Mailprogrammen.
 */
export const MAILTO_SAFE_LENGTH_LIMIT = 1900;

/**
 * Baut einen bereinigten mailto:-Link (entfernt Zeilenumbrüche aus dem Betreff).
 */
export function buildMailtoHref(
  recipientEmail: string,
  subject: string,
  body: string
): string {
  const recipient = encodeURIComponent((recipientEmail || '').trim());
  const cleanSubject = sanitizeText(subject);
  return `mailto:${recipient}?subject=${encodeURIComponent(cleanSubject)}&body=${encodeURIComponent(body)}`;
}

/**
 * Prüft, ob eine nicht-leere, syntaktisch gültige E-Mail-Adresse vorliegt.
 */
export function isValidRequiredEmail(value: string): boolean {
  const clean = (value || '').trim();
  return Boolean(clean) && isValidOptionalEmail(clean);
}

/**
 * Erzeugt den Standard-Betreff für die E-Mail mit einer Zuwendungsbestätigung (Vorabkopie oder Zweitschrift).
 */
export function buildReceiptPreviewEmailSubject(
  entry: DonationEntry,
  clubSettings: ClubInvoiceSettings,
  options?: { isDuplicate?: boolean }
): string {
  const clubName =
    sanitizeText(clubSettings.clubName) || DEFAULT_CLUB_INVOICE_SETTINGS.clubName;
  const receiptPart = entry.receiptNumber?.trim() ? ` (${entry.receiptNumber.trim()})` : '';
  const prefix = options?.isDuplicate ? 'Zweitschrift' : 'Vorabkopie';
  return `${prefix}: Zuwendungsbestätigung${receiptPart} – ${clubName}`;
}

/**
 * Erzeugt den Standard-E-Mail-Text für den Versand der Zuwendungsbestätigung (Vorabkopie oder Zweitschrift).
 */
export function buildReceiptPreviewEmailBody(
  clubSettings: ClubInvoiceSettings,
  options?: { isDuplicate?: boolean }
): string {
  const clubName =
    sanitizeText(clubSettings.clubName) || DEFAULT_CLUB_INVOICE_SETTINGS.clubName;
  if (options?.isDuplicate) {
    return [
      'Guten Tag,',
      'anbei erhalten Sie eine Zweitschrift Ihrer bereits ausgestellten Zuwendungsbestätigung zu Ihren Unterlagen.',
      '',
      'Freundliche Grüße',
      clubName,
    ].join('\n');
  }
  return [
    'Guten Tag,',
    'anbei erhalten Sie Ihre Zuwendungsbestätigung vorab zur Information. Das handschriftlich unterschriebene Original folgt per Post. Bitte bewahren Sie dieses für Ihre Steuerunterlagen auf.',
    '',
    'Freundliche Grüße',
    clubName,
  ].join('\n');
}

/**
 * Baut einen mailto:-Link für den Versand einer Zuwendungsbestätigung.
 */
export function buildReceiptPreviewEmailHref(
  recipientEmail: string,
  subject: string,
  body: string
): string {
  return buildMailtoHref(recipientEmail, subject, body);
}

/**
 * Erzeugt einen einheitlichen Dateinamen für Einzel-Spendenbescheinigungen (Vorabkopie, Zweitschrift oder Original).
 */
export function buildReceiptPdfFileName(
  entry: DonationEntry,
  options?: { isPreviewCopy?: boolean; isDuplicate?: boolean }
): string {
  const safeName =
    (entry.name || '')
      .replace(/[^a-zA-Z0-9äöüÄÖÜß_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'Spender';
  const cleanReceipt = (entry.receiptNumber || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_');
  const receiptPart = cleanReceipt ? `_${cleanReceipt}` : '';
  const prefix = options?.isDuplicate
    ? 'SZI_Zuwendungsbestaetigung_Zweitschrift'
    : options?.isPreviewCopy
      ? 'SZI_Zuwendungsbestaetigung_Vorabkopie'
      : 'SZI_Spendenbescheinigung';
  return `${prefix}_${safeName}${receiptPart}.pdf`;
}
