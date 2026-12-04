import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  Mail,
  AlertTriangle,
  ArrowLeft,
  ShieldCheck,
  HeartHandshake,
  Banknote,
} from 'lucide-react';
import { DONATION_TYPE_LABELS, WaiverLinkPayload } from '../types/donations';
import { decodeWaiverLinkPayload, isRealSepaIban } from '../utils/donationParser';
import { formatDateGerman } from '../utils/invoiceStorage';
import { normalizeBankIdentifier } from '../utils/sepaCalculator';

interface WaiverLinkPageProps {
  token: string;
  onExitToApp: () => void;
}

export function WaiverLinkPage({
  token,
  onExitToApp,
}: WaiverLinkPageProps): React.JSX.Element {
  const decoded = useMemo<{ payload: WaiverLinkPayload | null; error: string }>(() => {
    try {
      const payload = decodeWaiverLinkPayload(token);
      return { payload, error: '' };
    } catch {
      return {
        payload: null,
        error: 'Der Erklärungs-Link ist ungültig oder unvollständig. Bitte fordere beim Verein einen neuen Link an.',
      };
    }
  }, [token]);

  const payload = decoded.payload;

  const [choice, setChoice] = useState<'verzicht' | 'auszahlung'>('verzicht');
  const [street, setStreet] = useState<string>(payload?.street || '');
  const [zipCity, setZipCity] = useState<string>(payload?.zipCity || '');
  const [iban, setIban] = useState<string>(payload?.iban || '');
  const [copiedNotice, setCopiedNotice] = useState<boolean>(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState<boolean>(false);
  const [pdfError, setPdfError] = useState<string>('');
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setChoice('verzicht');
    setStreet(payload?.street || '');
    setZipCity(payload?.zipCity || '');
    setIban(payload?.iban || '');
    setCopiedNotice(false);
    setPdfError('');
  }, [payload]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const todayFormatted = useMemo(() => formatDateGerman(new Date()), []);
  const cleanIban = normalizeBankIdentifier(iban);
  const ibanIsValid = !cleanIban || isRealSepaIban(cleanIban);

  const responseSummaryText = useMemo(() => {
    if (!payload) return '';
    const amountStr = `${payload.amount.toFixed(2).replace('.', ',')} €`;
    const artLabel = DONATION_TYPE_LABELS[payload.type];
    const lines = [
      `Rückmeldung zur Pauschale (${payload.clubName})`,
      `--------------------------------------------------`,
      `Name: ${payload.name}`,
      `Art: ${artLabel}`,
      `Tätigkeit: ${payload.activity || '—'}`,
      `Betrag: ${amountStr}`,
      payload.claimDate ? `Anspruchsdatum: ${payload.claimDate}` : '',
      `Datum der Rückmeldung: ${todayFormatted}`,
      ``,
      choice === 'verzicht'
        ? `ENTSCHEIDUNG: FREIWILLIGER VERZICHT (AUFWANDSSPENDEN-ABZUG)\nIch verzichte freiwillig und unwiderruflich auf die Auszahlung des oben genannten Betrags und bitte um Ausstellung einer Zuwendungsbestätigung.`
        : `ENTSCHEIDUNG: AUSZAHLUNG\nBitte überweisen Sie den Betrag auf mein Bankkonto:\nIBAN: ${cleanIban || '(bitte ergänzen)'}`,
      ``,
      `Anschrift für Rückfragen / Spendenbescheinigung:`,
      street || '(Straße ergänzen)',
      zipCity || '(PLZ & Ort ergänzen)',
    ].filter(Boolean);
    return lines.join('\n');
  }, [payload, choice, cleanIban, street, zipCity, todayFormatted]);

  const mailtoHref = useMemo(() => {
    if (!payload) return '#';
    const subject =
      choice === 'verzicht'
        ? `Verzichtserklärung (${payload.name} – ${payload.amount.toFixed(2).replace('.', ',')} €)`
        : `Auszahlungswunsch Pauschale (${payload.name} – ${payload.amount.toFixed(2).replace('.', ',')} €)`;
    return `mailto:${encodeURIComponent(payload.recipientEmail || '')}?subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(responseSummaryText)}`;
  }, [payload, choice, responseSummaryText]);

  const handleDownloadPdf = async () => {
    if (!payload) return;
    try {
      setPdfError('');
      setIsDownloadingPdf(true);
      const { generateWaiverChoicePdf } = await import('../utils/donationPdf');
      const bytes = await generateWaiverChoicePdf(payload, choice, {
        street,
        zipCity,
        iban: cleanIban,
        signedDate: todayFormatted,
      });
      const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeName = payload.name.replace(/[^a-zA-Z0-9äöüÄÖÜß_-]+/g, '_');
      a.href = url;
      a.download = `Erklaerung_${choice}_${safeName}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PDF konnte nicht erstellt werden.';
      setPdfError(`Fehler bei der PDF-Erstellung: ${msg}`);
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(responseSummaryText);
      setCopiedNotice(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopiedNotice(false), 3000);
    } catch {
      // Fallback ignorieren falls Clipboard gesperrt
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9FB] text-[#261420] pb-16">
      <header className="bg-[#261420] text-white shadow-lg border-b-4 border-[#AC8AD7]">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src={`${import.meta.env.BASE_URL}szi_wappen.png`}
              alt="Vereinswappen"
              className="w-10 h-11 object-contain rounded-lg border border-[#AC8AD7]/30"
            />
            <div>
              <h1 className="text-base font-bold text-white">
                {payload?.clubName || 'Erklärung zur Pauschale'}
              </h1>
              <p className="text-xs text-[#E4D5F7]">
                Wahl- & Verzichtserklärung (ohne Registrierung / 100 % Browser)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onExitToApp}
            className="text-xs bg-[#361B2E] hover:bg-[#48233D] text-[#E4D5F7] border border-[#572986] px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Zur Vereins-App</span>
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-6 space-y-5">
        {!payload ? (
          <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center shadow-sm space-y-4">
            <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto" />
            <h2 className="text-lg font-bold text-stone-900">Link ungültig</h2>
            <p className="text-sm text-stone-600">{decoded.error}</p>
            <button
              type="button"
              onClick={onExitToApp}
              className="bg-[#9565C8] hover:bg-[#824EBB] text-white font-semibold px-5 py-2.5 rounded-xl text-sm cursor-pointer"
            >
              Zur Startseite
            </button>
          </div>
        ) : (
          <>
            {/* Zusammenfassung des Anspruchs */}
            <div className="bg-white rounded-2xl border border-[#DFD0F2] p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-100 pb-4">
                <div>
                  <span className="text-xs uppercase tracking-wider font-bold text-[#7042A6]">
                    Persönliche Erklärung für
                  </span>
                  <h2 className="text-xl font-bold text-[#261420] mt-0.5">{payload.name}</h2>
                  <p className="text-xs text-stone-500 mt-1">
                    {DONATION_TYPE_LABELS[payload.type]}
                  </p>
                </div>
                <div className="bg-[#FAF8FC] border border-[#DFD0F2] rounded-xl px-4 py-2.5 text-right">
                  <span className="text-[11px] text-stone-500 block">Anspruchsbetrag</span>
                  <span className="text-xl font-mono font-bold text-[#572986]">
                    {payload.amount.toFixed(2).replace('.', ',')} €
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="bg-stone-50 rounded-xl p-3 border border-stone-200/80">
                  <span className="text-stone-500 block">Tätigkeit / Verwendungszweck</span>
                  <strong className="text-stone-800">{payload.activity || '—'}</strong>
                </div>
                <div className="bg-stone-50 rounded-xl p-3 border border-stone-200/80">
                  <span className="text-stone-500 block">Anspruchsdatum / Zeitraum</span>
                  <strong className="text-stone-800">{payload.claimDate || '—'}</strong>
                </div>
              </div>
            </div>

            {/* Auswahl: Auszahlung vs Verzicht */}
            <div className="bg-white rounded-2xl border border-[#DFD0F2] p-6 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-[#261420]">
                1. Deine Entscheidung wählen
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setChoice('verzicht')}
                  className={`text-left p-4 rounded-xl border-2 transition cursor-pointer ${
                    choice === 'verzicht'
                      ? 'border-[#9565C8] bg-[#F7F3FB]'
                      : 'border-stone-200 hover:border-stone-300 bg-white'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-sm text-[#261420]">
                    <HeartHandshake className="w-5 h-5 text-[#9565C8]" />
                    <span>Verzicht (Spende)</span>
                  </div>
                  <p className="text-xs text-stone-600 mt-1.5 leading-relaxed">
                    Ich verzichte freiwillig auf die Auszahlung und spende den Betrag an den Verein. Ich erhalte dafür eine Spendenbescheinigung.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setChoice('auszahlung')}
                  className={`text-left p-4 rounded-xl border-2 transition cursor-pointer ${
                    choice === 'auszahlung'
                      ? 'border-[#9565C8] bg-[#F7F3FB]'
                      : 'border-stone-200 hover:border-stone-300 bg-white'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-sm text-[#261420]">
                    <Banknote className="w-5 h-5 text-emerald-600" />
                    <span>Auszahlung auf Konto</span>
                  </div>
                  <p className="text-xs text-stone-600 mt-1.5 leading-relaxed">
                    Ich möchte den vereinbarten Betrag per SEPA-Überweisung vom Verein ausgezahlt bekommen.
                  </p>
                </button>
              </div>

              {/* Adress- / IBAN-Ergänzung */}
              <div className="pt-2 space-y-3 border-t border-stone-100">
                <h4 className="text-xs font-bold text-stone-700">
                  2. Angaben prüfen / ergänzen
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                      Straße & Hausnummer
                    </label>
                    <input
                      type="text"
                      value={street}
                      onChange={e => setStreet(e.target.value)}
                      placeholder="z. B. Musterstraße 1"
                      className="w-full text-xs p-2.5 border border-stone-300 rounded-xl bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                      PLZ & Ort
                    </label>
                    <input
                      type="text"
                      value={zipCity}
                      onChange={e => setZipCity(e.target.value)}
                      placeholder="z. B. 88456 Ingoldingen"
                      className="w-full text-xs p-2.5 border border-stone-300 rounded-xl bg-white"
                    />
                  </div>
                </div>

                {choice === 'auszahlung' && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-semibold text-stone-600">
                        IBAN für Überweisung
                      </label>
                      {cleanIban && (
                        <span
                          className={`text-[11px] font-semibold ${
                            ibanIsValid ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {ibanIsValid ? 'IBAN gültig' : 'IBAN Prüfziffer prüfen'}
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      value={iban}
                      onChange={e => setIban(e.target.value)}
                      placeholder="DE..."
                      className="w-full text-xs p-2.5 border border-stone-300 rounded-xl font-mono bg-white"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Rückmeldung absenden / PDF laden */}
            <div className="bg-white rounded-2xl border border-[#DFD0F2] p-6 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-[#261420]">
                3. Rückmeldung an den Verein übermitteln
              </h3>

              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  <strong>Hinweis für das Finanzamt:</strong> Bei einem Verzicht empfiehlt sich das heruntergeladene PDF unterschrieben (digital oder auf Papier) per E-Mail an den Kassier zu senden.
                </span>
              </div>

              {pdfError && (
                <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{pdfError}</span>
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={isDownloadingPdf}
                  onClick={handleDownloadPdf}
                  className="bg-[#261420] hover:bg-[#361B2E] text-white font-bold px-5 py-2.5 rounded-xl text-xs sm:text-sm transition flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-4 h-4 text-[#EFC415]" />
                  <span>
                    {isDownloadingPdf
                      ? 'Erzeuge PDF...'
                      : 'Erklärung als PDF herunterladen'}
                  </span>
                </button>

                <a
                  href={mailtoHref}
                  className="bg-[#9565C8] hover:bg-[#824EBB] text-white font-bold px-5 py-2.5 rounded-xl text-xs sm:text-sm transition flex items-center gap-2 shadow-sm"
                >
                  <Mail className="w-4 h-4" />
                  <span>Rückmeldung per E-Mail öffnen</span>
                </a>

                <button
                  type="button"
                  onClick={handleCopyText}
                  className="border border-stone-300 hover:bg-stone-50 text-stone-700 font-semibold px-4 py-2.5 rounded-xl text-xs sm:text-sm transition flex items-center gap-2 cursor-pointer"
                >
                  {copiedNotice ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>Text kopiert</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Antworttext kopieren</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
