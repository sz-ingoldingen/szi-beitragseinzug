import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, it, expect } from 'vitest';
import { PDFArray, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import {
  generateBatchDonationReceiptsPdf,
  generatePayoutVoucherPdf,
  generateSingleDonationReceiptPdf,
  generateWaiverChoicePdf,
  sanitizeForWinAnsi,
} from './donationPdf';
import { DEFAULT_CLUB_INVOICE_SETTINGS } from '../types/invoice';
import { createDemoDonationEntries } from './donationSampleData';
import { buildWaiverLinkPayload } from './donationParser';

describe('donationPdf (BMF Anlage 3 Sammel-PDF & Belege)', () => {
  const templatePath = path.resolve(
    process.cwd(),
    'public/templates/Muster_Geldzuwendungen.pdf'
  );

  it('erzeugt ein mehrseitiges Sammel-PDF auf Basis der offiziellen Vorlage Muster_Geldzuwendungen.pdf', async () => {
    const templateBytes = fs.readFileSync(templatePath);
    const demo = createDemoDonationEntries(2026);
    const eligible = demo.filter(e => e.status === 'verzicht' || e.type === 'geldspende');
    expect(eligible.length).toBeGreaterThanOrEqual(2);

    const outBytes = await generateBatchDonationReceiptsPdf(
      eligible,
      DEFAULT_CLUB_INVOICE_SETTINGS,
      templateBytes,
      '04.12.2026'
    );

    const outDoc = await PDFDocument.load(outBytes);
    expect(outDoc.getPageCount()).toBe(eligible.length);
  });

  it('unterstützt auch Feststellungsbescheid nach § 60a AO', async () => {
    const templateBytes = fs.readFileSync(templatePath);
    const demo = createDemoDonationEntries(2026);
    const single = [demo[0]];

    const settings60a = {
      ...DEFAULT_CLUB_INVOICE_SETTINGS,
      taxExemptionType: 'feststellung_60a' as const,
    };

    const outBytes = await generateBatchDonationReceiptsPdf(
      single,
      settings60a,
      templateBytes,
      '04.12.2026'
    );

    const outDoc = await PDFDocument.load(outBytes);
    expect(outDoc.getPageCount()).toBe(1);
  });

  it('lehnt unvollständige Pflichtangaben vor der PDF-Erzeugung ab', async () => {
    const templateBytes = fs.readFileSync(templatePath);
    const badEntry = {
      ...createDemoDonationEntries(2026)[0],
      street: '',
    };

    await expect(
      generateBatchDonationReceiptsPdf(
        [badEntry],
        DEFAULT_CLUB_INVOICE_SETTINGS,
        templateBytes
      )
    ).rejects.toThrow(/Anschrift/);

    const missingWaiverDate = {
      ...createDemoDonationEntries(2026)[0],
      waiverDate: '',
    };

    await expect(
      generateBatchDonationReceiptsPdf(
        [missingWaiverDate],
        DEFAULT_CLUB_INVOICE_SETTINGS,
        templateBytes
      )
    ).rejects.toThrow(/Verzichtsdatum/);
  });

  it('erzeugt einen mehrseitigen Auszahlungsbeleg als PDF bei vielen Positionen', async () => {
    const base = createDemoDonationEntries(2026).find(e => e.status === 'auszahlung')!;
    const many = Array.from({ length: 30 }, (_, idx) => ({
      ...base,
      id: `p-${idx}`,
      name: `Person ${idx + 1}`,
    }));

    const outBytes = await generatePayoutVoucherPdf(
      many,
      DEFAULT_CLUB_INVOICE_SETTINGS,
      '04.12.2026'
    );
    const outDoc = await PDFDocument.load(outBytes);
    expect(outDoc.getPageCount()).toBeGreaterThan(1);
  });

  const decodeStreamsFromPage = (doc: PDFDocument, pageIndex: number): string => {
    const page = doc.getPage(pageIndex);
    const contentsObj = page.node.lookup(PDFName.of('Contents'));
    const streams: PDFRawStream[] = [];
    if (contentsObj instanceof PDFArray) {
      for (let i = 0; i < contentsObj.size(); i++) {
        const item = doc.context.lookup(contentsObj.get(i));
        if (item instanceof PDFRawStream) streams.push(item);
      }
    } else if (contentsObj instanceof PDFRawStream) {
      streams.push(contentsObj);
    }

    const decodedParts = streams.map(stream => {
      const filter = stream.dict.get(PDFName.of('Filter'));
      const buf = Buffer.from(stream.contents);
      const raw = filter ? zlib.inflateSync(buf) : buf;
      const rawText = raw.toString('latin1');
      const hexMatches = [...rawText.matchAll(/<([0-9A-Fa-f]+)>/g)].map(m =>
        Buffer.from(m[1], 'hex').toString('latin1')
      );
      const litMatches = [...rawText.matchAll(/\(([^()]*)\)\s*Tj/g)].map(m => m[1]);
      return [...hexMatches, ...litMatches].join('\n');
    });
    return decodedParts.join('\n');
  };

  it('erzeugt die persönliche Erklärungs-PDF für Auszahlung, Verzicht und Blanko inkl. aller neuen Felder', async () => {
    const entry = createDemoDonationEntries(2026).find(e => e.id === 'demo-5')!;
    const payload = buildWaiverLinkPayload(entry, DEFAULT_CLUB_INVOICE_SETTINGS);

    const extractPageContent = async (bytes: Uint8Array): Promise<string> => {
      const doc = await PDFDocument.load(bytes);
      expect(doc.getPageCount()).toBe(1);
      return decodeStreamsFromPage(doc, 0);
    };

    const waiverBytes = await generateWaiverChoicePdf(payload, 'verzicht', {
      street: 'Beispielweg 3',
      zipCity: '88456 Ingoldingen',
      iban: '',
      signedDate: '06.12.2026',
      signedPlace: 'Ingoldingen',
    });
    const waiverText = await extractPageContent(waiverBytes);
    expect(waiverText).toContain('Erklärung zur Auszahlung oder zum Verzicht auf die Vergütung');
    expect(waiverText).toContain('Vorgangs-ID:');
    expect(waiverText).toContain('demo-5');
    expect(waiverText).toContain('1. Vorstand / 2026');
    expect(waiverText).toContain('Ausschussbeschluss vom 23.11.2026');
    expect(waiverText).not.toContain('Fällig am:');
    expect(waiverText).toContain('960,00');
    expect(waiverText).toContain('Auszahlung auf mein Konto');
    expect(waiverText).toContain('Freiwilliger Verzicht auf die Auszahlung (Rückspende)');
    expect(waiverText).toContain('Schalmeienzug Ingoldingen e. V.');
    expect(waiverText).toContain('Ich verzichte freiwillig und in voller Höhe auf die Auszahlung');
    expect(waiverText).toContain('Ingoldingen, 06.12.2026');
    expect(waiverText).toContain('Unterschrift berechtigte Person');
    expect(waiverText).toContain('Annahme durch den Verein');
    expect(waiverText).toContain('Der Schalmeienzug Ingoldingen e. V. nimmt den Verzicht an.');
    expect(waiverText).toContain('Unterschrift für den Verein');

    // Mit hinterlegtem Fälligkeitsdatum und Auswahl "Auszahlung" (kein Annahme-Block!)
    const entryWithDue = createDemoDonationEntries(2026).find(e => e.id === 'demo-3')!;
    const payloadWithDue = buildWaiverLinkPayload(entryWithDue, DEFAULT_CLUB_INVOICE_SETTINGS);
    const payoutBytes = await generateWaiverChoicePdf(payloadWithDue, 'auszahlung', {
      street: 'Musterstraße 1',
      zipCity: '88456 Ingoldingen',
      iban: 'DE89370400440532013000',
      signedDate: '06.12.2026',
    });
    const payoutText = await extractPageContent(payoutBytes);
    expect(payoutText).toContain('Fällig am:');
    expect(payoutText).toContain('31.12.2026');
    expect(payoutText).toContain('Auszahlung auf mein Konto');
    expect(payoutText).toContain('DE89370400440532013000');
    expect(payoutText).toContain('06.12.2026');
    expect(payoutText).not.toContain('Annahme durch den Verein');

    // Blanko-PDF (beide Optionen leer, interaktive Einfachauswahl, kein vorgefülltes Unterschriftsdatum, Annahme-Block für Papier-Verzicht)
    const blankBytes = await generateWaiverChoicePdf(payload, null, {
      street: 'Beispielweg 3',
      zipCity: '88456 Ingoldingen',
      iban: '',
      signedDate: '',
    });
    const blankText = await extractPageContent(blankBytes);
    expect(blankText).toContain('Auszahlung auf mein Konto');
    expect(blankText).toContain('Freiwilliger Verzicht auf die Auszahlung (Rückspende)');
    expect(blankText).toContain('Annahme durch den Verein (nur bei Auswahl "Verzicht")');
    expect(blankText).not.toContain('06.12.2026');

    const blankDoc = await PDFDocument.load(blankBytes);
    const decisionGroup = blankDoc.getForm().getRadioGroup('entscheidung');
    expect(decisionGroup.getSelected()).toBeUndefined();
    expect(decisionGroup.getOptions()).toEqual(['auszahlung', 'verzicht']);
  });

  it('transliteriert Sonderzeichen außerhalb von WinAnsi statt sie kommentarlos zu löschen (N2)', () => {
    expect(sanitizeForWinAnsi('Test – „Zitat“ €\näöüß 🎉')).toBe('Test - "Zitat" € äöüß ');
    expect(sanitizeForWinAnsi('Łukasz Śliwiński / Erdoğan / Dvořák')).toBe(
      'Lukasz Sliwinski / Erdogan / Dvorák'
    );
    expect(sanitizeForWinAnsi('Ba\u0308cker')).toBe('Bäcker');
  });

  it('erzeugt Einzel-PDF mit Belegnummer, Duplikat-Vermerk bei Status Erledigt sowie sauberem Textumbruch', async () => {
    const templateBytes = fs.readFileSync(templatePath);
    const doneEntry = {
      ...createDemoDonationEntries(2026)[0],
      name: 'Łukasz Sehr-Langer-Doppelname-Empfänger-Mit-Viel-Text-In-Der-Box',
      street: 'Sehr lange Straßenbezeichnung mit Zusätzen und Hausnummer 123a Hinterhaus',
      zipCity: '88456 Ingoldingen-Winterstettenstadt im Landkreis Biberach',
      amount: 1_000_001,
      status: 'erledigt' as const,
      receiptNumber: 'ZB-2026-0007',
    };

    const singleBytes = await generateSingleDonationReceiptPdf(
      doneEntry,
      DEFAULT_CLUB_INVOICE_SETTINGS,
      templateBytes,
      '06.12.2026'
    );
    const singleDoc = await PDFDocument.load(singleBytes);
    expect(singleDoc.getPageCount()).toBe(1);
    const singleText = decodeStreamsFromPage(singleDoc, 0);
    expect(singleText).toContain('Beleg-Nr.: ZB-2026-0007');
    expect(singleText).toContain('ZWEITSCHRIFT / DUPLIKAT');
    expect(singleText).toContain('Lukasz');
    expect(singleText).toContain('eine Million eins Euro');
  });

  it('crasht nicht bei Zeilenumbrüchen im Zweck oder langen Beträgen in Buchstaben (z. B. 2.478,99 €)', async () => {
    const templateBytes = fs.readFileSync(templatePath);
    const entry = {
      ...createDemoDonationEntries(2026)[0],
      amount: 2478.99,
    };
    const settingsWithNewlines = {
      ...DEFAULT_CLUB_INVOICE_SETTINGS,
      charitablePurpose: 'Förderung von Kunst und Kultur\nsowie des traditionellen Brauchtums',
    };

    const outBytes = await generateBatchDonationReceiptsPdf(
      [entry],
      settingsWithNewlines,
      templateBytes,
      '04.12.2026'
    );
    const outDoc = await PDFDocument.load(outBytes);
    expect(outDoc.getPageCount()).toBe(1);
  });

  it('bricht extrem lange Zahlwörter (z. B. 777.777,77 €) ohne horizontalen Überlauf um und schützt Auszahlungsbeleg-Seitenränder', async () => {
    const templateBytes = fs.readFileSync(templatePath);
    const bigEntry = {
      ...createDemoDonationEntries(2026)[0],
      amount: 777777.77,
    };
    const longPurposeSettings = {
      ...DEFAULT_CLUB_INVOICE_SETTINGS,
      charitablePurpose:
        'Förderung von Kunst und Kultur, Jugendbildung sowie des traditionellen Brauchtums',
    };

    const receiptBytes = await generateBatchDonationReceiptsPdf(
      [bigEntry],
      longPurposeSettings,
      templateBytes,
      '04.12.2026'
    );
    const receiptDoc = await PDFDocument.load(receiptBytes);
    expect(receiptDoc.getPageCount()).toBe(1);
    const receiptText = decodeStreamsFromPage(receiptDoc, 0);
    expect(receiptText).toContain('siebenundsiebzig');
    expect(receiptText).toContain('Cent---');

    // 23 Einträge bei Auszahlungsbeleg führen dazu, dass der Abschlussblock auf eine neue Seite umbricht statt am unteren Rand zu kleben
    const basePayout = createDemoDonationEntries(2026).find(e => e.status === 'auszahlung')!;
    const boundaryEntries = Array.from({ length: 23 }, (_, idx) => ({
      ...basePayout,
      id: `b-${idx}`,
      name: `WWWWWWWWWWWWWWWWWWWWWWWWWWWW ${idx + 1}`,
      activity: 'Sehr lange Tätigkeitsbeschreibung für Auszahlungsbeleg mit vielen Wörtern',
    }));
    const voucherBytes = await generatePayoutVoucherPdf(
      boundaryEntries,
      DEFAULT_CLUB_INVOICE_SETTINGS,
      '04.12.2026'
    );
    const voucherDoc = await PDFDocument.load(voucherBytes);
    expect(voucherDoc.getPageCount()).toBe(2);
    const page2Text = decodeStreamsFromPage(voucherDoc, 1);
    expect(page2Text).toContain('Gesamtsumme Auszahlungen:');
    expect(page2Text).toContain('Auszahlung geprüft');

    // Lange Vereinsanschrift im Direkt-Link-PDF bricht sauber um
    const longPayload = {
      ...buildWaiverLinkPayload(basePayout, DEFAULT_CLUB_INVOICE_SETTINGS),
      clubName: 'Sehr langer Musik- und Schalmeienverein Ingoldingen-Winterstettenstadt e.V.',
      clubAddress: 'Sehr lange Vereinsgeschäftsstelle Straße Nummer 123a, 88456 Ingoldingen im Landkreis Biberach',
    };
    const choiceBytes = await generateWaiverChoicePdf(longPayload, null, {
      street: 'Testweg 1',
      zipCity: '88456 Ingoldingen',
      iban: '',
      signedDate: '',
    });
    const choiceDoc = await PDFDocument.load(choiceBytes);
    expect(choiceDoc.getPageCount()).toBe(1);
  });
});
