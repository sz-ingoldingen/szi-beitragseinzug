import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  loadClubInvoiceSettings,
  saveClubInvoiceSettings,
  formatDateGerman,
  generateEpcQrPayload,
  createInvoiceDataFromPayer,
  generateQrDataUrl,
} from './invoiceStorage';
import {
  DEFAULT_CLUB_INVOICE_SETTINGS,
  clubInvoiceSettingsSchema,
  isSafeLogoUrl,
  isValidOptionalEmail,
} from '../types/invoice';
import { PayerGroup } from './sepaCalculator';

describe('invoiceStorage & Invoice Helpers', () => {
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

  it('lädt Standardeinstellungen, wenn LocalStorage leer ist oder ungültige Feldtypen enthält', () => {
    const settings = loadClubInvoiceSettings();
    expect(settings.clubName).toBe(DEFAULT_CLUB_INVOICE_SETTINGS.clubName);
    expect(settings.defaultPaymentTermDays).toBe(14);

    mockStore['szi_club_invoice_settings_v1'] = JSON.stringify({
      clubName: null,
      defaultPaymentTermDays: 'ungueltig',
      taxOfficeName: 'Finanzamt Test',
      docusignPowerFormUrl: 'https://na4.docusign.net/legacy',
    });
    const sanitized = loadClubInvoiceSettings();
    expect(sanitized.clubName).toBe(DEFAULT_CLUB_INVOICE_SETTINGS.clubName);
    expect(sanitized.defaultPaymentTermDays).toBe(14);
    expect(sanitized.taxOfficeName).toBe('Finanzamt Test');
    expect('docusignPowerFormUrl' in sanitized).toBe(false);
  });

  it('speichert und lädt angepasste Einstellungen', () => {
    const custom = {
      ...DEFAULT_CLUB_INVOICE_SETTINGS,
      clubName: 'Test Musikverein e.V.',
      iban: 'DE12345678901234567890',
      defaultPaymentTermDays: 30,
    };
    saveClubInvoiceSettings(custom);
    const loaded = loadClubInvoiceSettings();
    expect(loaded.clubName).toBe('Test Musikverein e.V.');
    expect(loaded.iban).toBe('DE12345678901234567890');
    expect(loaded.defaultPaymentTermDays).toBe(30);
  });

  it('formatiert deutsches Datum korrekt', () => {
    const d = new Date(2026, 3, 15); // 15. April 2026
    expect(formatDateGerman(d)).toBe('15.04.2026');
  });

  it('erzeugt standardkonformen EPC-GiroCode Payload', () => {
    const payload = generateEpcQrPayload(
      'Schalmeienzug Ingoldingen e.V.',
      'DE98 6545 0070 0000 0000 00',
      'SOLADES1BCR',
      25.0,
      'RE-2026-10401'
    );

    const lines = payload.split('\n');
    expect(lines).toHaveLength(11);
    expect(lines[0]).toBe('BCD');
    expect(lines[1]).toBe('002');
    expect(lines[2]).toBe('1');
    expect(lines[3]).toBe('SCT');
    expect(lines[4]).toBe('SOLADES1BCR');
    expect(lines[5]).toBe('Schalmeienzug Ingoldingen e.V.');
    expect(lines[6]).toBe('DE98654500700000000000');
    expect(lines[7]).toBe('EUR25.00');
    expect(lines[8]).toBe(''); // Purpose
    expect(lines[9]).toBe(''); // Structured
    expect(lines[10]).toBe('RE-2026-10401'); // Unstructured (letzte Zeile ohne trailing newline)
  });

  it('erstellt Rechnungsdaten aus PayerGroup korrekt', () => {
    const dummyPayer: PayerGroup = {
      payerId: '10401',
      payerName: 'Max Mustermann',
      street: 'Musterweg 12',
      zipCity: '88456 Ingoldingen',
      email: 'max@example.com',
      iban: 'Rechnungszahler',
      bic: '',
      mandate: '',
      signatureDate: '',
      totalAmount: 40,
      memberCount: 2,
      isFamily: true,
      isInvoice: true,
      errors: [],
      warnings: [],
      isValid: true,
      selectedForExport: false,
      members: [
        {
          rowIndex: 2,
          id: '10401',
          firstName: 'Max',
          lastName: 'Mustermann',
          fullName: 'Max Mustermann',
          status: 'active',
          birthDate: '01.01.1980',
          age: 46,
          accountHolder: 'Max Mustermann',
          iban: 'Rechnungszahler',
          bic: '',
          sepaMandate: '',
          signatureDate: '',
          parent1: '0',
          parent2: '0',
          partner: '10402',
          boardFunction: '',
          clubFunction: '',
          otherFunction: '',
          maskGroup: '',
          danceGroup: '',
          comment: '',
          fee: 35,
          reason: 'Familienbeitrag (Zahler)',
          raw: [],
        },
        {
          rowIndex: 3,
          id: '10402',
          firstName: 'Erika',
          lastName: 'Mustermann',
          fullName: 'Erika Mustermann',
          status: 'active',
          birthDate: '01.01.1982',
          age: 44,
          accountHolder: 'Max Mustermann',
          iban: 'Rechnungszahler',
          bic: '',
          sepaMandate: '',
          signatureDate: '',
          parent1: '0',
          parent2: '0',
          partner: '10401',
          boardFunction: '',
          clubFunction: '',
          otherFunction: '',
          maskGroup: '',
          danceGroup: '',
          comment: '',
          fee: 5,
          reason: 'Aktiver Lebenspartner (+5 €)',
          raw: [],
        },
      ],
    };

    const invoiceData = createInvoiceDataFromPayer(
      dummyPayer,
      DEFAULT_CLUB_INVOICE_SETTINGS,
      new Date(2026, 3, 15),
      2026
    );

    expect(invoiceData.invoiceNumber).toBe('RE-2026-10401');
    expect(invoiceData.remittanceInfo).toBe('RE-2026-10401');
    expect(invoiceData.invoiceDate).toBe('15.04.2026');
    expect(invoiceData.dueDate).toBe('29.04.2026'); // +14 Tage
    expect(invoiceData.payerName).toBe('Max Mustermann');
    expect(invoiceData.street).toBe('Musterweg 12');
    expect(invoiceData.zipCity).toBe('88456 Ingoldingen');
    expect(invoiceData.totalAmount).toBe(45);
    expect(invoiceData.items).toHaveLength(3);
    expect(invoiceData.items[0].description).toBe('Familienbeitrag (Zahler)');
    expect(invoiceData.items[1].description).toBe('Aktiver Lebenspartner (+5 €)');
    expect(invoiceData.items[2].description).toBe('Rechnungsgebühr (§ 1 Abs. 4 Beitragsordnung)');
    expect(invoiceData.items[2].amount).toBe(5);

    // Eindeutige IDs zur Vermeidung von React-Key-Kollisionen
    const itemIds = invoiceData.items.map(it => it.memberId);
    expect(new Set(itemIds).size).toBe(invoiceData.items.length);

    // Wiederholter Aufruf darf die Positionen nicht anwachsen lassen (Idempotenz)
    const secondCall = createInvoiceDataFromPayer(dummyPayer, DEFAULT_CLUB_INVOICE_SETTINGS);
    expect(secondCall.items).toHaveLength(3);
  });

  it('generiert eine Data-URL für den QR-Code', async () => {
    const dataUrl = await generateQrDataUrl('TEST-PAYLOAD');
    expect(dataUrl).toMatch(/^data:image\/png;base64,/);
  });

  it('validiert logoUrl und waiverRecipientEmail streng gegen Tracking-/Protokoll-Injection (M3)', () => {
    expect(isSafeLogoUrl('./szi_wappen.svg')).toBe(true);
    expect(isSafeLogoUrl('/szi_wappen.svg')).toBe(true);
    expect(isSafeLogoUrl('./logo.png')).toBe(true);
    expect(isSafeLogoUrl('data:image/png;base64,AAAA')).toBe(true);
    expect(isSafeLogoUrl('https://sz-ingoldingen.github.io/szi-beitragseinzug/logo.png')).toBe(true);

    expect(isSafeLogoUrl('https://www.schalmeienzug-ingoldingen.de/logo.png')).toBe(false);
    expect(isSafeLogoUrl('https://evil.example/tracker.png')).toBe(false);
    expect(isSafeLogoUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeLogoUrl('//evil.example/logo.png')).toBe(false);
    expect(isSafeLogoUrl('data:image/svg+xml;base64,AAAA')).toBe(false);

    expect(isValidOptionalEmail('kassier@schalmeienzug-ingoldingen.de')).toBe(true);
    expect(isValidOptionalEmail('')).toBe(true);
    expect(isValidOptionalEmail('ungueltig\r\nbcc:evil@example.com')).toBe(false);
    expect(isValidOptionalEmail('a@b.de,c@d.de')).toBe(false);
    expect(isValidOptionalEmail('a@b.de;c@d.de')).toBe(false);

    expect(() =>
      clubInvoiceSettingsSchema.parse({
        ...DEFAULT_CLUB_INVOICE_SETTINGS,
        logoUrl: 'https://evil.example/pixel.png',
      })
    ).toThrow();

    mockStore['szi_club_invoice_settings_v1'] = JSON.stringify({
      logoUrl: 'javascript:alert(1)',
      waiverRecipientEmail: 'kaputt',
    });
    const sanitized = loadClubInvoiceSettings();
    expect(sanitized.logoUrl).toBe(DEFAULT_CLUB_INVOICE_SETTINGS.logoUrl);
    expect(sanitized.waiverRecipientEmail).toBe(DEFAULT_CLUB_INVOICE_SETTINGS.waiverRecipientEmail);

    // Migriert alten Root-Pfad '/szi_wappen.svg' automatisch auf './szi_wappen.svg'
    mockStore['szi_club_invoice_settings_v1'] = JSON.stringify({
      logoUrl: '/szi_wappen.svg',
    });
    const migratedLogo = loadClubInvoiceSettings();
    expect(migratedLogo.logoUrl).toBe('./szi_wappen.svg');
  });
});
