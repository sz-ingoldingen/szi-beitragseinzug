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

const DONATION_ENTRIES_STORAGE_KEY = 'szi_donation_entries_v1';
const TRANSFER_EXPORT_SETTINGS_KEY = 'szi_transfer_export_settings_v1';

/**
 * Lädt gespeicherte Pauschalen- und Spenden-Zeilen aus dem LocalStorage.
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
 * Speichert die aktuelle Vorgangsliste im LocalStorage.
 */
export function saveDonationEntries(entries: DonationEntry[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(DONATION_ENTRIES_STORAGE_KEY, JSON.stringify(entries));
  } catch (err) {
    console.error('[donationStorage] Fehler beim Speichern der Vorgangsliste:', err);
  }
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
