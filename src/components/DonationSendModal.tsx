import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Mail,
  Copy,
  CheckCircle2,
  ExternalLink,
  Download,
  Send,
  AlertTriangle,
} from 'lucide-react';
import {
  DONATION_STATUS_LABELS,
  DONATION_TYPE_SHORT_LABELS,
  DonationEntry,
} from '../types/donations';
import { ClubInvoiceSettings } from '../types/invoice';
import {
  MAILTO_SAFE_LENGTH_LIMIT,
  buildTreasurerEmailHref,
  buildWaiverLinkPayload,
  buildWaiverShareText,
  buildWaiverShareUrl,
  formatActivityAndPeriod,
  formatClaimBasis,
  isLocalOriginUrl,
} from '../utils/donationParser';
import { downloadBlobFile } from '../utils/download';

interface DonationSendModalProps {
  isOpen: boolean;
  onClose: () => void;
  entries: DonationEntry[];
  clubSettings: ClubInvoiceSettings;
  focusEntryId?: string | null;
  onMarkAsSent: (entryIds: string[]) => void;
}

export function DonationSendModal({
  isOpen,
  onClose,
  entries,
  clubSettings,
  focusEntryId = null,
  onMarkAsSent,
}: DonationSendModalProps): React.JSX.Element | null {
  const [copiedId, setCopiedId] = useState<string>('');
  const [showCompleted, setShowCompleted] = useState<boolean>(false);
  const [pdfError, setPdfError] = useState<string>('');
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isOpen) {
      setPdfError('');
      setShowCompleted(false);
    }
  }, [isOpen, focusEntryId]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const allAllowanceEntries = useMemo(
    () => entries.filter(e => e.type !== 'geldspende'),
    [entries]
  );

  const visibleAllowanceEntries = useMemo(() => {
    const filtered = allAllowanceEntries.filter(
      e =>
        showCompleted ||
        e.status === 'entwurf' ||
        e.status === 'versendet' ||
        (focusEntryId ? e.id === focusEntryId : false)
    );
    if (!focusEntryId) return filtered;
    return [...filtered].sort((a, b) => {
      if (a.id === focusEntryId) return -1;
      if (b.id === focusEntryId) return 1;
      return 0;
    });
  }, [allAllowanceEntries, showCompleted, focusEntryId]);

  const hiddenCompletedCount = useMemo(
    () =>
      allAllowanceEntries.filter(
        e =>
          e.status !== 'entwurf' &&
          e.status !== 'versendet' &&
          (!focusEntryId || e.id !== focusEntryId)
      ).length,
    [allAllowanceEntries, focusEntryId]
  );

  const visibleDraftIds = useMemo(
    () =>
      visibleAllowanceEntries
        .filter(e => e.status === 'entwurf' && Boolean(e.name.trim()) && e.amount > 0)
        .map(e => e.id),
    [visibleAllowanceEntries]
  );

  const entryActions = useMemo(
    () =>
      visibleAllowanceEntries.map(entry => {
        const isLinkValid = Boolean(entry.name.trim()) && entry.amount > 0;
        const url = isLinkValid ? buildWaiverShareUrl(entry, clubSettings) : '';
        const shareText = isLinkValid ? buildWaiverShareText(entry, clubSettings, url) : '';
        const mailHref = isLinkValid
          ? buildTreasurerEmailHref(entry, clubSettings, url)
          : '#';
        return {
          entry,
          isLinkValid,
          url,
          shareText,
          mailHref,
          isLongMailto: isLinkValid && mailHref.length > MAILTO_SAFE_LENGTH_LIMIT,
        };
      }),
    [visibleAllowanceEntries, clubSettings]
  );

  const hasAnyLongMailto = useMemo(
    () => entryActions.some(item => item.isLongMailto),
    [entryActions]
  );

  const isLocalHost = useMemo(
    () => (typeof window !== 'undefined' ? isLocalOriginUrl(window.location.href) : false),
    []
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

  const handleMarkVisibleDraftsSent = () => {
    if (visibleDraftIds.length > 0) {
      onMarkAsSent(visibleDraftIds);
    }
  };

  const handleDownloadBlankPdf = async (entry: DonationEntry) => {
    try {
      setPdfError('');
      const payload = buildWaiverLinkPayload(entry, clubSettings);
      const { generateWaiverChoicePdf } = await import('../utils/donationPdf');
      const bytes = await generateWaiverChoicePdf(payload, null, {
        street: entry.street,
        zipCity: entry.zipCity,
        iban: '',
        signedDate: '',
      });
      const safeName = entry.name.replace(/[^a-zA-Z0-9äöüÄÖÜß_-]+/g, '_');
      downloadBlobFile(new Uint8Array(bytes), 'application/pdf', `Erklaerung_Blanko_${safeName}.pdf`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PDF konnte nicht erstellt werden.';
      setPdfError(`Fehler bei der Blanko-PDF-Erstellung: ${msg}`);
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
                Ohne Datenbank: persönlicher Direkt-Link per E-Mail, zum Kopieren oder als Blanko-PDF.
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
          <div className="bg-[#FAF8FC] border border-[#DFD0F2] rounded-xl p-3.5 text-xs text-stone-700 space-y-1.5">
            <p>
              <strong>So funktioniert der DB-freie Direkt-Link:</strong> Jeder Link enthält ausschließlich die Anspruchsdaten URL-kodiert (ohne Server-Speicherung und ohne Bankverbindung/IBAN, E-Mail oder Wohnanschrift). Der Empfänger wählt <em>Auszahlung</em> oder <em>Verzicht</em> und schickt seine Antwort per <code>mailto:</code> oder unterschriebenem PDF-Download an{' '}
              <strong>{clubSettings.waiverRecipientEmail || clubSettings.email || '(E-Mail in Stammdaten hinterlegen)'}</strong> zurück.
            </p>
            {hiddenCompletedCount > 0 && (
              <label className="inline-flex items-center gap-2 text-[11px] font-medium text-stone-600 cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={showCompleted}
                  onChange={e => setShowCompleted(e.target.checked)}
                  className="rounded border-stone-300 text-[#9565C8]"
                />
                <span>
                  Auch bereits beantwortete / erledigte Pauschalen anzeigen ({hiddenCompletedCount})
                </span>
              </label>
            )}
          </div>

          {isLocalHost && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                <strong>Hinweis (lokale Adresse):</strong> Die App läuft gerade lokal (<code>localhost</code> / Datei). Kopierte Direkt-Links zeigen auf diese lokale Adresse und funktionieren für Empfänger auf anderen Geräten nur über die veröffentlichte Vereins-URL.
              </span>
            </div>
          )}

          {hasAnyLongMailto && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                <strong>Hinweis zu langen E-Mail-Links:</strong> Mindestens ein <code>mailto:</code>-Link überschreitet 1.900 Zeichen. Ältere Mail-Programme können solche Links abschneiden – nutze in diesem Fall am besten <strong>„Link kopieren“</strong> und füge den Link direkt in die E-Mail ein.
              </span>
            </div>
          )}

          {pdfError && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{pdfError}</span>
            </div>
          )}

          {visibleAllowanceEntries.length === 0 ? (
            <div className="p-8 text-center text-xs text-stone-500 border border-dashed border-stone-300 rounded-xl">
              {allAllowanceEntries.length === 0
                ? 'Keine Übungsleiter- oder Ehrenamtspauschalen vorhanden. (Für normale Geldspenden wird keine Verzichtserklärung benötigt.)'
                : 'Keine offenen Entwürfe oder versendeten Erklärungen vorhanden. Aktiviere oben die Option, um auch bereits beantwortete Einträge anzuzeigen.'}
            </div>
          ) : (
            <div className="border border-stone-200 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 text-stone-600 border-b border-stone-200">
                  <tr>
                    <th className="py-2 px-3">Empfänger & Status</th>
                    <th className="py-2 px-3">Art & Betrag</th>
                    <th className="py-2 px-3">E-Mail</th>
                    <th className="py-2 px-3 text-right">Link-Aktionen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {entryActions.map(({ entry, isLinkValid, url, shareText, mailHref, isLongMailto }) => {
                    const isFocused = focusEntryId === entry.id;
                    return (
                      <tr
                        key={entry.id}
                        className={isFocused ? 'bg-[#FAF8FC]' : 'hover:bg-stone-50/70'}
                      >
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-stone-900">
                              {entry.name.trim() || <span className="text-rose-600 italic">(Name fehlt)</span>}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded border border-stone-200 bg-stone-100 text-stone-700 font-medium">
                              {DONATION_STATUS_LABELS[entry.status]}
                            </span>
                          </div>
                          <div className="text-[11px] text-stone-500 mt-0.5">
                            {formatActivityAndPeriod(entry.activity, entry.billingYear, entry.date)}
                            {formatClaimBasis(entry.claimBasis, entry.date) !== '—' &&
                              ` • ${formatClaimBasis(entry.claimBasis, entry.date)}`}
                          </div>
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
                                onClick={() => handleCopy(`${entry.id}:url`, url)}
                                title="Nur den persönlichen Direkt-Link kopieren"
                                className="px-2.5 py-1.5 rounded-lg border border-stone-300 hover:bg-stone-100 text-stone-700 font-medium flex items-center gap-1 cursor-pointer"
                              >
                                {copiedId === `${entry.id}:url` ? (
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

                              <button
                                type="button"
                                onClick={() => handleCopy(`${entry.id}:text`, shareText)}
                                title="Kurzen Begleittext inkl. Direkt-Link kopieren (z. B. für Messenger/E-Mail)"
                                className="px-2.5 py-1.5 rounded-lg border border-stone-300 hover:bg-stone-100 text-stone-700 font-medium flex items-center gap-1 cursor-pointer"
                              >
                                {copiedId === `${entry.id}:text` ? (
                                  <>
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                    <span>Kopiert</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>Text + Link</span>
                                  </>
                                )}
                              </button>

                              <a
                                href={mailHref}
                                title={
                                  isLongMailto
                                    ? 'Hinweis: Der E-Mail-Link ist sehr lang (> 1.900 Zeichen). Falls dein Mail-Programm ihn abschneidet, bitte „Link kopieren“ nutzen.'
                                    : 'E-Mail mit persönlichem Direkt-Link öffnen'
                                }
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

                              <button
                                type="button"
                                onClick={() => handleDownloadBlankPdf(entry)}
                                className="px-2.5 py-1.5 rounded-lg border border-stone-300 hover:bg-stone-100 text-stone-700 font-semibold flex items-center gap-1 cursor-pointer"
                                title="Blanko-Erklärung (beide Optionen leer) als PDF herunterladen"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>PDF</span>
                              </button>

                              {entry.status === 'entwurf' && (
                                <button
                                  type="button"
                                  onClick={() => onMarkAsSent([entry.id])}
                                  className="px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-semibold cursor-pointer"
                                  title="Diesen Eintrag auf „Erklärung versendet“ setzen"
                                >
                                  Als versendet
                                </button>
                              )}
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
        </div>

        <div className="px-6 py-3.5 bg-stone-50 border-t border-stone-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-stone-500">
            Nach dem Versenden kannst du offene Entwürfe direkt als „Erklärung versendet“ markieren.
          </span>
          <div className="flex items-center gap-2">
            {visibleDraftIds.length > 0 && (
              <button
                type="button"
                onClick={handleMarkVisibleDraftsSent}
                className="px-4 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold cursor-pointer"
              >
                Alle offenen Entwürfe ({visibleDraftIds.length}) als „Versendet“ markieren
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
