import { describe, it, expect } from 'vitest';
import {
  assignSequentialReceiptNumbers,
  buildReceiptPdfFileName,
  buildReceiptPreviewEmailBody,
  buildReceiptPreviewEmailHref,
  buildReceiptPreviewEmailSubject,
  buildTreasurerEmailHref,
  buildWaiverShareText,
  buildWaiverShareUrl,
  computeAllowanceLimitWarnings,
  decodeWaiverLinkPayload,
  encodeWaiverLinkPayload,
  enrichDonationEntriesFromMembers,
  formatActivityAndPeriod,
  formatClaimBasis,
  formatClubLegalName,
  formatWaiverDeclarationText,
  generatePayoutAuditCsv,
  generatePayoutSepaCsv,
  getClubPlaceholderWarnings,
  getClubSettingsReceiptErrors,
  getEntryReceiptErrors,
  getReceiptValidationErrors,
  getTaxExemptionValidityWarning,
  integerToGermanWord,
  isLocalOriginUrl,
  isPlaceholderClubIban,
  isPlaceholderTaxNumber,
  isValidCalendarDateInput,
  isValidRequiredEmail,
  numberToGermanCurrencyWords,
  parseDonationType,
  parseGermanAmount,
  parsePastedDonationRows,
  pruneGeneratedReceiptIds,
} from './donationParser';
import { DEFAULT_CLUB_INVOICE_SETTINGS } from '../types/invoice';
import {
  DEFAULT_TRANSFER_EXPORT_SETTINGS,
  DonationEntry,
  donationEntrySchema,
} from '../types/donations';
import { Member } from './sepaCalculator';

