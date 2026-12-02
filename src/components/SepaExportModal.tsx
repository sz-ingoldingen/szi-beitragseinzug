import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Download,
  CheckCircle,
  AlertTriangle,
  Building2,
  FileSpreadsheet,
  Save,
  Info,
} from 'lucide-react';
import {
  PayerGroup,
  generateSepaCsv,
  isValidIBAN,
  isValidCreditorId,
  normalizeBankIdentifier,
} from '../utils/sepaCalculator';
import { ClubInvoiceSettings, DEFAULT_CLUB_INVOICE_SETTINGS } from '../types/invoice';
import { SepaCsvExportSettings } from '../utils/sepaExportStorage';

interface SepaExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  payerGroups: PayerGroup[];
  purpose: string;
  onPurposeChange: (purpose: string) => void;
  clubSettings: ClubInvoiceSettings;
  onSaveClubSettings: (settings: ClubInvoiceSettings) => void;
  exportSettings: SepaCsvExportSettings;
  onSaveExportSettings: (settings: SepaCsvExportSettings) => void;
  onDownloadCsv: (csvContent: string, fileName: string) => void;
}

const TEMPLATE_NAME_PRESETS = [
  { label: 'Name des Zahlers', value: '{name}' },
  { label: 'Beitrag - Name', value: 'Beitrag - {name}' },
  { label: 'Mitgliederbeiträge', value: 'Mitgliederbeiträge' },
];

const DIRECT_DEBIT_TYPE_OPTIONS = [
  { label: 'Leer (wie Bank-Export)', value: '' },
  { label: 'Basis-Lastschrift', value: 'Basis-Lastschrift' },
  { label: 'CORE', value: 'CORE' },
];

const MANDATE_TYPE_OPTIONS = [
  { label: 'Leer (wie Bank-Export)', value: '' },
  { label: 'wiederholend', value: 'wiederholend' },
  { label: 'RCUR', value: 'RCUR' },
  { label: 'einmalig', value: 'einmalig' },
];

