import { SepaCsvFormat } from './sepaCalculator';

export interface SepaCsvExportSettings {
  format: SepaCsvFormat;
  templateNamePattern: string;
  directDebitType: string;
  mandateType: string;
}

export const DEFAULT_SEPA_EXPORT_SETTINGS: SepaCsvExportSettings = {
  format: 'volksbank',
  templateNamePattern: '{name}',
  directDebitType: '',
  mandateType: '',
};

const SEPA_EXPORT_SETTINGS_STORAGE_KEY = 'szi_sepa_export_settings_v1';

/**
 * Lädt die gespeicherten SEPA-CSV-Exporteinstellungen aus dem LocalStorage.
 */
export function loadSepaExportSettings(): SepaCsvExportSettings {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_SEPA_EXPORT_SETTINGS };
  }
  try {
    const raw = window.localStorage.getItem(SEPA_EXPORT_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SEPA_EXPORT_SETTINGS };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SEPA_EXPORT_SETTINGS,
      ...parsed,
      format: parsed?.format === 'compact' ? 'compact' : 'volksbank',
    };
  } catch (err) {
    console.error('[sepaExportStorage] Fehler beim Laden der SEPA-Exporteinstellungen:', err);
    return { ...DEFAULT_SEPA_EXPORT_SETTINGS };
  }
}

/**
 * Speichert die SEPA-CSV-Exporteinstellungen im LocalStorage.
 */
export function saveSepaExportSettings(settings: SepaCsvExportSettings): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SEPA_EXPORT_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch (err) {
    console.error('[sepaExportStorage] Fehler beim Speichern der SEPA-Exporteinstellungen:', err);
  }
}
