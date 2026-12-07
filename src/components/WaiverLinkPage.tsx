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
  Square,
  CheckSquare,
} from 'lucide-react';
import { DONATION_TYPE_LABELS, WaiverLinkPayload } from '../types/donations';
import {
  decodeWaiverLinkPayload,
  formatActivityAndPeriod,
  formatClaimBasis,
  formatClubLegalName,
  formatWaiverDeclarationText,
  isRealSepaIban,
  isValidCalendarDateInput,
} from '../utils/donationParser';
import { formatDateGerman } from '../utils/invoiceStorage';
import { downloadBlobFile } from '../utils/download';
import { formatDateToGerman, normalizeBankIdentifier } from '../utils/sepaCalculator';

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
  const todayFormatted = useMemo(() => formatDateGerman(new Date()), []);

  const [choice, setChoice] = useState<'verzicht' | 'auszahlung' | null>(null);
  const [street, setStreet] = useState<string>('');
  const [zipCity, setZipCity] = useState<string>('');
  const [iban, setIban] = useState<string>('');
  const [signedDate, setSignedDate] = useState<string>(todayFormatted);
  const [signedPlace, setSignedPlace] = useState<string>('');
  const [copiedNotice, setCopiedNotice] = useState<boolean>(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState<boolean>(false);
  const [pdfError, setPdfError] = useState<string>('');
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setChoice(null);
    setStreet('');
    setZipCity('');
    setIban('');
    setSignedDate(todayFormatted);
    setSignedPlace('');
    setCopiedNotice(false);
    setPdfError('');
  }, [payload, todayFormatted]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const cleanIban = normalizeBankIdentifier(iban);
  const ibanIsValid = !cleanIban || isRealSepaIban(cleanIban);
  const signedDateTrimmed = signedDate.trim();
  const signedDateValid = isValidCalendarDateInput(signedDateTrimmed);
  const hasCompleteAddress = Boolean(street.trim()) && Boolean(zipCity.trim());
  const hasRecipientEmail = Boolean(payload?.recipientEmail?.trim());

  const validationError = useMemo(() => {
    if (!choice) return '';
    if (!signedDateValid) {
      return 'Bitte ein gültiges Unterschriftsdatum im Format TT.MM.JJJJ eingeben.';
    }
    if (choice === 'verzicht' && !hasCompleteAddress) {
      return 'Für die Zuwendungsbestätigung wird deine vollständige Anschrift (Straße & PLZ/Ort) benötigt – bitte unter Schritt 2 ergänzen.';
    }
    if (choice === 'auszahlung' && !ibanIsValid) {
      return 'Die eingegebene IBAN hat eine ungültige Prüfziffer. Bitte korrigieren.';
    }
    return '';
  }, [choice, signedDateValid, hasCompleteAddress, ibanIsValid]);

  const activityAndPeriod = useMemo(
    () =>
      payload
        ? formatActivityAndPeriod(payload.activity, payload.billingYear, payload.claimDate)
        : '—',
    [payload]
  );

  const claimBasisText = useMemo(
    () => (payload ? formatClaimBasis(payload.claimBasis, payload.claimDate) : '—'),
    [payload]
  );

  const dueDateText = useMemo(
    () => (payload?.dueDate?.trim() ? formatDateToGerman(payload.dueDate.trim()) : ''),
    [payload]
  );

  const waiverDeclarationText = useMemo(
    () => (payload ? formatWaiverDeclarationText(payload.amount, payload.clubName) : ''),
    [payload]
  );

  const effectiveSignedDate = useMemo(() => {
    return signedDateValid ? formatDateToGerman(signedDateTrimmed) : '';
  }, [signedDateTrimmed, signedDateValid]);

  const responseSummaryText = useMemo(() => {
    if (!payload || !choice) return '';
    const amountStr = `${payload.amount.toFixed(2).replace('.', ',')} €`;
    const artLabel = DONATION_TYPE_LABELS[payload.type];
    const legalClubName = formatClubLegalName(payload.clubName);
    const lines = [
      `Erklärung zur Auszahlung oder zum Verzicht auf die Vergütung (${legalClubName})`,
      `--------------------------------------------------`,
      `Vorgangs-ID: ${payload.entryId}`,
      `Name: ${payload.name}`,
      `Art der Pauschale: ${artLabel}`,
      `Tätigkeit / Zeitraum: ${activityAndPeriod}`,
      ...(claimBasisText !== '—' ? [`Anspruchsgrundlage: ${claimBasisText}`] : []),
      ...(dueDateText ? [`Fällig am: ${dueDateText}`] : []),
      `Anspruchsbetrag: ${amountStr}`,
      `Ort, Datum: ${[signedPlace.trim(), effectiveSignedDate].filter(Boolean).join(', ') || '—'}`,
      ``,
      choice === 'verzicht'
        ? `ENTSCHEIDUNG: FREIWILLIGER VERZICHT AUF DIE AUSZAHLUNG (RÜCKSPENDE)\n${waiverDeclarationText}`
        : `ENTSCHEIDUNG: AUSZAHLUNG AUF MEIN KONTO\nBitte überweisen Sie den Betrag auf mein Bankkonto:\nIBAN: ${cleanIban || '(falls dem Verein noch nicht vorliegend, bitte ergänzen)'}`,
      ``,
      `Anschrift für Rückfragen / Zuwendungsbestätigung:`,
      ...(street.trim() || zipCity.trim()
        ? [street || '(Straße ergänzen)', zipCity || '(PLZ & Ort ergänzen)']
        : ['(nicht geändert / bereits beim Verein hinterlegt)']),
      ...(choice === 'verzicht'
        ? [
            ``,
            `Hinweis: Bitte fügen Sie das heruntergeladene und unterschriebene PDF-Dokument (Verzichtserklärung) dieser E-Mail als Anhang bei.`,
          ]
        : []),
    ];
    return lines.join('\n');
  }, [
    payload,
    choice,
    activityAndPeriod,
    claimBasisText,
    dueDateText,
    effectiveSignedDate,
    signedPlace,
    waiverDeclarationText,
    cleanIban,
    street,
    zipCity,
  ]);

  const mailtoHref = useMemo(() => {
    if (!payload || !choice || !hasRecipientEmail) return '#';
    const subject =
      choice === 'verzicht'
        ? `Verzichtserklärung / Rückspende (${payload.name} – ${payload.amount.toFixed(2).replace('.', ',')} €)`
        : `Auszahlungswunsch Pauschale (${payload.name} – ${payload.amount.toFixed(2).replace('.', ',')} €)`;
    return `mailto:${encodeURIComponent(payload.recipientEmail)}?subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(responseSummaryText)}`;
  }, [payload, choice, hasRecipientEmail, responseSummaryText]);

  const isLongMailto = Boolean(
    choice && !validationError && hasRecipientEmail && mailtoHref.length > 1900
  );

  const handleDownloadPdf = async (blankForm = false) => {
    if (!payload) return;
    const pdfChoice = blankForm ? null : choice;
    if (!blankForm && !pdfChoice) {
      setPdfError('Bitte wähle zuerst unter Schritt 1 eine der beiden Optionen aus.');
      return;
    }
    if (!blankForm && validationError) {
      setPdfError(validationError);
      return;
    }
    try {
      setPdfError('');
      setIsDownloadingPdf(true);
      const { generateWaiverChoicePdf } = await import('../utils/donationPdf');
      const bytes = await generateWaiverChoicePdf(payload, pdfChoice, {
        street,
        zipCity,
        iban: blankForm ? '' : cleanIban,
        signedDate: blankForm ? '' : effectiveSignedDate,
        signedPlace: blankForm ? '' : signedPlace.trim(),
      });
      const safeName = payload.name.replace(/[^a-zA-Z0-9äöüÄÖÜß_-]+/g, '_');
      downloadBlobFile(
        new Uint8Array(bytes),
        'application/pdf',
        `Erklaerung_${pdfChoice || 'Blanko'}_${safeName}.pdf`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PDF konnte nicht erstellt werden.';
      setPdfError(`Fehler bei der PDF-Erstellung: ${msg}`);
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleCopyText = async () => {
    if (!choice || !responseSummaryText || validationError) return;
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
                {payload ? formatClubLegalName(payload.clubName) : 'Erklärung zur Vergütung'}
              </h1>
              <p className="text-xs text-[#E4D5F7]">
                Erklärung zur Auszahlung oder zum Verzicht auf die Vergütung (100 % Browser)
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="bg-stone-50 rounded-xl p-3 border border-stone-200/80">
                  <span className="text-stone-500 block">Tätigkeit / Zeitraum</span>
                  <strong className="text-stone-800">{activityAndPeriod}</strong>
                </div>
                <div className="bg-stone-50 rounded-xl p-3 border border-stone-200/80">
                  <span className="text-stone-500 block">Anspruchsgrundlage</span>
                  <strong className="text-stone-800">{claimBasisText}</strong>
                </div>
                {dueDateText && (
                  <div className="bg-stone-50 rounded-xl p-3 border border-stone-200/80">
                    <span className="text-stone-500 block">Fällig am</span>
                    <strong className="text-stone-800">{dueDateText}</strong>
                  </div>
                )}
              </div>
            </div>

            {/* Auswahl: Auszahlung vs Verzicht (beim Öffnen beide leer) */}
            <div className="bg-white rounded-2xl border border-[#DFD0F2] p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#261420]">
                  1. Deine Entscheidung wählen
                </h3>
                <div className="flex items-center gap-3">
                  <span className="text-[11px] text-stone-500">
                    Bitte genau eine der beiden Optionen auswählen
                  </span>
                  {choice && (
                    <button
                      type="button"
                      onClick={() => {
                        setChoice(null);
                        setPdfError('');
                      }}
                      className="text-[11px] text-[#7042A6] hover:underline font-semibold cursor-pointer"
                    >
                      Auswahl aufheben
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setChoice(prev => (prev === 'auszahlung' ? null : 'auszahlung'));
                    setPdfError('');
                  }}
                  aria-pressed={choice === 'auszahlung'}
                  className={`text-left p-4 rounded-xl border-2 transition cursor-pointer ${
                    choice === 'auszahlung'
                      ? 'border-[#9565C8] bg-[#F7F3FB]'
                      : 'border-stone-200 hover:border-stone-300 bg-white'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-sm text-[#261420]">
                    {choice === 'auszahlung' ? (
                      <CheckSquare className="w-5 h-5 text-[#9565C8] shrink-0" />
                    ) : (
                      <Square className="w-5 h-5 text-stone-400 shrink-0" />
                    )}
                    <Banknote className="w-5 h-5 text-emerald-600 shrink-0" />
                    <span>Auszahlung auf mein Konto</span>
                  </div>
                  <p className="text-xs text-stone-600 mt-1.5 leading-relaxed">
                    Ich möchte den vereinbarten Betrag per SEPA-Überweisung vom Verein ausgezahlt bekommen.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setChoice(prev => (prev === 'verzicht' ? null : 'verzicht'));
                    setPdfError('');
                  }}
                  aria-pressed={choice === 'verzicht'}
                  className={`text-left p-4 rounded-xl border-2 transition cursor-pointer ${
                    choice === 'verzicht'
                      ? 'border-[#9565C8] bg-[#F7F3FB]'
                      : 'border-stone-200 hover:border-stone-300 bg-white'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-sm text-[#261420]">
                    {choice === 'verzicht' ? (
                      <CheckSquare className="w-5 h-5 text-[#9565C8] shrink-0" />
                    ) : (
                      <Square className="w-5 h-5 text-stone-400 shrink-0" />
                    )}
                    <HeartHandshake className="w-5 h-5 text-[#9565C8] shrink-0" />
                    <span>Freiwilliger Verzicht auf die Auszahlung (Rückspende)</span>
                  </div>
                  <p className="text-xs text-stone-600 mt-1.5 leading-relaxed">
                    {waiverDeclarationText}
                  </p>
                </button>
              </div>

              {/* Adress- / Datums- / IBAN-Ergänzung */}
              <div className="pt-2 space-y-3 border-t border-stone-100">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-stone-700">
                    2. Angaben prüfen / ergänzen
                  </h4>
                  <span className="text-[11px] text-stone-500">
                    Aus Datenschutzgründen werden Anschrift und IBAN nicht im Link gespeichert.
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                      Straße & Hausnummer{' '}
                      {choice === 'verzicht' ? (
                        <span className="text-rose-600">*</span>
                      ) : (
                        <span className="font-normal text-stone-400">(bei Verzicht Pflicht)</span>
                      )}
                    </label>
                    <input
                      type="text"
                      value={street}
                      onChange={e => setStreet(e.target.value)}
                      placeholder="z. B. Musterstraße 1"
                      className={`w-full text-xs p-2.5 border rounded-xl bg-white ${
                        choice === 'verzicht' && !street.trim()
                          ? 'border-amber-400'
                          : 'border-stone-300'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                      PLZ & Ort{' '}
                      {choice === 'verzicht' ? (
                        <span className="text-rose-600">*</span>
                      ) : (
                        <span className="font-normal text-stone-400">(bei Verzicht Pflicht)</span>
                      )}
                    </label>
                    <input
                      type="text"
                      value={zipCity}
                      onChange={e => setZipCity(e.target.value)}
                      placeholder="z. B. 88456 Ingoldingen"
                      className={`w-full text-xs p-2.5 border rounded-xl bg-white ${
                        choice === 'verzicht' && !zipCity.trim()
                          ? 'border-amber-400'
                          : 'border-stone-300'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                      Unterschriftsdatum (TT.MM.JJJJ)
                    </label>
                    <input
                      type="text"
                      value={signedDate}
                      onChange={e => setSignedDate(e.target.value)}
                      placeholder={todayFormatted}
                      className={`w-full text-xs p-2.5 border rounded-xl font-mono bg-white ${
                        (signedDateTrimmed !== '' || choice !== null) && !signedDateValid
                          ? 'border-rose-400'
                          : 'border-stone-300'
                      }`}
                    />
                    {(signedDateTrimmed !== '' || choice !== null) && !signedDateValid && (
                      <p className="text-[10px] text-rose-600 mt-1">
                        Bitte gültiges Datum im Format TT.MM.JJJJ eingeben.
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                      Ort bei Unterschrift (optional)
                    </label>
                    <input
                      type="text"
                      value={signedPlace}
                      onChange={e => setSignedPlace(e.target.value)}
                      placeholder="z. B. Ingoldingen"
                      className="w-full text-xs p-2.5 border border-stone-300 rounded-xl bg-white"
                    />
                  </div>
                </div>

                {choice === 'auszahlung' && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-semibold text-stone-600">
                        IBAN für Überweisung (zur Sicherheit nicht im Link gespeichert)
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
                      className={`w-full text-xs p-2.5 border rounded-xl font-mono bg-white ${
                        cleanIban && !ibanIsValid ? 'border-rose-400' : 'border-stone-300'
                      }`}
                    />
                    {!cleanIban && (
                      <p className="text-[10px] text-amber-700 mt-1">
                        Falls dem Verein deine aktuelle IBAN noch nicht vorliegt, bitte hier angeben.
                      </p>
                    )}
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
                  <strong>Hinweis für das Finanzamt (Pflicht):</strong> Bei einem Verzicht <strong>muss</strong> das heruntergeladene PDF zwingend unterschrieben (digital oder auf Papier) per E-Mail an den Kassier gesendet werden. Der Verein bestätigt anschließend die Annahme des Verzichts – ohne unterschriebene Verzichtserklärung darf keine Zuwendungsbestätigung ausgestellt werden.
                </span>
              </div>

              {!choice && (
                <div className="bg-[#FAF8FC] border border-[#DFD0F2] rounded-xl p-3 text-xs text-[#572986] font-medium">
                  Bitte wähle zuerst unter Schritt 1 genau eine Option aus („Auszahlung auf mein Konto“ oder „Freiwilliger Verzicht auf die Auszahlung (Rückspende)“). Alternativ kannst du unten ein leeres Blanko-PDF zum handschriftlichen Ausfüllen herunterladen.
                </div>
              )}

              {validationError && (
                <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{validationError}</span>
                </div>
              )}

              {choice && !validationError && !hasRecipientEmail && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    In diesem Link ist keine Vereins-E-Mail-Adresse hinterlegt. Bitte lade das PDF herunter bzw. kopiere den Antworttext und sende ihn direkt an den Kassier.
                  </span>
                </div>
              )}

              {isLongMailto && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>Hinweis zu langen E-Mail-Links:</strong> Die vorausgefüllte E-Mail überschreitet 1.900 Zeichen. Ältere Mail-Programme können sie abschneiden – nutze in diesem Fall am besten <strong>„Antworttext kopieren“</strong> und füge ihn direkt in eine neue E-Mail ein.
                  </span>
                </div>
              )}

              {pdfError && (
                <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{pdfError}</span>
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={isDownloadingPdf || !choice || Boolean(validationError)}
                  onClick={() => handleDownloadPdf(false)}
                  className="bg-[#261420] hover:bg-[#361B2E] text-white font-bold px-5 py-2.5 rounded-xl text-xs sm:text-sm transition flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Download className="w-4 h-4 text-[#EFC415]" />
                  <span>
                    {isDownloadingPdf
                      ? 'Erzeuge PDF...'
                      : 'Erklärung als PDF herunterladen'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isDownloadingPdf}
                  onClick={() => handleDownloadPdf(true)}
                  className="border border-stone-300 hover:bg-stone-50 text-stone-700 font-semibold px-4 py-2.5 rounded-xl text-xs sm:text-sm transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  <span>Blanko-PDF (ohne Auswahl)</span>
                </button>

                {choice && !validationError && hasRecipientEmail ? (
                  <a
                    href={mailtoHref}
                    className="bg-[#9565C8] hover:bg-[#824EBB] text-white font-bold px-5 py-2.5 rounded-xl text-xs sm:text-sm transition flex items-center gap-2 shadow-sm"
                  >
                    <Mail className="w-4 h-4" />
                    <span>Rückmeldung per E-Mail öffnen</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="bg-[#9565C8] text-white font-bold px-5 py-2.5 rounded-xl text-xs sm:text-sm flex items-center gap-2 opacity-40 cursor-not-allowed"
                  >
                    <Mail className="w-4 h-4" />
                    <span>Rückmeldung per E-Mail öffnen</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={!choice || Boolean(validationError)}
                  onClick={handleCopyText}
                  className="border border-stone-300 hover:bg-stone-50 text-stone-700 font-semibold px-4 py-2.5 rounded-xl text-xs sm:text-sm transition flex items-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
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

            {/* Datenschutzhinweise (Art. 13/14 DSGVO) */}
            <div className="bg-stone-50 rounded-2xl border border-stone-200 p-5 text-xs text-stone-600 space-y-2 leading-relaxed">
              <h3 className="text-xs font-bold uppercase tracking-wider text-stone-800">
                Datenschutzhinweise (Art. 13 / 14 DSGVO)
              </h3>
              <p>
                <strong>Verantwortlicher:</strong> {formatClubLegalName(payload.clubName)}
                {payload.clubAddress ? `, ${payload.clubAddress}` : ''}
                {hasRecipientEmail ? ` (Kontakt: ${payload.recipientEmail})` : ''}.
              </p>
              <p>
                <strong>Zweck &amp; Rechtsgrundlage:</strong> Abwicklung deines Vergütungsanspruchs (SEPA-Auszahlung) bzw. Dokumentation des freiwilligen Verzichts und Ausstellung einer Zuwendungsbestätigung nach § 10b EStG (Art. 6 Abs. 1 lit. b, c und f DSGVO).
              </p>
              <p>
                <strong>Verarbeitung &amp; Empfänger:</strong> Diese Seite speichert keine Eingaben auf einem Server; alle Angaben werden nur lokal in deinem Browser aufbereitet. Empfänger deiner Rückmeldung ist der Verein; bei Auszahlung erfolgt die Übermittlung an die ausführende Bank, bei Verzicht ggf. Vorlage gegenüber dem Finanzamt im Rahmen steuerlicher Nachweispflichten.
              </p>
              <p>
                <strong>Hinweis zur E-Mail-Übertragung:</strong> Beim Versand über „Rückmeldung per E-Mail öffnen“ nutzt du dein eigenes E-Mail-Programm (Standard-E-Mail ist nicht automatisch Ende-zu-Ende-verschlüsselt).
              </p>
              <p>
                <strong>Speicherdauer &amp; Rechte:</strong> Aufbewahrung gemäß steuer- und vereinsrechtlichen Pflichten (i. d. R. 10 Jahre gem. § 147 AO). Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Widerspruch (Art. 21 DSGVO) sowie Beschwerde bei einer Datenschutzaufsichtsbehörde.
              </p>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
