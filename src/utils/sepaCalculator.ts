import Papa from 'papaparse';
import { FeeRuleSet, DEFAULT_SZI_RULES } from '../types/rules';

export type { FeeRuleSet } from '../types/rules';
export { DEFAULT_SZI_RULES } from '../types/rules';

export interface Member {
  rowIndex: number;
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  status: string;
  birthDate: string;
  age: number | null;
  accountHolder: string;
  iban: string;
  bic: string;
  sepaMandate: string;
  signatureDate: string;
  parent1: string;
  parent2: string;
  partner: string;
  /** @deprecated Nicht mehr genutzt; Ermittlung erfolgt rein über Beziehungen (Lebenspartner, Elternteil, Kontoinhaber) */
  famPayerFlag?: string;
  /** @deprecated Nicht mehr genutzt; Ermittlung erfolgt rein über Beziehungen (Lebenspartner, Elternteil, Kontoinhaber) */
  famMemberFlag?: string;
  boardFunction: string;
  clubFunction: string;
  otherFunction: string;
  maskGroup: string;
  danceGroup: string;
  comment: string;
  resignedDate?: string;
  street?: string;
  zipCity?: string;
  email?: string;
  phone?: string;
  raw: string[];
}

export interface CalculatedMember extends Member {
  fee: number;
  reason: string;
}

export interface PayerGroup {
  payerId: string;
  payerName: string;
  iban: string;
  bic: string;
  mandate: string;
  signatureDate: string;
  totalAmount: number;
  memberCount: number;
  members: CalculatedMember[];
  isFamily: boolean;
  isInvoice?: boolean;
  isStandingOrder?: boolean;
  invoiceFee?: number;
  street?: string;
  zipCity?: string;
  email?: string;
  phone?: string;
  errors: string[];
  warnings: string[];
  isValid: boolean;
  selectedForExport: boolean;
}

export interface UnassignedMember extends Member {
  issue: string;
}

export interface InactiveMember extends Member {
  inactiveType: 'resigned' | 'deceased';
  reasonText: string;
}

export interface ContributionResult {
  payerGroups: PayerGroup[];
  unassignedMembers: UnassignedMember[];
  inactiveMembers: InactiveMember[];
}

/**
 * Alle 26 möglichen Mitglieder-Status-Codes aus der Vereinsverwaltung (zunft.app).
 */
export const MemberStatus = {
  // Aktive Mitglieder
  ACTIVE: 'active',
  PREMIUM: 'premium', // Aktiv (50%)
  LIMITED: 'limited', // Aktiv (Limitiert)
  TWEN: 'twen', // Jungaktiv
  TEEN: 'teen', // Jugend
  CHILD: 'child', // Kind
  INFANT: 'infant', // Kleinkind

  // Passive Mitglieder
  PASSIVE: 'passive', // Passiv
  PPREM: 'pprem', // Passiv (EM)
  PLIMIT: 'plimit', // Passiv (Limitiert)
  PTWEN: 'ptwen', // Passiv (Jungaktiv)
  PTEEN: 'pteen', // Passiv (Jugend)
  PKID: 'pkid', // Passiv (Kind)
  PINFANT: 'pinfant', // Passiv (Kleinkind)
  SENIOR: 'senior', // Rentner

  // Gast-Mitglieder
  GUEST: 'guest', // Gast
  GPREM: 'gprem', // Gast (Premium)
  GLIMIT: 'glimit', // Gast (Limitiert)
  GTWEN: 'gtwen', // Gast (Jungaktiv)
  GTEEN: 'gteen', // Gast (Jugend)
  GKID: 'gkid', // Gast (Kind)
  GINFANT: 'ginfant', // Gast (Kleinkind)

  // Förderer / Ehrenmitglied
  SPONSOR: 'sponsor', // Förderer

  // Temporär / Inaktiv
  TEMP: 'temp', // Temporär
  RESIGNED: 'resigned', // Ausgeschieden
  DECEASED: 'deceased', // Verstorben
} as const;

export type MemberStatusCode = (typeof MemberStatus)[keyof typeof MemberStatus] | string;

/**
 * TypeScript Enum-Äquivalent für MemberStatus.
 */
export enum MemberStatusEnum {
  PREMIUM = 'premium',
  ACTIVE = 'active',
  LIMITED = 'limited',
  INFANT = 'infant',
  CHILD = 'child',
  TEEN = 'teen',
  TWEN = 'twen',
  PASSIVE = 'passive',
  PPREM = 'pprem',
  PLIMIT = 'plimit',
  PINFANT = 'pinfant',
  PKID = 'pkid',
  PTEEN = 'pteen',
  PTWEN = 'ptwen',
  GUEST = 'guest',
  GPREM = 'gprem',
  GLIMIT = 'glimit',
  GINFANT = 'ginfant',
  GKID = 'gkid',
  GTEEN = 'gteen',
  GTWEN = 'gtwen',
  SENIOR = 'senior',
  SPONSOR = 'sponsor',
  TEMP = 'temp',
  RESIGNED = 'resigned',
  DECEASED = 'deceased',
}

/**
 * Klarnamen / Labels aller 26 Status-Codes gem. offizieller Konfiguration.
 */
export const MEMBER_STATUS_LABELS: Record<string, string> = {
  [MemberStatus.PREMIUM]: 'Aktiv (50%)',
  [MemberStatus.ACTIVE]: 'Aktiv',
  [MemberStatus.LIMITED]: 'Aktiv (Limitiert)',
  [MemberStatus.INFANT]: 'Kleinkind',
  [MemberStatus.CHILD]: 'Kind',
  [MemberStatus.TEEN]: 'Jugend',
  [MemberStatus.TWEN]: 'Jungaktiv',

  [MemberStatus.PASSIVE]: 'Passiv',
  [MemberStatus.PPREM]: 'Passiv (EM)',
  [MemberStatus.PLIMIT]: 'Passiv (Limitiert)',
  [MemberStatus.PINFANT]: 'Passiv (Kleinkind)',
  [MemberStatus.PKID]: 'Passiv (Kind)',
  [MemberStatus.PTEEN]: 'Passiv (Jugend)',
  [MemberStatus.PTWEN]: 'Passiv (Jungaktiv)',
  [MemberStatus.SENIOR]: 'Rentner',

  [MemberStatus.GUEST]: 'Gast',
  [MemberStatus.GPREM]: 'Gast (Premium)',
  [MemberStatus.GLIMIT]: 'Gast (Limitiert)',
  [MemberStatus.GINFANT]: 'Gast (Kleinkind)',
  [MemberStatus.GKID]: 'Gast (Kind)',
  [MemberStatus.GTEEN]: 'Gast (Jugend)',
  [MemberStatus.GTWEN]: 'Gast (Jungaktiv)',

  [MemberStatus.SPONSOR]: 'Förderer',
  [MemberStatus.TEMP]: 'Temporär',
  [MemberStatus.RESIGNED]: 'Ausgeschieden',
  [MemberStatus.DECEASED]: 'Verstorben',
};

/**
 * Status-Codes aktiver Musiker / Mitwirkender.
 */
export const ACTIVE_STATUS_CODES: ReadonlySet<string> = new Set([
  MemberStatus.ACTIVE,
  MemberStatus.PREMIUM,
  MemberStatus.LIMITED,
  MemberStatus.TWEN,
  MemberStatus.TEEN,
  MemberStatus.CHILD,
  MemberStatus.INFANT,
]);

/**
 * Status-Codes erwachsener Aktiver (Vollbeitrag 25 € als Einzelzahler).
 */
export const ADULT_ACTIVE_STATUS_CODES: ReadonlySet<string> = new Set([
  MemberStatus.ACTIVE,
  MemberStatus.PREMIUM,
  MemberStatus.LIMITED,
  MemberStatus.TWEN,
]);

/**
 * Status-Codes passiver Mitglieder (12 € als Einzelzahler).
 */
export const PASSIVE_STATUS_CODES: ReadonlySet<string> = new Set([
  MemberStatus.PASSIVE,
  MemberStatus.PLIMIT,
  MemberStatus.PINFANT,
  MemberStatus.PKID,
  MemberStatus.PTEEN,
  MemberStatus.PTWEN,
  MemberStatus.SENIOR,
]);

/**
 * Status-Codes für Kinder und Jugendliche (< 18 Jahre beitragsfrei).
 */
