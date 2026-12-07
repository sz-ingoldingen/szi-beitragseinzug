import {
  DonationEntry,
  DonationTransferExportSettings,
  DEFAULT_TRANSFER_EXPORT_SETTINGS,
  donationEntrySchema,
  donationWorkspaceExportSchema,
} from '../types/donations';
import {
  ClubInvoiceSettings,
  DEFAULT_CLUB_INVOICE_SETTINGS,
  clubInvoiceSettingsSchema,
} from '../types/invoice';

export const DONATION_ENTRIES_STORAGE_KEY = 'szi_donation_entries_v1';
export const TRANSFER_EXPORT_SETTINGS_KEY = 'szi_transfer_export_settings_v1';

const ALL_APP_STORAGE_KEYS = [
  DONATION_ENTRIES_STORAGE_KEY,
  TRANSFER_EXPORT_SETTINGS_KEY,
  'szi_club_invoice_settings_v1',
  'szi_sepa_export_settings_v1',
  'szi_custom_rule_sets_v1',
  'szi_active_rule_set_id_v1',
  'szi_baseline_rule_set_id_v1',
];

/**
 * Prüft, ob noch ältere unverschlüsselte Vorgangsdaten im LocalStorage liegen.
 */
export function hasLegacyDonationEntries(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) {
    return false;
  }
  try {
    const raw = window.localStorage.getItem(DONATION_ENTRIES_STORAGE_KEY);
    return Boolean(raw && raw.trim() && raw.trim() !== '[]');
  } catch {
    return false;
  }
}

/**
 * Entfernt eventuell noch vorhandene Klartext-Vorgangsdaten aus dem LocalStorage.
 */
export function clearLegacyDonationEntries(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(DONATION_ENTRIES_STORAGE_KEY);
  } catch (err) {
    console.error('[donationStorage] Fehler beim Löschen alter Vorgangsdaten:', err);
  }
}

/**
 * Entfernt alle von dieser Anwendung genutzten Schlüssel aus dem LocalStorage.
 */
export function clearAllLocalBrowserData(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  for (const key of ALL_APP_STORAGE_KEYS) {
    try {
      window.localStorage.removeItem(key);
    } catch (err) {
      console.error(`[donationStorage] Fehler beim Löschen von ${key}:`, err);
    }
  }
}

/**
 * @deprecated Nur noch für die Migration/Bereinigung älterer LocalStorage-Daten vorgesehen.
 */
export function loadDonationEntries(): DonationEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(DONATION_ENTRIES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: DonationEntry[] = [];
    for (const item of parsed) {
      const res = donationEntrySchema.safeParse(item);
      if (res.success) {
        valid.push(res.data);
      }
    }
    return valid;
  } catch (err) {
    console.error('[donationStorage] Fehler beim Laden der Vorgangsliste:', err);
    return [];
  }
}

/**
 * Lädt gespeicherte Pauschalen- und Spenden-Zeilen aus dem LocalStorage (Migration von Altdaten)
 * und entfernt sie anschließend aus dem Browser-Speicher, damit keine Klartextdaten verbleiben.
 */
export function consumeLegacyDonationEntries(): DonationEntry[] {
  const loaded = loadDonationEntries();
  clearLegacyDonationEntries();
  return loaded;
}

/**
 * Lädt die SEPA-Überweisungs-CSV-Einstellungen aus dem LocalStorage.
 */
export function loadTransferExportSettings(): DonationTransferExportSettings {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_TRANSFER_EXPORT_SETTINGS };
  }
  try {
    const raw = window.localStorage.getItem(TRANSFER_EXPORT_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_TRANSFER_EXPORT_SETTINGS };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_TRANSFER_EXPORT_SETTINGS,
      ...parsed,
      format: parsed?.format === 'compact' ? 'compact' : 'atruvia',
    };
  } catch (err) {
    console.error('[donationStorage] Fehler beim Laden der Überweisungseinstellungen:', err);
    return { ...DEFAULT_TRANSFER_EXPORT_SETTINGS };
  }
}

/**
 * Speichert die SEPA-Überweisungs-CSV-Einstellungen im LocalStorage.
 */
export function saveTransferExportSettings(settings: DonationTransferExportSettings): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(TRANSFER_EXPORT_SETTINGS_KEY, JSON.stringify(settings));
  } catch (err) {
    console.error('[donationStorage] Fehler beim Speichern der Überweisungseinstellungen:', err);
  }
}

/**
 * Serialisiert den aktuellen Arbeitsstand als JSON für Datei-Backup / Team-Austausch ohne DB.
 */
export function serializeDonationWorkspaceJson(entries: DonationEntry[]): string {
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      entries,
    },
    null,
    2
  );
}

/**
 * Parst eine zuvor gespeicherte Arbeitsstand-JSON-Datei.
 * Verweigert nicht-leere Arrays ohne gültige Vorgangszeilen, um versehentliches Überschreiben durch fremde JSONs zu verhindern.
 */
export function parseDonationWorkspaceJson(jsonText: string): DonationEntry[] {
  const parsed = JSON.parse(jsonText);
  if (Array.isArray(parsed)) {
    const valid: DonationEntry[] = [];
    for (const item of parsed) {
      const res = donationEntrySchema.safeParse(item);
      if (res.success) valid.push(res.data);
    }
    if (parsed.length > 0 && valid.length === 0) {
      throw new Error('Die JSON-Datei enthält keine gültigen Pauschalen-/Spenden-Einträge.');
    }
    return valid;
  }
  const validated = donationWorkspaceExportSchema.parse(parsed);
  return validated.entries;
}

/**
 * Exportiert die Vereins- & Finanzamtsstammdaten als JSON-Datei (für Rechnerwechsel ohne DB).
 */
