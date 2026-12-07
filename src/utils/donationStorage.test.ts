import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  DONATION_ENTRIES_STORAGE_KEY,
  clearAllLocalBrowserData,
  clearLegacyDonationEntries,
  consumeLegacyDonationEntries,
  decryptWorkspaceBackupJson,
  encryptWorkspaceBackupJson,
  hasLegacyDonationEntries,
  isEncryptedWorkspaceBackup,
  loadDonationEntries,
  loadTransferExportSettings,
  parseClubSettingsJson,
  parseDonationWorkspaceJson,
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

  it('migriert und bereinigt ältere Vorgangsdaten aus dem LocalStorage sowie löscht alle Browser-Daten', () => {
    const demo = createDemoDonationEntries(2026);
    expect(loadDonationEntries()).toEqual([]);
    expect(hasLegacyDonationEntries()).toBe(false);

    mockStore[DONATION_ENTRIES_STORAGE_KEY] = JSON.stringify(demo);
    expect(hasLegacyDonationEntries()).toBe(true);
    const loaded = consumeLegacyDonationEntries();
    expect(loaded).toHaveLength(demo.length);
    expect(loaded[0].name).toBe('Markus Weber');
    expect(hasLegacyDonationEntries()).toBe(false);

    mockStore[DONATION_ENTRIES_STORAGE_KEY] = JSON.stringify(demo);
    clearLegacyDonationEntries();
    expect(hasLegacyDonationEntries()).toBe(false);

    mockStore[DONATION_ENTRIES_STORAGE_KEY] = JSON.stringify(demo);
    mockStore['szi_club_invoice_settings_v1'] = '{"clubName":"Test"}';
    mockStore['szi_custom_rule_sets_v1'] = '[]';
    clearAllLocalBrowserData();
    expect(Object.keys(mockStore)).toHaveLength(0);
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

  it('verschlüsselt und entschlüsselt Arbeitsstand-Exporte sicher mit AES-256-GCM (N3)', async () => {
    const demo = createDemoDonationEntries(2026);
    await expect(encryptWorkspaceBackupJson(demo, 'kurz')).rejects.toThrow(/8 Zeichen/);

    const encrypted = await encryptWorkspaceBackupJson(demo, 'SicheresVereinsPasswort!2026');
    expect(isEncryptedWorkspaceBackup(encrypted)).toBe(true);
    expect(encrypted).not.toContain('Markus Weber');
    expect(encrypted).not.toContain('DE93100000000000000003');

    const decrypted = await decryptWorkspaceBackupJson(encrypted, 'SicheresVereinsPasswort!2026');
    expect(decrypted).toHaveLength(demo.length);
    expect(decrypted[0].name).toBe('Markus Weber');

    await expect(decryptWorkspaceBackupJson(encrypted, 'FalschesPasswort')).rejects.toThrow(
      /Falsches Passwort/
    );
    await expect(decryptWorkspaceBackupJson(encrypted, '')).rejects.toThrow(/Passwort/);

    // Manipulierter Ciphertext wird per GCM Auth-Tag abgewiesen
    const parsedEnc = JSON.parse(encrypted);
    const bytes = Buffer.from(parsedEnc.ciphertext, 'base64');
    bytes[0] ^= 0xff;
    parsedEnc.ciphertext = bytes.toString('base64');
    await expect(
      decryptWorkspaceBackupJson(JSON.stringify(parsedEnc), 'SicheresVereinsPasswort!2026')
    ).rejects.toThrow(/Falsches Passwort|beschädigte/);

    // Ungültige KDF-/Format-Felder werden sauber abgewiesen
    await expect(
      decryptWorkspaceBackupJson(
        JSON.stringify({ format: 'szi-encrypted-backup', kdf: { salt: 123 }, cipher: { iv: 'AA==' }, ciphertext: 'AA==' }),
        'pw'
      )
    ).rejects.toThrow(/Ungültiges/);
    await expect(
      decryptWorkspaceBackupJson(
        JSON.stringify({
          format: 'szi-encrypted-backup',
          kdf: { salt: '!!!invalid-base64!!!', iterations: 310000 },
          cipher: { iv: 'AA==' },
          ciphertext: 'AA==',
        }),
        'pw'
      )
    ).rejects.toThrow(/Ungültiges/);
    await expect(
      decryptWorkspaceBackupJson(
        JSON.stringify({
          format: 'szi-encrypted-backup',
          kdf: { salt: 'AAAAAAAAAAAAAAAAAAAAAA==', iterations: 10 },
          cipher: { iv: 'AAAAAAAAAAAAAAAA' },
          ciphertext: 'AAAA',
        }),
        'pw'
      )
    ).rejects.toThrow(/KDF/);
  });
});