export const CHILD_YOUTH_STATUS_CODES: ReadonlySet<string> = new Set([
  MemberStatus.INFANT,
  MemberStatus.CHILD,
  MemberStatus.TEEN,
  MemberStatus.PINFANT,
  MemberStatus.PKID,
  MemberStatus.PTEEN,
  MemberStatus.GINFANT,
  MemberStatus.GKID,
  MemberStatus.GTEEN,
]);

/**
 * Status-Codes für Gast-Mitglieder.
 */
export const GUEST_STATUS_CODES: ReadonlySet<string> = new Set([
  MemberStatus.GUEST,
  MemberStatus.GPREM,
  MemberStatus.GLIMIT,
  MemberStatus.GINFANT,
  MemberStatus.GKID,
  MemberStatus.GTEEN,
  MemberStatus.GTWEN,
]);

/**
 * Reverse-Mapping von lesbaren Klartext-Status (kleingeschrieben) auf die kanonischen Status-Codes.
 */
const STATUS_LABEL_TO_CODE: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(MEMBER_STATUS_LABELS).map(([code, label]) => [label.toLowerCase().trim(), code])
  ),
  'ausgetreten': MemberStatus.RESIGNED,
  'gekündigt': MemberStatus.RESIGNED,
  'gekuendigt': MemberStatus.RESIGNED,
};

/**
 * Normalisiert einen Status-Wert (egal ob technischer Code wie "pkid" oder Klartext wie "Passiv (Kind)")
 * auf den kanonischen kleingeschriebenen Status-Code.
 */
export function normalizeMemberStatus(status: string): string {
  const clean = (status || '').toLowerCase().trim();
  if (!clean) return '';
  return STATUS_LABEL_TO_CODE[clean] || clean;
}

/**
 * Gibt die lesbare Bezeichnung für einen Status-Code zurück.
 */
export function getMemberStatusLabel(status: string): string {
  const clean = normalizeMemberStatus(status);
  return MEMBER_STATUS_LABELS[clean] || status || 'Unbekannt';
}

/**
 * Prüft, ob ein Status als aktiv gilt.
 */
export function isActiveStatus(status: string, rules?: FeeRuleSet): boolean {
  const rawLower = (status || '').toLowerCase().trim();
  const clean = normalizeMemberStatus(status);
  if (rules?.statusClassifications?.activeCodes) {
    const list = rules.statusClassifications.activeCodes.map(c => c.toLowerCase().trim());
    return list.includes(rawLower) || list.includes(clean) || (clean === 'aktiv' && list.includes('active'));
  }
  return ACTIVE_STATUS_CODES.has(clean) || clean === 'aktiv';
}

/**
 * Prüft, ob ein Status als passiv gilt.
 */
export function isPassiveStatus(status: string, rules?: FeeRuleSet): boolean {
  const rawLower = (status || '').toLowerCase().trim();
  const clean = normalizeMemberStatus(status);
  if (rules?.statusClassifications?.passiveCodes) {
    const list = rules.statusClassifications.passiveCodes.map(c => c.toLowerCase().trim());
    return list.includes(rawLower) || list.includes(clean) || (clean === 'passiv' && list.includes('passive'));
  }
  return PASSIVE_STATUS_CODES.has(clean) || clean === 'passiv';
}

/**
 * Prüft, ob ein Status auf ein Kind oder einen Jugendlichen hinweist.
 */
export function isChildOrYouthStatus(status: string): boolean {
  const clean = normalizeMemberStatus(status);
  return CHILD_YOUTH_STATUS_CODES.has(clean) || clean.includes('kind') || clean.includes('jugend');
}

/**
 * Prüft, ob ein Status ein Gast-Status ist.
 */
export function isGuestStatus(status: string): boolean {
  const clean = normalizeMemberStatus(status);
  return GUEST_STATUS_CODES.has(clean) || clean.startsWith('gast');
}

/**
 * Prüft, ob ein IBAN-Feld den Vermerk "Per Rechnung" enthält.
 */
export function isInvoicePayer(iban: string): boolean {
  if (!iban) return false;
  const clean = iban.toLowerCase().replace(/\s+/g, '');
  return clean.includes('rechnung');
}

/**
 * Prüft, ob ein IBAN-Feld den Vermerk "DAUERAUFTRAG" enthält (Selbstzahler via Dauerauftrag in zunft.app).
 */
export function isStandingOrderPayer(iban: string): boolean {
  if (!iban) return false;
  const clean = iban.toLowerCase().replace(/\s+/g, '');
  return clean.includes('dauerauftrag');
}

/**
 * Normalisiert IBAN, BIC oder Gläubiger-ID (entfernt Leer- und unsichtbare Steuerzeichen, Großbuchstaben).
 */
export function normalizeBankIdentifier(value: string): string {
  return (value || '').replace(/[\s\u200B-\u200D\uFEFF]+/g, '').toUpperCase();
}

function computeMod97(alphanumeric: string): number {
  const digits = alphanumeric
    .split('')
    .map(ch => {
      const code = ch.charCodeAt(0);
      return code >= 65 && code <= 90 ? (code - 55).toString() : ch;
    })
    .join('');

  let remainder = 0;
  for (let i = 0; i < digits.length; i += 7) {
    const chunk = remainder.toString() + digits.substring(i, i + 7);
    remainder = parseInt(chunk, 10) % 97;
  }
  return remainder;
}

/**
 * Validiert eine IBAN per Modulo 97 (ISO 7064).
 * Deutsche IBANs müssen genau 22 Zeichen lang sein und mit DE beginnen.
 * Bei ausländischen IBANs wird die internationale MOD-97-Prüfziffer validiert.
 */
export function isValidIBAN(iban: string): boolean {
  if (!iban) return false;
  const clean = normalizeBankIdentifier(iban);
  if (isInvoicePayer(clean) || isStandingOrderPayer(clean)) return true;

  if (clean.length < 15 || clean.length > 34) return false;
  if (clean.startsWith('DE') && clean.length !== 22) return false;
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]+$/.test(clean)) return false;

  const rearranged = clean.slice(4) + clean.slice(0, 4);
  return computeMod97(rearranged) === 1;
}

/**
 * Validiert eine SEPA-Gläubiger-Identifikationsnummer (Creditor Identifier) gemäß ISO 13616 / MOD-97.
 * Deutsche Gläubiger-IDs sind exakt 18 Zeichen lang (DE + 2 Prüfziffern + 3 Zeichen Geschäftsbereich + 11 Ziffern).
 */
export function isValidCreditorId(creditorId: string): boolean {
  if (!creditorId) return false;
  const clean = normalizeBankIdentifier(creditorId);
  if (clean.length < 8 || clean.length > 35) return false;
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{3}[A-Z0-9]+$/.test(clean)) return false;
  if (clean.startsWith('DE') && !/^DE[0-9]{2}[A-Z0-9]{3}[0-9]{11}$/.test(clean)) return false;

  // Geschäftsbereichskennzeichen (Position 4..6, z. B. ZZZ) bleibt bei der MOD-97-Prüfziffer außen vor
  const withoutBusinessCode = clean.slice(0, 4) + clean.slice(7);
  const rearranged = withoutBusinessCode.slice(4) + withoutBusinessCode.slice(0, 4);
  return computeMod97(rearranged) === 1;
}

/**
 * Maskiert eine IBAN aus Datenschutzgründen (z. B. für Beamer-Präsentationen oder Screenshots).
 * Zeigt die ersten 4 Zeichen (Ländercode & Prüfziffer) und die letzten 4 Ziffern an.
 * Beispiel: DE23100000001234567890 -> DE23 •••• •••• 7890
 */
export function maskIBAN(iban: string): string {
  if (!iban) return '';
  const clean = iban.trim().replace(/\s+/g, '');
  if (isInvoicePayer(clean) || isStandingOrderPayer(clean)) return iban;
  if (clean.length <= 8) return clean;
  const start = clean.slice(0, 4);
  const end = clean.slice(-4);
  return `${start} •••• •••• ${end}`;
}

/**
 * Standard-Stichtag für Altersberechnungen (15. April des aktuellen bzw. angegebenen Jahres, analog Aufnahmeantrag).
 */
export const DEFAULT_CUTOFF_DAY = 15;
export const DEFAULT_CUTOFF_MONTH = 3; // April (0-indexiert)

