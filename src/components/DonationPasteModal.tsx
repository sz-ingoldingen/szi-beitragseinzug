import React, { useMemo, useState } from 'react';
import { X, ClipboardPaste, AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';
import {
  DONATION_TYPE_SHORT_LABELS,
  DonationEntry,
} from '../types/donations';
import {
  formatActivityAndPeriod,
  formatClaimBasis,
  parsePastedDonationRows,
} from '../utils/donationParser';
import { SAMPLE_PASTE_TSV } from '../utils/donationSampleData';

interface DonationPasteModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialText?: string;
  onImportEntries: (entries: DonationEntry[], mode: 'append' | 'replace') => void;
}

export function DonationPasteModal({
  isOpen,
  onClose,
  initialText = '',
  onImportEntries,
}: DonationPasteModalProps): React.JSX.Element | null {
  const [rawText, setRawText] = useState<string>(initialText);
  const [defaultDate, setDefaultDate] = useState<string>('');
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append');

  React.useEffect(() => {
    if (isOpen) {
      setRawText(initialText);
      setDefaultDate('');
      setImportMode('append');
    }
  }, [isOpen, initialText]);

  const parsed = useMemo(() => {
    if (!rawText.trim()) return { entries: [], warnings: [] };
    return parsePastedDonationRows(rawText, defaultDate);
  }, [rawText, defaultDate]);

  if (!isOpen) return null;

  const handleConfirm = () => {
    if (parsed.entries.length === 0) return;
    onImportEntries(parsed.entries, importMode);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 bg-[#261420] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-[#9565C8]/30 rounded-xl border border-[#9565C8]/40">
              <ClipboardPaste className="w-5 h-5 text-[#EFC415]" />
            </div>
            <div>
              <h2 className="text-base font-bold">Aus Tabelle einfügen (Excel / Google Sheets / CSV)</h2>
              <p className="text-xs text-[#E4D5F7]">
                Einfach Zeilen mit <strong>Name, Betrag, Art</strong> (optional Tätigkeit, Datum, Adresse, E-Mail, IBAN) kopieren und hier einfügen.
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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <label className="font-semibold text-stone-700">
                Standard-Datum (falls Spalte leer, optional):
              </label>
              <input
                type="text"
                value={defaultDate}
                onChange={e => setDefaultDate(e.target.value)}
                placeholder="TT.MM.JJJJ (optional)"
                className="w-36 text-xs p-1.5 border border-stone-300 rounded-lg"
              />
            </div>

            <button
              type="button"
              onClick={() => setRawText(SAMPLE_PASTE_TSV)}
              className="text-xs bg-[#FEFCE8] hover:bg-[#FDE68A] text-[#7A6000] border border-[#FDE68A] font-semibold px-3 py-1.5 rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#EFC415]" />
              <span>Beispiel-Tabellendaten zum Testen einfügen</span>
            </button>
          </div>

          <div>
            <textarea
              rows={7}
              value={rawText}
              onChange={e => setRawText(e.target.value)}
              placeholder={`Beispiel (Strg+V direkt aus Excel):\nMax Mustermann\t300,00\tÜbungsleiter\tJugendprobe\nErika Muster\t200,00\tEhrenamt\tKassenführung\nBäckerei Müller\t500,00\tGeldspende\tSpende Jugend`}
              className="w-full text-xs font-mono p-3 border border-stone-300 rounded-xl bg-stone-50 focus:bg-white focus:border-[#9565C8] outline-none"
            />
          </div>

          {parsed.warnings.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-700" />
                <span>Hinweise beim Einlesen:</span>
              </div>
              <ul className="list-disc pl-5 space-y-0.5">
                {parsed.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {parsed.entries.length > 0 && (
            <div className="border border-stone-200 rounded-xl overflow-hidden">
              <div className="px-3 py-2 bg-stone-50 border-b border-stone-200 flex items-center justify-between text-xs">
                <span className="font-bold text-stone-700 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Vorschau ({parsed.entries.length} erkannte Zeilen)
                </span>
                <span className="font-mono font-bold text-[#261420]">
                  Summe:{' '}
                  {parsed.entries
                    .reduce((s, e) => s + e.amount, 0)
                    .toFixed(2)
                    .replace('.', ',')}{' '}
                  €
                </span>
              </div>
              <div className="max-h-52 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 text-stone-500 border-b border-stone-200">
                    <tr>
                      <th className="py-1.5 px-3">Name</th>
                      <th className="py-1.5 px-3">Art</th>
                      <th className="py-1.5 px-3 text-right">Betrag</th>
                      <th className="py-1.5 px-3">Tätigkeit / Zeitraum</th>
                      <th className="py-1.5 px-3">Grundlage / Datum</th>
                      <th className="py-1.5 px-3">Anschrift / E-Mail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {parsed.entries.map(e => (
                      <tr key={e.id}>
                        <td className="py-1.5 px-3 font-semibold text-stone-900">{e.name}</td>
                        <td className="py-1.5 px-3 text-stone-700">
                          {DONATION_TYPE_SHORT_LABELS[e.type]}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono font-bold">
                          {e.amount.toFixed(2).replace('.', ',')} €
                        </td>
                        <td className="py-1.5 px-3 text-stone-600">
                          {e.type === 'geldspende'
                            ? e.activity || '—'
                            : formatActivityAndPeriod(e.activity, e.billingYear, e.date)}
                        </td>
                        <td className="py-1.5 px-3 text-stone-600">
                          <div>
                            {e.type === 'geldspende'
                              ? e.date || '—'
                              : formatClaimBasis(e.claimBasis, e.date)}
                          </div>
                          {e.dueDate && (
                            <div className="text-[10px] font-mono text-stone-500">
                              Fällig: {e.dueDate}
                            </div>
                          )}
                        </td>
                        <td className="py-1.5 px-3 text-stone-500 truncate max-w-[180px]">
                          {[e.street, e.zipCity, e.email].filter(Boolean).join(', ') || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 bg-stone-50 border-t border-stone-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-4 text-xs">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="pasteMode"
                checked={importMode === 'append'}
                onChange={() => setImportMode('append')}
              />
              <span>An bestehende Liste anfügen</span>
            </label>
            <label
              className={`flex items-center gap-1.5 cursor-pointer ${
                importMode === 'replace' ? 'text-amber-800 font-semibold' : ''
              }`}
            >
              <input
                type="radio"
                name="pasteMode"
                checked={importMode === 'replace'}
                onChange={() => setImportMode('replace')}
              />
              <span>Aktuelle Liste ersetzen</span>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-white cursor-pointer"
            >
              Abbrechen
            </button>
            <button
              type="button"
              disabled={parsed.entries.length === 0}
              onClick={handleConfirm}
              className="px-5 py-2 rounded-xl bg-[#9565C8] hover:bg-[#824EBB] disabled:opacity-40 text-white text-xs font-bold shadow-sm cursor-pointer"
            >
              {parsed.entries.length} Zeilen übernehmen
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
