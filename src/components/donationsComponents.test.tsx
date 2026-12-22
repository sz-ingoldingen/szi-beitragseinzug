import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { ClubTaxSettingsPanel } from './ClubTaxSettingsPanel';
import { DonationPasteModal } from './DonationPasteModal';
import { DonationSendModal } from './DonationSendModal';
import { DonationsWorkspace } from './DonationsWorkspace';
import { Header } from './Header';
import { InvoiceDocument, resolveSafeLogoSrc } from './InvoiceDocument';
import { PayoutExportModal } from './PayoutExportModal';
import { ReceiptEmailModal } from './ReceiptEmailModal';
import { WaiverLinkPage } from './WaiverLinkPage';
import { DEFAULT_CLUB_INVOICE_SETTINGS } from '../types/invoice';
import { DEFAULT_TRANSFER_EXPORT_SETTINGS, DonationEntry } from '../types/donations';
import { buildWaiverShareUrl } from '../utils/donationParser';

describe('Pauschalen & Spenden React-Komponenten (SSR-Integritätsprüfung)', () => {
  const sampleEntries: DonationEntry[] = [
    {
      id: 'open-valid',
      name: 'Max Offen',
      street: 'Weg 1',
      zipCity: '88456 Ingoldingen',
      email: 'max@example.com',
      iban: '',
      bic: '',
      type: 'ehrenamt',
      amount: 300,
      activity: 'Orga',
      billingYear: '2026',
      claimBasis: 'Ausschussbeschluss',
      date: '23.11.2026',
      dueDate: '',
      waiverDate: '',
      status: 'entwurf',
      selected: true,
      notes: '',
    },
    {
      id: 'open-invalid',
      name: '',
      street: '',
      zipCity: '',
      email: '',
      iban: '',
      bic: '',
      type: 'ehrenamt',
      amount: 0,
      activity: '',
      billingYear: '2026',
      claimBasis: '',
      date: '',
      dueDate: '',
      waiverDate: '',
      status: 'entwurf',
      selected: true,
      notes: '',
    },
    {
      id: 'done-waiver',
      name: 'Julia Fertig',
      street: 'Blütenweg 7',
      zipCity: '88456 Ingoldingen',
      email: 'julia@example.com',
      iban: '',
      bic: '',
      type: 'uebungsleiter',
      amount: 650,
      activity: 'Ausbildung',
      billingYear: '2026',
      claimBasis: 'Übungsleitervertrag',
      date: '01.10.2026',
      dueDate: '',
      waiverDate: '18.11.2026',
      status: 'verzicht',
      selected: true,
      notes: '',
    },
  ];

  it('DonationSendModal filtert abgeschlossene Zeilen standardmäßig aus, blendet Fokuszeilen ein und zählt nur gültige Entwürfe', () => {
    const htmlDefault = renderToStaticMarkup(
      <DonationSendModal
        isOpen={true}
        onClose={() => {}}
        entries={sampleEntries}
        clubSettings={DEFAULT_CLUB_INVOICE_SETTINGS}
        onMarkAsSent={() => {}}
      />
    );
    expect(htmlDefault).toContain('Max Offen');
    expect(htmlDefault).not.toContain('Julia Fertig');
    expect(htmlDefault).toContain('Auch bereits beantwortete / erledigte Pauschalen anzeigen (1)');
    // Unvollständiger Entwurf ("open-invalid") darf nicht im Bulk-Versenden-Zähler landen (nur 1 gültiger Entwurf!)
    expect(htmlDefault).toContain('Alle offenen Entwürfe (1) als „Versendet“ markieren');
    expect(htmlDefault).toContain('Link kopieren');
    expect(htmlDefault).toContain('Text + Link');

    // Mit focusEntryId auf abgeschlossene Zeile wird diese gezielt eingeblendet
    const htmlFocused = renderToStaticMarkup(
      <DonationSendModal
        isOpen={true}
        onClose={() => {}}
        entries={sampleEntries}
        clubSettings={DEFAULT_CLUB_INVOICE_SETTINGS}
        focusEntryId="done-waiver"
        onMarkAsSent={() => {}}
      />
    );
    expect(htmlFocused).toContain('Julia Fertig');
  });

  it('DonationSendModal warnt sichtbar bei langen mailto-Links (> 1.900 Zeichen)', () => {
    const veryLongEntry: DonationEntry = {
      ...sampleEntries[0],
      id: 'long-1',
      name: 'Maximilian Mustermann-Doppelname',
      activity: 'Sehr ausführliche Tätigkeitsbeschreibung für Chor-, Register- und Nachwuchsprobenarbeit im gesamten Vereinsjahr',
      claimBasis: 'Ausschussbeschluss und schriftlicher Übungsleitervertrag vom Jahresanfang',
    };
    const html = renderToStaticMarkup(
      <DonationSendModal
        isOpen={true}
        onClose={() => {}}
        entries={[veryLongEntry]}
        clubSettings={DEFAULT_CLUB_INVOICE_SETTINGS}
        onMarkAsSent={() => {}}
      />
    );
    expect(html).toContain('Hinweis zu langen E-Mail-Links');
  });

  it('WaiverLinkPage rendert ohne Vorauswahl und hält Blanko-PDF sowie Validierungsanzeigen bereit', () => {
    const url = buildWaiverShareUrl(
      sampleEntries[0],
      DEFAULT_CLUB_INVOICE_SETTINGS,
      'https://sz-ingoldingen.github.io/szi-beitragseinzug/'
    );
    const token = url.split('#erklaerung?d=')[1];
    const html = renderToStaticMarkup(<WaiverLinkPage token={token} onExitToApp={() => {}} />);

    expect(html).toContain('Max Offen');
    expect(html).toContain('Blanko-PDF (ohne Auswahl)');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('Datenschutzhinweise (Art. 13 / 14 DSGVO)');
    expect(html).toContain('Widerspruch (Art. 21 DSGVO)');
    expect(html).toContain('Anschrift und IBAN nicht im Link gespeichert');
    expect(html).not.toContain('DocuSign');
  });

  it('DonationsWorkspace zeigt sichtbares Warnbanner bei abgelaufenen/unvollständigen Stammdaten', () => {
    const expiredSettings = {
      ...DEFAULT_CLUB_INVOICE_SETTINGS,
      taxExemptionDate: '01.01.2010',
    };
    const html = renderToStaticMarkup(
      <DonationsWorkspace
        clubSettings={expiredSettings}
        onSaveClubSettings={() => {}}
        rawMembers={[]}
        onDownloadCsv={() => {}}
      />
    );
    expect(html).toContain('Stammdaten prüfen');
    expect(html).toContain('§ 63 Abs. 5 AO');
  });

  it('ClubTaxSettingsPanel und DonationPasteModal rendern sauber inkl. Zwecklängen-Hinweis', () => {
    const longPurposeSettings = {
      ...DEFAULT_CLUB_INVOICE_SETTINGS,
      charitablePurpose:
        'Förderung von Kunst und Kultur, der Jugendhilfe sowie des traditionellen regionalen Brauchtums',
    };
    const settingsHtml = renderToStaticMarkup(
      <ClubTaxSettingsPanel settings={longPurposeSettings} onSave={() => {}} />
    );
    expect(settingsHtml).toContain('Sehr lange Zwecktexte');
    expect(settingsHtml).toContain('SEPA-Gläubiger-ID (Beitragseinzug)');
    expect(settingsHtml).not.toContain('DocuSign');

    const pasteHtml = renderToStaticMarkup(
      <DonationPasteModal isOpen={true} onClose={() => {}} onImportEntries={() => {}} />
    );
    expect(pasteHtml).toContain('TT.MM.JJJJ (optional)');
    expect(pasteHtml).toContain('An bestehende Liste anfügen');
  });

  it('Header zeigt sachliche Datenschutzanzeige und Browser-Daten-Löschen-Button (H3, K2)', () => {
    const html = renderToStaticMarkup(
      <Header activeArea="donations" onSelectArea={() => {}} onClearLocalData={() => {}} />
    );
    expect(html).toContain('Lokale Verarbeitung im Browser');
    expect(html).not.toContain('DSGVO-sicher');
    expect(html).toContain('Browser-Daten löschen');
  });

  it('PayoutExportModal sperrt SEPA-Export bei Muster-IBAN und warnt bei Freibetragsüberschreitung (M1, M4)', () => {
    const payoutOverLimit: DonationEntry = {
      ...sampleEntries[0],
      id: 'pay-over',
      name: 'Max Auszahlung',
      iban: 'DE89370400440532013000',
      amount: 1200,
      status: 'auszahlung',
    };
    const html = renderToStaticMarkup(
      <PayoutExportModal
        isOpen={true}
        onClose={() => {}}
        entries={[payoutOverLimit]}
        clubSettings={DEFAULT_CLUB_INVOICE_SETTINGS}
        transferSettings={DEFAULT_TRANSFER_EXPORT_SETTINGS}
        onSaveTransferSettings={() => {}}
        onDownloadCsv={() => {}}
      />
    );
    expect(html).toContain('Muster-IBAN');
    expect(html).toContain('Jahresfreibetrag');
    const sepaButtonMatch = html.match(/<button\b[^>]*>(?:(?!<\/button>).)*SEPA-Überweisung CSV(?:(?!<\/button>).)*<\/button>/s);
    expect(sepaButtonMatch?.[0]).toContain('disabled=""');
  });

  it('InvoiceDocument löst relative und unsichere Logo-URLs sauber auf (Blocker 3, M3)', () => {
    expect(resolveSafeLogoSrc('./szi_wappen.svg', '/szi-beitragseinzug/')).toBe(
      '/szi-beitragseinzug/szi_wappen.svg'
    );
    expect(resolveSafeLogoSrc('/szi_wappen.svg', '/szi-beitragseinzug/')).toBe(
      '/szi-beitragseinzug/szi_wappen.svg'
    );
    expect(resolveSafeLogoSrc('https://evil.example/tracker.png', '/szi-beitragseinzug/')).toBe(
      '/szi-beitragseinzug/szi_wappen.svg'
    );

    const html = renderToStaticMarkup(
      <InvoiceDocument
        data={{
          invoiceNumber: 'RE-2026-1001',
          invoiceDate: '06.12.2026',
          dueDate: '20.12.2026',
          payerId: '1001',
          payerName: 'Max Tester',
          street: 'Weg 1',
          zipCity: '88456 Ingoldingen',
          isFamily: false,
          memberCount: 1,
          items: [{ memberId: '1001', memberName: 'Max Tester', status: 'active', description: 'Beitrag', amount: 25 }],
          totalAmount: 25,
          remittanceInfo: 'RE-2026-1001',
        }}
        settings={{ ...DEFAULT_CLUB_INVOICE_SETTINGS, logoUrl: 'https://evil.example/pixel.png' }}
      />
    );
    expect(html).not.toContain('evil.example');
    expect(html).toContain('szi_wappen.svg');
  });

  it('DonationsWorkspace arbeitet im RAM mit IBAN-Maskierung, Einzel-PDF-Button, Vorab-E-Mail-Button und Muster-Stammdaten-Hinweis', () => {
    const entriesWithPreview = sampleEntries.map(e =>
      e.id === 'done-waiver'
        ? { ...e, receiptNumber: 'ZB-2026-0003', previewSentAt: '22.12.2026' }
        : e
    );
    const html = renderToStaticMarkup(
      <DonationsWorkspace
        entries={entriesWithPreview}
        onEntriesChange={() => {}}
        clubSettings={DEFAULT_CLUB_INVOICE_SETTINGS}
        onSaveClubSettings={() => {}}
        rawMembers={[]}
        onDownloadCsv={() => {}}
      />
    );
    expect(html).toContain('Nur im RAM');
    expect(html).toContain('Datenschutz aktiv');
    expect(html).toContain('Muster-Stammdaten aktiv');
    expect(html).toContain('Einzel-PDF Spendenbescheinigung für diese Person herunterladen');
    expect(html).toContain('Vorabkopie der Zuwendungsbestätigung per E-Mail senden (PDF + Mail)');
    expect(html).toContain('ZB-2026-0003');
    expect(html).toContain('Vorab gemailt (22.12.2026)');

    const htmlDone = renderToStaticMarkup(
      <DonationsWorkspace
        entries={sampleEntries.map(e =>
          e.id === 'done-waiver' ? { ...e, status: 'erledigt' } : e
        )}
        onEntriesChange={() => {}}
        clubSettings={DEFAULT_CLUB_INVOICE_SETTINGS}
        onSaveClubSettings={() => {}}
        rawMembers={[]}
        onDownloadCsv={() => {}}
      />
    );
    expect(htmlDone).toContain('Zweitschrift der Zuwendungsbestätigung per E-Mail senden (PDF + Mail)');
  });

  it('ReceiptEmailModal zeigt Standardtext, projizierte Belegnummer, Vorabkopie-Option und prüft Fehl-/Duplikat-Fälle', () => {
    const html = renderToStaticMarkup(
      <ReceiptEmailModal
        isOpen={true}
        onClose={() => {}}
        entry={sampleEntries[2]}
        allEntries={sampleEntries}
        clubSettings={DEFAULT_CLUB_INVOICE_SETTINGS}
        onPreviewSent={() => {}}
      />
    );
    expect(html).toContain('Zuwendungsbestätigung als Vorabkopie per E-Mail senden');
    expect(html).toContain('Beleg-Nr. ZB-2026-0001');
    expect(html).toContain('julia@example.com');
    expect(html).toContain('Das handschriftlich unterschriebene Original folgt per Post.');
    expect(html).toContain('Schalmeienzug Ingoldingen e.V.');
    expect(html).toContain('VORABKOPIE (ohne Unterschrift)');
    expect(html).toContain('PDF laden &amp; E-Mail öffnen');

    // Geschlossener Zustand / fehlender Eintrag rendert nichts
    expect(
      renderToStaticMarkup(
        <ReceiptEmailModal
          isOpen={false}
          onClose={() => {}}
          entry={sampleEntries[2]}
          allEntries={sampleEntries}
          clubSettings={DEFAULT_CLUB_INVOICE_SETTINGS}
          onPreviewSent={() => {}}
        />
      )
    ).toBe('');
    expect(
      renderToStaticMarkup(
        <ReceiptEmailModal
          isOpen={true}
          onClose={() => {}}
          entry={null}
          allEntries={sampleEntries}
          clubSettings={DEFAULT_CLUB_INVOICE_SETTINGS}
          onPreviewSent={() => {}}
        />
      )
    ).toBe('');

    // Fehlende E-Mail-Adresse blockiert Versand-Button und zeigt Hinweis
    const htmlNoEmail = renderToStaticMarkup(
      <ReceiptEmailModal
        isOpen={true}
        onClose={() => {}}
        entry={{ ...sampleEntries[2], email: '' }}
        allEntries={sampleEntries}
        clubSettings={DEFAULT_CLUB_INVOICE_SETTINGS}
        onPreviewSent={() => {}}
      />
    );
    expect(htmlNoEmail).toContain('Keine gültige E-Mail-Adresse hinterlegt');
    const sendBtnMatch = htmlNoEmail.match(
      /<button\b[^>]*>(?:(?!<\/button>).)*PDF laden &amp; E-Mail öffnen(?:(?!<\/button>).)*<\/button>/s
    );
    expect(sendBtnMatch?.[0]).toContain('disabled=""');

    // Bereits erledigter Eintrag zeigt Zweitschrift-Hinweise statt Vorabkopie-Checkbox
    const htmlDuplicate = renderToStaticMarkup(
      <ReceiptEmailModal
        isOpen={true}
        onClose={() => {}}
        entry={{ ...sampleEntries[2], status: 'erledigt', receiptNumber: 'ZB-2026-0005' }}
        allEntries={sampleEntries}
        clubSettings={DEFAULT_CLUB_INVOICE_SETTINGS}
        onPreviewSent={() => {}}
      />
    );
    expect(htmlDuplicate).toContain('Zweitschrift der Zuwendungsbestätigung per E-Mail senden');
    expect(htmlDuplicate).toContain('ZWEITSCHRIFT / DUPLIKAT');
    expect(htmlDuplicate).not.toContain('Auf Vorab-PDF als');

    // Langer Betreff -> Warnung bei mailto > 1.900 Zeichen
    const htmlLongMailto = renderToStaticMarkup(
      <ReceiptEmailModal
        isOpen={true}
        onClose={() => {}}
        entry={sampleEntries[2]}
        allEntries={sampleEntries}
        clubSettings={{
          ...DEFAULT_CLUB_INVOICE_SETTINGS,
          clubName: 'X'.repeat(2000),
        }}
        onPreviewSent={() => {}}
      />
    );
    expect(htmlLongMailto).toContain('Hinweis zu langem E-Mail-Link');
  });
});
