import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  DEFAULT_SEPA_EXPORT_SETTINGS,
  loadSepaExportSettings,
  saveSepaExportSettings,
} from './sepaExportStorage';

describe('sepaExportStorage: Persistenz der SEPA-Exporteinstellungen', () => {
  let mockStore: Record<string, string> = {};

  beforeEach(() => {
    mockStore = {};
    const storageMock = {
      getItem: (key: string) => (key in mockStore ? mockStore[key] : null),
      setItem: (key: string, val: string) => {
        mockStore[key] = String(val);
      },
      removeItem: (key: string) => {
        delete mockStore[key];
      },
      clear: () => {
        mockStore = {};
      },
      length: 0,
      key: () => null,
    };
    vi.stubGlobal('localStorage', storageMock);
    vi.stubGlobal('window', { localStorage: storageMock });
    vi.restoreAllMocks();
  });

  it('lädt Standardeinstellungen (Volksbank 20-Spalten), wenn LocalStorage leer ist', () => {
    const loaded = loadSepaExportSettings();
    expect(loaded).toEqual(DEFAULT_SEPA_EXPORT_SETTINGS);
    expect(loaded.format).toBe('volksbank');
  });

  it('speichert und lädt angepasste Exporteinstellungen', () => {
    saveSepaExportSettings({
      format: 'volksbank',
      templateNamePattern: 'Mitgliederbeiträge',
      directDebitType: 'Basis-Lastschrift',
      mandateType: 'wiederholend',
    });

    const loaded = loadSepaExportSettings();
    expect(loaded.templateNamePattern).toBe('Mitgliederbeiträge');
    expect(loaded.directDebitType).toBe('Basis-Lastschrift');
    expect(loaded.mandateType).toBe('wiederholend');
  });

  it('fällt bei ungültigem format-Wert sicher auf volksbank zurück', () => {
    mockStore['szi_sepa_export_settings_v1'] = JSON.stringify({ format: 'unknown' });
    const loaded = loadSepaExportSettings();
    expect(loaded.format).toBe('volksbank');
  });
});