describe('donationParser & Exporters', () => {
  it('parst deutsche und internationale Geldbeträge korrekt', () => {
    expect(parseGermanAmount('300')).toBe(300);
    expect(parseGermanAmount('300,50 €')).toBe(300.5);
    expect(parseGermanAmount('1.200 €')).toBe(1200);
    expect(parseGermanAmount('1.250,75 EUR')).toBe(1250.75);
    expect(parseGermanAmount('1,200.25')).toBe(1200.25);
    expect(parseGermanAmount('')).toBeNaN();
    expect(parseGermanAmount('-50')).toBeNaN();
    expect(parseGermanAmount('300abc')).toBeNaN();
  });

  it('erkennt Pauschalen- und Spenden-Arten flexibel', () => {
    expect(parseDonationType('ÜLP')).toEqual({ type: 'uebungsleiter', recognized: true });
    expect(parseDonationType('Übungsleiterpauschale')).toEqual({ type: 'uebungsleiter', recognized: true });
    expect(parseDonationType('EAP')).toEqual({ type: 'ehrenamt', recognized: true });
    expect(parseDonationType('Ehrenamtspauschale (§ 3 Nr. 26a)')).toEqual({ type: 'ehrenamt', recognized: true });
    expect(parseDonationType('Geldspende')).toEqual({ type: 'geldspende', recognized: true });
    expect(parseDonationType('Unbekannt')).toEqual({ type: 'ehrenamt', recognized: false });
  });

  it('parst reinkopierte Excel-Daten ohne Kopfzeile (Name, Betrag, Art)', () => {
    const pasted = [
      'Markus Weber\t1.200,00 €\tÜbungsleiter',
      'Max Mustermann\t480,00\tEhrenamt\tJugendbetreuung\t01.10.2026',
      'Bäckerei Müller\t500\tGeldspende\tSpende Jugend\t2026-11-12',
    ].join('\n');

    const { entries, warnings } = parsePastedDonationRows(pasted, '01.12.2026');
    expect(warnings).toHaveLength(0);
    expect(entries).toHaveLength(3);

    expect(entries[0]).toMatchObject({
      name: 'Markus Weber',
      amount: 1200,
      type: 'uebungsleiter',
      status: 'entwurf',
      date: '01.12.2026',
    });
    expect(entries[1]).toMatchObject({
      name: 'Max Mustermann',
      amount: 480,
      type: 'ehrenamt',
      activity: 'Jugendbetreuung',
      date: '01.10.2026',
      status: 'entwurf',
    });
    expect(entries[2]).toMatchObject({
      name: 'Bäckerei Müller',
      amount: 500,
      type: 'geldspende',
      status: 'bereit',
      date: '12.11.2026',
    });
  });

  it('parst reinkopierte Tabellen mit Kopfzeile in beliebiger Spaltenreihenfolge', () => {
    const pasted = [
      'Art;Name;Betrag;E-Mail;Straße;PLZ & Ort',
      'Geldspende;Karl Bäcker;250,00;karl@example.com;Marktplatz 1;88456 Ingoldingen',
      'ÜLP;Julia Sommer;600;julia@example.com;Blütenweg 7;88456 Ingoldingen',
    ].join('\n');

    const { entries } = parsePastedDonationRows(pasted);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      name: 'Karl Bäcker',
      type: 'geldspende',
      amount: 250,
      email: 'karl@example.com',
      street: 'Marktplatz 1',
      zipCity: '88456 Ingoldingen',
      status: 'bereit',
    });
    expect(entries[1]).toMatchObject({
      name: 'Julia Sommer',
      type: 'uebungsleiter',
      amount: 600,
      status: 'entwurf',
    });
  });

  it('erkennt vertauschte Spalten (Name | Art | Betrag) ohne Kopfzeile automatisch', () => {
    const pasted = 'Anna Test\tEhrenamt\t350,00';
    const { entries } = parsePastedDonationRows(pasted);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      name: 'Anna Test',
      type: 'ehrenamt',
      amount: 350,
    });
  });

  it('verwirft keine Datenzeile mit Namen wie "Martin Hartmann" als vermeintliche Kopfzeile', () => {
    const pasted = [
      'Martin Hartmann\t500,00 €\tGeldspende\tSpende Jugend',
      'Martina Muster\t250\tEhrenamtspauschale\tOrga',
    ].join('\n');
    const { entries } = parsePastedDonationRows(pasted);
    expect(entries).toHaveLength(2);
    expect(entries[0].name).toBe('Martin Hartmann');
    expect(entries[0].activity).toBe('Spende Jugend');
    expect(entries[1].name).toBe('Martina Muster');
  });

  it('ordent die Spalte "E-Mail-Adresse" korrekt dem Feld email und nicht street zu', () => {
    const pasted = [
      'Name;Betrag;Art;E-Mail-Adresse;Straße',
      'Max Tester;100,00;Geldspende;max@example.com;Hauptstr. 5',
    ].join('\n');
    const { entries } = parsePastedDonationRows(pasted);
    expect(entries).toHaveLength(1);
    expect(entries[0].email).toBe('max@example.com');
    expect(entries[0].street).toBe('Hauptstr. 5');
  });

  it('ergänzt fehlende Stammdaten aus der Mitgliederliste ohne manuelle Werte zu überschreiben', () => {
    const entries: DonationEntry[] = [
      {
        id: '1',
        name: 'Markus Weber',
        street: '',
        zipCity: '',
        email: '',
        iban: '',
        bic: '',
        type: 'uebungsleiter',
        amount: 500,
        activity: '',
        date: '01.10.2026',
        waiverDate: '',
        status: 'entwurf',
        selected: true,
        notes: '',
      },
      {
        id: '2',
        name: 'Julia Sommer',
        street: 'Eigene Straße 99',
        zipCity: '',
        email: '',
        iban: '',
        bic: '',
        type: 'ehrenamt',
        amount: 200,
        activity: '',
        date: '01.10.2026',
        waiverDate: '',
        status: 'auszahlung',
        selected: true,
        notes: '',
      },
    ];

    const members: Member[] = [
      {
        rowIndex: 1,
        id: '10503',
        firstName: 'Markus',
        lastName: 'Weber',
        fullName: 'Markus Weber',
        status: 'active',
        birthDate: '01.01.1980',
        age: 46,
        accountHolder: 'Weber, Markus',
        iban: 'DE93100000000000000003',
        bic: 'TESTDEDDXXX',
        sepaMandate: 'M1',
        signatureDate: '01.01.2020',
        parent1: '0',
        parent2: '0',
        partner: '0',
        boardFunction: '1. Vorstand',
        clubFunction: '',
        otherFunction: '',
        maskGroup: '',
        danceGroup: '',
        comment: '',
        street: 'Vorstandsweg 1',
        zipCity: '88456 Ingoldingen',
        email: 'markus@example.com',
        raw: [],
      },
      {
        rowIndex: 2,
        id: '10601',
        firstName: 'Julia',
        lastName: 'Sommer',
        fullName: 'Julia Sommer',
        status: 'active',
        birthDate: '01.01.1995',
        age: 31,
        accountHolder: 'Sommer, Julia',
        iban: 'Per Rechnung',
        bic: '',
        sepaMandate: '',
        signatureDate: '',
        parent1: '0',
        parent2: '0',
        partner: '0',
        boardFunction: '',
        clubFunction: '',
        otherFunction: '',
        maskGroup: '',
        danceGroup: '',
        comment: '',
        street: 'Blütenweg 7',
        zipCity: '88456 Ingoldingen',
        email: 'julia@example.com',
        raw: [],
      },
    ];

    const { entries: enriched, matchedCount } = enrichDonationEntriesFromMembers(entries, members);
    expect(matchedCount).toBe(2);
    expect(enriched[0].street).toBe('Vorstandsweg 1');
    expect(enriched[0].iban).toBe('DE93100000000000000003');
    expect(enriched[1].street).toBe('Eigene Straße 99'); // Nicht überschrieben!
    expect(enriched[1].zipCity).toBe('88456 Ingoldingen');
    expect(enriched[1].iban).toBe(''); // "Per Rechnung" darf nicht als IBAN übernommen werden
  });

  it('prüft 2026er Jahresfreibeträge (3.300 € ÜLP / 960 € EAP)', () => {
    const entries: DonationEntry[] = [
      {
        id: 'a1',
        name: 'Max Mustermann',
        street: '',
        zipCity: '',
        email: '',
        iban: '',
        bic: '',
        type: 'ehrenamt',
        amount: 600,
        activity: '',
        date: '01.05.2026',
        waiverDate: '',
        status: 'verzicht',
        selected: true,
        notes: '',
      },
      {
        id: 'a2',
        name: 'Max Mustermann',
        street: '',
        zipCity: '',
        email: '',
        iban: '',
        bic: '',
        type: 'ehrenamt',
        amount: 400,
        activity: '',
        date: '01.11.2026',
        waiverDate: '',
        status: 'auszahlung',
        selected: true,
        notes: '',
      },
      {
        id: 'b1',
        name: 'Markus Weber',
        street: '',
        zipCity: '',
        email: '',
        iban: '',
        bic: '',
        type: 'uebungsleiter',
        amount: 3300,
        activity: '',
        date: '01.11.2026',
        waiverDate: '',
        status: 'verzicht',
        selected: true,
        notes: '',
      },
    ];

    const warnings = computeAllowanceLimitWarnings(entries);
    expect(warnings['a1']).toContain('960');
    expect(warnings['a2']).toContain('1000,00');
    expect(warnings['b1']).toBeUndefined();

    // 2025er-Grenzen (840 € / 3.000 €) und leere Namen ignorieren
    const olderAndBlank: DonationEntry[] = [
      { ...entries[0], id: 'old-1', name: 'Alt Jahr', amount: 850, date: '01.10.2025', billingYear: '2025' },
      { ...entries[0], id: 'blank-1', name: '', amount: 600, date: '01.10.2026' },
      { ...entries[0], id: 'blank-2', name: '   ', amount: 600, date: '01.10.2026' },
    ];
    const oldWarnings = computeAllowanceLimitWarnings(olderAndBlank);
    expect(oldWarnings['old-1']).toContain('840');
    expect(oldWarnings['old-1']).toContain('2025');
    expect(oldWarnings['blank-1']).toBeUndefined();
    expect(oldWarnings['blank-2']).toBeUndefined();
  });

  it('wandelt Beträge korrekt in deutsche Zahlwörter um', () => {
    expect(numberToGermanCurrencyWords(1)).toBe('---ein Euro---');
    expect(numberToGermanCurrencyWords(21)).toBe('---einundzwanzig Euro---');
    expect(numberToGermanCurrencyWords(300)).toBe('---dreihundert Euro---');
    expect(numberToGermanCurrencyWords(960)).toBe('---neunhundertsechzig Euro---');
    expect(numberToGermanCurrencyWords(1200)).toBe('---eintausendzweihundert Euro---');
    expect(numberToGermanCurrencyWords(500.5)).toBe('---fünfhundert Euro fünfzig Cent---');
    expect(numberToGermanCurrencyWords(101.01)).toBe('---einhunderteins Euro ein Cent---');
  });

  it('erkennt abgelaufene Bescheide nach § 63 Abs. 5 AO (deutsches und ISO-Datum)', () => {
    const expiredFreistellung = {
      ...DEFAULT_CLUB_INVOICE_SETTINGS,
      taxExemptionType: 'freistellung' as const,
      taxExemptionDate: '01.01.2020',
    };
    expect(
      getTaxExemptionValidityWarning(expiredFreistellung, new Date(2026, 11, 4))
    ).toContain('5 Jahre');

    const expiredIso = {
      ...DEFAULT_CLUB_INVOICE_SETTINGS,
      taxExemptionType: 'feststellung_60a' as const,
      taxExemptionDate: '2022-01-01',
    };
    expect(
      getTaxExemptionValidityWarning(expiredIso, new Date(2026, 11, 4))
    ).toContain('3 Jahre');

    const validFreistellung = {
      ...DEFAULT_CLUB_INVOICE_SETTINGS,
      taxExemptionType: 'freistellung' as const,
      taxExemptionDate: '15.05.2024',
    };
    expect(
      getTaxExemptionValidityWarning(validFreistellung, new Date(2026, 11, 4))
    ).toBeNull();

    // Tageszeitunabhängige Stichtagsprüfung (am genauen Ablauftag noch gültig, ab Folgetag Warnung)
    expect(
      getTaxExemptionValidityWarning(validFreistellung, new Date(2029, 4, 15, 23, 59, 59))
    ).toBeNull();
    expect(
      getTaxExemptionValidityWarning(validFreistellung, new Date(2029, 4, 16, 0, 0, 0))
    ).toContain('5 Jahre');
  });

  it('erzeugt Auszahlungs-CSV und SEPA-Überweisungs-CSV mit UTF-8 BOM', () => {
    const entries: DonationEntry[] = [
      {
        id: '1',
        name: 'Max Mustermann',
        street: 'Musterstraße 1',
        zipCity: '88456 Ingoldingen',
        email: 'max@example.com',
        iban: 'DE89 3704 0044 0532 0130 00',
        bic: 'COBADEFFXXX',
        type: 'ehrenamt',
        amount: 480,
        activity: 'Kassenführung',
        date: '01.10.2026',
        waiverDate: '',
        status: 'auszahlung',
        selected: true,
        notes: '',
      },
      {
        id: '2',
        name: 'Ohne Iban',
        street: '',
        zipCity: '',
        email: '',
        iban: 'ungueltig',
        bic: '',
        type: 'ehrenamt',
        amount: 100,
        activity: 'Helfer',
        date: '01.10.2026',
        waiverDate: '',
        status: 'auszahlung',
        selected: true,
        notes: '',
      },
    ];

    const auditCsv = generatePayoutAuditCsv(entries);
    expect(auditCsv.startsWith('\uFEFF')).toBe(true);
    expect(auditCsv).toContain('Max Mustermann');
    expect(auditCsv).toContain('Ohne Iban');

    const sepaCsv = generatePayoutSepaCsv(
      entries,
      DEFAULT_CLUB_INVOICE_SETTINGS,
      DEFAULT_TRANSFER_EXPORT_SETTINGS
    );
    expect(sepaCsv.startsWith('\uFEFF')).toBe(true);
    const lines = sepaCsv.slice(1).split('\n');
    expect(lines).toHaveLength(2); // Nur 1 gültige IBAN + Header
    expect(lines[1]).toContain('DE89370400440532013000');
    expect(lines[1]).toContain('480,00');

    const compactCsv = generatePayoutSepaCsv(entries, DEFAULT_CLUB_INVOICE_SETTINGS, {
      ...DEFAULT_TRANSFER_EXPORT_SETTINGS,
      format: 'compact',
    });
    expect(compactCsv).toContain('"Empfänger";"IBAN";"BIC";"Betrag";"Verwendungszweck"');
  });

  it('codiert und decodiert den DB-freien Erklärungs-Link verlustfrei inkl. Umlauten', () => {
    const entry: DonationEntry = {
      id: 'x-1',
      name: 'Jörg Müller-Übel',
      street: 'Straße 1',
      zipCity: '88456 Ingoldingen',
      email: 'joerg@example.com',
      iban: 'DE89370400440532013000',
      bic: '',
      type: 'uebungsleiter',
      amount: 750,
      activity: 'Flötenregister',
      date: '01.11.2026',
      waiverDate: '',
      status: 'entwurf',
      selected: true,
      notes: '',
    };

    const url = buildWaiverShareUrl(entry, DEFAULT_CLUB_INVOICE_SETTINGS, 'https://example.org/app/');
    expect(url).toContain('#erklaerung?d=');
    const token = url.split('#erklaerung?d=')[1];
    const decoded = decodeWaiverLinkPayload(token);
    expect(decoded.name).toBe('Jörg Müller-Übel');
    expect(decoded.amount).toBe(750);
    expect(decoded.type).toBe('uebungsleiter');
    // Sensible E-Mail, IBAN und Wohnanschrift dürfen nicht im Direkt-Link kodiert werden
    expect('email' in decoded).toBe(false);
    expect('iban' in decoded).toBe(false);
    expect('street' in decoded).toBe(false);
    expect('zipCity' in decoded).toBe(false);
    const rawDecoded = JSON.parse(
      Buffer.from(token.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf-8')
    );
    expect(rawDecoded.email).toBeUndefined();
    expect(rawDecoded.iban).toBeUndefined();
    expect(rawDecoded.street).toBeUndefined();
    expect(rawDecoded.zipCity).toBeUndefined();

    // Leerer Vereinsname im Settings-Objekt bricht den Link nicht
    const emptyClubUrl = buildWaiverShareUrl(
      entry,
      { ...DEFAULT_CLUB_INVOICE_SETTINGS, clubName: '' },
      'https://example.org/app/'
    );
    const emptyClubDecoded = decodeWaiverLinkPayload(emptyClubUrl.split('#erklaerung?d=')[1]);
    expect(emptyClubDecoded.clubName).toBe('Schalmeienzug Ingoldingen e. V.');

    expect(() => encodeWaiverLinkPayload(decoded)).not.toThrow();
    expect(() => decodeWaiverLinkPayload('kaputt!')).toThrow();
  });

  it('erzeugt E-Mail-Entwurf (mailto:) ausschließlich mit persönlichem Direkt-Link', () => {
    const entry: DonationEntry = {
      id: 'mail-1',
      name: 'Hans Huber',
      street: 'Beispielweg 3',
      zipCity: '88456 Ingoldingen',
      email: 'hans@example.com',
      iban: '',
      bic: '',
      type: 'ehrenamt',
      amount: 960,
      activity: '1. Vorstand',
      billingYear: '2026',
      claimBasis: 'Ausschussbeschluss',
      date: '23.11.2026',
      dueDate: '31.12.2026',
      waiverDate: '',
      status: 'entwurf',
      selected: true,
      notes: '',
    };

    const shareUrl = buildWaiverShareUrl(entry, DEFAULT_CLUB_INVOICE_SETTINGS, 'https://example.org/app/');
    const href = buildTreasurerEmailHref(entry, DEFAULT_CLUB_INVOICE_SETTINGS, shareUrl);
    expect(href.startsWith('mailto:hans%40example.com?')).toBe(true);
    const decodedHref = decodeURIComponent(href);
    expect(decodedHref).toContain(shareUrl);
    expect(decodedHref).toContain('1. Vorstand / 2026');
    expect(decodedHref).toContain('Ausschussbeschluss vom 23.11.2026');
    expect(decodedHref).toContain('Fällig am: 31.12.2026');
    expect(decodedHref).toContain('960,00 €');
    expect(decodedHref).toContain('Datenschutzhinweis (Art. 13 DSGVO)');
    expect(decodedHref.toLowerCase()).not.toContain('docusign');
  });

  it('erzeugt kompakten Begleittext mit persönlichem Direkt-Link zum Kopieren', () => {
    const entry: DonationEntry = {
      id: 'copy-1',
      name: 'Hans Huber',
      street: 'Beispielweg 3',
      zipCity: '88456 Ingoldingen',
      email: 'hans@example.com',
      iban: '',
      bic: '',
      type: 'ehrenamt',
      amount: 960,
      activity: '1. Vorstand',
      billingYear: '2026',
      claimBasis: 'Ausschussbeschluss',
      date: '23.11.2026',
      dueDate: '',
      waiverDate: '',
      status: 'entwurf',
      selected: true,
      notes: '',
    };

    const shareUrl = buildWaiverShareUrl(entry, DEFAULT_CLUB_INVOICE_SETTINGS, 'https://example.org/app/');
    const text = buildWaiverShareText(entry, DEFAULT_CLUB_INVOICE_SETTINGS, shareUrl);
    expect(text).toContain('Hallo Hans Huber,');
    expect(text).toContain('1. Vorstand / 2026');
    expect(text).toContain('960,00 €');
    expect(text).toContain(shareUrl);
  });

  it('validiert Pflichtfelder für Zuwendungsbestätigungen', () => {
    const incomplete: DonationEntry = {
      id: '1',
      name: 'Tester',
      street: '',
      zipCity: '',
      email: '',
      iban: '',
      bic: '',
      type: 'geldspende',
      amount: 100,
      activity: '',
      date: '',
      waiverDate: '',
      status: 'bereit',
      selected: true,
      notes: '',
    };
    const errors = getReceiptValidationErrors(incomplete, DEFAULT_CLUB_INVOICE_SETTINGS);
    expect(errors).toContain('Vollständige Anschrift fehlt');
    expect(errors).toContain('Spendeneingangsdatum fehlt');

    // Aufwandsspende ohne Verzichtsdatum darf NICHT auf Vertrags-/Beschlussdatum zurückfallen
    const waiverWithoutDate: DonationEntry = {
      ...incomplete,
      type: 'ehrenamt',
      street: 'Musterweg 1',
      zipCity: '88456 Ingoldingen',
      date: '01.02.2026',
      waiverDate: '',
      status: 'verzicht',
    };
    const waiverErrors = getReceiptValidationErrors(waiverWithoutDate, DEFAULT_CLUB_INVOICE_SETTINGS);
    expect(waiverErrors).toContain('Verzichtsdatum fehlt');

    // Ungültige Kalenderdaten, Chronologie (Verzicht vor Beschluss) und fehlender Veranlagungszeitraum
    const invalidDatesEntry: DonationEntry = {
      ...waiverWithoutDate,
      date: '23.11.2026',
      waiverDate: '31.02.2026',
    };
    expect(getEntryReceiptErrors(invalidDatesEntry)).toContain(
      'Verzichtsdatum ungültig (TT.MM.JJJJ)'
    );

    const chronologicalErrorEntry: DonationEntry = {
      ...waiverWithoutDate,
      date: '23.11.2026',
      waiverDate: '15.11.2026',
    };
    expect(getEntryReceiptErrors(chronologicalErrorEntry)).toContain(
      'Verzichtsdatum liegt vor dem Beschluss-/Vertragsdatum'
    );

    expect(
      getClubSettingsReceiptErrors({
        ...DEFAULT_CLUB_INVOICE_SETTINGS,
        taxAssessmentPeriod: '',
        taxExemptionDate: '15.05.24',
      })
    ).toEqual(
      expect.arrayContaining([
        'Veranlagungszeitraum in Stammdaten fehlt',
        'Bescheiddatum in Stammdaten ungültig (TT.MM.JJJJ)',
      ])
    );

    expect(
      getClubSettingsReceiptErrors({
        ...DEFAULT_CLUB_INVOICE_SETTINGS,
        taxExemptionType: 'feststellung_60a',
        taxAssessmentPeriod: '',
      })
    ).toEqual([]);

    // Ungültiges Bescheiddatum darf in der Gültigkeitswarnung nicht still ignoriert werden
    expect(
      getTaxExemptionValidityWarning({
        ...DEFAULT_CLUB_INVOICE_SETTINGS,
        taxExemptionDate: '01.01.20',
      })
    ).toContain('ungültig');
  });

  it('formatiert Tätigkeit/Zeitraum, Anspruchsgrundlage, Fälligkeit und Verzichtstext korrekt', () => {
    expect(formatActivityAndPeriod('1. Vorstand', '2026', '23.11.2026')).toBe('1. Vorstand / 2026');
    expect(formatActivityAndPeriod('1. Vorstand / 2026', '2026', '')).toBe('1. Vorstand / 2026');
    expect(formatActivityAndPeriod('1. Vorstand', '', '23.11.2026')).toBe('1. Vorstand / 2026');
    expect(formatActivityAndPeriod('Übungsleitung 2025', '', '01.02.2026')).toBe('Übungsleitung 2025');

    expect(formatClaimBasis('Ausschussbeschluss', '23.11.2026')).toBe('Ausschussbeschluss vom 23.11.2026');
    expect(formatClaimBasis('Übungsleitervertrag', '2026-02-01')).toBe('Übungsleitervertrag vom 01.02.2026');
    expect(formatClaimBasis('Ausschussbeschluss vom 23.11.2026', '23.11.2026')).toBe('Ausschussbeschluss vom 23.11.2026');
    expect(formatClaimBasis('', '23.11.2026')).toBe('23.11.2026');
    expect(formatClaimBasis('', '')).toBe('—');

    expect(formatClubLegalName('Schalmeienzug Ingoldingen e.V.')).toBe('Schalmeienzug Ingoldingen e. V.');
    expect(formatWaiverDeclarationText(960, 'Schalmeienzug Ingoldingen e.V.')).toBe(
      'Ich verzichte freiwillig und in voller Höhe auf die Auszahlung meines oben genannten Vergütungsanspruchs von 960,00 € gegenüber dem Schalmeienzug Ingoldingen e. V. Ich wende den Betrag dem Verein als Spende zu und bitte um eine Zuwendungsbestätigung.'
    );
  });

  it('parst optionale Spalten Abrechnungsjahr, Anspruchsgrundlage und Fällig am ohne Standarddatum zu erfinden', () => {
    const pasted = [
      'Name;Betrag;Art;Tätigkeit;Abrechnungsjahr;Anspruchsgrundlage;Datum;Fällig am',
      'Anna Vorstand;960,00;Ehrenamtspauschale;1. Vorstand;2026;Ausschussbeschluss;23.11.2026;',
      'Max Dirigent;1500,00;Übungsleiterpauschale;Dirigat;2026;Übungsleitervertrag;01.02.2026;31.12.2026',
    ].join('\n');

    const { entries, warnings } = parsePastedDonationRows(pasted, '06.12.2026');
    expect(warnings).toHaveLength(0);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      name: 'Anna Vorstand',
      billingYear: '2026',
      claimBasis: 'Ausschussbeschluss',
      date: '23.11.2026',
      dueDate: '',
    });
    expect(entries[1]).toMatchObject({
      name: 'Max Dirigent',
      billingYear: '2026',
      claimBasis: 'Übungsleitervertrag',
      date: '01.02.2026',
      dueDate: '31.12.2026',
    });
  });

  it('decodiert ältere Erklärungs-Link-Payloads ohne neue Felder abwärtskompatibel', () => {
    const legacyToken = encodeWaiverLinkPayload({
      entryId: 'old-1',
      name: 'Legacy Person',
      type: 'ehrenamt',
      amount: 500,
      activity: 'Kassier',
      billingYear: '',
      claimBasis: '',
      claimDate: '15.10.2025',
      dueDate: '',
      clubName: 'Schalmeienzug Ingoldingen e.V.',
      clubAddress: '',
      recipientEmail: '',
    });
    // Entferne neue Keys manuell aus JSON und ergänze Alt-PII zur Simulation eines alten Links
    const rawJson = JSON.stringify({
      entryId: 'old-1',
      name: 'Legacy Person',
      street: 'Alte Straße 1',
      zipCity: '88456 Ingoldingen',
      email: 'legacy@example.com',
      iban: 'DE89370400440532013000',
      type: 'ehrenamt',
      amount: 500,
      activity: 'Kassier',
      claimDate: '15.10.2025',
      clubName: 'Schalmeienzug Ingoldingen e.V.',
    });
    const legacyUrlSafe = Buffer.from(rawJson, 'utf-8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const decoded = decodeWaiverLinkPayload(legacyUrlSafe);
    expect(decoded.billingYear).toBe('');
    expect(decoded.claimBasis).toBe('');
    expect(decoded.dueDate).toBe('');
    expect('street' in decoded).toBe(false);
    expect('iban' in decoded).toBe(false);
    expect(legacyToken.length).toBeGreaterThan(10);
  });

  it('verhindert Spalten-Kollisionen bei Beschlussdatum, Tätigkeitszeitraum und IBAN des Empfängers', () => {
    const pasted = [
      'IBAN des Empfängers;Name;Betrag;Art;Tätigkeitszeitraum;Anspruchsgrundlage;Beschlussdatum;Abrechnungsjahr',
      'DE89370400440532013000;Anna Test;480,00;Ehrenamtspauschale;Kassenführung;Ausschussbeschluss;23.11.2026;2026',
    ].join('\n');

    const { entries, warnings } = parsePastedDonationRows(pasted);
    expect(warnings).toHaveLength(0);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      name: 'Anna Test',
      iban: 'DE89370400440532013000',
      activity: 'Kassenführung',
      claimBasis: 'Ausschussbeschluss',
      date: '23.11.2026',
      billingYear: '2026',
    });
  });

  it('validiert Kalenderdaten und erkennt lokale URLs zuverlässig', () => {
    expect(isValidCalendarDateInput('06.12.2026')).toBe(true);
    expect(isValidCalendarDateInput('2026-12-06')).toBe(true);
    expect(isValidCalendarDateInput('31.02.2026')).toBe(false);
    expect(isValidCalendarDateInput('15.11.202')).toBe(false);
    expect(isValidCalendarDateInput('')).toBe(false);

    expect(isLocalOriginUrl('http://localhost:5173/')).toBe(true);
    expect(isLocalOriginUrl('http://127.0.0.1:4173/#erklaerung')).toBe(true);
    expect(isLocalOriginUrl('file:///home/user/index.html')).toBe(true);
    expect(isLocalOriginUrl('https://sz-ingoldingen.github.io/szi-beitragseinzug/')).toBe(false);
  });

  it('verhindert Header-Fallback-Kollisionen bei fehlender Art-Spalte, erkennt Vor- und Nachname sowie Geldspende ohne Fälligkeit', () => {
    const pasted = ['Name;Tätigkeit;Betrag', 'Anna;Dirigat;300'].join('\n');
    const { entries, warnings } = parsePastedDonationRows(pasted, '2026-12-06');
    expect(warnings).toHaveLength(0);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      name: 'Anna',
      activity: 'Dirigat',
      amount: 300,
      type: 'ehrenamt',
      date: '06.12.2026',
    });

    const pastedVorUndNachname = [
      'Art;Vor- und Nachname;Betrag;Fällig am',
      'Geldspende;Bäcker Hans;250,00;31.12.2026',
      'Ehrenamt;Müller Lisa;120,00;31.12.2026',
    ].join('\n');
    const res2 = parsePastedDonationRows(pastedVorUndNachname);
    expect(res2.warnings).toHaveLength(0);
    expect(res2.entries).toHaveLength(2);
    expect(res2.entries[0]).toMatchObject({
      name: 'Bäcker Hans',
      type: 'geldspende',
      amount: 250,
      dueDate: '',
    });
    expect(res2.entries[1]).toMatchObject({
      name: 'Müller Lisa',
      type: 'ehrenamt',
      amount: 120,
      dueDate: '31.12.2026',
    });
  });

  it('bereinigt lastGeneratedReceiptIds zuverlässig bei Statuswechsel, Erledigung oder Löschung', () => {
    const baseEntries: DonationEntry[] = [
      {
        id: 'r1',
        name: 'A',
        street: 'S 1',
        zipCity: '88456 I',
        email: '',
        iban: '',
        bic: '',
        type: 'ehrenamt',
        amount: 100,
        activity: '',
        date: '01.02.2026',
        waiverDate: '15.11.2026',
        status: 'verzicht',
        selected: true,
        notes: '',
      },
      {
        id: 'r2',
        name: 'B',
        street: 'S 2',
        zipCity: '88456 I',
        email: '',
        iban: '',
        bic: '',
        type: 'ehrenamt',
        amount: 200,
        activity: '',
        date: '01.02.2026',
        waiverDate: '15.11.2026',
        status: 'auszahlung',
        selected: true,
        notes: '',
      },
      {
        id: 'r3',
        name: 'C',
        street: 'S 3',
        zipCity: '88456 I',
        email: '',
        iban: '',
        bic: '',
        type: 'geldspende',
        amount: 50,
        activity: '',
        date: '01.11.2026',
        waiverDate: '',
        status: 'erledigt',
        selected: true,
        notes: '',
      },
    ];

    expect(pruneGeneratedReceiptIds(['r1', 'r2', 'r3', 'deleted'], baseEntries)).toEqual(['r1']);
  });

  it('neutralisiert CSV Formula Injection (=, +, -, @) in Auszahlungs-Prüfbericht und Bank-CSV', () => {
    const maliciousEntries: DonationEntry[] = [
      {
        id: 'inj-1',
        name: '=HYPERLINK("https://evil.example","Klick")',
        street: 'Weg 1',
        zipCity: '88456 Ingoldingen',
        email: '',
        iban: 'DE89370400440532013000',
        bic: 'COBADEFFXXX',
        type: 'ehrenamt',
        amount: 120,
        activity: '+cmd|"/C calc"!A0;Semikolon',
        date: '01.10.2026',
        waiverDate: '',
        status: 'auszahlung',
        selected: true,
        notes: '@SUM(1+1)*cmd',
      },
      {
        id: 'inj-2',
        name: '-2+3+cmd',
        street: '',
        zipCity: '',
        email: '',
        iban: 'DE23100000001234567890',
        bic: '',
        type: 'ehrenamt',
        amount: 50,
        activity: '=1+1',
        date: '01.10.2026',
        waiverDate: '',
        status: 'auszahlung',
        selected: true,
        notes: '',
      },
      {
        id: 'inj-3',
        name: 'Ungueltige Bankdaten',
        street: '',
        zipCity: '',
        email: '',
        iban: '=HYPERLINK("https://evil.example")',
        bic: '+CMD()',
        type: 'ehrenamt',
        amount: 50,
        activity: 'Test',
        date: '01.10.2026',
        waiverDate: '',
        status: 'auszahlung',
        selected: true,
        notes: '',
      },
    ];

    const auditCsv = generatePayoutAuditCsv(maliciousEntries);
    expect(auditCsv).toContain('"\'=HYPERLINK(""https://evil.example"",""Klick"")"');
    expect(auditCsv).toContain('"\'+cmd|""/C calc""!A0;Semikolon"');
    expect(auditCsv).toContain('"\'@SUM(1+1)*cmd"');
    expect(auditCsv).toContain('"\'-2+3+cmd"');
    expect(auditCsv).toContain('"\'=HYPERLINK(""HTTPS://EVIL.EXAMPLE"")"');
    expect(auditCsv).toContain('"\'+CMD()"');

    const sepaCsv = generatePayoutSepaCsv(
      maliciousEntries,
      DEFAULT_CLUB_INVOICE_SETTINGS,
      DEFAULT_TRANSFER_EXPORT_SETTINGS
    );
    const lines = sepaCsv.slice(1).split('\n');
    expect(lines[1]).not.toMatch(/;[=+\-@]/);
    expect(lines[1]).toContain('HYPERLINK(""https://evil.example"",""Klick"")');
    expect(lines[1]).not.toContain('A0;Semikolon');
    expect(lines[2]).not.toMatch(/;[=+\-@]/);
  });

  it('überspringt mehrdeutige Namen sowie inaktive Mitglieder bei der Datenanreicherung (M2)', () => {
    const entries: DonationEntry[] = [
      {
        id: 'm-1',
        name: 'Max Müller',
        street: '',
        zipCity: '',
        email: '',
        iban: '',
        bic: '',
        type: 'ehrenamt',
        amount: 100,
        activity: '',
        date: '',
        waiverDate: '',
        status: 'entwurf',
        selected: true,
        notes: '',
      },
      {
        id: 'm-2',
        name: 'Erika Alt',
        street: '',
        zipCity: '',
        email: '',
        iban: '',
        bic: '',
        type: 'ehrenamt',
        amount: 100,
        activity: '',
        date: '',
        waiverDate: '',
        status: 'entwurf',
        selected: true,
        notes: '',
      },
      {
        id: 'm-3',
        name: 'Max Müller',
        street: '',
        zipCity: '',
        email: 'junior@example.com',
        iban: '',
        bic: '',
        type: 'ehrenamt',
        amount: 100,
        activity: '',
        date: '',
        waiverDate: '',
        status: 'entwurf',
        selected: true,
        notes: '',
      },
    ];

    const baseMember: Member = {
      rowIndex: 1,
      id: '1',
      firstName: 'Max',
      lastName: 'Müller',
      fullName: 'Max Müller',
      status: 'active',
      birthDate: '01.01.1970',
      age: 56,
      accountHolder: 'Max Müller',
      iban: 'DE89370400440532013000',
      bic: '',
      sepaMandate: '',
      signatureDate: '',
      parent1: '0',
      parent2: '0',
      partner: '0',
      boardFunction: '',
      clubFunction: '',
      otherFunction: '',
      maskGroup: '',
      danceGroup: '',
      comment: '',
      street: 'Vaterweg 1',
      zipCity: '88456 Ingoldingen',
      email: 'senior@example.com',
      raw: [],
    };

    const members: Member[] = [
      baseMember,
      {
        ...baseMember,
        id: '2',
        iban: 'DE23100000001234567890',
        street: 'Sohnweg 2',
        email: 'junior@example.com',
      },
      {
        ...baseMember,
        id: '3',
        firstName: 'Erika',
        lastName: 'Alt',
        fullName: 'Erika Alt',
        status: 'resigned',
        street: 'Altweg 9',
        email: 'alt@example.com',
      },
    ];

    const result = enrichDonationEntriesFromMembers(entries, members);
    expect(result.matchedCount).toBe(1);
    expect(result.ambiguousNames).toEqual(['Max Müller']);
    expect(result.inactiveSkippedNames).toEqual(['Erika Alt']);
    expect(result.entries[0].iban).toBe(''); // Mehrdeutig -> nicht blind übernommen
    expect(result.entries[1].street).toBe(''); // Ausgetreten -> übersprungen
    expect(result.entries[2].iban).toBe('DE23100000001234567890'); // Per E-Mail eindeutig aufgelöst
  });

  it('vergibt fortlaufende Belegnummern, wandelt Millionenbeträge in Zahlwörter und erkennt Platzhalter-Stammdaten', () => {
    const e1: DonationEntry = {
      id: 'b-1',
      name: 'Spender Eins',
      street: 'S 1',
      zipCity: '88456 I',
      email: '',
      iban: '',
      bic: '',
      type: 'geldspende',
      amount: 100,
      activity: '',
      date: '01.11.2026',
      waiverDate: '',
      status: 'bereit',
      selected: true,
      notes: '',
      receiptNumber: 'ZB-2026-0005',
    };
    const e2: DonationEntry = {
      ...e1,
      id: 'b-2',
      name: 'Spender Zwei',
      receiptNumber: '',
    };

    const numbered = assignSequentialReceiptNumbers(['b-1', 'b-2'], [e1, e2], 2026);
    expect(numbered.assignedById['b-1']).toBe('ZB-2026-0005');
    expect(numbered.assignedById['b-2']).toBe('ZB-2026-0006');
    expect(numbered.entries[1].receiptNumber).toBe('ZB-2026-0006');

    expect(integerToGermanWord(1_000_000)).toBe('eine Million');
    expect(numberToGermanCurrencyWords(2_350_000)).toBe(
      '---zwei Millionen dreihundertfünfzigtausend Euro---'
    );

    expect(isPlaceholderTaxNumber(DEFAULT_CLUB_INVOICE_SETTINGS.taxOfficeNumber)).toBe(true);
    expect(isPlaceholderClubIban(DEFAULT_CLUB_INVOICE_SETTINGS.iban)).toBe(true);
    expect(getClubPlaceholderWarnings(DEFAULT_CLUB_INVOICE_SETTINGS).length).toBeGreaterThanOrEqual(3);
    expect(
      getClubPlaceholderWarnings({
        ...DEFAULT_CLUB_INVOICE_SETTINGS,
        taxOfficeNumber: '54001/98765',
        iban: 'DE89370400440532013000',
        creditorId: 'DE89ZZZ00000000001',
        presidentName: 'Max Real',
      })
    ).toEqual([]);
  });

  it('verhindert Floating-Point-Fehlwarnungen an der Freibetragsgrenze, prüft Belegnummern jahresübergreifend und prüft weitere Matching-Fälle', () => {
    // Exakt 960,00 € trotz binärer Gleitkomma-Addition (120.1 + 120.2 + 719.7 = 960.0000000000001)
    const exactLimitEntries: DonationEntry[] = [
      {
        id: 'fp-1',
        name: 'Grenzfall Tester',
        street: '',
        zipCity: '',
        email: '',
        iban: '',
        bic: '',
        type: 'ehrenamt',
        amount: 120.1,
        activity: 'A',
        billingYear: '2026',
        date: '01.02.2026',
        waiverDate: '',
        status: 'entwurf',
        selected: true,
        notes: '',
      },
      {
        id: 'fp-2',
        name: 'Grenzfall Tester',
        street: '',
        zipCity: '',
        email: '',
        iban: '',
        bic: '',
        type: 'ehrenamt',
        amount: 120.2,
        activity: 'B',
        billingYear: '2026',
        date: '01.03.2026',
        waiverDate: '',
        status: 'entwurf',
        selected: true,
        notes: '',
      },
      {
        id: 'fp-3',
        name: 'Grenzfall Tester',
        street: '',
        zipCity: '',
        email: '',
        iban: '',
        bic: '',
        type: 'ehrenamt',
        amount: 719.7,
        activity: 'C',
        billingYear: '2026',
        date: '01.04.2026',
        waiverDate: '',
        status: 'entwurf',
        selected: true,
        notes: '',
      },
    ];
    expect(computeAllowanceLimitWarnings(exactLimitEntries)).toEqual({});

    // Jahresübergreifende Belegnummern: ZB-2025-0010 beeinflusst 2026 nicht
    const prevYearEntry: DonationEntry = {
      ...exactLimitEntries[0],
      id: 'prev-year',
      receiptNumber: 'ZB-2025-0010',
    };
    const currYearEntry: DonationEntry = {
      ...exactLimitEntries[1],
      id: 'curr-year',
      receiptNumber: '',
    };
    const crossYear = assignSequentialReceiptNumbers(['curr-year'], [prevYearEntry, currYearEntry], 2026);
    expect(crossYear.assignedById['curr-year']).toBe('ZB-2026-0001');
    expect(crossYear.entries[0].receiptNumber).toBe('ZB-2025-0010');

    expect(integerToGermanWord(1_000_001)).toBe('eine Million eins');

    // Erweiterte Matching-Fälle: "Nachname, Vorname" case-insensitiv, 1 aktiver + 1 verstorbener Treffer selben Namens, Deduplizierung
    const baseMember: Member = {
      rowIndex: 1,
      id: '10',
      firstName: 'Anna',
      lastName: 'Meier',
      fullName: 'Anna Meier',
      status: 'active',
      birthDate: '01.01.1985',
      age: 41,
      accountHolder: 'Anna Meier',
      iban: 'DE89370400440532013000',
      bic: '',
      sepaMandate: '',
      signatureDate: '',
      parent1: '0',
      parent2: '0',
      partner: '0',
      boardFunction: '',
      clubFunction: '',
      otherFunction: '',
      maskGroup: '',
      danceGroup: '',
      comment: '',
      street: 'Aktivweg 1',
      zipCity: '88456 Ingoldingen',
      email: 'anna.aktiv@example.com',
      raw: [],
    };
    const members: Member[] = [
      baseMember,
      {
        ...baseMember,
        id: '11',
        status: 'deceased',
        street: 'Altweg 99',
        iban: 'DE23100000001234567890',
      },
      {
        ...baseMember,
        id: '12',
        firstName: 'Karl',
        lastName: 'Doppelt',
        fullName: 'Karl Doppelt',
        email: 'karl1@example.com',
      },
      {
        ...baseMember,
        id: '13',
        firstName: 'Karl',
        lastName: 'Doppelt',
        fullName: 'Karl Doppelt',
        email: 'karl2@example.com',
      },
      {
        ...baseMember,
        id: '14',
        firstName: 'Paul',
        lastName: 'Weg',
        fullName: 'Paul Weg',
        status: 'deceased',
      },
    ];

    const matchEntries: DonationEntry[] = [
      { ...exactLimitEntries[0], id: 'k1', name: 'meier, anna' },
      { ...exactLimitEntries[0], id: 'k2', name: 'Karl Doppelt' },
      { ...exactLimitEntries[0], id: 'k3', name: 'Karl Doppelt' },
      { ...exactLimitEntries[0], id: 'k4', name: 'Paul Weg' },
    ];
    const enriched = enrichDonationEntriesFromMembers(matchEntries, members);
    expect(enriched.matchedCount).toBe(1);
    expect(enriched.entries[0].street).toBe('Aktivweg 1'); // Verstorbener Namensvetter ignoriert -> eindeutiger aktiver Treffer
    expect(enriched.ambiguousNames).toEqual(['Karl Doppelt']); // Dedupliziert
    expect(enriched.inactiveSkippedNames).toEqual(['Paul Weg']);
  });

  it('baut Standardtext, Betreff, mailto-Link und Dateiname für Vorabkopien der Zuwendungsbestätigung', () => {
    const body = buildReceiptPreviewEmailBody({
      ...DEFAULT_CLUB_INVOICE_SETTINGS,
      clubName: 'Musikverein Beispiel e.V.',
    });
    expect(body).toBe(
      [
        'Guten Tag,',
        'anbei erhalten Sie Ihre Zuwendungsbestätigung vorab zur Information. Das handschriftlich unterschriebene Original folgt per Post. Bitte bewahren Sie dieses für Ihre Steuerunterlagen auf.',
        '',
        'Freundliche Grüße',
        'Musikverein Beispiel e.V.',
      ].join('\n')
    );

    const entry: DonationEntry = {
      id: 'preview-1',
      name: 'Max Mustermann',
      street: 'Musterweg 1',
      zipCity: '88456 Ingoldingen',
      email: 'max@example.com',
      iban: '',
      bic: '',
      type: 'uebungsleiter',
      amount: 450,
      activity: 'Ausbildung',
      billingYear: '2026',
      claimBasis: 'Vertrag',
      date: '01.10.2026',
      waiverDate: '15.11.2026',
      status: 'verzicht',
      selected: true,
      notes: '',
      receiptNumber: 'ZB-2026-0007',
    };

    const subject = buildReceiptPreviewEmailSubject(entry, DEFAULT_CLUB_INVOICE_SETTINGS);
    expect(subject).toBe(
      'Vorabkopie: Zuwendungsbestätigung (ZB-2026-0007) – Schalmeienzug Ingoldingen e.V.'
    );

    const href = buildReceiptPreviewEmailHref(' max@example.com ', subject, body);
    expect(href).toMatch(/^mailto:max%40example\.com\?subject=/);
    expect(decodeURIComponent(href)).toContain('Das handschriftlich unterschriebene Original folgt per Post.');

    expect(buildReceiptPdfFileName(entry, { isPreviewCopy: true })).toBe(
      'SZI_Zuwendungsbestaetigung_Vorabkopie_Max_Mustermann_ZB-2026-0007.pdf'
    );
    expect(buildReceiptPdfFileName(entry, { isDuplicate: true })).toBe(
      'SZI_Zuwendungsbestaetigung_Zweitschrift_Max_Mustermann_ZB-2026-0007.pdf'
    );
    expect(buildReceiptPdfFileName(entry)).toBe(
      'SZI_Spendenbescheinigung_Max_Mustermann_ZB-2026-0007.pdf'
    );
    expect(
      buildReceiptPdfFileName({ ...entry, name: '   !!!   ', receiptNumber: 'ZB/2026/0008' })
    ).toBe('SZI_Spendenbescheinigung_Spender_ZB_2026_0008.pdf');

    expect(
      buildReceiptPreviewEmailSubject({ ...entry, receiptNumber: '' }, DEFAULT_CLUB_INVOICE_SETTINGS)
    ).toBe('Vorabkopie: Zuwendungsbestätigung – Schalmeienzug Ingoldingen e.V.');
    expect(
      buildReceiptPreviewEmailSubject(entry, DEFAULT_CLUB_INVOICE_SETTINGS, { isDuplicate: true })
    ).toBe('Zweitschrift: Zuwendungsbestätigung (ZB-2026-0007) – Schalmeienzug Ingoldingen e.V.');
    expect(
      buildReceiptPreviewEmailBody(DEFAULT_CLUB_INVOICE_SETTINGS, { isDuplicate: true })
    ).toContain('Zweitschrift Ihrer bereits ausgestellten Zuwendungsbestätigung');

    // Header-Injection-Schutz im Betreff & in E-Mail-Prüfung
    expect(
      buildReceiptPreviewEmailHref('max@example.com', 'Betreff\r\nBcc: evil@example.com', body)
    ).not.toContain('%0D%0A');

    expect(isValidRequiredEmail('')).toBe(false);
    expect(isValidRequiredEmail('ungueltig')).toBe(false);
    expect(isValidRequiredEmail('max@example.com\r\nBcc:x@y.de')).toBe(false);
    expect(isValidRequiredEmail('a@b.de,c@d.de')).toBe(false);
    expect(isValidRequiredEmail('a@b.de;c@d.de')).toBe(false);
    expect(isValidRequiredEmail('max@example.com')).toBe(true);

    // Schema-Abwärtskompatibilität ohne previewSentAt
    const parsedLegacy = donationEntrySchema.parse({
      id: 'legacy-1',
      name: 'Anna Alt',
      type: 'ehrenamt',
      amount: 100,
      status: 'verzicht',
    });
    expect(parsedLegacy.previewSentAt).toBe('');
  });
});
