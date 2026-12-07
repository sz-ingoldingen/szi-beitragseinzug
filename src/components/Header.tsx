import React from 'react';
import { ShieldCheck, CreditCard, HeartHandshake, Trash2 } from 'lucide-react';

export type AppArea = 'sepa' | 'donations';

interface HeaderProps {
  activeArea?: AppArea;
  onSelectArea?: (area: AppArea) => void;
  onClearLocalData?: () => void;
}

export function Header({
  activeArea = 'sepa',
  onSelectArea,
  onClearLocalData,
}: HeaderProps): React.JSX.Element {
  return (
    <header className="bg-[#261420] text-white shadow-xl sticky top-0 z-30 border-b-4 border-[#AC8AD7] no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center space-x-3.5">
          <div className="shrink-0">
            <img
              src={`${import.meta.env.BASE_URL}szi_wappen.png`}
              alt="Schalmeienzug Ingoldingen e.V. Wappen"
              className="w-12 h-14 object-contain rounded-xl shadow-md border border-[#AC8AD7]/30"
            />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                Schalmeienzug Ingoldingen e.V.
              </h1>
              <span className="text-xs bg-[#AC8AD7] text-[#261420] font-bold px-2 py-0.5 rounded-full shadow-sm">
                1985
              </span>
              <span className="text-xs bg-[#EFC415] text-[#261420] font-bold px-2 py-0.5 rounded-full shadow-sm">
                {activeArea === 'donations' ? 'Spenden & Pauschalen' : 'SEPA'}
              </span>
            </div>
            <p className="text-xs text-[#E4D5F7]">
              {activeArea === 'donations'
                ? 'Ehrenamts- & Übungsleiterpauschalen, Verzichtserklärungen & Spendenbescheinigungen (BMF Anlage 3)'
                : 'Automatische Beitragsberechnung & Lastschriftenerstellung (Stichtag: 15.04. | Beitragsordnung 2025)'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {onSelectArea && (
            <nav className="flex bg-[#1A0C16] p-1 rounded-xl border border-[#572986] text-xs">
              <button
                type="button"
                onClick={() => onSelectArea('sepa')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition flex items-center gap-1.5 cursor-pointer ${
                  activeArea === 'sepa'
                    ? 'bg-[#9565C8] text-white shadow-xs'
                    : 'text-[#E4D5F7] hover:text-white'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Beitragseinzug</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectArea('donations')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition flex items-center gap-1.5 cursor-pointer ${
                  activeArea === 'donations'
                    ? 'bg-[#9565C8] text-white shadow-xs'
                    : 'text-[#E4D5F7] hover:text-white'
                }`}
              >
                <HeartHandshake className="w-3.5 h-3.5" />
                <span>Pauschalen & Spenden</span>
              </button>
            </nav>
          )}

          <div className="flex items-center gap-1.5 text-xs bg-[#361B2E] text-[#E4D5F7] border border-[#572986] px-3 py-1.5 rounded-lg shadow-sm">
            <ShieldCheck className="w-4 h-4 text-[#AC8AD7]" />
            <span>Lokale Verarbeitung im Browser</span>
          </div>

          {onClearLocalData && (
            <button
              type="button"
              onClick={() => {
                if (
                  window.confirm(
                    'Alle lokal im Browser gespeicherten Daten (Stammdaten, Exporteinstellungen, eigene Regelwerke sowie geöffnete Listen im RAM) restlos löschen?'
                  )
                ) {
                  onClearLocalData();
                }
              }}
              className="flex items-center gap-1.5 text-xs bg-[#1A0C16] hover:bg-rose-950 text-stone-200 hover:text-rose-200 border border-[#572986] hover:border-rose-500/60 px-3 py-1.5 rounded-lg shadow-sm transition cursor-pointer"
              title="Alle lokalen Browser-Daten und aktuelle Sitzungsdaten löschen"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Browser-Daten löschen</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
