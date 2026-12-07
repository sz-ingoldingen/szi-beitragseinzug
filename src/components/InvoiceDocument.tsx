import React from 'react';
import { InvoiceDocumentData, ClubInvoiceSettings, isSafeLogoUrl } from '../types/invoice';

interface InvoiceDocumentProps {
  data: InvoiceDocumentData;
  settings: ClubInvoiceSettings;
  qrDataUrl?: string;
  isPrintPreview?: boolean;
}

export function resolveSafeLogoSrc(logoUrl: string, baseUrl: string = import.meta.env.BASE_URL || './'): string {
  const clean = (logoUrl || '').trim();
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const defaultLogo = `${normalizedBase}szi_wappen.svg`;
  if (!clean || clean === '/szi_wappen.svg' || clean === './szi_wappen.svg') {
    return defaultLogo;
  }
  return isSafeLogoUrl(clean) ? clean : defaultLogo;
}

export function InvoiceDocument({
  data,
  settings,
  qrDataUrl,
  isPrintPreview = false,
}: InvoiceDocumentProps): React.JSX.Element {
  const safeLogoSrc = resolveSafeLogoSrc(settings.logoUrl);
  // Formatierte Beträge
  const formatEuro = (amount: number) =>
    amount.toFixed(2).replace('.', ',') + ' €';

  return (
    <div
      className={`bg-white text-stone-900 font-sans text-xs leading-normal max-w-[210mm] w-[210mm] h-[297mm] max-h-[297mm] mx-auto px-[16mm] py-[12mm] flex flex-col justify-between box-border overflow-hidden ${
        isPrintPreview ? 'shadow-lg border border-stone-200 rounded-sm my-2' : ''
      }`}
      style={{
        width: '210mm',
        height: '297mm',
        maxHeight: '297mm',
        boxSizing: 'border-box',
      }}
    >
      {/* Oberer Inhaltsbereich */}
      <div className="flex-1 flex flex-col justify-start">
        {/* Kopfbereich: Absenderzeile + Vereinslogo / Wappen */}
        <div className="flex justify-between items-start border-b border-stone-200 pb-2.5 mb-3.5">
          <div className="flex items-center gap-2.5">
            <img
              src={safeLogoSrc}
              alt="Vereinswappen"
              className="h-12 w-12 object-contain"
              onError={(e) => {
                // Fallback falls Wappen-Pfad nicht gefunden wird
                (e.currentTarget as HTMLElement).style.display = 'none';
              }}
            />
            <div>
              <h1 className="text-base font-bold tracking-tight text-[#261420] leading-tight">
                {settings.clubName}
              </h1>
              <p className="text-[10px] font-medium text-[#7042A6]">
                {settings.department}
              </p>
            </div>
          </div>

          <div className="text-right text-[9.5px] text-stone-500 space-y-0.5 leading-tight">
            <p className="font-semibold text-stone-700">{settings.addressLine1}</p>
            <p>{settings.addressLine2}</p>
            {settings.email && <p>{settings.email}</p>}
            {settings.website && <p>{settings.website}</p>}
          </div>
        </div>

        {/* Adressfeld (DIN 5008 für Sichtfensterumschläge) & Informationsblock rechts */}
        <div className="flex justify-between items-start gap-6 mb-3.5">
          {/* Empfängerfeld (DIN 5008 linksbündig) */}
          <div className="w-[85mm] pt-1">
            {/* Kleine Rücksendeangabe für Fensterbrief */}
            <div className="text-[8px] text-stone-400 border-b border-stone-200 pb-0.5 mb-1.5 truncate">
              {settings.clubName} • {settings.addressLine1} • {settings.addressLine2}
            </div>

            {/* Anschrift */}
            <div className="text-[11px] space-y-0.5 font-medium text-stone-900 min-h-[25mm]">
              <p className="font-bold text-xs text-[#261420]">{data.payerName}</p>
              {data.street ? (
                <p>{data.street}</p>
              ) : (
                <p className="text-stone-400 italic text-[10px]">(Straße in Stammdaten ergänzen)</p>
              )}
              {data.zipCity ? (
                <p>{data.zipCity}</p>
              ) : (
                <p className="text-stone-400 italic text-[10px]">(PLZ & Ort in Stammdaten ergänzen)</p>
              )}
            </div>
          </div>

          {/* Rechnungs-Metadaten rechts */}
          <div className="w-[62mm] bg-stone-50/80 border border-stone-200/90 rounded-lg p-2.5 text-[10px] space-y-1 shadow-2xs">
            <div className="flex justify-between">
              <span className="text-stone-500">Rechnungsnummer:</span>
              <span className="font-mono font-bold text-stone-900">{data.invoiceNumber}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-500">Mitgliedsnummer:</span>
              <span className="font-mono font-semibold text-stone-800">#{data.payerId}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-500">Rechnungsdatum:</span>
              <span className="font-semibold text-stone-800">{data.invoiceDate}</span>
            </div>
            <div className="flex justify-between border-t border-stone-200 pt-1">
              <span className="text-stone-600 font-semibold">Zahlungsziel:</span>
              <span className="font-bold text-[#824EBB]">{data.dueDate}</span>
            </div>
          </div>
        </div>

        {/* Betreffzeile */}
        <div className="mb-2.5">
          <h2 className="text-sm font-bold text-[#261420] border-b-2 border-[#9565C8] pb-0.5 inline-block">
            Rechnung {data.invoiceNumber}: Mitgliedsbeitrag
          </h2>
        </div>

        {/* Anschreiben / Einführungstext */}
        <div className="text-stone-700 text-[10.5px] leading-relaxed mb-3 space-y-1 whitespace-pre-line">
          <p>Sehr geehrte(r) {data.payerName},</p>
          <p>
            {settings.introText.replace(
              '{year}',
              new Date().getFullYear().toString()
            )}
          </p>
        </div>

        {/* Postentabelle */}
        <div className="mb-3">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b-2 border-stone-300 text-stone-600 text-[9.5px] uppercase tracking-wider bg-stone-50/70">
                <th className="py-1 px-2 w-7">Pos.</th>
                <th className="py-1 px-2">Mitglied</th>
                <th className="py-1 px-2">Tarif / Beitragsbegründung</th>
                <th className="py-1 px-2 text-right w-20">Betrag</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200 text-[10.5px]">
              {data.items.map((item, idx) => (
                <tr key={`item-${item.status}-${item.memberId || idx}-${idx}`} className="hover:bg-stone-50/30">
                  <td className="py-1 px-2 font-mono text-stone-400">{idx + 1}</td>
                  <td className="py-1 px-2 font-semibold text-stone-800">
                    {item.status === 'fee' ? (
                      <span className="text-stone-400 font-normal italic">— (Zahler)</span>
                    ) : (
                      <>
                        {item.memberName}{' '}
                        <span className="text-[9.5px] text-stone-400 font-mono font-normal">
                          (#{item.memberId})
                        </span>
                      </>
                    )}
                  </td>
                  <td className="py-1 px-2 text-stone-700 font-medium">{item.description}</td>
                  <td className="py-1 px-2 text-right font-mono font-semibold text-stone-900">
                    {formatEuro(item.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[#261420] bg-stone-50/80 font-bold">
                <td colSpan={3} className="py-1.5 px-2 text-right text-[11px] uppercase text-stone-800">
                  Gesamtbetrag (Zahlbetrag):
                </td>
                <td className="py-1.5 px-2 text-right font-mono text-xs text-[#261420] font-bold">
                  {formatEuro(data.totalAmount)}
                </td>
              </tr>
            </tfoot>
          </table>
          <p className="text-[8.5px] text-stone-400 mt-0.5 italic">
            * Gemäß § 4 Nr. 22 Buchst. b UStG sind Mitgliedsbeiträge von Vereinen von der Umsatzsteuer befreit.
          </p>
        </div>

        {/* Zahlungsaufforderung & Bankverbindung mit GiroCode */}
        <div className="bg-[#FAF8FC] border border-[#E9E1F5] rounded-lg p-2.5 mb-3 flex flex-row gap-3 items-center justify-between">
          <div className="space-y-1.5 flex-1 text-[10px]">
            <p className="font-semibold text-stone-800 leading-tight">
              {settings.outroText.replace('{dueDate}', data.dueDate)}
            </p>

            <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 pt-0.5 font-mono text-[9px] text-stone-700">
              <div>
                <span className="text-stone-400 block font-sans">Empfänger:</span>
                <span className="font-semibold">{settings.clubName}</span>
              </div>
              <div>
                <span className="text-stone-400 block font-sans">Kreditinstitut:</span>
                <span className="font-semibold">{settings.bankName}</span>
              </div>
              <div>
                <span className="text-stone-400 block font-sans">IBAN:</span>
                <span className="font-bold text-stone-900">{settings.iban}</span>
              </div>
              <div>
                <span className="text-stone-400 block font-sans">BIC:</span>
                <span className="font-semibold">{settings.bic}</span>
              </div>
              <div className="col-span-2 pt-0.5">
                <span className="text-stone-400 block font-sans">Verwendungszweck (bitte zwingend angeben):</span>
                <span className="font-bold text-[#824EBB] bg-white px-1.5 py-0.5 rounded border border-[#DFD0F2] inline-block mt-0.5">
                  {data.remittanceInfo}
                </span>
              </div>
            </div>
          </div>

          {/* EPC QR-Code (GiroCode) */}
          {qrDataUrl && (
            <div className="flex flex-col items-center bg-white border border-[#DFD0F2] rounded-md p-1.5 shadow-2xs shrink-0 text-center w-32">
              <img
                src={qrDataUrl}
                alt="GiroCode für Banking-App"
                className="w-24 h-24 object-contain"
              />
              <span className="text-[8px] font-bold text-[#572986] mt-0.5 uppercase tracking-wider">
                GiroCode
              </span>
              <span className="text-[7px] text-stone-400 leading-tight">
                Mit Banking-App scannen
              </span>
            </div>
          )}
        </div>

        {/* Grußformel */}
        <div className="text-stone-700 text-[10.5px] mb-2 space-y-0.5">
          <p>Mit musikalischen Grüßen,</p>
          <p className="font-semibold text-stone-900">
            {settings.clubName} – {settings.department}
          </p>
        </div>
      </div>

      {/* Fußzeile (3 Spalten) - fest am unteren Rand */}
      <div className="border-t border-stone-300 pt-2 text-[8.5px] leading-tight text-stone-500 grid grid-cols-3 gap-3 shrink-0">
        <div>
          <p className="font-semibold text-stone-700">{settings.clubName}</p>
          <p>{settings.registrationCourt}</p>
          <p>{settings.registrationNumber}</p>
        </div>
        <div>
          <p className="font-semibold text-stone-700">Vorstandschaft</p>
          <p>{settings.presidentName}</p>
          <p>{settings.treasurerName}</p>
        </div>
        <div className="text-right">
          <p className="font-semibold text-stone-700">Bankverbindung</p>
          <p>{settings.bankName}</p>
          <p className="font-mono">{settings.iban}</p>
          <p className="text-[7.5px] text-stone-400 mt-0.5">{settings.taxNumber}</p>
        </div>
      </div>
    </div>
  );
}
