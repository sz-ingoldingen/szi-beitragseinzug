import React, { useMemo, useState } from 'react';
import {
  X,
  Download,
  FileSpreadsheet,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Banknote,
} from 'lucide-react';
import {
  DonationEntry,
  DonationTransferExportSettings,
} from '../types/donations';
import { ClubInvoiceSettings, DEFAULT_CLUB_INVOICE_SETTINGS } from '../types/invoice';
import {
  computeAllowanceLimitWarnings,
  generatePayoutAuditCsv,
  generatePayoutSepaCsv,
  isPlaceholderClubIban,
  isRealSepaIban,
} from '../utils/donationParser';
import { downloadBlobFile } from '../utils/download';

interface PayoutExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  entries: DonationEntry[];
  clubSettings: ClubInvoiceSettings;
  transferSettings: DonationTransferExportSettings;
  onSaveTransferSettings: (settings: DonationTransferExportSettings) => void;
  onDownloadCsv: (content: string, fileName: string) => void;
}

export function PayoutExportModal({
  isOpen,
  onClose,
  entries,
  clubSettings,
  transferSettings,
  onSaveTransferSettings,
  onDownloadCsv,
}: PayoutExportModalProps): React.JSX.Element | null {
  const [draft, setDraft] = useState<DonationTransferExportSettings>(transferSettings);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [pdfError, setPdfError] = useState('');

  React.useEffect(() => {
    if (isOpen) {
      setDraft(transferSettings);
      setPdfError('');
    }
  }, [isOpen, transferSettings]);

  const payoutEntries = useMemo(
    () => entries.filter(e => e.status === 'auszahlung' && e.amount > 0),
    [entries]
  );

  const validIbanPayouts = useMemo(
    () => payoutEntries.filter(e => isRealSepaIban(e.iban)),
    [payoutEntries]
  );

  const missingIbanPayouts = useMemo(
    () => payoutEntries.filter(e => !isRealSepaIban(e.iban)),
    [payoutEntries]
  );

  const allowanceLimitHits = useMemo(() => {
    const warnings = computeAllowanceLimitWarnings(entries);
    return payoutEntries
      .filter(e => Boolean(warnings[e.id]))
      .map(e => ({ entry: e, warning: warnings[e.id] }));
  }, [entries, payoutEntries]);

  const totalPayoutEuro = useMemo(
    () => payoutEntries.reduce((sum, e) => sum + e.amount, 0),
    [payoutEntries]
  );

  const clubIbanValid = isRealSepaIban(clubSettings.iban);
  const clubIbanPlaceholder = isPlaceholderClubIban(clubSettings.iban);
  const canExportSepaTransfer = validIbanPayouts.length > 0 && clubIbanValid && !clubIbanPlaceholder;

  const previewCsv = useMemo(() => {
    if (validIbanPayouts.length === 0) return '';
    return generatePayoutSepaCsv(validIbanPayouts.slice(0, 2), clubSettings, draft).replace(/^\uFEFF/, '');
  }, [validIbanPayouts, clubSettings, draft]);

  if (!isOpen) return null;

  const handleDownloadSepaTransfer = () => {
    if (!canExportSepaTransfer) return;
    onSaveTransferSettings(draft);
    const csv = generatePayoutSepaCsv(payoutEntries, clubSettings, draft);
    onDownloadCsv(csv, `SZI_SEPA_Ueberweisungen_Pauschalen_${new Date().getFullYear()}.csv`);
  };

  const handleDownloadAuditCsv = () => {
    const csv = generatePayoutAuditCsv(entries);
    onDownloadCsv(csv, `SZI_Auszahlungen_Pruefbericht_${new Date().getFullYear()}.csv`);
  };

  const handleDownloadVoucherPdf = async () => {
    if (payoutEntries.length === 0) return;
    try {
      setPdfError('');
      setIsGeneratingPdf(true);
      const { generatePayoutVoucherPdf } = await import('../utils/donationPdf');
      const bytes = await generatePayoutVoucherPdf(payoutEntries, clubSettings);
      downloadBlobFile(
        new Uint8Array(bytes),
        'application/pdf',
        `SZI_Auszahlungsbeleg_Pauschalen_${new Date().getFullYear()}.pdf`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PDF konnte nicht erstellt werden.';
      setPdfError(`Fehler bei der Beleg-Erstellung: ${msg}`);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 bg-[#261420] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-[#9565C8]/30 rounded-xl border border-[#9565C8]/40">
              <Banknote className="w-5 h-5 text-[#EFC415]" />
            </div>
            <div>
              <h2 className="text-base font-bold">Auszahlungen: CSV, Belege & SEPA-Überweisung</h2>
              <p className="text-xs text-[#E4D5F7]">
                {payoutEntries.length} Auszahlungen • Gesamtsumme:{' '}
                <strong>{totalPayoutEuro.toFixed(2).replace('.', ',')} €</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-stone-300 hover:text-white p-2 rounded-xl hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {payoutEntries.length === 0 ? (
            <div className="p-8 text-center text-xs text-stone-500 border border-dashed border-stone-300 rounded-xl">
              Aktuell stehen keine Zeilen auf Status <strong>„Auszahlung gewählt“</strong>.
            </div>
          ) : (
            <>
              {missingIbanPayouts.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <strong>Hinweis zu fehlenden/ungültigen IBANs:</strong> Bei{' '}
                    {missingIbanPayouts.map(p => p.name).join(', ')} fehlt eine gültige Empfänger-IBAN. Diese Zeilen erscheinen im Prüfbericht & Beleg-PDF, werden in der SEPA-Überweisungs-CSV aber übersprungen.
                  </div>
                </div>
              )}

              {allowanceLimitHits.length > 0 && (
                <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <strong>Hinweis (§ 3 Nr. 26 / 26a EStG):</strong>{' '}
                    {allowanceLimitHits
                      .map(h => `${h.entry.name} (${h.warning})`)
                      .join(' • ')}
                    . Übersteigende Beträge können steuer- bzw. sozialversicherungspflichtig sein.
                  </div>
                </div>
              )}

              {(!clubIbanValid || clubIbanPlaceholder) && (
                <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>
                    {clubIbanPlaceholder
                      ? `In den Stammdaten ist noch die Muster-IBAN (${DEFAULT_CLUB_INVOICE_SETTINGS.iban}) hinterlegt. Der SEPA-Überweisungs-Export ist gesperrt, bis die echte Vereins-IBAN eingetragen wurde.`
                      : 'Die Vereins-IBAN in den Stammdaten ist ungültig oder noch nicht hinterlegt. Der SEPA-Überweisungs-Export ist gesperrt – bitte in „Vereins- & Finanzamtsdaten“ prüfen.'}
                  </span>
                </div>
              )}

              {pdfError && (
                <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{pdfError}</span>
                </div>
              )}

              {/* Konfiguration SEPA-Überweisungs-CSV */}
              <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-stone-800">
                    SEPA-Überweisung CSV Format
                  </h3>
                  <span className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {validIbanPayouts.length} von {payoutEntries.length} überweisungsfähig
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                      CSV-Format
                    </label>
                    <select
                      value={draft.format}
                      onChange={e =>
                        setDraft({
                          ...draft,
                          format: e.target.value === 'compact' ? 'compact' : 'atruvia',
                        })
                      }
                      className="w-full p-2 border border-stone-300 rounded-lg bg-white text-xs"
                    >
                      <option value="atruvia">VR-OnlineBanking / Atruvia (7 Spalten)</option>
                      <option value="compact">Kompaktformat (5 Spalten)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                      Vorlagenbezeichnung (Atruvia)
                    </label>
                    <input
                      type="text"
                      value={draft.templateNamePattern}
                      onChange={e => setDraft({ ...draft, templateNamePattern: e.target.value })}
                      placeholder="{name}"
                      className="w-full p-2 border border-stone-300 rounded-lg bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                      Verwendungszweck-Muster
                    </label>
                    <input
                      type="text"
                      value={draft.purposePattern}
                      onChange={e => setDraft({ ...draft, purposePattern: e.target.value })}
                      placeholder="{art} - {activity}"
                      className="w-full p-2 border border-stone-300 rounded-lg bg-white text-xs"
                    />
                  </div>
                </div>

                {previewCsv && (
                  <div>
                    <div className="text-[11px] font-semibold text-stone-500 mb-1">
                      CSV-Vorschau (erste 2 Zeilen):
                    </div>
                    <pre className="text-[10px] font-mono bg-white border border-stone-200 rounded-lg p-2.5 overflow-x-auto text-stone-700">
                      {previewCsv}
                    </pre>
                  </div>
                )}
              </div>

              {/* Drei Export-Aktionen */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={handleDownloadAuditCsv}
                  className="p-4 rounded-xl border border-stone-300 hover:bg-stone-50 text-left space-y-1.5 cursor-pointer transition"
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-stone-900">
                    <FileSpreadsheet className="w-4 h-4 text-[#9565C8]" />
                    <span>Auszahlungs-CSV (Prüfbericht)</span>
                  </div>
                  <p className="text-[11px] text-stone-500">
                    Alle Auszahlungen inkl. Tätigkeit & IBAN für das Kassenbuch.
                  </p>
                </button>

                <button
                  type="button"
                  disabled={isGeneratingPdf}
                  onClick={handleDownloadVoucherPdf}
                  className="p-4 rounded-xl border border-stone-300 hover:bg-stone-50 text-left space-y-1.5 cursor-pointer transition disabled:opacity-50"
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-stone-900">
                    <FileText className="w-4 h-4 text-[#7042A6]" />
                    <span>
                      {isGeneratingPdf ? 'Erzeuge PDF...' : 'Auszahlungsbeleg (PDF)'}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500">
                    Druckbarer Kassenbeleg mit Summen- & Unterschriftszeile zum Abheften.
                  </p>
                </button>

                <button
                  type="button"
                  disabled={!canExportSepaTransfer}
                  onClick={handleDownloadSepaTransfer}
                  className="p-4 rounded-xl bg-[#9565C8] hover:bg-[#824EBB] disabled:opacity-40 disabled:cursor-not-allowed text-white text-left space-y-1.5 cursor-pointer shadow-sm transition"
                >
                  <div className="flex items-center gap-2 font-bold text-xs">
                    <Download className="w-4 h-4 text-[#EFC415]" />
                    <span>SEPA-Überweisung CSV ({validIbanPayouts.length})</span>
                  </div>
                  <p className="text-[11px] text-white/85">
                    UTF-8-BOM CSV zum Import in die Bank-Überweisungsvorlagen.
                  </p>
                </button>
              </div>
            </>
          )}
        </div>

        <div className="px-6 py-3 bg-stone-50 border-t border-stone-200 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#261420] text-white text-xs font-bold cursor-pointer"
          >
            Schließen
          </button>
        </div>
      </div>
    </div>
  );
}
