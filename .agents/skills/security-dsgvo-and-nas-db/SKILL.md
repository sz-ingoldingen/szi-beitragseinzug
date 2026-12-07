---
name: security-dsgvo-and-nas-db
description: >-
  Use when working on security hardening, CSP headers, GDPR/DSGVO compliance,
  club tax/invoice settings persistence, URL/input validation, or implementing
  the encrypted .szidb local/NAS database described in NAS_DATENBANK_PLAN.md and
  SECURITY_DSGVO_ANALYSE.md.
---

# Security, DSGVO & Verschlüsselte `.szidb`-Datenbank

Komprimierte Referenz zu `SECURITY_DSGVO_ANALYSE.md` (Stand 07.12.2026) und `NAS_DATENBANK_PLAN.md` (Stand 06.12.2026). Diese Dateien nur dann im Detail nachlesen, wenn konkrete Checklistenpunkte abgehakt oder aktualisiert werden.

## Aktueller Stand: Erledigt vs. Offen

- **Bereits umgesetzt:**
  - **H1:** DocuSign-Integration komplett entfernt.
  - **H2:** CSV Formula Injection in allen Exporten behoben (`escapeCsvFormulaCell`, `sanitizeBankCsvCell`).
  - **H3:** Art. 13/14 DSGVO-Hinweise auf `WaiverLinkPage.tsx` und in `buildTreasurerEmailHref`; sachliches Header-Label `"Lokale Verarbeitung im Browser"`.
  - **K1.1a/b:** Keine `iban`, `email`, `street`, `zipCity` mehr im `#erklaerung?d=...`-Token (`waiverLinkPayloadSchema`).
  - **K2.1a:** Vorgangsdaten (`DonationEntry[]`) nur im RAM + `beforeunload`-Warnung, IBAN-Maskierung (`privacyMode`), globaler Wipe `clearAllLocalBrowserData` (`Header.tsx` + `storageResetEpoch`).
  - **M1–M3, M4.1a:** Einzel-PDF, `ZB-JJJJ-NNNN`-Belegnummern, Duplikat-Vermerk, eindeutiges Mitglieder-Matching, `isSafeLogoUrl`/`isValidOptionalEmail` (`src/types/invoice.ts`), Blockade von `54001/12345` und Muster-IBAN im `PayoutExportModal`.
  - **N1–N3:** `no-referrer` in `index.html`, Production-CSP in `vite.config.ts`, WinAnsi-Transliteration, passwortverschlüsselte Backups (`PBKDF2-SHA256` + `AES-256-GCM` in `donationStorage.ts`).
- **Bewusst offen / nächste Ausbaustufen:**
  - **K1.2 (Phishing-Schutz):** `recipientEmail` aus URL-Token gegen Vereinsstammdaten / Allowlist validieren statt blind für `mailto:` zu übernehmen.
  - **K1.3 (Link-Signatur & Ablauf):** Kryptografische Signatur (z. B. ECDSA-P256) + Ablaufzeit (`exp`) für `#erklaerung?d=...`.
  - **K2.1b & M4.1b (NAS-/`.szidb`-Umbau):** Klartext-`localStorage` für `invoiceStorage.ts`, `sepaExportStorage.ts`, `donationStorage.ts` (`TRANSFER_EXPORT_SETTINGS_KEY`) und `rulesStorage.ts` ablösen; `DEFAULT_CLUB_INVOICE_SETTINGS` (`src/types/invoice.ts`) auf leere Defaults bereinigen (mit separaten Test-Fixtures).

## CSP- & Validierungs-Invarianten

- **`vite.config.ts` (`PRODUCTION_CSP`, nur `apply: 'build'`):**
  `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'`
  → Keine externen Scripte, Fonts, APIs oder Images; `logoUrl` nur leer, relativ (`/`, `./`), sichere Raster-`data:image/...`-URI oder GitHub-Pages-Origin (`isSafeLogoUrl`, `resolveSafeLogoSrc`).
- **`base: './'` in `vite.config.ts`:** Statische Pfade unter `public/` über `import.meta.env.BASE_URL` (bzw. `resolveSafeLogoSrc`) auflösen.

## Zielarchitektur für die `.szidb`-Datenbank (geplant, noch nicht im Repo – `NAS_DATENBANK_PLAN.md`)

> **Wichtig:** Keines der unten genannten `.szidb`-Module (`src/types/database.ts`, `databaseCrypto.ts`, `databaseFileAdapter.ts`, `Database*Modal`) existiert bereits im Repository. Bestehende Backup-Verschlüsselung in `donationStorage.ts` nutzt aktuell `310.000` PBKDF2-Iterationen; der geplante `.szidb`-Container sieht `600.000` vor.

1. **Format & Krypto:** Verschlüsselter JSON-Container (`.szidb`) statt rohem SQLite/WASM. Unverschlüsselter Envelope enthält **nur** `format: "szi-db"`, `version`, `revision`, `updatedAt`, `updatedBy`, `kdf` (`PBKDF2-SHA256`, 600.000 Iterationen, `salt`), `cipher` (`AES-GCM`, `iv`) und `ciphertext`.
2. **Verschlüsselter Payload (`ClubDatabasePayload`):** `clubSettings`, `donationEntries`, `transferExportSettings`, `sepaExportSettings`, `customRuleSets`.
3. **Dateizugriff & Konfliktschutz:**
   - Chrome/Edge: File System Access API (`showOpenFilePicker` / `showSaveFilePicker`; optional nur das `FileSystemFileHandle` in `IndexedDB`, niemals Klartextdaten).
   - Firefox/Safari: Datei-Upload/-Download-Fallback.
   - **Optimistisches Locking:** Vor jedem Zurückschreiben `remote.revision === loaded.revision` prüfen; bei Abweichung Überschreiben blockieren und Neuladen/Konflikt-Kopie anbieten.
4. **Umsetzungspakete (Reihenfolge einhalten):**
   1. Leere Defaults (`DEFAULT_CLUB_INVOICE_SETTINGS` + Test-Fixture-Trennung + Demo-Bereinigung)
   2. `src/types/database.ts` + `src/utils/databaseCrypto.ts` + Alt-JSON-Migration
   3. `src/utils/databaseFileAdapter.ts` (FS Access API + Fallback + Revisions-Check)
   4. RAM-Betrieb, `localStorage`-Abschaltung, UI (`DatabaseStatusBar`, `DatabaseUnlockModal`, `DatabaseConflictModal`)
   5. Tests (Krypto, Konflikte, Leer-Zustand) + manueller NAS-Test
5. **Dokumentationspflicht:** Nach Sicherheits- oder DB-Änderungen `SECURITY_DSGVO_ANALYSE.md` / `NAS_DATENBANK_PLAN.md` synchron halten.
