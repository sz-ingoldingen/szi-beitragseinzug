import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  generateBatchDonationReceiptsPdf,
  generatePayoutVoucherPdf,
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

  it('erzeugt die persönliche Erklärungs-PDF für Auszahlung und Verzicht', async () => {
    const entry = createDemoDonationEntries(2026)[0];
    const payload = buildWaiverLinkPayload(entry, DEFAULT_CLUB_INVOICE_SETTINGS);

    const waiverBytes = await generateWaiverChoicePdf(payload, 'verzicht', {
      street: 'Vorstandsweg 1',
      zipCity: '88456 Ingoldingen',
      iban: '',
      signedDate: '04.12.2026',
    });
    const waiverDoc = await PDFDocument.load(waiverBytes);
    expect(waiverDoc.getPageCount()).toBe(1);

    const payoutBytes = await generateWaiverChoicePdf(payload, 'auszahlung', {
      street: 'Vorstandsweg 1',
      zipCity: '88456 Ingoldingen',
      iban: 'DE93100000000000000003',
      signedDate: '04.12.2026',
    });
    const payoutDoc = await PDFDocument.load(payoutBytes);
    expect(payoutDoc.getPageCount()).toBe(1);
  });

  it('bereinigt Nicht-WinAnsi-Sonderzeichen sicher für Standard-PDF-Schriften (inkl. Zeilenumbrüchen)', () => {
    expect(sanitizeForWinAnsi('Test – „Zitat“ €\näöüß 🎉')).toBe('Test - "Zitat" € äöüß ');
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
});