export function SepaExportModal({
  isOpen,
  onClose,
  payerGroups,
  purpose,
  onPurposeChange,
  clubSettings,
  onSaveClubSettings,
  exportSettings,
  onSaveExportSettings,
  onDownloadCsv,
}: SepaExportModalProps): React.JSX.Element | null {
  const [draftIban, setDraftIban] = useState(clubSettings.iban);
  const [draftCreditorId, setDraftCreditorId] = useState(clubSettings.creditorId);
  const [draftPurpose, setDraftPurpose] = useState(purpose);
  const [draftExportSettings, setDraftExportSettings] = useState<SepaCsvExportSettings>(exportSettings);
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    if (isOpen) {
      setDraftIban(clubSettings.iban);
      setDraftCreditorId(clubSettings.creditorId);
      setDraftPurpose(purpose);
      setDraftExportSettings(exportSettings);
      setSavedNotice('');
    }
  }, [isOpen, clubSettings, purpose, exportSettings]);

  const exportableGroups = useMemo(
    () =>
      payerGroups.filter(
        g => g.selectedForExport && g.totalAmount > 0 && !g.isInvoice && !g.isStandingOrder
      ),
    [payerGroups]
  );

  const totalEuro = useMemo(
    () => exportableGroups.reduce((sum, g) => sum + g.totalAmount, 0),
    [exportableGroups]
  );

  const cleanIban = normalizeBankIdentifier(draftIban);
  const cleanCreditorId = normalizeBankIdentifier(draftCreditorId);

  const isIbanValid = isValidIBAN(cleanIban);
  const isCreditorIdValid = isValidCreditorId(cleanCreditorId);
  const isPlaceholderIban = cleanIban === DEFAULT_CLUB_INVOICE_SETTINGS.iban;
  const isPlaceholderCreditorId = cleanCreditorId === DEFAULT_CLUB_INVOICE_SETTINGS.creditorId;

  const previewCsv = useMemo(() => {
    const raw = generateSepaCsv(exportableGroups.slice(0, 2), draftPurpose, {
      ...draftExportSettings,
      creditorIban: cleanIban,
      creditorId: cleanCreditorId,
    });
    return raw.replace(/^\uFEFF/, '');
  }, [exportableGroups, draftPurpose, draftExportSettings, cleanIban, cleanCreditorId]);

  if (!isOpen) return null;

  const persistCurrentDraft = () => {
    const updatedClub: ClubInvoiceSettings = {
      ...clubSettings,
      iban: cleanIban,
      creditorId: cleanCreditorId,
    };
    onSaveClubSettings(updatedClub);
    onSaveExportSettings(draftExportSettings);
    onPurposeChange(draftPurpose);
  };

  const handleSaveOnly = () => {
    persistCurrentDraft();
    setSavedNotice('Bank- & Exportdaten im Browser gespeichert.');
    setTimeout(() => setSavedNotice(''), 3000);
  };

  const handleDownload = () => {
    persistCurrentDraft();
    const csvStr = generateSepaCsv(exportableGroups, draftPurpose, {
      ...draftExportSettings,
      creditorIban: cleanIban,
      creditorId: cleanCreditorId,
    });
    const year = new Date().getFullYear();
    const fileName =
      draftExportSettings.format === 'volksbank'
        ? `Lastschriftvorlagen_SZI_${year}.csv`
        : `SEPA_Lastschriften_SZI_${year}.csv`;
    onDownloadCsv(csvStr, fileName);
    onClose();
  };

  const isVolksbank = draftExportSettings.format === 'volksbank';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-6 py-4 border-b border-stone-200 bg-[#261420] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-[#9565C8]/30 rounded-xl border border-[#9565C8]/40">
              <FileSpreadsheet className="w-5 h-5 text-[#EFC415]" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold">SEPA-Lastschriften exportieren</h2>
                <span className="text-xs bg-[#EFC415] text-[#261420] font-bold px-2.5 py-0.5 rounded-full">
                  {exportableGroups.length} Lastschriften • {totalEuro.toFixed(2).replace('.', ',')} €
                </span>
              </div>
              <p className="text-xs text-[#E4D5F7]">
                Passgenauer CSV-Export für Volksbank / Atruvia VR-OnlineBanking (Lastschriftvorlagen)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-white/10 text-stone-300 hover:text-white transition cursor-pointer"
            title="Schließen"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-stone-50/70">
          {/* Format-Auswahl */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setDraftExportSettings({ ...draftExportSettings, format: 'volksbank' })}
              className={`text-left p-3.5 rounded-xl border-2 transition cursor-pointer ${
                isVolksbank
                  ? 'border-[#7042A6] bg-[#9565C8]/5 shadow-xs'
                  : 'border-stone-200 bg-white hover:border-stone-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-[#261420]">
                  Volksbank / Atruvia (20 Spalten)
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EFC415]/30 text-[#261420]">
                  Empfohlen
                </span>
              </div>
              <p className="text-xs text-stone-600 mt-1">
                Exaktes Format für <strong>Vorlagen → Lastschriftvorlagen → Vorlagen importieren</strong> (inkl. Empfänger-IBAN & Gläubiger-ID, UTF-8-BOM).
              </p>
            </button>

            <button
              type="button"
              onClick={() => setDraftExportSettings({ ...draftExportSettings, format: 'compact' })}
              className={`text-left p-3.5 rounded-xl border-2 transition cursor-pointer ${
                !isVolksbank
                  ? 'border-[#7042A6] bg-[#9565C8]/5 shadow-xs'
                  : 'border-stone-200 bg-white hover:border-stone-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-[#261420]">
                  Kompakt-CSV (7 Spalten, Legacy)
                </span>
              </div>
              <p className="text-xs text-stone-600 mt-1">
                Klassisches 7-Spalten-Format (Kontoinhaber, IBAN, BIC, Mandatsreferenz-Nummer, Unterschriftsdatum, Verwendungszweck, Betrag).
              </p>
            </button>
          </div>

          {isVolksbank && (
            <>
              {/* Warnung bei Platzhalterdaten oder ungültigen Bankdaten */}
              {(isPlaceholderIban || isPlaceholderCreditorId || !isIbanValid || !isCreditorIdValid) && (
                <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold">
                      Bitte eigene Vereins-Bankdaten (Zahlungsempfänger) prüfen:
                    </p>
                    <ul className="list-disc list-inside space-y-0.5 text-amber-800">
                      {(isPlaceholderIban || !isIbanValid) && (
                        <li>
                          {isPlaceholderIban
                            ? 'Bei „IBAN des Zahlungsempfängers“ ist noch die Muster-IBAN hinterlegt.'
                            : 'Die eingegebene Vereins-IBAN hat eine ungültige Prüfziffer oder Länge.'}
                        </li>
                      )}
                      {(isPlaceholderCreditorId || !isCreditorIdValid) && (
                        <li>
                          {isPlaceholderCreditorId
                            ? 'Bei „Gläubiger-ID“ ist noch der Muster-Platzhalter (DE98ZZZ09999999999) hinterlegt.'
                            : 'Die eingegebene Gläubiger-ID entspricht nicht dem SEPA-Format (z. B. DE + 16 Zeichen mit gültiger Prüfziffer).'}
                        </li>
                      )}
                    </ul>
                  </div>
                </div>
              )}

              {/* Vereins-Bankdaten */}
              <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-3">
                <h3 className="text-xs font-bold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-[#7042A6]" />
                  Vereinsdaten als Zahlungsempfänger (werden gespeichert)
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-stone-700">
                        IBAN des Zahlungsempfängers (Vereinskonto)
                      </label>
                      {cleanIban && (
                        isIbanValid ? (
                          <span className="text-[10px] font-semibold text-emerald-700 flex items-center gap-1">
                            <CheckCircle className="w-3 h-3" />
                            Gültig
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold text-rose-600 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            Ungültig
                          </span>
                        )
                      )}
                    </div>
                    <input
                      type="text"
                      value={draftIban}
                      onChange={e => setDraftIban(e.target.value)}
                      placeholder="DE..."
                      className={`w-full text-xs p-2 border rounded-lg font-mono ${
                        !isIbanValid ? 'border-rose-400 bg-rose-50/40' : 'border-stone-300 bg-stone-50/50'
                      }`}
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-stone-700">
                        Gläubiger-ID des Vereins
                      </label>
                      {cleanCreditorId && (
                        isCreditorIdValid ? (
                          <span className="text-[10px] font-semibold text-emerald-700 flex items-center gap-1">
                            <CheckCircle className="w-3 h-3" />
                            Gültig
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold text-rose-600 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            Prüfen
                          </span>
                        )
                      )}
                    </div>
                    <input
                      type="text"
                      value={draftCreditorId}
                      onChange={e => setDraftCreditorId(e.target.value)}
                      placeholder="DE...ZZZ..."
                      className={`w-full text-xs p-2 border rounded-lg font-mono ${
                        !isCreditorIdValid
                          ? 'border-rose-400 bg-rose-50/40'
                          : 'border-stone-300 bg-stone-50/50'
                      }`}
                    />
                  </div>
                </div>
              </div>

              {/* Vorlagen-Optionen */}
              <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-3">
                <h3 className="text-xs font-bold text-stone-800 uppercase tracking-wider">
                  Vorlagen-Optionen für das VR-OnlineBanking
                </h3>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Verwendungszweck
                  </label>
                  <input
                    type="text"
                    value={draftPurpose}
                    onChange={e => setDraftPurpose(e.target.value)}
                    className="w-full text-xs p-2 border border-stone-300 rounded-lg font-mono bg-stone-50/50"
                  />
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <label className="text-xs font-semibold text-stone-700">
                      Vorlagenbezeichnung (Platzhalter: <code className="bg-stone-100 px-1 rounded">{'{name}'}</code>, <code className="bg-stone-100 px-1 rounded">{'{id}'}</code>)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {TEMPLATE_NAME_PRESETS.map(preset => (
                        <button
                          key={preset.value}
                          type="button"
                          onClick={() =>
                            setDraftExportSettings({
                              ...draftExportSettings,
                              templateNamePattern: preset.value,
                            })
                          }
                          className={`text-[10px] px-2 py-0.5 rounded-md border transition cursor-pointer ${
                            draftExportSettings.templateNamePattern === preset.value
                              ? 'bg-[#7042A6] text-white border-[#7042A6]'
                              : 'bg-stone-100 hover:bg-stone-200 text-stone-700 border-stone-200'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="text"
                    value={draftExportSettings.templateNamePattern}
                    onChange={e =>
                      setDraftExportSettings({
                        ...draftExportSettings,
                        templateNamePattern: e.target.value,
                      })
                    }
                    placeholder="{name}"
                    className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-stone-50/50"
                  />
                  <p className="text-[11px] text-stone-500 mt-1 flex items-center gap-1">
                    <Info className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                    Mit <code className="bg-stone-100 px-1 rounded">{'{name}'}</code> erhält jeder Zahler eine eindeutige Vorlagenbezeichnung in der Volksbank-Übersicht.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      LastschriftArt (optional)
                    </label>
                    <select
                      value={draftExportSettings.directDebitType}
                      onChange={e =>
                        setDraftExportSettings({
                          ...draftExportSettings,
                          directDebitType: e.target.value,
                        })
                      }
                      className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-stone-50/50"
                    >
                      {DIRECT_DEBIT_TYPE_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      Mandatsart (optional)
                    </label>
                    <select
                      value={draftExportSettings.mandateType}
                      onChange={e =>
                        setDraftExportSettings({
                          ...draftExportSettings,
                          mandateType: e.target.value,
                        })
                      }
                      className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-stone-50/50"
                    >
                      {MANDATE_TYPE_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Live CSV-Vorschau */}
          <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-stone-800 uppercase tracking-wider">
                Live-Vorschau der Exportdatei (Kopfzeile + max. 2 Zahler)
              </h3>
              <span className="text-[11px] text-stone-500 font-mono">
                UTF-8 mit BOM • Trenner: ;
              </span>
            </div>
            <pre className="text-[11px] font-mono bg-stone-900 text-stone-100 p-3 rounded-lg overflow-x-auto whitespace-pre leading-relaxed">
              {previewCsv}
            </pre>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-stone-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-emerald-700 font-semibold min-h-[1rem]">
            {savedNotice}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-100 text-xs font-semibold transition cursor-pointer"
            >
              Abbrechen
            </button>
            <button
              type="button"
              onClick={handleSaveOnly}
              className="px-4 py-2 rounded-xl border border-[#7042A6]/40 text-[#572986] hover:bg-[#9565C8]/10 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Daten speichern</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              disabled={exportableGroups.length === 0}
              className="bg-[#9565C8] hover:bg-[#824EBB] active:bg-[#572986] disabled:opacity-40 text-white font-bold px-5 py-2 rounded-xl text-xs sm:text-sm shadow-md transition flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              <Download className="w-4 h-4" />
              <span>SEPA-CSV herunterladen</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
