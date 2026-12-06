import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  loadDonationEntries,
  loadTransferExportSettings,
  parseClubSettingsJson,
  parseDonationWorkspaceJson,
  saveDonationEntries,
  saveTransferExportSettings,
  serializeClubSettingsJson,
  serializeDonationWorkspaceJson,
} from './donationStorage';
import { createDemoDonationEntries, SAMPLE_PASTE_TSV } from './donationSampleData';
import { parsePastedDonationRows } from './donationParser';
import { DEFAULT_CLUB_INVOICE_SETTINGS } from '../types/invoice';
import { DEFAULT_TRANSFER_EXPORT_SETTINGS } from '../types/donations';

describe('donationStorage & Demodaten', () => {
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
  });

  it('speichert und lädt Vorgangsliste im LocalStorage', () => {
    const demo = createDemoDonationEntries(2026);
    expect(loadDonationEntries()).toEqual([]);

    saveDonationEntries(demo);
    const loaded = loadDonationEntries();
    expect(loaded).toHaveLength(demo.length);
    expect(loaded[0].name).toBe('Markus Weber');
  });

  it('speichert und lädt Überweisungs-Exporteinstellungen', () => {
    expect(loadTransferExportSettings()).toEqual(DEFAULT_TRANSFER_EXPORT_SETTINGS);
    saveTransferExportSettings({
      format: 'compact',
      templateNamePattern: '{name}',
      purposePattern: 'Pauschale {name}',
    });
    expect(loadTransferExportSettings().format).toBe('compact');
  });

  it('exportiert und re-importiert Arbeitsstand als JSON', () => {
    const demo = createDemoDonationEntries(2026);
    const json = serializeDonationWorkspaceJson(demo);
    const parsed = parseDonationWorkspaceJson(json);
    expect(parsed).toHaveLength(demo.length);
    expect(parsed.some(e => e.status === 'verzicht')).toBe(true);
    expect(parsed.some(e => e.status === 'auszahlung')).toBe(true);
    expect(parsed.some(e => e.type === 'geldspende' && e.status === 'bereit')).toBe(true);
  });

  it('exportiert und re-importiert Vereins- & Finanzamtsdaten als JSON und lehnt fehlerhafte JSONs ab', () => {
    const custom = {
      ...DEFAULT_CLUB_INVOICE_SETTINGS,
      taxOfficeName: 'Finanzamt Ulm',
      taxOfficeNumber: '88001/99999',
    };
    const json = serializeClubSettingsJson(custom);
    const loaded = parseClubSettingsJson(json);
    expect(loaded.taxOfficeName).toBe('Finanzamt Ulm');
    expect(loaded.taxOfficeNumber).toBe('88001/99999');

    expect(() => parseClubSettingsJson(JSON.stringify({ clubName: null }))).toThrow();
    expect(() => parseClubSettingsJson(JSON.stringify({ unrelated: 123 }))).toThrow();
    expect(() => parseDonationWorkspaceJson(JSON.stringify([{ foo: 'bar' }]))).toThrow();

    // Altere JSON-Exporte mit entferntem docusignPowerFormUrl-Feld bleiben abwärtskompatibel
    const legacyJson = JSON.stringify({
      ...custom,
      docusignPowerFormUrl: 'https://na4.docusign.net/Member/PowerFormSigning.aspx?id=legacy',
    });
    const migrated = parseClubSettingsJson(legacyJson);
    expect(migrated.taxOfficeName).toBe('Finanzamt Ulm');
    expect('docusignPowerFormUrl' in migrated).toBe(false);
  });

  it('stellt valide Copy-&-Paste-Beispieldaten bereit', () => {
    const { entries, warnings } = parsePastedDonationRows(SAMPLE_PASTE_TSV);
    expect(warnings).toHaveLength(0);
    expect(entries).toHaveLength(3);
    expect(entries.map(e => e.type)).toEqual(['uebungsleiter', 'ehrenamt', 'geldspende']);
  });
});
