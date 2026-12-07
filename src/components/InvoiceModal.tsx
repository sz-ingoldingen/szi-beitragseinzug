import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Printer,
  Settings,
  FileText,
  CheckCircle,
  AlertTriangle,
  RotateCcw,
  Save,
  Building2,
  Calendar,
  CreditCard,
  UserCheck,
} from 'lucide-react';
import { PayerGroup, isValidIBAN, isValidCreditorId } from '../utils/sepaCalculator';
import {
  ClubInvoiceSettings,
  DEFAULT_CLUB_INVOICE_SETTINGS,
  InvoiceDocumentData,
  clubInvoiceSettingsSchema,
} from '../types/invoice';
import {
  loadClubInvoiceSettings,
  saveClubInvoiceSettings,
  createInvoiceDataFromPayer,
  generateQrDataUrl,
} from '../utils/invoiceStorage';
import { InvoiceDocument } from './InvoiceDocument';

interface InvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoicePayers: PayerGroup[];
  initialPayerId?: string | null;
  clubSettings?: ClubInvoiceSettings;
  onSaveClubSettings?: (settings: ClubInvoiceSettings) => void;
}

export function InvoiceModal({
  isOpen,
  onClose,
  invoicePayers,
  initialPayerId,
  clubSettings,
  onSaveClubSettings,
}: InvoiceModalProps): React.JSX.Element | null {
  const [activeTab, setActiveTab] = useState<'preview' | 'settings'>('preview');
  const [settings, setSettings] = useState<ClubInvoiceSettings>(() => clubSettings ?? loadClubInvoiceSettings());
  const [tempSettings, setTempSettings] = useState<ClubInvoiceSettings>(settings);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string>('');
  const [saveErrorMsg, setSaveErrorMsg] = useState<string>('');

  useEffect(() => {
    if (clubSettings) {
      setSettings(clubSettings);
      setTempSettings(clubSettings);
    }
  }, [clubSettings]);

  useEffect(() => {
    if (isOpen) {
      const latest = clubSettings ?? loadClubInvoiceSettings();
      setSettings(latest);
      setTempSettings(latest);
    }
  }, [isOpen, clubSettings]);

  // Ausgewählter Rechnungszahler
  const [selectedPayerId, setSelectedPayerId] = useState<string>(() => {
    if (initialPayerId && invoicePayers.some(p => p.payerId === initialPayerId)) {
      return initialPayerId;
    }
    return invoicePayers[0]?.payerId || '';
  });

  // Rechnungsdatum
  const [invoiceDate] = useState<Date>(new Date());
  const currentYear = invoiceDate.getFullYear();

  // QR-Codes Cache für alle Rechnungszahler
  const [qrCodeMap, setQrCodeMap] = useState<Record<string, string>>({});
  const [printMode, setPrintMode] = useState<'single' | 'batch' | null>(null);

  // Wenn sich initialPayerId von außen ändert
  useEffect(() => {
    if (initialPayerId && invoicePayers.some(p => p.payerId === initialPayerId)) {
      setSelectedPayerId(initialPayerId);
    } else if (invoicePayers.length > 0 && !invoicePayers.some(p => p.payerId === selectedPayerId)) {
      setSelectedPayerId(invoicePayers[0].payerId);
    }
  }, [initialPayerId, invoicePayers]);

  // Generiere Rechnungsdaten für alle Rechnungszahler
  const invoicesData: InvoiceDocumentData[] = useMemo(() => {
    return invoicePayers.map(p =>
      createInvoiceDataFromPayer(p, settings, invoiceDate, currentYear)
    );
  }, [invoicePayers, settings, invoiceDate, currentYear]);

  // Generiere QR-Codes asynchron
  useEffect(() => {
    let isMounted = true;
    const generateAllQrs = async () => {
      const newMap: Record<string, string> = {};
      for (const inv of invoicesData) {
        if (inv.epcQrData) {
          const url = await generateQrDataUrl(inv.epcQrData);
          newMap[inv.payerId] = url;
        }
      }
      if (isMounted) {
        setQrCodeMap(newMap);
      }
    };
    generateAllQrs();
    return () => {
      isMounted = false;
    };
  }, [invoicesData]);

  // Aktuell ausgewählte Rechnung
  const selectedInvoice = useMemo(() => {
    return invoicesData.find(inv => inv.payerId === selectedPayerId) || invoicesData[0];
  }, [invoicesData, selectedPayerId]);

  // Drucken triggern
  const handlePrint = (mode: 'single' | 'batch') => {
    setPrintMode(mode);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  // Nach dem Drucken den printMode zurücksetzen
  useEffect(() => {
    const handleAfterPrint = () => {
      setPrintMode(null);
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
    };
  }, []);

  // Einstellungen speichern
  const handleSaveSettings = () => {
    const validated = clubInvoiceSettingsSchema.safeParse(tempSettings);
    if (!validated.success) {
      setSaveSuccessMsg('');
      setSaveErrorMsg(
        validated.error.issues[0]?.message || 'Bitte ungültige Stammdaten korrigieren.'
      );
      return;
    }
    setSaveErrorMsg('');
    saveClubInvoiceSettings(validated.data);
    setSettings(validated.data);
    onSaveClubSettings?.(validated.data);
    setSaveSuccessMsg('Einstellungen erfolgreich gespeichert.');
    setTimeout(() => setSaveSuccessMsg(''), 3000);
  };

  // Einstellungen zurücksetzen
  const handleResetSettings = () => {
    if (window.confirm('Möchten Sie die Rechnungseinstellungen wirklich auf den Auslieferungsstandard zurücksetzen?')) {
      const defaults = { ...DEFAULT_CLUB_INVOICE_SETTINGS };
      setTempSettings(defaults);
      saveClubInvoiceSettings(defaults);
      setSettings(defaults);
      onSaveClubSettings?.(defaults);
      setSaveSuccessMsg('Auf Standard zurückgesetzt.');
      setTimeout(() => setSaveSuccessMsg(''), 3000);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      {/* DRUCK-CONTAINER (wird über CSS @media print angezeigt, außerhalb unsichtbar) */}
      <div className="printable-area hidden print:block">
        {printMode === 'single' && selectedInvoice && (
          <div className="bg-white">
            <InvoiceDocument
              key={`print-single-${selectedInvoice.payerId}`}
              data={selectedInvoice}
              settings={settings}
              qrDataUrl={qrCodeMap[selectedInvoice.payerId]}
              isPrintPreview={false}
            />
          </div>
        )}

        {printMode === 'batch' && (
          <div className="bg-white">
            {invoicesData.map((inv, idx) => (
              <div
                key={inv.payerId}
                className={idx < invoicesData.length - 1 ? 'page-break' : ''}
              >
                <InvoiceDocument
                  key={`print-batch-${inv.payerId}`}
                  data={inv}
                  settings={settings}
                  qrDataUrl={qrCodeMap[inv.payerId]}
                  isPrintPreview={false}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* MODAL-DIALOG (im Browser sichtbar, im Print ausgeblendet via .no-print) */}
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 backdrop-blur-xs no-print">
        <div className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-6xl h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
          {/* Header */}
          <div className="px-6 py-4 border-b border-stone-200 bg-[#261420] text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-[#9565C8]/30 rounded-xl border border-[#9565C8]/40">
                <FileText className="w-5 h-5 text-[#EFC415]" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold">Rechnungs-Manager</h2>
                  <span className="text-xs bg-[#EFC415] text-[#261420] font-bold px-2 py-0.5 rounded-full">
                    {invoicePayers.length}{' '}
                    {invoicePayers.length === 1 ? 'Rechnungszahler' : 'Rechnungszahler'}
                  </span>
                </div>
                <p className="text-xs text-[#E4D5F7]">
                  Beitragsrechnungen nach DIN 5008 für Selbstzahler erstellen, prüfen & drucken
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {/* Tab Navigation */}
              <div className="flex bg-stone-900/60 p-1 rounded-xl border border-white/10 text-xs">
                <button
                  type="button"
                  onClick={() => setActiveTab('preview')}
                  className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer flex items-center gap-1.5 ${
                    activeTab === 'preview'
                      ? 'bg-[#9565C8] text-white shadow-xs'
                      : 'text-stone-300 hover:text-white'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Rechnungen & Vorschau</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTempSettings(settings);
                    setActiveTab('settings');
                  }}
                  className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer flex items-center gap-1.5 ${
                    activeTab === 'settings'
                      ? 'bg-[#9565C8] text-white shadow-xs'
                      : 'text-stone-300 hover:text-white'
                  }`}
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Briefkopf & Bankdaten</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="text-stone-300 hover:text-white hover:bg-white/10 p-2 rounded-xl transition cursor-pointer"
                title="Schließen"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Modal Body */}
          <div className="flex-1 overflow-hidden bg-stone-100 flex">
            {activeTab === 'preview' ? (
              <>
                {/* Linke Leiste: Zahler-Auswahl */}
                <div className="w-80 bg-white border-r border-stone-200 flex flex-col shrink-0">
                  <div className="p-3 border-b border-stone-200 bg-stone-50 flex items-center justify-between">
                    <span className="text-xs font-bold text-stone-700 uppercase tracking-wider">
                      Rechnungszahler ({invoicePayers.length})
                    </span>
                    <span className="text-xs font-mono font-semibold text-stone-600">
                      Summe:{' '}
                      {invoicePayers
                        .reduce((sum, p) => sum + p.totalAmount, 0)
                        .toFixed(2)
                        .replace('.', ',')}{' '}
                      €
                    </span>
                  </div>

                  {/* Liste der Rechnungszahler */}
                  <div className="flex-1 overflow-y-auto divide-y divide-stone-100">
                    {invoicePayers.length === 0 ? (
                      <div className="p-6 text-center text-xs text-stone-500">
                        Keine Rechnungszahler in der geladenen Datei gefunden.
                      </div>
                    ) : (
                      invoicePayers.map(payer => {
                        const isSelected = payer.payerId === selectedPayerId;
                        const hasAddress = Boolean(payer.street && payer.zipCity);
                        return (
                          <button
                            key={payer.payerId}
                            type="button"
                            onClick={() => setSelectedPayerId(payer.payerId)}
                            className={`w-full text-left p-3 transition flex items-start gap-2.5 cursor-pointer ${
                              isSelected
                                ? 'bg-[#9565C8]/10 border-l-4 border-[#9565C8]'
                                : 'hover:bg-stone-50'
                            }`}
                          >
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-semibold text-xs text-stone-900 truncate">
                                  {payer.payerName}
                                </span>
                                <span className="font-mono text-xs font-bold text-[#261420] shrink-0">
                                  {payer.totalAmount.toFixed(2).replace('.', ',')} €
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 mt-1 text-[11px] text-stone-500 font-mono">
                                <span>#{payer.payerId}</span>
                                <span>•</span>
                                <span className="font-sans">
                                  {payer.isFamily
                                    ? `Familie (${payer.memberCount})`
                                    : 'Einzelzahler'}
                                </span>
                              </div>
                              <div className="mt-1 flex items-center gap-1 text-[10px]">
                                {hasAddress ? (
                                  <span className="text-emerald-700 flex items-center gap-0.5">
                                    <CheckCircle className="w-3 h-3" />
                                    Adresse vorhanden
                                  </span>
                                ) : (
                                  <span className="text-amber-700 flex items-center gap-0.5">
                                    <AlertTriangle className="w-3 h-3" />
                                    Adresse unvollständig
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* Sammeldruck-Aktion unten */}
                  <div className="p-3 border-t border-stone-200 bg-stone-50 space-y-2">
                    <button
                      type="button"
                      disabled={invoicePayers.length === 0}
                      onClick={() => handlePrint('batch')}
                      className="w-full bg-[#261420] hover:bg-[#361B2E] text-white font-bold py-2.5 px-3 rounded-xl text-xs transition flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-40"
                    >
                      <Printer className="w-4 h-4 text-[#EFC415]" />
                      <span>Alle {invoicePayers.length} Rechnungen drucken</span>
                    </button>
                    <p className="text-[10px] text-stone-500 text-center">
                      Öffnet den Druckdialog mit Seitenumbruch für jede Rechnung
                    </p>
                  </div>
                </div>

                {/* Rechte Seite: Vorschau & Druck-Aktion */}
                <div className="flex-1 flex flex-col overflow-hidden bg-stone-200/70">
                  {/* Aktionsleiste über der Vorschau */}
                  <div className="px-6 py-2.5 bg-white border-b border-stone-200 flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-stone-500">
                        Ausgewählt:
                      </span>
                      <strong className="text-xs text-stone-900">
                        {selectedInvoice?.payerName || 'Keine Auswahl'}
                      </strong>
                      <span className="text-xs bg-stone-100 text-stone-600 px-2 py-0.5 rounded font-mono">
                        {selectedInvoice?.invoiceNumber}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!selectedInvoice}
                        onClick={() => handlePrint('single')}
                        className="bg-[#9565C8] hover:bg-[#824EBB] text-white font-bold px-4 py-1.5 rounded-xl text-xs transition flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-40"
                      >
                        <Printer className="w-3.5 h-3.5 text-white" />
                        <span>Diese Rechnung drucken / PDF</span>
                      </button>
                    </div>
                  </div>

                  {/* Vorschau-Fläche mit Papier-Optik */}
                  <div className="flex-1 overflow-y-auto p-6 flex justify-center">
                    {selectedInvoice ? (
                      <InvoiceDocument
                        key={`preview-${selectedInvoice.payerId}`}
                        data={selectedInvoice}
                        settings={settings}
                        qrDataUrl={qrCodeMap[selectedInvoice.payerId]}
                        isPrintPreview={true}
                      />
                    ) : (
                      <div className="flex items-center justify-center h-full text-stone-400 text-sm">
                        Bitte wählen Sie links einen Rechnungszahler aus.
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : (
              /* TAB 2: VEREINS- & RECHNUNGS-EINSTELLUNGEN */
              <div className="flex-1 overflow-y-auto p-6 bg-white">
                <div className="max-w-4xl mx-auto space-y-6">
                  <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                    <div>
                      <h3 className="text-base font-bold text-[#261420] flex items-center gap-2">
                        <Building2 className="w-5 h-5 text-[#9565C8]" />
                        Vereins-Briefkopf & Rechnungs-Konfiguration
                      </h3>
                      <p className="text-xs text-stone-500">
                        Diese Angaben erscheinen auf allen gedruckten Rechnungen und im EPC-GiroCode.
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {saveSuccessMsg && (
                        <span className="text-xs text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                          {saveSuccessMsg}
                        </span>
                      )}
                      {saveErrorMsg && (
                        <span className="text-xs text-rose-700 font-semibold bg-rose-50 px-2.5 py-1 rounded-lg border border-rose-200">
                          {saveErrorMsg}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={handleResetSettings}
                        className="text-stone-600 hover:text-stone-900 border border-stone-300 hover:bg-stone-50 px-3 py-1.5 rounded-xl text-xs font-medium transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Zurücksetzen</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveSettings}
                        className="bg-[#9565C8] hover:bg-[#824EBB] text-white px-4 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Einstellungen speichern</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Block 1: Vereinsdaten */}
                    <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-3">
                      <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
                        <Building2 className="w-4 h-4 text-stone-500" />
                        Vereinsdaten & Anschrift
                      </h4>

                      <div>
                        <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                          Vereinsname:
                        </label>
                        <input
                          type="text"
                          value={tempSettings.clubName}
                          onChange={e =>
                            setTempSettings({ ...tempSettings, clubName: e.target.value })
                          }
                          className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                          Zusatz / Abteilung:
                        </label>
                        <input
                          type="text"
                          value={tempSettings.department}
                          onChange={e =>
                            setTempSettings({ ...tempSettings, department: e.target.value })
                          }
                          className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                            Straße & Nr:
                          </label>
                          <input
                            type="text"
                            value={tempSettings.addressLine1}
                            onChange={e =>
                              setTempSettings({ ...tempSettings, addressLine1: e.target.value })
                            }
                            className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                            PLZ & Ort:
                          </label>
                          <input
                            type="text"
                            value={tempSettings.addressLine2}
                            onChange={e =>
                              setTempSettings({ ...tempSettings, addressLine2: e.target.value })
                            }
                            className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                            E-Mail:
                          </label>
                          <input
                            type="email"
                            value={tempSettings.email}
                            onChange={e =>
                              setTempSettings({ ...tempSettings, email: e.target.value })
                            }
                            className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                            Website:
                          </label>
                          <input
                            type="text"
                            value={tempSettings.website}
                            onChange={e =>
                              setTempSettings({ ...tempSettings, website: e.target.value })
                            }
                            className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Block 2: Bankverbindung & GiroCode */}
                    <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-3">
                      <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
                        <CreditCard className="w-4 h-4 text-stone-500" />
                        Bankverbindung für Überweisungen
                      </h4>

                      <div>
                        <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                          Kreditinstitut / Bank:
                        </label>
                        <input
                          type="text"
                          value={tempSettings.bankName}
                          onChange={e =>
                            setTempSettings({ ...tempSettings, bankName: e.target.value })
                          }
                          className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-[11px] font-semibold text-stone-700">
                            IBAN des Vereins:
                          </label>
                          {tempSettings.iban && (
                            isValidIBAN(tempSettings.iban) ? (
                              <span className="text-[10px] text-emerald-700 font-semibold flex items-center gap-1">
                                <CheckCircle className="w-3 h-3 text-emerald-600" />
                                Gültig (MOD-97)
                              </span>
                            ) : (
                              <span className="text-[10px] text-rose-600 font-semibold flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3 text-rose-500" />
                                Ungültige Prüfziffer (Apps verweigern Scan!)
                              </span>
                            )
                          )}
                        </div>
                        <input
                          type="text"
                          value={tempSettings.iban}
                          onChange={e =>
                            setTempSettings({ ...tempSettings, iban: e.target.value })
                          }
                          className={`w-full text-xs p-2 border rounded-lg font-mono bg-white ${
                            tempSettings.iban && !isValidIBAN(tempSettings.iban)
                              ? 'border-rose-400 focus:ring-rose-400'
                              : 'border-stone-300'
                          }`}
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                            BIC:
                          </label>
                          <input
                            type="text"
                            value={tempSettings.bic}
                            onChange={e =>
                              setTempSettings({ ...tempSettings, bic: e.target.value })
                            }
                            className="w-full text-xs p-2 border border-stone-300 rounded-lg font-mono bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                            Zahlungsziel (Tage):
                          </label>
                          <input
                            type="number"
                            min="1"
                            max="90"
                            value={tempSettings.defaultPaymentTermDays}
                            onChange={e =>
                              setTempSettings({
                                ...tempSettings,
                                defaultPaymentTermDays: parseInt(e.target.value, 10) || 14,
                              })
                            }
                            className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                            Rechnungsgebühr (€):
                          </label>
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            value={tempSettings.invoiceFee ?? 5.0}
                            onChange={e =>
                              setTempSettings({
                                ...tempSettings,
                                invoiceFee: parseFloat(e.target.value) || 0,
                              })
                            }
                            className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-[11px] font-semibold text-stone-700">
                            SEPA-Gläubiger-ID:
                          </label>
                          {tempSettings.creditorId && (
                            isValidCreditorId(tempSettings.creditorId) ? (
                              <span className="text-[10px] text-emerald-700 font-semibold flex items-center gap-1">
                                <CheckCircle className="w-3 h-3 text-emerald-600" />
                                Gültig (MOD-97)
                              </span>
                            ) : (
                              <span className="text-[10px] text-rose-600 font-semibold flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3 text-rose-500" />
                                Format/Prüfziffer ungültig
                              </span>
                            )
                          )}
                        </div>
                        <input
                          type="text"
                          value={tempSettings.creditorId}
                          onChange={e =>
                            setTempSettings({ ...tempSettings, creditorId: e.target.value })
                          }
                          placeholder="DE..."
                          className={`w-full text-xs p-2 border rounded-lg font-mono bg-white ${
                            tempSettings.creditorId && !isValidCreditorId(tempSettings.creditorId)
                              ? 'border-rose-400 focus:ring-rose-400'
                              : 'border-stone-300'
                          }`}
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                          Steuernummer / Gemeinnützigkeit:
                        </label>
                        <input
                          type="text"
                          value={tempSettings.taxNumber}
                          onChange={e =>
                            setTempSettings({ ...tempSettings, taxNumber: e.target.value })
                          }
                          className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>

                    {/* Block 3: Vertretung & Register */}
                    <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-3">
                      <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
                        <UserCheck className="w-4 h-4 text-stone-500" />
                        Vorstand & Vereinsregister
                      </h4>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                            1. Vorstand:
                          </label>
                          <input
                            type="text"
                            value={tempSettings.presidentName}
                            onChange={e =>
                              setTempSettings({ ...tempSettings, presidentName: e.target.value })
                            }
                            className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                            Kassier:
                          </label>
                          <input
                            type="text"
                            value={tempSettings.treasurerName}
                            onChange={e =>
                              setTempSettings({ ...tempSettings, treasurerName: e.target.value })
                            }
                            className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                            Registergericht:
                          </label>
                          <input
                            type="text"
                            value={tempSettings.registrationCourt}
                            onChange={e =>
                              setTempSettings({ ...tempSettings, registrationCourt: e.target.value })
                            }
                            className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                            Registernummer:
                          </label>
                          <input
                            type="text"
                            value={tempSettings.registrationNumber}
                            onChange={e =>
                              setTempSettings({
                                ...tempSettings,
                                registrationNumber: e.target.value,
                              })
                            }
                            className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Block 4: Texte */}
                    <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-3">
                      <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
                        <Calendar className="w-4 h-4 text-stone-500" />
                        Rechnungstexte
                      </h4>

                      <div>
                        <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                          Einleitungstext ({'{year}'} wird automatisch ersetzt):
                        </label>
                        <textarea
                          rows={3}
                          value={tempSettings.introText}
                          onChange={e =>
                            setTempSettings({ ...tempSettings, introText: e.target.value })
                          }
                          className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                          Zahlungshinweis ({'{dueDate}'} wird durch Zahlungsziel ersetzt):
                        </label>
                        <textarea
                          rows={2}
                          value={tempSettings.outroText}
                          onChange={e =>
                            setTempSettings({ ...tempSettings, outroText: e.target.value })
                          }
                          className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
