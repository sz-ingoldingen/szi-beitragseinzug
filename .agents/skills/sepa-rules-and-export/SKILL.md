---
name: sepa-rules-and-export
description: >-
  Use when working on member CSV parsing, contribution calculation, payer grouping,
  fee rule sets (Beitragsordnungen), rule comparisons, catalog generation, invoices
  and EPC-GiroCode QR generation, or SEPA/audit CSV exports in src/utils/sepaCalculator.ts,
  rulesStorage.ts, comparison.ts, RuleEditorModal.tsx, RuleManager.tsx,
  GitHubPublishModal.tsx, SepaExportModal.tsx, InvoiceModal.tsx, InvoiceDocument.tsx,
  invoiceStorage.ts, or public/rules/*.json.
---

# SEPA-Beitragseinzug, Regel-Engine, Rechnungen & Export

## Wichtige Einstiegspunkte (per `rg -n` direkt anspringen)

- **`src/utils/sepaCalculator.ts` (~1.700 Z.):**
  - Status-Konstanten & Normalisierung: `MemberStatus`, `normalizeMemberStatus`, `isActiveStatus`, `isPassiveStatus`, `isChildOrYouthStatus`, `isGuestStatus`
  - Bank-/IBAN-Helfer: `isInvoicePayer`, `isStandingOrderPayer`, `normalizeBankIdentifier`, `isValidIBAN`, `isValidCreditorId`, `maskIBAN`
  - Alter & Stichtag: `getDefaultCutoffDate` (15. April, `DEFAULT_CUTOFF_MONTH = 3`), `calculateAge`, `isHonoraryMember`, `isResigned`, `isDeceased`, `isInactiveMember`
  - Kernpipeline: `parseMembersCSV` → `resolveRelationReferences` → `processContributions`
  - Exporte & Sanitization: `escapeCsvFormulaCell`, `sanitizeBankCsvCell`, `generateSepaCsv` (`'volksbank' | 'compact'`), `generateAuditCsv`
  - UI-Filter: `matchesStatusFilter`, `matchesValidityFilter`, `matchesSearchQuery`, `filterPayerGroup`
- **`src/types/rules.ts` (~275 Z.):** `FeeRuleSet`, `feeRuleSetSchema` (Zod v4), `DEFAULT_SZI_RULES`
- **`src/utils/rulesStorage.ts` (~235 Z.):** `loadAllRuleSets`, `mergeOfficialAndCustomRules`, `saveCustomRuleSet`, `duplicateRuleSet`, `deleteCustomRuleSet` (`localStorage`-Keys `szi_*_v1`)
- **`src/utils/comparison.ts` (~260 Z.):** `compareContributionResults`, `generateComparisonAuditCsv`, `areRuleSetsEqual`
- **Regel- & Tabellen-UI:**
  - `src/components/RuleEditorModal.tsx` (~1.420 Z.): `formatToGermanDate`, `parseGermanToIsoDate`, `RuleEditorModal`
  - `src/components/RuleManager.tsx` (~380 Z.) & `src/components/GitHubPublishModal.tsx` (~320 Z.): Profilverwaltung & JSON-Export für `public/rules/`
  - `src/components/PayerTable.tsx` (~480 Z.) & `src/components/FilterBar.tsx` (~410 Z.)
- **SEPA-Export & Rechnungen:**
  - `src/components/SepaExportModal.tsx` (~490 Z.) & `src/utils/sepaExportStorage.ts`: `SepaCsvExportSettings`, `loadSepaExportSettings`, `saveSepaExportSettings`
  - `src/types/invoice.ts`, `src/utils/invoiceStorage.ts` (`generateEpcQrPayload`, `generateQrDataUrl`, `createInvoiceDataFromPayer`), `src/components/InvoiceModal.tsx` (~830 Z.), `src/components/InvoiceDocument.tsx` (`resolveSafeLogoSrc`)

## Verbindliche Regeln & Fallstricke

1. **Katalog-Build (`public/rules/catalog.json`) & GitHub-Export:**
   - `public/rules/catalog.json` **niemals** manuell bearbeiten.
   - Offizielle Regeldateien liegen in `public/rules/*.json` (Pflichtfelder: `id`, `name`, `rates`).
   - `scripts/buildCatalog.js` dedupliciert nach `id` (Jahresdateien mit `'20'` im Dateinamen bevorzugen vor `szi_standard.json`), setzt `isOfficial = true` und sortiert nach `isDefault`, dann `effectiveFrom` absteigend.
   - ID- und Dateinamenskonventionen in `GitHubPublishModal.tsx` (`szi-standard-<jahr>`, `szi_beitragsordnung_<jahr>.json`) mit `scripts/buildCatalog.js` und `isBuiltinRuleSet` (`rulesStorage.ts`) konsistent halten.
   - Nach jeder Änderung an `public/rules/*.json`: `npm run build:catalog` (läuft auch automatisch bei `npm test` und `npm run build`).
2. **CSV Formula Injection & CSV-Formate:**
   - Alle Prüf-/Vergleichs-CSV-Zellen durch `escapeCsvFormulaCell` leiten (lässt signierte Zahlenwerte wie `+5,00` / `-5,00` intakt, entschärft sonst führende `=`, `+`, `-`, `@`, `\t`, `\r`).
   - Bank-CSV-Zellen (`volksbank` / `compact`) durch `sanitizeBankCsvCell` leiten (entfernt Triggerzeichen und ggf. Semikolons in unquotierten Feldern).
   - Hinweis: `generateSepaCsv` (Lastschriften) nutzt `'volksbank' | 'compact'`, während `generatePayoutSepaCsv` (`donationParser.ts`) `'atruvia' | 'compact'` nutzt.
3. **Tests gezielt ausführen (große Testdateien!):**
   - `src/utils/sepaCalculator.test.ts` (~2.800 Z.) und `src/utils/rulesEngine.test.ts` (~730 Z.) nicht komplett lesen, sondern mit `rg -n "describe\(|it\("` suchen.
   - Zugehörige Tests:
     - `npx vitest run src/utils/sepaCalculator.test.ts`
     - `npx vitest run src/utils/rulesEngine.test.ts src/utils/rulesParity.test.ts src/utils/rulesStorage.test.ts`
     - `npx vitest run src/utils/sepaExportStorage.test.ts src/utils/invoiceStorage.test.ts`
