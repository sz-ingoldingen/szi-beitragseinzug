import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Download,
  Link2,
  RotateCcw,
  Save,
  Upload,
  AlertTriangle,
  Landmark,
} from 'lucide-react';
import {
  ClubInvoiceSettings,
  DEFAULT_CLUB_INVOICE_SETTINGS,
  clubInvoiceSettingsSchema,
} from '../types/invoice';
import {
  getClubPlaceholderWarnings,
  getTaxExemptionValidityWarning,
  isRealSepaIban,
} from '../utils/donationParser';
import { parseClubSettingsJson, serializeClubSettingsJson } from '../utils/donationStorage';
import { isValidCreditorId, normalizeBankIdentifier } from '../utils/sepaCalculator';
import { downloadBlobFile } from '../utils/download';

interface ClubTaxSettingsPanelProps {
  settings: ClubInvoiceSettings;
  onSave: (updated: ClubInvoiceSettings) => void;
}

export function ClubTaxSettingsPanel({
  settings,
  onSave,
}: ClubTaxSettingsPanelProps): React.JSX.Element {
  const [draft, setDraft] = useState<ClubInvoiceSettings>(settings);
  const [notice, setNotice] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const validityWarning = getTaxExemptionValidityWarning(draft);
  const placeholderWarnings = getClubPlaceholderWarnings(draft);

  const showSuccess = (msg: string) => {
    setErrorMsg('');
    setNotice(msg);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => setNotice(''), 3500);
  };

  const handleSave = () => {
    const validated = clubInvoiceSettingsSchema.safeParse(draft);
    if (!validated.success) {
      setNotice('');
      setErrorMsg(
        validated.error.issues[0]?.message || 'Bitte ungültige Eingaben in den Stammdaten korrigieren.'
      );
      return;
    }
    onSave(validated.data);
    showSuccess('Vereins- & Finanzamtsdaten gespeichert.');
  };

  const handleReset = () => {
    if (window.confirm('Vereins- & Finanzamtsdaten auf Auslieferungsstandard zurücksetzen?')) {
      const defaults = { ...DEFAULT_CLUB_INVOICE_SETTINGS };
      setDraft(defaults);
      onSave(defaults);
      showSuccess('Auf Standard zurückgesetzt.');
    }
  };

  const handleExportJson = () => {
    if (
      !window.confirm(
        'DSGVO-Hinweis (Art. 32 DSGVO): Die exportierte Datei „SZI_Vereins_Finanzamtsdaten.json“ enthält unverschlüsselte Vereins-, Vorstands-, Steuer- und Kontodaten (IBAN). Bitte sicher lokal ablegen und nicht unverschlüsselt per E-Mail oder Messenger teilen. Export fortsetzen?'
      )
    ) {
      return;
    }
    const json = serializeClubSettingsJson(draft);
    downloadBlobFile(json, 'application/json;charset=utf-8;', 'SZI_Vereins_Finanzamtsdaten.json');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const text = String(ev.target?.result || '');
        const parsed = parseClubSettingsJson(text);
        setDraft(parsed);
        onSave(parsed);
        showSuccess('Stammdaten aus JSON importiert.');
      } catch {
        setErrorMsg('Die ausgewählte JSON-Datei enthält keine gültigen Vereinsdaten.');
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  return (
    <div className="bg-white rounded-2xl border border-[#DFD0F2] shadow-sm p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-3">
        <div>
          <h3 className="text-sm font-bold text-[#261420] flex items-center gap-2">
            <Landmark className="w-4 h-4 text-[#9565C8]" />
            Hinterlegte Vereins- & Finanzamtsdaten (für Spendenbescheinigungen & Überweisungen)
          </h3>
          <p className="text-xs text-stone-500 mt-0.5">
            Einmalig gepflegt und lokal gespeichert – optional als JSON-Datei für den Kassier/Vorstand exportierbar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {notice && (
            <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {notice}
            </span>
          )}
          {errorMsg && (
            <span className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg">
              {errorMsg}
            </span>
          )}

          <button
            type="button"
            onClick={handleExportJson}
            className="text-xs border border-stone-300 hover:bg-stone-50 text-stone-700 px-3 py-1.5 rounded-xl font-medium flex items-center gap-1.5 cursor-pointer"
            title="Stammdaten als JSON-Datei sichern"
          >
            <Download className="w-3.5 h-3.5" />
            <span>JSON Export</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="text-xs border border-stone-300 hover:bg-stone-50 text-stone-700 px-3 py-1.5 rounded-xl font-medium flex items-center gap-1.5 cursor-pointer"
            title="Stammdaten aus JSON-Datei laden"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>JSON Import</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJson}
            className="hidden"
          />

          <button
            type="button"
            onClick={handleReset}
            className="text-xs border border-stone-300 hover:bg-stone-50 text-stone-600 px-3 py-1.5 rounded-xl font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Standard</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            className="text-xs bg-[#9565C8] hover:bg-[#824EBB] text-white px-4 py-1.5 rounded-xl font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Speichern</span>
          </button>
        </div>
      </div>

      {validityWarning && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-xl p-3 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>{validityWarning}</span>
        </div>
      )}

      {placeholderWarnings.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-xl p-3 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            <strong>Muster-/Platzhalterdaten aktiv:</strong> {placeholderWarnings.join(', ')}. Bitte vor produktiven Spendenbescheinigungen oder Bankexporten durch echte Vereinsdaten ersetzen.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Spalte 1: Verein & Bank */}
        <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-2.5">
          <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-stone-500" />
            Aussteller & Bankkonto
          </h4>

          <div>
            <label className="block text-[11px] font-semibold text-stone-700 mb-1">
              Vereinsname (Aussteller)
            </label>
            <input
              type="text"
              value={draft.clubName}
              onChange={e => setDraft({ ...draft, clubName: e.target.value })}
              className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                Straße & Nr
              </label>
              <input
                type="text"
                value={draft.addressLine1}
                onChange={e => setDraft({ ...draft, addressLine1: e.target.value })}
                className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                PLZ & Ort
              </label>
              <input
                type="text"
                value={draft.addressLine2}
                onChange={e => setDraft({ ...draft, addressLine2: e.target.value })}
                className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[11px] font-semibold text-stone-700">
                Vereins-IBAN (Auftraggeber Überweisung)
              </label>
              {draft.iban && (
                <span
                  className={`text-[10px] font-semibold ${
                    isRealSepaIban(draft.iban) ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {isRealSepaIban(draft.iban) ? 'Gültig' : 'Prüfziffer ungültig'}
                </span>
              )}
            </div>
            <input
              type="text"
              value={draft.iban}
              onChange={e => setDraft({ ...draft, iban: e.target.value })}
              className="w-full text-xs p-2 border border-stone-300 rounded-lg font-mono bg-white"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[11px] font-semibold text-stone-700">
                SEPA-Gläubiger-ID (Beitragseinzug)
              </label>
              {draft.creditorId.trim() && (() => {
                const isPlaceholder =
                  normalizeBankIdentifier(draft.creditorId) ===
                  DEFAULT_CLUB_INVOICE_SETTINGS.creditorId;
                const isValid = isValidCreditorId(draft.creditorId);
                return (
                  <span
                    className={`text-[10px] font-semibold ${
                      isPlaceholder
                        ? 'text-amber-700'
                        : isValid
                          ? 'text-emerald-700'
                          : 'text-rose-600'
                    }`}
                  >
                    {isPlaceholder ? 'Muster-ID' : isValid ? 'Gültig' : 'Format ungültig'}
                  </span>
                );
              })()}
            </div>
            <input
              type="text"
              value={draft.creditorId}
              onChange={e => setDraft({ ...draft, creditorId: e.target.value })}
              placeholder="z. B. DE98ZZZ09999999999 (leer lassen, falls nicht genutzt)"
              className="w-full text-xs p-2 border border-stone-300 rounded-lg font-mono bg-white"
            />
            <p className="text-[10px] text-stone-500 mt-1">
              Wird für SEPA-Lastschriften im Beitragseinzug verwendet (für Pauschalen/Überweisungen optional).
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                Ausstellungsort (PDF)
              </label>
              <input
                type="text"
                value={draft.receiptPlace}
                onChange={e => setDraft({ ...draft, receiptPlace: e.target.value })}
                placeholder="Ingoldingen"
                className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                1. Vorstand / Kassier
              </label>
              <input
                type="text"
                value={draft.presidentName}
                onChange={e => setDraft({ ...draft, presidentName: e.target.value })}
                className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
              />
            </div>
          </div>
        </div>

        {/* Spalte 2: Finanzamt & Gemeinnützigkeit */}
        <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-2.5">
          <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
            <Landmark className="w-3.5 h-3.5 text-stone-500" />
            Finanzamt & Bescheid (BMF Anlage 3)
          </h4>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                Finanzamt
              </label>
              <input
                type="text"
                value={draft.taxOfficeName}
                onChange={e => setDraft({ ...draft, taxOfficeName: e.target.value })}
                placeholder="Finanzamt Biberach"
                className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                Steuernummer
              </label>
              <input
                type="text"
                value={draft.taxOfficeNumber}
                onChange={e => setDraft({ ...draft, taxOfficeNumber: e.target.value })}
                placeholder="54001/12345"
                className="w-full text-xs p-2 border border-stone-300 rounded-lg font-mono bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-stone-700 mb-1">
              Art des Bescheids
            </label>
            <select
              value={draft.taxExemptionType}
              onChange={e =>
                setDraft({
                  ...draft,
                  taxExemptionType:
                    e.target.value === 'feststellung_60a' ? 'feststellung_60a' : 'freistellung',
                })
              }
              className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
            >
              <option value="freistellung">
                Freistellungsbescheid / Anlage KSt-Bescheid (Regelfall)
              </option>
              <option value="feststellung_60a">
                Feststellungsbescheid nach § 60a AO (Neugründung)
              </option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                Bescheid vom (TT.MM.JJJJ)
              </label>
              <input
                type="text"
                value={draft.taxExemptionDate}
                onChange={e => setDraft({ ...draft, taxExemptionDate: e.target.value })}
                placeholder="15.05.2024"
                className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
              />
            </div>
            {draft.taxExemptionType === 'freistellung' && (
              <div>
                <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                  Veranlagungszeitraum
                </label>
                <input
                  type="text"
                  value={draft.taxAssessmentPeriod}
                  onChange={e => setDraft({ ...draft, taxAssessmentPeriod: e.target.value })}
                  placeholder="2021 bis 2023"
                  className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-stone-700 mb-1">
              Begünstigte(r) Zweck(e) laut Bescheid
            </label>
            <textarea
              rows={2}
              value={draft.charitablePurpose}
              onChange={e => setDraft({ ...draft, charitablePurpose: e.target.value })}
              placeholder="Förderung von Kunst und Kultur sowie des traditionellen Brauchtums"
              className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
            />
            {draft.taxExemptionType === 'freistellung' &&
              draft.charitablePurpose.replace(/^\s*f[öo]rderung\s+/i, '').trim().length > 60 && (
                <p className="text-[10px] text-amber-700 mt-1">
                  Hinweis: Sehr lange Zwecktexte werden im engen Feld von Abschnitt 5 der BMF-Vorlage ggf. abgekürzt.
                </p>
              )}
          </div>

          <label className="flex items-start gap-2 text-[11px] text-stone-700 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.nonDeductibleMembershipFees}
              onChange={e =>
                setDraft({ ...draft, nonDeductibleMembershipFees: e.target.checked })
              }
              className="mt-0.5 rounded border-stone-300 text-[#9565C8]"
            />
            <span>
              Bestätigung ankreuzen: <em>„Es handelt sich nicht um einen steuerlich ausgeschlossenen Mitgliedsbeitrag (§ 10b Abs. 1 EStG)“</em>
            </span>
          </label>
        </div>

        {/* Spalte 3: Digitaler Verzicht (Direkt-Link & Rückmeldung) */}
        <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-3">
          <h4 className="text-xs font-bold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-stone-500" />
            Digitaler Verzicht (Direkt-Link)
          </h4>

          <div>
            <label className="block text-[11px] font-semibold text-stone-700 mb-1">
              Empfänger-E-Mail für Rückmeldungen (Kassier/Vorstand)
            </label>
            <input
              type="email"
              value={draft.waiverRecipientEmail}
              onChange={e => setDraft({ ...draft, waiverRecipientEmail: e.target.value })}
              placeholder="kassier@schalmeien-ingoldingen.de"
              className="w-full text-xs p-2 border border-stone-300 rounded-lg bg-white"
            />
            <p className="text-[10px] text-stone-500 mt-1">
              Wird im DB-freien Direkt-Link als Antwort-Adresse für <code>mailto:</code> hinterlegt.
            </p>
          </div>

          <div className="bg-white border border-stone-200 rounded-lg p-3 text-[11px] text-stone-600 leading-relaxed space-y-1">
            <p className="font-semibold text-stone-700">100 % Browser-basiert per Direkt-Link</p>
            <p>
              Für jede Pauschale wird ein persönlicher Erklärungs-Link ohne Datenbank erzeugt. Empfänger wählen zwischen Auszahlung und Verzicht und senden die Rückmeldung bzw. das unterschriebene PDF direkt an diese E-Mail-Adresse zurück.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
