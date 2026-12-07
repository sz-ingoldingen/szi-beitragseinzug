---
name: donations-and-pdf
description: >-
  Use when working on the Pauschalen & Spenden module, club tax/receipt settings,
  BMF donation receipts (Muster_Geldzuwendungen.pdf), PDF generation with pdf-lib,
  waiver share links (#erklaerung?d=...), payout CSV/PDF exports, or encrypted workspace
  backups in DonationsWorkspace.tsx, ClubTaxSettingsPanel.tsx, donationParser.ts,
  donationPdf.ts, donationStorage.ts, WaiverLinkPage.tsx, or src/types/donations.ts.
---

# Pauschalen, Spenden, PDF-Bescheinigungen & Erklärungs-Links

## Wichtige Einstiegspunkte (per `rg -n` direkt anspringen)

- **`src/types/donations.ts` (~135 Z.):** `DonationEntryType` (`'uebungsleiter' | 'ehrenamt' | 'geldspende'`), `DonationWorkflowStatus`, `ALLOWANCE_LIMITS_2026`, `donationEntrySchema`, `donationWorkspaceExportSchema`, `waiverLinkPayloadSchema`
- **`src/utils/donationParser.ts` (~1.270 Z.):**
  - Import & Abgleich: `parseGermanAmount`, `parseDonationType`, `parsePastedDonationRows`, `enrichDonationEntriesFromMembers` (schließt `isInactiveMember` aus, kein blindes Match bei Namensgleichheit!)
  - Validierung & Bescheinigungen: `computeAllowanceLimitWarnings` (Cent-genau), `isReceiptEligible`, `assignSequentialReceiptNumbers` (`ZB-JJJJ-NNNN`), `getEntryReceiptErrors`, `getClubSettingsReceiptErrors`, `getClubPlaceholderWarnings`, `getReceiptValidationErrors`, `getTaxExemptionValidityWarning`
  - Zahlwörter & CSV-Exporte: `integerToGermanWord`, `numberToGermanCurrencyWords`, `generatePayoutAuditCsv`, `generatePayoutSepaCsv` (`'atruvia' | 'compact'` – nicht mit `'volksbank'` aus `sepaCalculator.ts` verwechseln!, inkl. Formula-Sanitizing)
  - Direkt-Link `#erklaerung?d=...`: `encodeWaiverLinkPayload`, `decodeWaiverLinkPayload`, `buildWaiverLinkPayload`, `buildWaiverShareUrl`, `buildTreasurerEmailHref`
- **`src/utils/donationPdf.ts` (~1.110 Z.):**
  - `sanitizeForWinAnsi` (NFC-Normalisierung + verlustarme Transliteration für `pdf-lib` WinAnsi)
  - `fillOfficialMoneyDonationPage` (basiert auf `public/templates/Muster_Geldzuwendungen.pdf`, inklusive `ZWEITSCHRIFT / DUPLIKAT`-Vermerk & Textumbruch)
  - `generateBatchDonationReceiptsPdf`, `generateSingleDonationReceiptPdf`, `generatePayoutVoucherPdf`, `generateWaiverChoicePdf`
- **`src/utils/donationStorage.ts` (~390 Z.):**
  - Legacy-Migration/Bereinigung: `hasLegacyDonationEntries`, `clearLegacyDonationEntries`, `consumeLegacyDonationEntries`, `clearAllLocalBrowserData`
  - Backup-Serialisierung & WebCrypto: `serializeDonationWorkspaceJson`, `parseDonationWorkspaceJson`, `isEncryptedWorkspaceBackup`, `encryptWorkspaceBackupJson`, `decryptWorkspaceBackupJson` (`PBKDF2-SHA256` 310.000 Iterationen + `AES-256-GCM`)
- **`src/utils/donationSampleData.ts` (~160 Z.):** `createDemoDonationEntries`, `SAMPLE_PASTE_TSV`
- **UI-Komponenten:**
  - `src/components/DonationsWorkspace.tsx` (~1.840 Z.) – Hauptarbeitsbereich (RAM-State via `App.tsx`, `privacyMode`, Belegnummern-Merge, Lazy-Import von `donationPdf.ts`)
  - `src/components/ClubTaxSettingsPanel.tsx` (~460 Z.) – Vereins-/Finanzamtsdaten, Platzhalter-/Fristenwarnungen, JSON-Einstellungsexport/-import
  - `src/components/WaiverLinkPage.tsx` (~680 Z.) – Empfängerseite unter `#erklaerung?d=...` (inkl. Art. 13/14 DSGVO-Hinweis)
  - `src/components/DonationPasteModal.tsx`, `DonationSendModal.tsx` (~400 Z.), `PayoutExportModal.tsx` (~330 Z.)

## Fachliche & Sicherheits-Invarianten

1. **RAM-Only für Vorgangsdaten:** `DonationEntry[]` werden im `App.tsx`-State gehalten (`beforeunload`-Schutz) und **nicht** automatisch in `localStorage` persistiert.
2. **PII-Minimierung im Erklärungs-Link:** `WaiverLinkPayload` darf **niemals** `iban`, `email`, `street` oder `zipCity` enthalten; `WaiverLinkPage.tsx` fragt Anschrift/IBAN erst lokal ab und blendet das IBAN-Feld nur bei aktiver Wahl von Auszahlung ein.
3. **`mailto:`-Längenlimit:** `DonationSendModal.tsx` und `WaiverLinkPage.tsx` warnen bei `mailto:`-Links > 1.900 Zeichen.
4. **PDF-Bescheinigungen, Bundle-Split & Muster-Schutz:**
   - Produktive Bescheinigungen sind bei Muster-Steuernummer `54001/12345` blockiert (`getClubPlaceholderWarnings`); `PayoutExportModal.tsx` sperrt SEPA-Überweisung bei Muster-/ungültiger Vereins-IBAN.
   - `pdf-lib`-Standardfonts beherrschen nur WinAnsi – neue Textfelder immer durch `sanitizeForWinAnsi` schicken und lange Zeilen umbrechen.
   - `donationPdf.ts` in UI-Komponenten per dynamischem `import('../utils/donationPdf')` laden, damit `pdf-lib` nicht im Initial-Bundle landet.
   - Template-Pfad über `import.meta.env.BASE_URL` zusammensetzen (`${baseUrl.replace(/\/$/, '')}/templates/Muster_Geldzuwendungen.pdf`).

## Verifikation

- Gezielte Tests:
  - `npx vitest run src/utils/donationParser.test.ts` (~1.210 Z. – per `-t` filtern)
  - `npx vitest run src/utils/donationStorage.test.ts src/utils/donationPdf.test.ts`
  - `npx vitest run src/components/donationsComponents.test.tsx` *(nutzt `renderToStaticMarkup` ohne `jsdom`)*
- Vor Abschluss: `npm test && npm run build`
