import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  Mail,
  X,
} from 'lucide-react';
import { DONATION_TYPE_SHORT_LABELS, DonationEntry } from '../types/donations';
import { ClubInvoiceSettings } from '../types/invoice';
import {
  MAILTO_SAFE_LENGTH_LIMIT,
  assignSequentialReceiptNumbers,
  buildReceiptPdfFileName,
  buildReceiptPreviewEmailBody,
  buildReceiptPreviewEmailHref,
  buildReceiptPreviewEmailSubject,
  isValidRequiredEmail,
} from '../utils/donationParser';
import { downloadBlobFile } from '../utils/download';
import { formatDateGerman } from '../utils/invoiceStorage';

interface ReceiptEmailModalProps {
  isOpen: boolean;
  onClose: () => void;
  entry: DonationEntry | null;
  allEntries: DonationEntry[];
  clubSettings: ClubInvoiceSettings;
  onPreviewSent: (
    entryId: string,
    patch: { receiptNumber: string; email: string; previewSentAt?: string }
  ) => void;
}

export function ReceiptEmailModal({
  isOpen,
  onClose,
  entry,
  allEntries,
  clubSettings,
  onPreviewSent,
}: ReceiptEmailModalProps): React.JSX.Element | null {
  const projectedReceiptNumber = useMemo(() => {
    if (!entry) return '';
    const existing = (entry.receiptNumber || '').trim();
    if (existing) return existing;
    const { assignedById } = assignSequentialReceiptNumbers([entry.id], allEntries);
    return assignedById[entry.id] || '';
  }, [entry, allEntries]);

  const isDuplicate = entry?.status === 'erledigt';

  const [recipientEmail, setRecipientEmail] = useState<string>(() => entry?.email || '');
  const [subject, setSubject] = useState<string>(() =>
    entry
      ? buildReceiptPreviewEmailSubject(
          { ...entry, receiptNumber: projectedReceiptNumber },
          clubSettings,
          { isDuplicate: entry.status === 'erledigt' }
        )
      : ''
  );
  const [body, setBody] = useState<string>(() =>
    buildReceiptPreviewEmailBody(clubSettings, { isDuplicate: entry?.status === 'erledigt' })
  );
  const [includePreviewWatermark, setIncludePreviewWatermark] = useState<boolean>(true);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');
  const [hasDownloadedOnly, setHasDownloadedOnly] = useState<boolean>(false);
  const [markedAsPreviewSent, setMarkedAsPreviewSent] = useState<boolean>(() =>
    Boolean(entry?.previewSentAt?.trim())
  );
  const [copied, setCopied] = useState<boolean>(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  if (!isOpen || !entry) return null;

  const effectivePreviewCopy = includePreviewWatermark && !isDuplicate;
  const isEmailValid = isValidRequiredEmail(recipientEmail);
  const mailHref = isEmailValid
    ? buildReceiptPreviewEmailHref(recipientEmail, subject, body)
    : '#';
  const isLongMailto = isEmailValid && mailHref.length > MAILTO_SAFE_LENGTH_LIMIT;

  const openMailClient = (href: string) => {
    const link = document.createElement('a');
    link.href = href;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const generateAndDownloadPreviewPdf = async (
    markPreviewSent: boolean
  ): Promise<string | null> => {
    try {
      setErrorMsg('');
      setIsGeneratingPdf(true);

      const entryWithNumber: DonationEntry = {
        ...entry,
        email: recipientEmail.trim(),
        receiptNumber: projectedReceiptNumber,
      };

      const {
        fetchOfficialReceiptTemplateBytes,
        generateSingleDonationReceiptPdf,
      } = await import('../utils/donationPdf');
      const templateBytes = await fetchOfficialReceiptTemplateBytes();

      const pdfBytes = await generateSingleDonationReceiptPdf(
        entryWithNumber,
        clubSettings,
        templateBytes,
        undefined,
        { isPreviewCopy: effectivePreviewCopy }
      );

      const fileName = buildReceiptPdfFileName(entryWithNumber, {
        isPreviewCopy: effectivePreviewCopy,
        isDuplicate,
      });
      downloadBlobFile(new Uint8Array(pdfBytes), 'application/pdf', fileName);

      onPreviewSent(entry.id, {
        receiptNumber: projectedReceiptNumber,
        email: recipientEmail.trim(),
        ...(markPreviewSent && !isDuplicate
          ? { previewSentAt: formatDateGerman(new Date()) }
          : {}),
      });

      if (markPreviewSent && !isDuplicate) {
        setMarkedAsPreviewSent(true);
        setHasDownloadedOnly(false);
      }

      return fileName;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PDF konnte nicht erstellt werden.';
      setErrorMsg(msg);
      return null;
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleSendViaMailAndDownload = async () => {
    if (isGeneratingPdf) return;
    if (!isEmailValid) {
      setErrorMsg('Bitte eine gültige Empfänger-E-Mail-Adresse eingeben.');
      return;
    }
    const fileName = await generateAndDownloadPreviewPdf(true);
    if (!fileName) return;

    openMailClient(mailHref);
    setSuccessMsg(
      isDuplicate
        ? `Zweitschrift-PDF „${fileName}“ heruntergeladen und E-Mail-Entwurf geöffnet. Bitte PDF im Mailprogramm anhängen und absenden.`
        : `Vorab-PDF „${fileName}“ heruntergeladen und E-Mail-Entwurf geöffnet. Bitte PDF im Mailprogramm anhängen und absenden – anschließend Original ausdrucken, unterschreiben und per Post verschicken.`
    );
  };

  const handleDownloadOnly = async () => {
    if (isGeneratingPdf) return;
    if (!isEmailValid) {
      setErrorMsg('Bitte eine gültige Empfänger-E-Mail-Adresse eingeben.');
      return;
    }
    const fileName = await generateAndDownloadPreviewPdf(false);
    if (fileName) {
      setHasDownloadedOnly(true);
      setSuccessMsg(
        `PDF „${fileName}“ heruntergeladen (Beleg-Nr. ${projectedReceiptNumber} vergeben).`
      );
    }
  };

  const handleMarkPreviewSentExplicitly = () => {
    onPreviewSent(entry.id, {
      receiptNumber: projectedReceiptNumber,
      email: recipientEmail.trim(),
      previewSentAt: formatDateGerman(new Date()),
    });
    setMarkedAsPreviewSent(true);
    setHasDownloadedOnly(false);
    setSuccessMsg('Vorgang als „Vorab gemailt“ vermerkt. Originaldruck & Postversand bleiben offen.');
  };

  const handleCopyBody = async () => {
    try {
      await navigator.clipboard.writeText(body);
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard nicht verfügbar
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 bg-[#261420] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-[#9565C8]/30 rounded-xl border border-[#9565C8]/40">
              <Mail className="w-5 h-5 text-[#EFC415]" />
            </div>
            <div>
              <h2 className="text-base font-bold">
                {isDuplicate
                  ? 'Zweitschrift der Zuwendungsbestätigung per E-Mail senden'
                  : 'Zuwendungsbestätigung als Vorabkopie per E-Mail senden'}
              </h2>
              <p className="text-xs text-[#E4D5F7]">
                {entry.name} • {DONATION_TYPE_SHORT_LABELS[entry.type]} •{' '}
                {entry.amount.toFixed(2).replace('.', ',')} €
                {projectedReceiptNumber ? ` • Beleg-Nr. ${projectedReceiptNumber}` : ''}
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

        <div className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
          <div className="bg-[#FAF8FC] border border-[#DFD0F2] rounded-xl p-3.5 text-stone-700 space-y-1">
            <p>
              <strong>Ablauf ohne Mailserver:</strong> Beim Klick auf{' '}
              <em>„PDF laden &amp; E-Mail öffnen“</em> wird zuerst die PDF-Bescheinigung
              heruntergeladen und anschließend dein E-Mail-Programm mit Empfänger, Betreff und Text
              geöffnet. Hänge das geladene PDF kurz an und sende die Mail ab.
            </p>
            <p className="text-[11px] text-stone-600">
              {isDuplicate
                ? 'Dieser Vorgang ist bereits abgeschlossen; eine erneute PDF-Ausgabe trägt den Vermerk „ZWEITSCHRIFT / DUPLIKAT“.'
                : 'Der Vorgang bleibt danach offen, bis du das Original ausgedruckt, von Hand unterschrieben, per Post verschickt und als „Bescheinigt / Erledigt“ markiert hast.'}{' '}
              Hinweis: Standard-E-Mail (<code>mailto:</code>) ist nicht Ende-zu-Ende-verschlüsselt.
            </p>
          </div>

          {isDuplicate && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                Dieser Vorgang steht bereits auf <strong>„Bescheinigt / Erledigt“</strong>. Das
                erzeugte PDF wird daher automatisch als <strong>ZWEITSCHRIFT / DUPLIKAT</strong>{' '}
                gekennzeichnet.
              </span>
            </div>
          )}

          {isLongMailto && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                <strong>Hinweis zu langem E-Mail-Link:</strong> Der <code>mailto:</code>-Link
                überschreitet 1.900 Zeichen. Falls dein Mailprogramm Text abschneidet, nutze bitte{' '}
                <strong>„Text kopieren“</strong>.
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-rose-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-emerald-900 space-y-2">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 pl-6">
                {isEmailValid && (
                  <a
                    href={mailHref}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-900 font-semibold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>E-Mail-Entwurf direkt öffnen</span>
                  </a>
                )}
                {hasDownloadedOnly && !isDuplicate && !markedAsPreviewSent && (
                  <button
                    type="button"
                    onClick={handleMarkPreviewSentExplicitly}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 font-semibold cursor-pointer"
                  >
                    <span>Als „Vorab gemailt“ markieren</span>
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                Empfänger E-Mail-Adresse *
              </label>
              <input
                type="email"
                value={recipientEmail}
                onChange={e => {
                  setRecipientEmail(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="empfaenger@example.com"
                className={`w-full p-2 border rounded-xl text-xs font-mono ${
                  isEmailValid
                    ? 'border-stone-300 bg-white'
                    : 'border-amber-400 bg-amber-50/40'
                }`}
              />
              {!isEmailValid && (
                <p className="text-[11px] text-amber-700 mt-1">
                  Keine gültige E-Mail-Adresse hinterlegt – bitte hier ergänzen.
                </p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                Betreff
              </label>
              <input
                type="text"
                value={subject}
                onChange={e => setSubject(e.target.value)}
                className="w-full p-2 border border-stone-300 rounded-xl bg-white text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                E-Mail-Text
              </label>
              <textarea
                rows={7}
                value={body}
                onChange={e => setBody(e.target.value)}
                className="w-full p-2.5 border border-stone-300 rounded-xl bg-white text-xs leading-relaxed"
              />
            </div>

            {!isDuplicate && (
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-stone-200 bg-stone-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includePreviewWatermark}
                  onChange={e => setIncludePreviewWatermark(e.target.checked)}
                  className="mt-0.5 rounded border-stone-300 text-[#9565C8]"
                />
                <span className="text-xs text-stone-700">
                  <strong>Auf Vorab-PDF als „VORABKOPIE (ohne Unterschrift)“ kennzeichnen</strong>
                  <span className="block text-[11px] text-stone-500 mt-0.5">
                    Empfohlen, um Verwechslungen mit dem späteren unterschriebenen Original für das
                    Finanzamt zu vermeiden. Für den Postdruck lädst du anschließend wie gewohnt das
                    Einzel- oder Sammel-PDF ohne diesen Vermerk.
                  </span>
                </span>
              </label>
            )}
          </div>
        </div>

        <div className="px-6 py-3.5 bg-stone-50 border-t border-stone-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyBody}
              className="px-3 py-2 rounded-xl border border-stone-300 hover:bg-stone-100 text-stone-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Text kopiert</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Text kopieren</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isGeneratingPdf || !isEmailValid}
              onClick={handleDownloadOnly}
              className="px-3 py-2 rounded-xl border border-stone-300 hover:bg-stone-100 disabled:opacity-40 text-stone-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
              title="Nur das PDF herunterladen (z. B. für Webmail ohne mailto:-Verknüpfung)"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Nur PDF laden</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-stone-300 hover:bg-stone-100 text-stone-700 text-xs font-semibold cursor-pointer"
            >
              Schließen
            </button>

            <button
              type="button"
              disabled={!isEmailValid || isGeneratingPdf}
              onClick={handleSendViaMailAndDownload}
              className="px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm bg-[#9565C8] hover:bg-[#824EBB] disabled:bg-stone-300 disabled:text-stone-500 text-white cursor-pointer disabled:cursor-not-allowed"
            >
              <FileCheck2 className="w-4 h-4" />
              <span>{isGeneratingPdf ? 'Erzeuge PDF...' : 'PDF laden & E-Mail öffnen'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