export function serializeClubSettingsJson(settings: ClubInvoiceSettings): string {
  return JSON.stringify(settings, null, 2);
}

/**
 * Importiert Vereins- & Finanzamtsstammdaten aus JSON, validiert alle Feldtypen streng
 * und füllt optionale fehlende Felder aus älteren Exporten mit Standardwerten auf.
 */
export function parseClubSettingsJson(jsonText: string): ClubInvoiceSettings {
  const parsed = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Ungültiges Einstellungsformat.');
  }
  const obj = parsed as Record<string, unknown>;
  const knownKeys = Object.keys(clubInvoiceSettingsSchema.shape);
  const hasKnownKey = knownKeys.some(k => k in obj);
  if (!hasKnownKey) {
    throw new Error('Die JSON-Datei enthält keine erkannten Vereinsstammdaten.');
  }

  const partialValidated = clubInvoiceSettingsSchema.partial().parse(obj);
  return {
    ...DEFAULT_CLUB_INVOICE_SETTINGS,
    ...partialValidated,
  };
}

const ENCRYPTED_BACKUP_FORMAT = 'szi-encrypted-backup';
const BACKUP_PBKDF2_ITERATIONS = 310_000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveBackupAesKey(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  usage: KeyUsage[],
  iterations: number = BACKUP_PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('WebCrypto steht in dieser Umgebung nicht zur Verfügung.');
  }
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usage
  );
}

export function isEncryptedWorkspaceBackup(rawText: string): boolean {
  try {
    const parsed = JSON.parse(rawText);
    return Boolean(
      parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        parsed.format === ENCRYPTED_BACKUP_FORMAT
    );
  } catch {
    return false;
  }
}

/**
 * Verschlüsselt den JSON-Arbeitsstand passwortbasiert mittels PBKDF2-SHA256 + AES-256-GCM.
 */
export async function encryptWorkspaceBackupJson(
  entries: DonationEntry[],
  password: string
): Promise<string> {
  if (!password || password.length < 8) {
    throw new Error('Bitte ein Export-Passwort mit mindestens 8 Zeichen wählen.');
  }
  const plainJson = serializeDonationWorkspaceJson(entries);
  const salt = new Uint8Array(new ArrayBuffer(16));
  const iv = new Uint8Array(new ArrayBuffer(12));
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);
  const key = await deriveBackupAesKey(password, salt, ['encrypt']);
  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plainJson)
  );
  return JSON.stringify(
    {
      format: ENCRYPTED_BACKUP_FORMAT,
      version: 1,
      kdf: {
        name: 'PBKDF2',
        hash: 'SHA-256',
        iterations: BACKUP_PBKDF2_ITERATIONS,
        salt: bytesToBase64(salt),
      },
      cipher: {
        name: 'AES-GCM',
        iv: bytesToBase64(iv),
      },
      ciphertext: bytesToBase64(new Uint8Array(encryptedBuffer)),
    },
    null,
    2
  );
}

/**
 * Entschlüsselt einen mit encryptWorkspaceBackupJson erzeugten Arbeitsstand und validiert die Einträge.
 */
export async function decryptWorkspaceBackupJson(
  rawText: string,
  password: string
): Promise<DonationEntry[]> {
  if (!password) {
    throw new Error('Bitte das Passwort zum Entschlüsseln eingeben.');
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Ungültiges verschlüsseltes Sicherungsformat.');
  }
  const kdf = parsed?.kdf as Record<string, unknown> | undefined;
  const cipher = parsed?.cipher as Record<string, unknown> | undefined;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    Array.isArray(parsed) ||
    parsed.format !== ENCRYPTED_BACKUP_FORMAT ||
    !kdf ||
    typeof kdf.salt !== 'string' ||
    !kdf.salt ||
    !cipher ||
    typeof cipher.iv !== 'string' ||
    !cipher.iv ||
    typeof parsed.ciphertext !== 'string' ||
    !parsed.ciphertext
  ) {
    throw new Error('Ungültiges verschlüsseltes Sicherungsformat.');
  }

  const iterations =
    kdf.iterations === undefined ? BACKUP_PBKDF2_ITERATIONS : Number(kdf.iterations);
  if (
    !Number.isInteger(iterations) ||
    iterations < 100_000 ||
    iterations > 5_000_000
  ) {
    throw new Error('Ungültige KDF-Parameter in der Sicherungsdatei.');
  }

  let saltBytes: Uint8Array;
  let ivBytes: Uint8Array;
  let cipherBytes: Uint8Array;
  try {
    saltBytes = base64ToBytes(kdf.salt);
    ivBytes = base64ToBytes(cipher.iv);
    cipherBytes = base64ToBytes(parsed.ciphertext);
  } catch {
    throw new Error('Ungültiges verschlüsseltes Sicherungsformat.');
  }
  if (saltBytes.length === 0 || ivBytes.length === 0 || cipherBytes.length === 0) {
    throw new Error('Ungültiges verschlüsseltes Sicherungsformat.');
  }

  const salt = new Uint8Array(new ArrayBuffer(saltBytes.length));
  salt.set(saltBytes);
  const iv = new Uint8Array(new ArrayBuffer(ivBytes.length));
  iv.set(ivBytes);
  const ciphertext = new Uint8Array(new ArrayBuffer(cipherBytes.length));
  ciphertext.set(cipherBytes);

  const key = await deriveBackupAesKey(password, salt, ['decrypt'], iterations);
  let plainBuffer: ArrayBuffer;
  try {
    plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext
    );
  } catch {
    throw new Error('Falsches Passwort oder beschädigte Sicherungsdatei.');
  }
  const plainText = new TextDecoder().decode(plainBuffer);
  return parseDonationWorkspaceJson(plainText);
}