export function getDefaultCutoffDate(year: number = new Date().getFullYear()): Date {
  return new Date(year, DEFAULT_CUTOFF_MONTH, DEFAULT_CUTOFF_DAY);
}

/**
 * Berechnet das Alter basierend auf einem Geburtsdatum (DD.MM.YYYY oder YYYY-MM-DD)
 * bezogen auf das Stichtagsdatum (standardmäßig 15.04. des aktuellen Kalenderjahres).
 */
export function calculateAge(birthDateStr: string, referenceDate: Date = getDefaultCutoffDate()): number | null {
  if (!birthDateStr) return null;
  const clean = birthDateStr.trim();
  let day: number, month: number, year: number;

  if (clean.includes('.')) {
    const parts = clean.split('.');
    if (parts.length < 3) return null;
    day = parseInt(parts[0], 10);
    month = parseInt(parts[1], 10);
    year = parseInt(parts[2], 10);
  } else if (clean.includes('-')) {
    const parts = clean.split('-');
    if (parts.length < 3) return null;
    year = parseInt(parts[0], 10);
    month = parseInt(parts[1], 10);
    day = parseInt(parts[2], 10);
  } else {
    return null;
  }

  if (isNaN(day) || isNaN(month) || isNaN(year)) return null;

  const birthDate = new Date(year, month - 1, day);
  let age = referenceDate.getFullYear() - birthDate.getFullYear();
  const m = referenceDate.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && referenceDate.getDate() < birthDate.getDate())) {
    age--;
  }
  return age;
}

/**
 * Normalisiert Namen zum Vergleichen (z.B. "Mustermann, Max" <-> "Max Mustermann").
 */
