import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { ClubTaxSettingsPanel } from './ClubTaxSettingsPanel';
import { DonationPasteModal } from './DonationPasteModal';
import { DonationSendModal } from './DonationSendModal';
import { DonationsWorkspace } from './DonationsWorkspace';
import { WaiverLinkPage } from './WaiverLinkPage';
import { DEFAULT_CLUB_INVOICE_SETTINGS } from '../types/invoice';
import { DonationEntry } from '../types/donations';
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
    expect(settingsHtml).not.toContain('DocuSign');

    const pasteHtml = renderToStaticMarkup(
      <DonationPasteModal isOpen={true} onClose={() => {}} onImportEntries={() => {}} />
    );
    expect(pasteHtml).toContain('TT.MM.JJJJ (optional)');
    expect(pasteHtml).toContain('An bestehende Liste anfügen');
  });
});
