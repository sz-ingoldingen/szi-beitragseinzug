# SZI – Projekt-Leitfaden für KI-Agenten

Client-seitige React-19 / TypeScript / Vite / Tailwind-4 Web-App für den **Schalmeienzug Ingoldingen e.V.** (SEPA-Beitragseinzug, Beitragsordnungen, Rechnungen, Spenden/Pauschalen, BMF-Bescheinigungen, Deployment via GitHub Pages in `.github/workflows/deploy.yml`).

## Kommandos (Immer nach Änderungen prüfen)

- **Tests komplett (inkl. `pretest` -> regeneriert `public/rules/catalog.json`):** `npm test` (`vitest run`)
- **Gezielter Test (Token-sparend bei Iterationen):** `npx vitest run src/utils/<datei>.test.ts -t "<testname>"`
- **Typecheck (strikt: `noUnusedLocals`, `noUnusedParameters`):** `npx tsc --noEmit` *(kein separates ESLint/Prettier-Script)*
- **Production-Build:** `npm run build` (`node scripts/buildCatalog.js && tsc && vite build`)
- **Regel-Katalog neu generieren:** `npm run build:catalog`

## Regeln zur Token-Ersparnis (Wichtig!)

1. **Keine Großdateien am Stück lesen:** Dateien > 300 Zeilen (siehe Landkarte) zuerst mit `rg -n "<symbol>"` anspringen und gezielt im Zeilenbereich lesen.
2. **`dist/` und `node_modules/` ignorieren:** Nie in gebündelten Dateien in `dist/` suchen oder diese lesen.
3. **Generierte Dateien nicht direkt editieren:** `public/rules/catalog.json` wird automatisch durch `scripts/buildCatalog.js` erzeugt (läuft auch vor `npm test`).
4. **Gezielt testen:** Bei Änderungen zunächst nur die passende `*.test.ts(x)` ausführen, erst vor Abschluss `npm test` und `npm run build`.

## Architektur- & Datei-Landkarte

*(Ungefähre Zeilenzahlen für größere Dateien > 300 Z.)*

| Bereich | Zentrale Dateien | Zuständigkeit |
| :--- | :--- | :--- |
| **Root / Routing** | `src/App.tsx` (~740 Z.), `index.html`, `vite.config.ts` | App-State, Hash-Route `#erklaerung?d=...`, RAM-State `donationEntries`, Production-CSP |
| **SEPA & Beiträge** | `src/utils/sepaCalculator.ts` (~1.700 Z.), `sepaCalculator.test.ts` (~2.800 Z.), `PayerTable.tsx` (~480 Z.), `FilterBar.tsx` (~410 Z.) | CSV-Parsing, Alters-/Statuslogik, Zahlergruppen, SEPA-/Audit-CSV, Tabellen/Filter |
| **Regel-Engine** | `src/types/rules.ts`, `rulesStorage.ts`, `comparison.ts`, `scripts/buildCatalog.js`, `public/rules/*.json`, `RuleEditorModal.tsx` (~1.420 Z.), `RuleManager.tsx` (~380 Z.), `GitHubPublishModal.tsx` (~320 Z.), `rulesEngine.test.ts` (~730 Z.) | `FeeRuleSet`-Schema (Zod v4), Katalog-Build, Profilvergleich, GitHub-Vorlagenexport |
| **SEPA-Export & Rechnungen** | `SepaExportModal.tsx` (~490 Z.), `sepaExportStorage.ts`, `InvoiceModal.tsx` (~830 Z.), `InvoiceDocument.tsx`, `invoiceStorage.ts`, `types/invoice.ts` | Volksbank/Compact-CSV, Rechnungen + EPC-GiroCode QR, sichere Logo-URLs |
| **Spenden & Pauschalen** | `DonationsWorkspace.tsx` (~1.840 Z.), `ClubTaxSettingsPanel.tsx` (~460 Z.), `DonationSendModal.tsx` (~400 Z.), `PayoutExportModal.tsx` (~330 Z.), `donationParser.ts` (~1.270 Z.), `donationParser.test.ts` (~1.210 Z.), `donationPdf.ts` (~1.110 Z.), `donationStorage.ts` (~390 Z.), `types/donations.ts`, `WaiverLinkPage.tsx` (~680 Z.) | Copy/Paste-Import, `#erklaerung?d=`-Links, Vereins-/Steuerdaten, BMF-PDFs (`Muster_Geldzuwendungen.pdf`), AES-256-GCM Backup |
| **Security & Roadmap** | `SECURITY_DSGVO_ANALYSE.md`, `NAS_DATENBANK_PLAN.md` | DSGVO-Status, offene Härtung, geplante `.szidb`-NAS-Datenbank |

## Harte Invarianten

- **CSV Formula Injection:** Alle CSV-Exporte müssen führende `=`, `+`, `-`, `@`, `\t`, `\r` über `escapeCsvFormulaCell` bzw. `sanitizeBankCsvCell` (`src/utils/sepaCalculator.ts`) entschärfen.
- **Datenschutz & RAM-Only:** Vorgangsdaten (`DonationEntry[]`) werden **nicht** automatisch im `localStorage` gespeichert (RAM + optional passwortverschlüsseltes JSON-Backup). Erklärungs-Links (`#erklaerung?d=...`) dürfen **keine** `iban`, `email`, `street` oder `zipCity` enthalten.
- **Production-CSP (`vite.config.ts`):** `script-src 'self'`, `connect-src 'self'`, `img-src 'self' data:` – keine externen Requests/CDNs einbauen; `public/`-Assets/Templates im Code über `import.meta.env.BASE_URL` (bzw. `resolveSafeLogoSrc`) auflösen, da `base: './'`.
- **Tests (Node-only ohne `jsdom`):** Vitest läuft ohne DOM/`@testing-library/react`. React-Komponenten werden über `renderToStaticMarkup` (`react-dom/server`) getestet (siehe `src/components/donationsComponents.test.tsx`), Storage-Tests mocken `localStorage` via `vi.stubGlobal`.
- **Stack & TypeScript (`tsconfig.json`):** Tailwind CSS v4 (`@tailwindcss/vite`, keine `tailwind.config.js`), Zod v4, TypeScript 7 (`strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `allowImportingTsExtensions: true`) – `npm run build` scheitert an ungenutzten Imports/Variablen.

## Projekt-Skills (On-Demand unter `.agents/skills/`)

Lade bei Bedarf gezielt den passenden Skill, statt große Dateien zu durchsuchen:
- **`sepa-rules-and-export`**: Mitglieder-CSV, Zahlergruppen, Beitragsordnungen (`public/rules/`), Regelvergleich, SEPA-/Audit-CSV-Export, Rechnungen & EPC-GiroCode QR.
- **`donations-and-pdf`**: Pauschalen/Spenden, Vereins-/Finanzamts-Einstellungen, BMF-PDF-Generierung (`pdf-lib`), `#erklaerung?d=`-Links, verschlüsselte Workspace-Backups.
- **`security-dsgvo-and-nas-db`**: Sicherheits-/DSGVO-Anforderungen, CSP/URL-Validierung, geplante `.szidb`-NAS-Datenbank (`NAS_DATENBANK_PLAN.md`).