export function normalizeName(str: string): string {
  if (!str) return '';
  return str
    .toLowerCase()
    .replace(/[,;]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .sort()
    .join(' ');
}

/**
 * Prüft, ob ein Mitglied ein beitragsbefreites Ehrenamt (z.B. Ehrenvorstand, Ehrenamtsinhaber)
 * oder Ehrenmitglied ist (§ 1 Abs. 6 Beitragsordnung).
 * Reguläre Vorstandsmitglieder (1./2. Vorstand, Schriftführerin, Kassier, Beisitzer etc.)
 * sind NICHT beitragsfrei und zahlen den regulären Mitgliedsbeitrag.
 */
export function isHonoraryMember(member: Member, rules?: FeeRuleSet): boolean {
  const rawLower = (member.status || '').toLowerCase().trim();
  const statusClean = normalizeMemberStatus(member.status);
  if (rules?.statusClassifications?.honoraryCodes) {
    const honoraryCodes = new Set(rules.statusClassifications.honoraryCodes.map(c => c.toLowerCase().trim()));
    if (honoraryCodes.has(rawLower) || honoraryCodes.has(statusClean)) return true;
  } else {
    const defaultCodes = new Set([MemberStatus.PPREM, MemberStatus.SPONSOR, 'pprem', 'sponsor', 'ehrenmitglied', 'honorary']);
    if (defaultCodes.has(rawLower) || defaultCodes.has(statusClean)) return true;
  }

  const fields = [
    member.boardFunction,
    member.clubFunction,
    member.otherFunction,
  ];

  const keywords = rules?.exemptions?.honoraryKeywords && rules.exemptions.honoraryKeywords.length > 0
    ? rules.exemptions.honoraryKeywords.map(k => k.toLowerCase().trim())
    : [
        'ehren',
        'honorary',
        'ehrenvorstand',
        'ehrendirigent',
        'ehrenmitglied',
        'ehrenamtsinhaber',
        'ehrenvorsitz',
      ];

  const hasHonoraryRole = fields.some(f => {
    if (!f) return false;
    const lower = f.toLowerCase().trim();
    return keywords.some(k => lower.includes(k));
  });

  if (hasHonoraryRole) return true;

  if (member.comment) {
    const commentLower = member.comment.toLowerCase().trim();
    if (keywords.some(k => commentLower.includes(k))) {
      return true;
    }
  }

  return false;
}

/** Abwärtskompatibler Alias */
export const isHonoraryBoard = isHonoraryMember;

/**
 * Ermittelt das effektive Austrittsdatum aus `resignedDate` bzw. (nur bei manuell
 * konstruierten Legacy-Objekten ohne gesetztes `resignedDate`) aus Rohindex [5].
 */
function getEffectiveResignedDate(member: Member): string {
  if (member.resignedDate !== undefined) {
    return member.resignedDate.trim();
  }
  const rawCol5 = member.raw?.[5]?.trim() ?? '';
  const streetClean = (member.street ?? '').trim();
  if (!rawCol5 || rawCol5 === '0' || rawCol5 === streetClean) {
    return '';
  }
  return rawCol5;
}

/**
 * Prüft, ob ein Mitglied ausgetreten / gekündigt ist.
 */
export function isResigned(member: Member): boolean {
  const status = normalizeMemberStatus(member.status);
  const comment = (member.comment || '').toLowerCase().trim();
  const resignedStr = getEffectiveResignedDate(member);
  const hasResignedDate = resignedStr.length > 0 && resignedStr !== '0';

  return (
    status === MemberStatus.RESIGNED ||
    status === 'resigned' ||
    status === 'ausgeschieden' ||
    status.includes('ausgetret') ||
    status.includes('austritt') ||
    status.includes('gekündigt') ||
    status.includes('gekuendigt') ||
    status.includes('inaktiv') ||
    status.includes('retired') ||
    status.includes('ehemalig') ||
    comment.includes('ausgetret') ||
    comment.includes('austritt') ||
    comment.includes('gekündigt') ||
    comment.includes('gekuendigt') ||
    hasResignedDate
  );
}

/**
 * Prüft, ob ein Mitglied verstorben ist.
 */
export function isDeceased(member: Member): boolean {
  const status = normalizeMemberStatus(member.status);
  const comment = (member.comment || '').toLowerCase().trim();
  return (
    status === MemberStatus.DECEASED ||
    status === 'deceased' ||
    status === 'verstorben' ||
    comment.includes('verstorben')
  );
}

/**
 * Prüft, ob ein Mitglied inaktiv ist (gekündigt/ausgetreten oder verstorben).
 */
export function isInactiveMember(member: Member): boolean {
  return isResigned(member) || isDeceased(member);
}

/**
 * Parst die Roh-CSV und überführt die Zeilen in ein typisiertes Format.
 */
export function parseMembersCSV(csvText: string, referenceDate: Date = getDefaultCutoffDate()): Member[] {
  // BOM (Byte Order Mark, \uFEFF) am Anfang entfernen
  const cleanCsv = csvText.replace(/^\uFEFF/, '').trim();
  const result = Papa.parse<string[]>(cleanCsv, {
    header: false,
    skipEmptyLines: true,
  });

  if (!result.data || result.data.length === 0) {
    throw new Error('Die CSV-Datei enthält keine ausreichenden Datenzeilen.');
  }

  const headerRow = result.data[0].map(h => (h || '').replace(/^\uFEFF/, '').trim());
  const headerRowLower = headerRow.map(h => h.toLowerCase());

  const hasHeaderRow = headerRowLower.some(h =>
    ['mitgliedsnummer', 'status', 'nachname', 'vorname', 'iban'].includes(h)
  );
  const rows = hasHeaderRow ? result.data.slice(1) : result.data;

  if (rows.length === 0) {
    throw new Error('Die CSV-Datei enthält keine ausreichenden Datenzeilen.');
  }

  let parent1Idx = -1;
  let parent2Idx = -1;
  if (hasHeaderRow) {
    headerRowLower.forEach((col, idx) => {
      if (col === 'elternteil') {
        if (parent1Idx === -1) parent1Idx = idx;
        else if (parent2Idx === -1) parent2Idx = idx;
      }
    });
  } else {
    parent1Idx = 26;
    parent2Idx = 27;
  }

  const getCol = (row: string[], colName: string, fallbackIdx = -1): string => {
    if (hasHeaderRow) {
      const idx = headerRowLower.indexOf(colName.toLowerCase());
      if (idx !== -1 && row[idx] !== undefined) return (row[idx] || '').trim();
    } else if (fallbackIdx !== -1 && row[fallbackIdx] !== undefined) {
      return (row[fallbackIdx] || '').trim();
    }
    return '';
  };

  const parsedMembers = rows.map((r, rowIndex) => {
    const memberId = getCol(r, 'Mitgliedsnummer', 0);
    const firstName = getCol(r, 'Vorname', 8);
    const lastName = getCol(r, 'Nachname', 7);
    const status = normalizeMemberStatus(getCol(r, 'Status', 6));
    const birthDate = getCol(r, 'Geburtsdatum', 11);
    const age = calculateAge(birthDate, referenceDate);

    const accountHolder = getCol(r, 'Kontoinhaber', 21);
    const rawIban = getCol(r, 'IBAN', 22);
    const isSpecialIban = isInvoicePayer(rawIban) || isStandingOrderPayer(rawIban);
    const iban = isSpecialIban ? rawIban.trim() : normalizeBankIdentifier(rawIban);
    const bic = normalizeBankIdentifier(getCol(r, 'BIC', 23));
    const sepaMandate = getCol(r, 'SEPA-Mandat', 24);
    const signatureDate = getCol(r, 'Unterschriftsdatum', 25);

    const parent1 = parent1Idx !== -1 && r[parent1Idx] !== undefined ? r[parent1Idx].trim() : '0';
    const parent2 = parent2Idx !== -1 && r[parent2Idx] !== undefined ? r[parent2Idx].trim() : '0';
    const partner = getCol(r, 'Lebenspartner', 28) || '0';

    const famPayerFlag = getCol(r, 'Familienbeitrag (Zahler)', 35) || '0';
    const famMemberFlag = getCol(r, 'Familienbeitrag', 36) || '0';

    const boardFunction = getCol(r, 'Funktion Vorstandschaft', 18);
    const clubFunction = getCol(r, 'Funktion im Verein', 19);
    const otherFunction = getCol(r, 'Sonstige Funktion', 20);

    const maskGroup = getCol(r, 'Maskengruppe', 31);
    const danceGroup = getCol(r, 'Tanzgruppe', 33) || getCol(r, 'Dienstgruppe');
    const comment =
      [getCol(r, 'Kommentar', 41), getCol(r, 'Kommentar (App)')]
        .filter(Boolean)
        .join(' | ');
    const resignedDate =
      getCol(r, 'Ausgetreten seit (Import)') ||
      getCol(r, 'Ausgetreten seit') ||
      getCol(r, 'Austrittsdatum') ||
      getCol(r, 'Ausgetreten am') ||
      getCol(r, 'Kündigungsdatum') ||
      getCol(r, 'Austritt') ||
      (!hasHeaderRow && r[5] !== undefined ? r[5].trim() : '');

    const street =
      getCol(r, 'Straße & Nr', 9) ||
      getCol(r, 'Strasse & Nr') ||
      getCol(r, 'Straße') ||
      getCol(r, 'Strasse');
    const zipCity =
      getCol(r, 'PLZ & Ort', 10) ||
      getCol(r, 'PLZ Ort') ||
      getCol(r, 'Ort');
    const email =
      getCol(r, 'Email', 14) ||
      getCol(r, 'E-Mail') ||
      getCol(r, 'Email (offiziell)');
    const phone =
      getCol(r, 'Telefonnummer', 12) ||
      getCol(r, 'Handynummer', 13);

    return {
      rowIndex: rowIndex + 2,
      id: memberId,
      firstName,
      lastName,
      fullName: `${firstName} ${lastName}`.trim(),
      status,
      birthDate,
      age,
      accountHolder,
      iban,
      bic,
      sepaMandate,
      signatureDate,
      parent1,
      parent2,
      partner,
      famPayerFlag,
      famMemberFlag,
      boardFunction,
      clubFunction,
      otherFunction,
      maskGroup,
      danceGroup,
      comment,
      resignedDate,
      street,
      zipCity,
      email,
      phone,
      raw: r,
    };
  });

  return resolveRelationReferences(parsedMembers);
}

function hasPayerCredentials(m: Member): boolean {
  const isInvoice = isInvoicePayer(m.iban);
  const isStandingOrder = isStandingOrderPayer(m.iban);
  const hasValidIban = m.iban.length > 0;
  const hasMandate = m.sepaMandate.length > 0 && m.sepaMandate.toLowerCase() !== 'n.a.';
  return isInvoice || isStandingOrder || (hasValidIban && hasMandate);
}

/**
 * Löst Namensreferenzen in parent1, parent2 und partner auf die jeweilige Mitgliedsnummer (id) auf,
 * falls die Export-CSV Namen statt Mitgliedsnummern enthält.
 * Bereits gültige Mitgliedsnummern bleiben unverändert.
 */
export function resolveRelationReferences(members: Member[]): Member[] {
  const idMap = new Map<string, Member>();
  const nameMap = new Map<string, Member[]>();

  members.forEach(m => {
    if (m.id) idMap.set(m.id, m);
    const norm = normalizeName(m.fullName);
    if (norm) {
      const list = nameMap.get(norm) || [];
      list.push(m);
      nameMap.set(norm, list);
    }
  });

  const resolveRef = (ref: string, self: Member, role: 'parent' | 'partner'): string => {
    const clean = (ref || '').trim();
    if (!clean || clean === '0') return clean || '0';
    if (idMap.has(clean)) return clean;

    const normRef = normalizeName(clean);
    if (!normRef) return clean;

    const candidates = (nameMap.get(normRef) || []).filter(c => Boolean(c.id) && c.id !== self.id);
    if (candidates.length === 0) return clean;

    const livingCandidates = candidates.filter(c => !isInactiveMember(c));
    const pool = livingCandidates.length > 0 ? livingCandidates : candidates;

    if (role === 'parent') {
      // Ein Elternteil kann nicht gleich alt oder jünger als das Kind sein
      const agePlausible = pool.filter(
        c => self.age === null || c.age === null || c.age > self.age
      );
      if (agePlausible.length === 0) return clean;
      if (agePlausible.length === 1) return agePlausible[0].id;

      const olderPayer = agePlausible.find(
        c => self.age !== null && c.age !== null && c.age > self.age && hasPayerCredentials(c)
      );
      if (olderPayer) return olderPayer.id;

      const olderOrPayer = agePlausible.find(
        c => (self.age !== null && c.age !== null && c.age > self.age) || hasPayerCredentials(c)
      );
      if (olderOrPayer) return olderOrPayer.id;

      return agePlausible[0].id;
    }

    if (pool.length === 1) return pool[0].id;

    const mutual = pool.find(c => {
      const cPartnerNorm = normalizeName(c.partner);
      return c.partner === self.id || (Boolean(cPartnerNorm) && cPartnerNorm === normalizeName(self.fullName));
    });
    if (mutual) return mutual.id;

    const adultOrPayer = pool.find(c => hasPayerCredentials(c) || (c.age !== null && c.age >= 18));
    if (adultOrPayer) return adultOrPayer.id;

    return pool[0].id;
  };

  return members.map(m => {
    const parent1 = resolveRef(m.parent1, m, 'parent');
    const parent2 = resolveRef(m.parent2, m, 'parent');
    const partner = resolveRef(m.partner, m, 'partner');

    if (parent1 === m.parent1 && parent2 === m.parent2 && partner === m.partner) {
      return m;
    }
    return {
      ...m,
      parent1,
      parent2,
      partner,
    };
  });
}

/**
 * Hauptberechnung: Gruppierung der Zahler und Berechnung der Beiträge.
 */
export function processContributions(
  members: Member[],
  rules: FeeRuleSet = DEFAULT_SZI_RULES
): ContributionResult {
  const currentRules = rules || DEFAULT_SZI_RULES;
  const childMaxAge = currentRules.ageThresholds.familyChildMaxAge;
  const youthMaxAge = currentRules.ageThresholds.youthExemptMaxAge;
  const singleRates = currentRules.rates.single;
  const familyRates = currentRules.rates.family;

  const resolvedMembers = resolveRelationReferences(members);

  const memberMap = new Map<string, Member>();
  resolvedMembers.forEach(m => memberMap.set(m.id, m));

  const payers: Member[] = [];
  const nonPayers: Member[] = [];

  resolvedMembers.forEach(m => {
    if (hasPayerCredentials(m)) {
      payers.push(m);
    } else {
      nonPayers.push(m);
    }
  });

  const payerGroups = new Map<string, { payer: Member; members: Member[]; assignedMemberIds: Set<string> }>();
  payers.forEach(p => {
    payerGroups.set(p.id, {
      payer: p,
      members: [p],
      assignedMemberIds: new Set([p.id]),
    });
  });

  const unassignedMembers: UnassignedMember[] = [];
  const inactiveMembers: InactiveMember[] = [];

  // Alle gekündigten und verstorbenen Mitglieder erfassen
  resolvedMembers.forEach(m => {
    if (isInactiveMember(m)) {
      const resignedDateStr = getEffectiveResignedDate(m);
      inactiveMembers.push({
        ...m,
        inactiveType: isDeceased(m) ? 'deceased' : 'resigned',
        reasonText: isDeceased(m)
          ? 'Verstorben (kein Beitragseinzug)'
          : (resignedDateStr && resignedDateStr !== '0'
              ? `Ausgetreten seit ${resignedDateStr} (kein Beitragseinzug)`
              : 'Gekündigt / Ausgetreten (kein Beitragseinzug)'),
      });
    }
  });

  // Ehrenmitglieder ohne eigene IBAN/Mandat sind nicht beitragspflichtig (0 €).
  // Wenn sie keinem bestehenden Zahler als Partner oder Kind zugeordnet sind,
  // bilden sie eine eigene beitragsfreie Zahlergruppe (ohne Fehler/Warnung).
  const remainingNonPayers: Member[] = [];
  nonPayers.forEach(m => {
    if (isHonoraryMember(m, currentRules) && !isInactiveMember(m)) {
      const isPartnerOfExistingPayer = Boolean(
        (m.partner && m.partner !== '0' && payerGroups.has(m.partner)) ||
        Array.from(payerGroups.values()).some(g => g.payer.partner === m.id)
      );
      const isChildOfExistingPayer = Boolean(
        (m.parent1 && m.parent1 !== '0' && payerGroups.has(m.parent1)) ||
        (m.parent2 && m.parent2 !== '0' && payerGroups.has(m.parent2))
      );
      if (!isPartnerOfExistingPayer && !isChildOfExistingPayer) {
        payerGroups.set(m.id, {
          payer: m,
          members: [m],
          assignedMemberIds: new Set([m.id]),
        });
        return;
      }
    }
    remainingNonPayers.push(m);
  });

  remainingNonPayers.forEach(m => {
    let matchedPayerId: string | null = null;
    const isOverMaxAgeActiveOrPassive =
      !isInactiveMember(m) &&
      !isHonoraryMember(m, currentRules) &&
      m.age !== null &&
      m.age >= childMaxAge;

    // Partner-Zuordnung (bidirektional):
    let partnerPayerId: string | null = null;
    if (m.partner && m.partner !== '0' && payerGroups.has(m.partner)) {
      partnerPayerId = m.partner;
    } else {
      for (const [payerId, group] of payerGroups.entries()) {
        if (group.payer.partner === m.id) {
          partnerPayerId = payerId;
          break;
        }
      }
    }
    const isPartnerMatch = partnerPayerId !== null;

    if (isOverMaxAgeActiveOrPassive) {
      if (isPartnerMatch) {
        matchedPayerId = partnerPayerId;
      }
      // Wenn aktiv/passiv, >= Höchstalter und kein Lebenspartner: Herauslösung aus dem Familienbeitrag (§ 2 Beitragsordnung)
    } else {
      if (isPartnerMatch) {
        matchedPayerId = partnerPayerId;
      } else if (m.parent1 && m.parent1 !== '0' && payerGroups.has(m.parent1)) {
        matchedPayerId = m.parent1;
      } else if (m.parent2 && m.parent2 !== '0' && payerGroups.has(m.parent2)) {
        matchedPayerId = m.parent2;
      }

      // Falls Elternteil nicht selbst Zahler ist, aber bereits einer Zahlgruppe angehört
      if (!matchedPayerId) {
        for (const [payerId, group] of payerGroups.entries()) {
          const parent1InGroup = Boolean(m.parent1 && m.parent1 !== '0' && group.assignedMemberIds.has(m.parent1));
          const parent2InGroup = Boolean(m.parent2 && m.parent2 !== '0' && group.assignedMemberIds.has(m.parent2));
          if (parent1InGroup || parent2InGroup) {
            matchedPayerId = payerId;
            break;
          }
        }
      }

      if (!matchedPayerId) {
        const p1 = memberMap.get(m.parent1);
        const p2 = memberMap.get(m.parent2);
        if (p1 && p1.partner && payerGroups.has(p1.partner)) {
          matchedPayerId = p1.partner;
        } else if (p2 && p2.partner && payerGroups.has(p2.partner)) {
          matchedPayerId = p2.partner;
        }
      }

      if (!matchedPayerId && m.accountHolder) {
        const normHolder = normalizeName(m.accountHolder);
        for (const [payerId, group] of payerGroups.entries()) {
          const p = group.payer;
          const normPayerHolder = normalizeName(p.accountHolder);
          const normPayerName = normalizeName(p.fullName);
          if (normHolder === normPayerHolder || normHolder === normPayerName) {
            matchedPayerId = payerId;
            break;
          }
        }
      }
    }

    if (matchedPayerId && payerGroups.has(matchedPayerId)) {
      const group = payerGroups.get(matchedPayerId)!;
      group.members.push(m);
      group.assignedMemberIds.add(m.id);
    } else {
      // Gekündigte/verstorbene Mitglieder sowie beitragsfreie Ehrenmitglieder ohne Zahler
      // sind KEIN Fehler/Problem und erzeugen keine Warnung/Unassigned-Eintrag.
      if (!isInactiveMember(m) && !isHonoraryMember(m, currentRules)) {
        const isChildWithAge18 = isChildOrYouthStatus(m.status) && m.age !== null && m.age >= youthMaxAge;
        let issue = isOverMaxAgeActiveOrPassive
          ? `Mitglied ist ≥ ${childMaxAge} Jahre alt ohne eigene IBAN (neue Mitgliedschaft erforderlich gem. § 2 Beitragsordnung).`
          : 'Kein Zahler mit gültiger IBAN/Mandat zugeordnet.';
        if (isChildWithAge18) {
          issue += ` (Hinweis: Status „${getMemberStatusLabel(m.status)}“, aber bereits ${m.age} Jahre alt zum Stichtag 15.04.)`;
        }
        if (m.partner && m.partner !== '0') {
          const partner = memberMap.get(m.partner);
          if (!partner) {
            issue += ` (Hinterlegte(r) Lebenspartner(in) Nr. ${m.partner} existiert nicht in der Mitgliederliste – Stammdaten prüfen).`;
          }
        }
        if (m.parent1 && m.parent1 !== '0' && !memberMap.has(m.parent1)) {
          issue += ` (Hinterlegtes Elternteil Nr. ${m.parent1} existiert nicht in der Mitgliederliste – Stammdaten prüfen).`;
        }
        if (m.parent2 && m.parent2 !== '0' && !memberMap.has(m.parent2)) {
          issue += ` (Hinterlegtes Elternteil Nr. ${m.parent2} existiert nicht in der Mitgliederliste – Stammdaten prüfen).`;
        }
        unassignedMembers.push({
          ...m,
          issue,
        });
      }
    }
  });

  const results: PayerGroup[] = [];

  payerGroups.forEach(group => {
    const payer = group.payer;
    const groupMembers = group.members;
    const isPayerHonorary = isHonoraryMember(payer, currentRules);
    const isInvoice = isInvoicePayer(payer.iban);

    // Alle lebenden Angehörigen (ohne Zahler selbst und ohne inaktive)
    const otherLivingMembers = groupMembers.filter(m => m.id !== payer.id && !isInactiveMember(m));
    // Lebende Angehörige, die KEINE Ehrenmitglieder sind
    const nonHonoraryOtherLiving = otherLivingMembers.filter(m => !isHonoraryMember(m, currentRules));

    // Familienbeitrag (§ 2 Beitragsordnung):
    // Wird ausschließlich über die tatsächliche Zuordnung von Angehörigen bestimmt (Lebenspartner, Kinder unter Höchstalter).
    // Das zunft.app-Flag "Familienbeitrag (Zahler)" wird nicht mehr herangezogen.
    // Ein Verbund ist eine Familie, wenn neben dem Zahler mindestens ein weiteres lebendes,
    // nicht-ehrenamtliches Angehörigenmitglied zugeordnet ist.
    const isFamily = !isPayerHonorary && nonHonoraryOtherLiving.length > 0;
    const isStandingOrder = isStandingOrderPayer(payer.iban);

    // Wenn alle Mitglieder in der Gruppe gekündigt/verstorben sind, ist kein Einzug nötig:
    // Sie werden nicht in die aktiven Lastschriften aufgenommen
    const allMembersInactive = groupMembers.every(isInactiveMember);
    if (allMembersInactive) {
      return;
    }

    let activeChildrenCount = 0;
    let totalAmount = 0;
    const memberDetails: CalculatedMember[] = [];

    const warnings: string[] = [];
    const errors: string[] = [];

    let familyBaseAssigned = false;

    groupMembers.forEach(m => {
      const isPayerSelf = m.id === payer.id;
      let fee = 0;
      let reason = '';

      const isResignedOrDeceased = isInactiveMember(m);
      const isHonorary = isHonoraryMember(m, currentRules);
      const isChildByStatus = isChildOrYouthStatus(m.status);
      const isUnderYouthAge = m.age !== null ? m.age < youthMaxAge : isChildByStatus;

      if (isResignedOrDeceased) {
        fee = 0;
        reason = isDeceased(m) ? 'Verstorben (0 €)' : 'Ausgetreten / Gekündigt (0 €)';
      } else if (isHonorary) {
        // Ehrenmitglieder und Träger von Ehrenämtern sind IMMER beitragsfrei (0 €)
        fee = 0;
        reason = 'Beitragsfrei gem. § 1 Abs. 6 (Ehrenvorstand / Ehrenmitglied)';
      } else if (isPayerSelf) {
        if (isFamily) {
          fee = familyRates.basePayer;
          reason = 'Familienbeitrag (Zahler)';
          familyBaseAssigned = true;
        } else {
          if (isUnderYouthAge) {
            fee = singleRates.youthUnder18;
            reason = `Jugendlicher unter ${youthMaxAge} beitragsfrei`;
          } else if (isActiveStatus(m.status, currentRules)) {
            fee = singleRates.adultActive;
            reason = m.status === 'active' || m.status === 'aktiv'
              ? `Erwachsener aktiv (${singleRates.adultActive} €)`
              : `Erwachsener aktiv (${getMemberStatusLabel(m.status)}) (${singleRates.adultActive} €)`;
          } else if (isPassiveStatus(m.status, currentRules)) {
            fee = singleRates.adultPassive;
            reason = m.status === 'passive' || m.status === 'passiv'
              ? `Erwachsener passiv (${singleRates.adultPassive} €)`
              : `Erwachsener passiv (${getMemberStatusLabel(m.status)}) (${singleRates.adultPassive} €)`;
          } else {
            fee = singleRates.defaultFallback;
            reason = `Status ${getMemberStatusLabel(m.status)} als passiv veranlagt (${singleRates.defaultFallback} €)`;
          }
        }
      } else {
        // Angehörige im Verbund
        if (isUnderYouthAge) {
          fee = familyRates.youthUnder18;
          reason = `Kind/Jugendlicher unter ${youthMaxAge} beitragsfrei`;
        } else if (isPayerHonorary && !familyBaseAssigned && (m.partner === payer.id || payer.partner === m.id || (m.age !== null && m.age >= youthMaxAge))) {
          // Falls Zahler Ehrenmitglied ist und herausfällt, übernimmt der erste beitragspflichtige Angehörige den Sockel
          fee = familyRates.basePayer;
          reason = `Familienbeitrag über Angehörige(n) (${familyRates.basePayer} €) [Zahler ist beitragsfreies Ehrenmitglied]`;
          familyBaseAssigned = true;
        } else if (m.partner === payer.id || payer.partner === m.id) {
          if (isActiveStatus(m.status, currentRules)) {
            fee = familyRates.activePartner;
            reason = `Aktiver Lebenspartner (+${familyRates.activePartner} €)`;
          } else {
            fee = familyRates.passivePartner;
            reason = 'Passiver Lebenspartner (im Familienbeitrag abgedeckt)';
          }
        } else if (m.age !== null && m.age < childMaxAge) {
          if (isActiveStatus(m.status, currentRules)) {
            activeChildrenCount++;
            if (activeChildrenCount === 1) {
              fee = familyRates.firstActiveChild;
              reason = `1. aktives Kind unter ${childMaxAge} Jahren (+${familyRates.firstActiveChild} €)`;
            } else {
              fee = familyRates.subsequentActiveChild;
              reason = `${activeChildrenCount}. aktives Kind unter ${childMaxAge} (beitragsfrei)`;
            }
          } else {
            fee = familyRates.passiveChild;
            reason = `Passives Kind unter ${childMaxAge} Jahren (im Familienbeitrag abgedeckt)`;
          }
        } else {
          errors.push(`Mitglied ${m.fullName} ist ≥ ${childMaxAge} Jahre alt (§ 2 Beitragsordnung) und darf nicht über die Familie abgebucht werden.`);
          fee = 0;
          reason = `Fehler: Mitglied ≥ ${childMaxAge} Jahre (eigene Mitgliedschaft erforderlich)`;
        }
      }

      totalAmount += fee;
      memberDetails.push({
        ...m,
        fee,
        reason,
      });
    });

    // IBAN- & Mandatsprüfungen:
    // Werden NUR durchgeführt, wenn tatsächlich ein Betrag eingezogen werden soll (totalAmount > 0).
    // Beitragsfreie Mitglieder (insbesondere Ehrenmitglieder mit 0,00 €) sind nicht beitragspflichtig
    // und benötigen weder IBAN noch SEPA-Mandat. Fehlende IBANs sind hier kein Fehler/Warnung.
    if (totalAmount > 0) {
      if (isInvoice) {
        // Rechnungszahler: Selbstzahler, kein SEPA-Einzug erforderlich (kein Fehler/Warnung)
      } else if (isStandingOrder) {
        // Dauerauftragszahler: Selbstzahler, kein SEPA-Einzug erforderlich (kein Fehler/Warnung)
      } else {
        if (!payer.iban) {
          errors.push('IBAN fehlt beim Zahler.');
        } else if (!isValidIBAN(payer.iban)) {
          errors.push('Ungültige IBAN (Prüfziffer stimmt nicht).');
        } else if (!payer.iban.startsWith('DE')) {
          warnings.push(`Ausländische IBAN (${payer.iban}) – bitte vor Einzug SEPA-Fähigkeit prüfen.`);
        }

        if (!payer.sepaMandate || payer.sepaMandate.toLowerCase() === 'n.a.') {
          errors.push('Fehlendes SEPA-Mandat.');
        }
        if (!payer.signatureDate) {
          warnings.push('Unterschriftsdatum des Mandats fehlt.');
        }
      }
    }

    // Ehrenmitglied als Familienzahler: Fällt aus Familienbeitrag heraus (0 €)
    // Wenn weitere beitragspflichtige Angehörige vorhanden sind, Warnung erzeugen!
    if (isPayerHonorary && nonHonoraryOtherLiving.length > 0) {
      const liableOthers = nonHonoraryOtherLiving.filter(m => {
        const isUnder18 = m.age !== null ? m.age < youthMaxAge : isChildOrYouthStatus(m.status);
        return !isUnder18;
      });
      if (liableOthers.length > 0) {
        warnings.push(
          `Zahler ${payer.fullName} ist beitragsfreies Ehrenmitglied (§ 1 Abs. 6) und fällt aus dem Familienbeitrag heraus. Für die Familie liegt kein regulärer Familienbeitragszahler vor (Klärung erforderlich).`
        );
      }
    }

    // Angehörige, die Ehrenmitglieder sind, erzeugen Hinweis zur Herauslösung
    if (!isPayerHonorary) {
      const honoraryOthers = otherLivingMembers.filter(m => isHonoraryMember(m, currentRules));
      honoraryOthers.forEach(hm => {
        warnings.push(
          `Angehörige(r) ${hm.fullName} ist beitragsfreies Ehrenmitglied (§ 1 Abs. 6) und fällt aus dem Familienbeitrag heraus.`
        );
      });
    }

    // Prüfen auf Diskrepanz Status "Kind" aber Alter >= 18 zum Stichtag 15.04.
    groupMembers.forEach(m => {
      const isChildByStatus = isChildOrYouthStatus(m.status);
      if (isChildByStatus && m.age !== null && m.age >= youthMaxAge) {
        warnings.push(
          `Mitglied ${m.fullName} (${m.id}) hat Status „${getMemberStatusLabel(m.status)}“, ist aber zum Stichtag (15.04.) bereits ${m.age} Jahre alt (Stammdaten prüfen).`
        );
      }
    });

    // Prüfen auf Dateninkonsistenzen bei Lebenspartnern:
    // "Stammdaten prüfen" soll warnen, wenn z. B. der hinterlegte Partner fehlt
    groupMembers.forEach(m => {
      if (!isInactiveMember(m) && m.partner && m.partner !== '0') {
        const partner = memberMap.get(m.partner);
        if (!partner) {
          warnings.push(
            `Hinterlegte(r) Lebenspartner(in) (Nr. ${m.partner}) von ${m.fullName} existiert nicht in der Mitgliederliste (Stammdaten prüfen).`
          );
        }
      }
    });

    const payerStreet = payer.street || groupMembers.find(m => m.street)?.street || '';
    const payerZipCity = payer.zipCity || groupMembers.find(m => m.zipCity)?.zipCity || '';
    const payerEmail = payer.email || groupMembers.find(m => m.email)?.email || '';
    const payerPhone = payer.phone || groupMembers.find(m => m.phone)?.phone || '';

    const invoiceExtraCharge = currentRules.rates?.specialFees?.invoiceExtraCharge ?? 5.0;
    const invoiceFee = isInvoice && totalAmount > 0 ? invoiceExtraCharge : 0;

    results.push({
      payerId: payer.id,
      payerName: payer.accountHolder || payer.fullName,
      iban: payer.iban,
      bic: payer.bic,
      mandate: payer.sepaMandate,
      signatureDate: payer.signatureDate,
      street: payerStreet,
      zipCity: payerZipCity,
      email: payerEmail,
      phone: payerPhone,
      totalAmount: totalAmount + invoiceFee,
      invoiceFee,
      memberCount: groupMembers.length,
      members: memberDetails,
      isFamily,
      isInvoice,
      isStandingOrder,
      errors,
      warnings,
      isValid: errors.length === 0,
      selectedForExport: errors.length === 0 && totalAmount > 0 && !isInvoice && !isStandingOrder,
    });
  });

  return {
    payerGroups: results,
    unassignedMembers,
    inactiveMembers,
  };
}

export type SepaCsvFormat = 'volksbank' | 'compact';

export interface SepaCsvOptions {
  /** Exportformat: 'volksbank' (20 Spalten Lastschriftvorlagen, Standard) oder 'compact' (7 Spalten) */
  format?: SepaCsvFormat;
  /** IBAN des Zahlungsempfängers (Vereins-IBAN) */
  creditorIban?: string;
  /** SEPA-Gläubiger-Identifikationsnummer des Vereins */
  creditorId?: string;
  /** Vorlagenbezeichnung-Muster (unterstützt {name} und {id}, z. B. "{name}" oder "Mitgliederbeiträge") */
  templateNamePattern?: string;
  /** Optionales Feld LastschriftArt (z. B. "" oder "Basis-Lastschrift") */
  directDebitType?: string;
  /** Optionales Feld Mandatsart (z. B. "" oder "wiederholend") */
  mandateType?: string;
}

function sanitizeCsvText(value: string): string {
  return (value || '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

/**
 * Entschärft potenzielle CSV-Formel-Injection (=, +, -, @, Tab, CR am Zellenanfang)
 * für Prüfberichte / Tabellenkalkulationen durch Voranstellen eines Apostrophs.
 * Reine signierte Betrags-/Differenzwerte (z. B. "+5,00" oder "-12,50") bleiben unberührt.
 */
export function escapeCsvFormulaCell(value: string | number): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  const clean = sanitizeCsvText(value);
  if (!clean) return '';
  if (/^[+-]\d+(?:[.,]\d+)?$/.test(clean)) {
    return clean;
  }
  if (/^[=+\-@\t\r]/.test(clean)) {
    return `'${clean}`;
  }
  return clean;
}

/**
 * Bereinigt Textzellen für Bank-Import-CSVs (SEPA-Lastschrift / Überweisung):
 * Entfernt führende Formel-Triggerzeichen (=, +, -, @), damit weder Tabellenkalkulationen
 * Formeln ausführen noch Bank-Importer über ein führendes Apostroph stolpern.
 */
export function sanitizeBankCsvCell(value: string, replaceSemicolon = false): string {
  let clean = sanitizeCsvText(value);
  while (/^[=+\-@]/.test(clean)) {
    clean = clean.slice(1).trim();
  }
  if (replaceSemicolon) {
    clean = clean.replace(/;/g, ',');
  }
  return clean;
}

/**
 * Formatiert ein Datum ins deutsche TT.MM.JJJJ-Format (z. B. aus YYYY-MM-DD oder D.M.YYYY).
 */
export function formatDateToGerman(dateStr: string): string {
  const clean = (dateStr || '').trim();
  if (!clean) return '';

  const isoMatch = clean.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const [, year, month, day] = isoMatch;
    return `${day.padStart(2, '0')}.${month.padStart(2, '0')}.${year}`;
  }

  const deMatch = clean.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (deMatch) {
    const [, day, month, year] = deMatch;
    return `${day.padStart(2, '0')}.${month.padStart(2, '0')}.${year}`;
  }

  return clean;
}

function formatTemplateName(pattern: string, group: PayerGroup): string {
  const payerName = sanitizeCsvText(group.payerName);
  const rawPattern = sanitizeCsvText(pattern);
  if (!rawPattern) return payerName;

  const resolved = rawPattern
    .replace(/\{name\}/gi, payerName)
    .replace(/\{id\}/gi, sanitizeCsvText(group.payerId))
    .trim();

  return resolved || payerName;
}

/**
 * Erzeugt die finale SEPA-CSV.
 * - Standard ('volksbank'): 20-Spalten-Format für VR-OnlineBanking / Atruvia Lastschriftvorlagen
 *   (UTF-8-BOM, Semikolon-getrennt, kompatibel mit Lastschriftvorlagen_*.csv).
 * - Optional ('compact'): 7-Spalten-Kompaktformat (UTF-8-BOM, durchgängiges Quoting).
 */
export function generateSepaCsv(
  payerGroups: PayerGroup[],
  purpose = 'Mitgliedsbeitrag Schalmeienzug Ingoldingen e.V',
  options: SepaCsvOptions = {}
): string {
  const format: SepaCsvFormat = options.format ?? 'volksbank';
  const cleanPurpose = sanitizeCsvText(purpose);
  const exportableGroups = payerGroups.filter(
    g => g.selectedForExport && g.totalAmount > 0 && !g.isInvoice && !g.isStandingOrder
  );

  if (format === 'compact') {
    const headers = [
      'Kontoinhaber',
      'IBAN',
      'BIC',
      'Mandatsreferenz-Nummer',
      'Unterschriftsdatum',
      'Verwendungszweck',
      'Betrag',
    ];

    const rows = exportableGroups.map(g => [
      sanitizeBankCsvCell(g.payerName),
      sanitizeBankCsvCell(normalizeBankIdentifier(g.iban)),
      sanitizeBankCsvCell(normalizeBankIdentifier(g.bic)),
      sanitizeBankCsvCell(g.mandate),
      formatDateToGerman(g.signatureDate),
      sanitizeBankCsvCell(cleanPurpose),
      g.totalAmount.toFixed(2).replace('.', ','),
    ]);

    const csvBody = Papa.unparse({
      fields: headers,
      data: rows,
    }, {
      delimiter: ';',
      quotes: true,
    });

    return `\uFEFF${csvBody}`;
  }

  const headers = [
    'Vorlagenbezeichnung',
    'IBAN des Zahlungsempfängers',
    'IBAN des Zahlungspflichtigen',
    'BIC',
    'Kreditinstitut',
    'Zahlungspflichtiger',
    'Strasse',
    'Hausnummer',
    'PLZ',
    'Stadt',
    'Land',
    'Länderkennzeichen',
    'Betrag',
    'Verwendungszweck',
    'LastschriftArt',
    'Mandatsart',
    'Mandatsreferenz',
    'Gläubiger-ID',
    'unterschrieben am',
    'Abweichender Zahlungsempfänger',
  ];

  const creditorIban = sanitizeBankCsvCell(normalizeBankIdentifier(options.creditorIban || ''), true);
  const creditorId = sanitizeBankCsvCell(normalizeBankIdentifier(options.creditorId || ''), true);
  const templatePattern = options.templateNamePattern ?? '{name}';
  const directDebitType = sanitizeBankCsvCell(options.directDebitType || '', true);
  const mandateType = sanitizeBankCsvCell(options.mandateType || '', true);

  const rows = exportableGroups.map(g => [
    sanitizeBankCsvCell(formatTemplateName(templatePattern, g), true),
    creditorIban,
    sanitizeBankCsvCell(normalizeBankIdentifier(g.iban), true),
    sanitizeBankCsvCell(normalizeBankIdentifier(g.bic), true),
    '',
    sanitizeBankCsvCell(g.payerName, true),
    '',
    '',
    '',
    '',
    '',
    '',
    g.totalAmount.toFixed(2).replace('.', ','),
    sanitizeBankCsvCell(cleanPurpose, true),
    directDebitType,
    mandateType,
    sanitizeBankCsvCell(g.mandate, true),
    creditorId,
    formatDateToGerman(g.signatureDate),
    '',
  ]);

  const csvBody = Papa.unparse({
    fields: headers,
    data: rows,
  }, {
    delimiter: ';',
    quotes: false,
    newline: '\n',
  });

  return `\uFEFF${csvBody}`;
}

/**
 * Erzeugt den detaillierten Prüfbericht für den Kassierer.
 */
export function generateAuditCsv(
  payerGroups: PayerGroup[],
  unassignedMembers: UnassignedMember[],
  inactiveMembers: InactiveMember[] = []
): string {
  const headers = [
    'Mitgliedsnummer',
    'Name',
    'Status',
    'Alter',
    'Geburtsdatum',
    'Zahler',
    'IBAN (Zahler)',
    'Einzelbeitrag (€)',
    'Berechnungsgrund / Notiz',
    'Funktion',
    'Maskengruppe',
  ];

  const rows: (string | number)[][] = [];

  payerGroups.forEach(g => {
    g.members.forEach(m => {
      rows.push([
        escapeCsvFormulaCell(m.id),
        escapeCsvFormulaCell(m.fullName),
        escapeCsvFormulaCell(m.status),
        m.age ?? '',
        escapeCsvFormulaCell(m.birthDate),
        escapeCsvFormulaCell(g.payerName),
        escapeCsvFormulaCell(g.iban),
        m.fee.toFixed(2).replace('.', ','),
        escapeCsvFormulaCell(m.reason),
        escapeCsvFormulaCell(m.boardFunction || m.otherFunction || ''),
        escapeCsvFormulaCell(m.maskGroup || ''),
      ]);
    });
  });

  unassignedMembers.forEach(m => {
    rows.push([
      escapeCsvFormulaCell(m.id),
      escapeCsvFormulaCell(m.fullName),
      escapeCsvFormulaCell(m.status),
      m.age ?? '',
      escapeCsvFormulaCell(m.birthDate),
      'NICHT ZUGEORDNET',
      '',
      '0,00',
      escapeCsvFormulaCell(`FEHLER: ${m.issue}`),
      escapeCsvFormulaCell(m.boardFunction || m.otherFunction || ''),
      escapeCsvFormulaCell(m.maskGroup || ''),
    ]);
  });

  inactiveMembers.forEach(m => {
    rows.push([
      escapeCsvFormulaCell(m.id),
      escapeCsvFormulaCell(m.fullName),
      escapeCsvFormulaCell(m.status),
      m.age ?? '',
      escapeCsvFormulaCell(m.birthDate),
      m.inactiveType === 'deceased' ? 'VERSTORBEN' : 'AUSGETRETEN / GEKÜNDIGT',
      '',
      '0,00',
      escapeCsvFormulaCell(`INFO: ${m.reasonText}`),
      escapeCsvFormulaCell(m.boardFunction || m.otherFunction || ''),
      escapeCsvFormulaCell(m.maskGroup || ''),
    ]);
  });

  return Papa.unparse({
    fields: headers,
    data: rows,
  }, {
    delimiter: ';',
  });
}

export type StatusFilterType =
  | 'all'
  | 'active'
  | 'passive'
  | 'honorary'
  | 'family'
  | 'single'
  | 'free'
  | 'invoice'
  | 'standingOrder';

export type ValidityFilterType = 'all' | 'valid' | 'issues';

/**
 * Prüft, ob eine Zahlergruppe zum ausgewählten Status-Filter passt.
 */
export function matchesStatusFilter(group: PayerGroup, filter: StatusFilterType): boolean {
  switch (filter) {
    case 'all':
      return true;

    case 'active':
      // Hat mindestens ein aktives Mitglied, das nicht inaktiv (ausgetreten/verstorben) ist
      return group.members.some(
        m => (m.status === 'active' || isActiveStatus(m.status)) && !isInactiveMember(m)
      );

    case 'passive':
      // Hat keine aktiven Mitglieder, sondern nur passive (oder beitragsfreie Kinder)
      return (
        !group.members.some(
          m => (m.status === 'active' || isActiveStatus(m.status)) && !isInactiveMember(m)
        ) &&
        group.members.some(m => !isInactiveMember(m))
      );

    case 'honorary':
      // Mindestens ein Mitglied in der Gruppe ist Ehrenmitglied / beitragsbefreites Ehrenamt (§ 1 Abs. 6)
      return group.members.some(m => isHonoraryMember(m));

    case 'family':
      // Familienbeitrag (Gruppe als Familie markiert bzw. Mehrpersonenverbund)
      return group.isFamily;

    case 'single':
      // Einzelzahler
      return !group.isFamily;

    case 'free':
      // Beitragsfrei (Gesamteinzugssumme 0,00 €)
      return group.totalAmount === 0;

    case 'invoice':
      // Rechnungszahler (Selbstzahler außerhalb SEPA)
      return Boolean(group.isInvoice);

    case 'standingOrder':
      // Dauerauftrag (Selbstzahler außerhalb SEPA)
      return Boolean(group.isStandingOrder);

    default:
      return true;
  }
}

/**
 * Prüft, ob eine Zahlergruppe zum Gültigkeits-/Prüffilter passt.
 */
export function matchesValidityFilter(group: PayerGroup, filter: ValidityFilterType): boolean {
  if (filter === 'valid') {
    return group.isValid;
  }
  if (filter === 'issues') {
    return !group.isValid || group.warnings.length > 0;
  }
  return true;
}

/**
 * Prüft, ob eine Zahlergruppe mit der Suchanfrage übereinstimmt (Name, IBAN, BIC, Mandat, Mitgliedsdaten).
 */
export function matchesSearchQuery(group: PayerGroup, query: string): boolean {
  if (!query || !query.trim()) return true;
  const q = query.toLowerCase().trim();

  // Prüfe Zahlerangaben
  if (
    group.payerName.toLowerCase().includes(q) ||
    group.iban.toLowerCase().includes(q) ||
    group.payerId.toLowerCase().includes(q) ||
    (group.bic && group.bic.toLowerCase().includes(q)) ||
    (group.mandate && group.mandate.toLowerCase().includes(q))
  ) {
    return true;
  }

  // Prüfe Mitgliederangaben der Gruppe (inklusive Klarnamen des Status)
  return group.members.some(m =>
    m.fullName.toLowerCase().includes(q) ||
    m.id.toLowerCase().includes(q) ||
    m.status.toLowerCase().includes(q) ||
    getMemberStatusLabel(m.status).toLowerCase().includes(q) ||
    (m.boardFunction && m.boardFunction.toLowerCase().includes(q)) ||
    (m.clubFunction && m.clubFunction.toLowerCase().includes(q)) ||
    (m.otherFunction && m.otherFunction.toLowerCase().includes(q)) ||
    (m.comment && m.comment.toLowerCase().includes(q))
  );
}

/**
 * Kombinierte Filterfunktion für Zahlergruppen.
 */
export function filterPayerGroup(
  group: PayerGroup,
  statusFilter: StatusFilterType,
  validityFilter: ValidityFilterType,
  searchQuery: string
): boolean {
  return (
    matchesStatusFilter(group, statusFilter) &&
    matchesValidityFilter(group, validityFilter) &&
    matchesSearchQuery(group, searchQuery)
  );
}
