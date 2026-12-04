import { describe, it, expect } from 'vitest';
import {
  buildWaiverShareUrl,
  computeAllowanceLimitWarnings,
  decodeWaiverLinkPayload,
  encodeWaiverLinkPayload,
  enrichDonationEntriesFromMembers,
  generateDocuSignBulkCsv,
  generatePayoutAuditCsv,
  generatePayoutSepaCsv,
  getReceiptValidationErrors,
  getTaxExemptionValidityWarning,
  numberToGermanCurrencyWords,
  parseDonationType,
  parseGermanAmount,
  parsePastedDonationRows,
} from './donationParser';
import { DEFAULT_CLUB_INVOICE_SETTINGS } from '../types/invoice';
import { DEFAULT_TRANSFER_EXPORT_SETTINGS, DonationEntry } from '../types/donations';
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
  });

  it('erzeugt DocuSign Bulk-CSV, Auszahlungs-CSV und SEPA-Überweisungs-CSV mit UTF-8 BOM', () => {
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

    const dsCsv = generateDocuSignBulkCsv(entries, DEFAULT_CLUB_INVOICE_SETTINGS);
    expect(dsCsv.startsWith('\uFEFF')).toBe(true);
    expect(dsCsv).toContain('Empfaenger::Name');
    expect(dsCsv).toContain('Max Mustermann');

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
      iban: '',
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

    expect(() => encodeWaiverLinkPayload(decoded)).not.toThrow();
    expect(() => decodeWaiverLinkPayload('kaputt!')).toThrow();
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
  });
});
