import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Link2,
  Mail,
  Copy,
  CheckCircle2,
  ExternalLink,
  Download,
  FileSignature,
  Send,
} from 'lucide-react';
import { DONATION_TYPE_SHORT_LABELS, DonationEntry } from '../types/donations';
import { ClubInvoiceSettings } from '../types/invoice';
import {
  buildTreasurerEmailHref,
  buildWaiverShareUrl,
  generateDocuSignBulkCsv,
  getDocuSignTemplateText,
} from '../utils/donationParser';

interface DonationSendModalProps {
  isOpen: boolean;
  onClose: () => void;
  entries: DonationEntry[];
  clubSettings: ClubInvoiceSettings;
  onMarkAsSent: (entryIds: string[]) => void;
  onDownloadCsv: (content: string, fileName: string) => void;
}

export function DonationSendModal({
  isOpen,
  onClose,
  entries,
  clubSettings,
  onMarkAsSent,
  onDownloadCsv,
}: DonationSendModalProps): React.JSX.Element | null {
  const [activeTab, setActiveTab] = useState<'link' | 'docusign'>('link');
  const [copiedId, setCopiedId] = useState<string>('');
  const [copiedTemplate, setCopiedTemplate] = useState<boolean>(false);
  const copyTimerRef = useRef<number | null>(null);
  const templateTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      if (templateTimerRef.current !== null) window.clearTimeout(templateTimerRef.current);
    };
  }, []);

  const allowanceEntries = useMemo(
    () => entries.filter(e => e.type !== 'geldspende' && (e.selected || e.status === 'entwurf' || e.status === 'versendet')),
    [entries]
  );

  const selectedOpenEntries = useMemo(
    () => entries.filter(e => e.type !== 'geldspende' && e.selected),
    [entries]
  );

  if (!isOpen) return null;

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedId(''), 2500);
    } catch {
      // Clipboard nicht verfügbar
    }
  };

  const handleCopyTemplate = async () => {
    try {
      await navigator.clipboard.writeText(getDocuSignTemplateText(clubSettings));
      setCopiedTemplate(true);
      if (templateTimerRef.current !== null) window.clearTimeout(templateTimerRef.current);
      templateTimerRef.current = window.setTimeout(() => setCopiedTemplate(false), 2500);
    } catch {
      // Clipboard nicht verfügbar
    }
  };

  const handleDownloadDocuSignCsv = () => {
    const csv = generateDocuSignBulkCsv(entries, clubSettings);
    onDownloadCsv(csv, `SZI_DocuSign_Massenversand_${new Date().getFullYear()}.csv`);
  };

  const handleMarkSelectedSent = () => {
    const ids = selectedOpenEntries
      .filter(e => e.status === 'entwurf')
      .map(e => e.id);
    if (ids.length > 0) {
      onMarkAsSent(ids);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 bg-[#261420] text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-[#9565C8]/30 rounded-xl border border-[#9565C8]/40">
              <Send className="w-5 h-5 text-[#EFC415]" />
            </div>
            <div>
              <h2 className="text-base font-bold">Erklärung zur Auszahlung oder zum Verzicht versenden</h2>
              <p className="text-xs text-[#E4D5F7]">
                Frei wählbar ohne DB: direkter persönlicher Erklärungs-Link oder DocuSign-Vorbereitung.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex bg-stone-900/60 p-1 rounded-xl border border-white/10 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('link')}
                className={`px-3 py-1.5 rounded-lg font-medium flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'link' ? 'bg-[#9565C8] text-white' : 'text-stone-300 hover:text-white'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Direkt-Link (ohne DocuSign)</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('docusign')}
                className={`px-3 py-1.5 rounded-lg font-medium flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'docusign' ? 'bg-[#9565C8] text-white' : 'text-stone-300 hover:text-white'
                }`}
              >
                <FileSignature className="w-3.5 h-3.5" />
                <span>DocuSign (Bulk-CSV & Vorlage)</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="text-stone-300 hover:text-white p-2 rounded-xl hover:bg-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {activeTab === 'link' ? (
            <>
              <div className="bg-[#FAF8FC] border border-[#DFD0F2] rounded-xl p-3.5 text-xs text-stone-700 space-y-1">
                <p>
                  <strong>So funktioniert der DB-freie Direkt-Link:</strong> Jeder Link enthält die persönlichen Anspruchsdaten URL-kodiert (ohne Server-Speicherung). Der Empfänger wählt <em>Auszahlung</em> oder <em>Verzicht</em> und schickt seine Antwort per <code>mailto:</code> oder unterschriebenem PDF-Download an{' '}
                  <strong>{clubSettings.waiverRecipientEmail || clubSettings.email || '(E-Mail in Stammdaten hinterlegen)'}</strong> zurück.
                </p>
              </div>

              {allowanceEntries.length === 0 ? (
                <div className="p-8 text-center text-xs text-stone-500 border border-dashed border-stone-300 rounded-xl">
                  Keine Übungsleiter- oder Ehrenamtspauschalen vorhanden. (Für normale Geldspenden wird keine Verzichtserklärung benötigt.)
                </div>
              ) : (
                <div className="border border-stone-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-stone-50 text-stone-600 border-b border-stone-200">
                      <tr>
                        <th className="py-2 px-3">Empfänger</th>
                        <th className="py-2 px-3">Art & Betrag</th>
                        <th className="py-2 px-3">E-Mail</th>
                        <th className="py-2 px-3 text-right">Link-Aktionen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {allowanceEntries.map(entry => {
                        const isLinkValid = Boolean(entry.name.trim()) && entry.amount > 0;
                        const url = isLinkValid ? buildWaiverShareUrl(entry, clubSettings) : '';
                        const mailHref = isLinkValid
                          ? buildTreasurerEmailHref(entry, clubSettings, 'direct-link', url)
                          : '#';
                        return (
                          <tr key={entry.id} className="hover:bg-stone-50/70">
                            <td className="py-2.5 px-3">
                              <div className="font-bold text-stone-900">
                                {entry.name.trim() || <span className="text-rose-600 italic">(Name fehlt)</span>}
                              </div>
                              <div className="text-[11px] text-stone-500">{entry.activity || '—'}</div>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-medium text-stone-800">
                                {DONATION_TYPE_SHORT_LABELS[entry.type]}
                              </div>
                              <div className="font-mono font-bold text-[#572986]">
                                {entry.amount.toFixed(2).replace('.', ',')} €
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-stone-600 font-mono text-[11px]">
                              {entry.email || <span className="text-amber-600 font-sans">Keine E-Mail</span>}
                            </td>
                            <td className="py-2.5 px-3">
                              {!isLinkValid ? (
                                <div className="text-right text-[11px] text-rose-700 font-semibold">
                                  Name & Betrag &gt; 0 € ergänzen
                                </div>
                              ) : (
                                <div className="flex flex-wrap justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleCopy(entry.id, url)}
                                    className="px-2.5 py-1.5 rounded-lg border border-stone-300 hover:bg-stone-100 text-stone-700 font-medium flex items-center gap-1 cursor-pointer"
                                  >
                                    {copiedId === entry.id ? (
                                      <>
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                        <span>Kopiert</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="w-3.5 h-3.5" />
                                        <span>Link kopieren</span>
                                      </>
                                    )}
                                  </button>

                                  <a
                                    href={mailHref}
                                    className="px-2.5 py-1.5 rounded-lg bg-[#9565C8] hover:bg-[#824EBB] text-white font-semibold flex items-center gap-1"
                                  >
                                    <Mail className="w-3.5 h-3.5" />
                                    <span>E-Mail</span>
                                  </a>

                                  <a
                                    href={url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-2.5 py-1.5 rounded-lg border border-[#DFD0F2] bg-[#FAF8FC] hover:bg-[#F1E9FA] text-[#572986] font-semibold flex items-center gap-1"
                                    title="Empfänger-Ansicht direkt in neuem Tab testen"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                    <span>Testen</span>
                                  </a>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-stone-800">
                    1. DocuSign Massenversand (Bulk-Send-CSV)
                  </h3>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    Exportiert alle ausgewählten Pauschalen ({selectedOpenEntries.length} Zeilen) als UTF-8-CSV für DocuSign Bulk Send.
                  </p>
                  <button
                    type="button"
                    disabled={selectedOpenEntries.length === 0}
                    onClick={handleDownloadDocuSignCsv}
                    className="w-full bg-[#261420] hover:bg-[#361B2E] disabled:opacity-40 text-white font-bold py-2.5 px-4 rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-[#EFC415]" />
                    <span>DocuSign Bulk-CSV ({selectedOpenEntries.length}) herunterladen</span>
                  </button>
                </div>

                <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-stone-800">
                    2. Oder per DocuSign PowerForm-Link & E-Mail
                  </h3>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    {clubSettings.docusignPowerFormUrl ? (
                      <>
                        Hinterlegter PowerForm-Link:{' '}
                        <span className="font-mono text-[11px] break-all text-[#572986]">
                          {clubSettings.docusignPowerFormUrl}
                        </span>
                      </>
                    ) : (
                      'Optional kannst du in den Vereins- & Finanzamtsdaten eine DocuSign PowerForm-URL hinterlegen, dann wird sie automatisch in die E-Mails eingebaut.'
                    )}
                  </p>
                  <div className="max-h-28 overflow-y-auto space-y-1">
                    {allowanceEntries.map(e => (
                      <div key={e.id} className="flex items-center justify-between text-xs bg-white px-2.5 py-1.5 rounded-lg border border-stone-200">
                        <span className="font-medium truncate mr-2">{e.name}</span>
                        <a
                          href={buildTreasurerEmailHref(e, clubSettings, 'docusign', '')}
                          className="text-[#572986] hover:underline font-semibold flex items-center gap-1 shrink-0"
                        >
                          <Mail className="w-3 h-3" />
                          <span>E-Mail öffnen</span>
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-stone-800">
                    BMF-konforme Muster-Vorlage für DocuSign (zum Kopieren)
                  </h3>
                  <button
                    type="button"
                    onClick={handleCopyTemplate}
                    className="text-xs border border-stone-300 bg-white hover:bg-stone-100 px-3 py-1 rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedTemplate ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Vorlage kopiert</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Vorlage kopieren</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="text-[11px] font-mono bg-white border border-stone-200 rounded-xl p-3 whitespace-pre-wrap text-stone-700 max-h-48 overflow-y-auto">
                  {getDocuSignTemplateText(clubSettings)}
                </pre>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 bg-stone-50 border-t border-stone-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-stone-500">
            Nach dem Versenden kannst du offene Entwürfe direkt als „Erklärung versendet“ markieren.
          </span>
          <div className="flex items-center gap-2">
            {selectedOpenEntries.some(e => e.status === 'entwurf') && (
              <button
                type="button"
                onClick={handleMarkSelectedSent}
                className="px-4 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold cursor-pointer"
              >
                Ausgewählte Entwürfe als „Versendet“ markieren
              </button>
            )}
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
    </div>
  );
}
