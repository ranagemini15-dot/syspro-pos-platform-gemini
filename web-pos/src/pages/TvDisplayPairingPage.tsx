import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Monitor, RotateCcw, Tv } from 'lucide-react';

const TV_TERMINAL_STORAGE_KEY = 'syspro_tv_cfd_terminal_id';
const PRESET_TERMINALS = ['POS-01', 'POS-02', 'WEB-POS-01', 'WEB-POS-02'];

export function TvDisplayPairingPage() {
  const navigate = useNavigate();
  const [terminalId, setTerminalId] = useState<string>(() => {
    try {
      return (
        window.localStorage.getItem(TV_TERMINAL_STORAGE_KEY) ||
        window.localStorage.getItem('syspro_terminal_id') ||
        'POS-01'
      ).trim() || 'POS-01';
    } catch {
      return 'POS-01';
    }
  });
  const [cleanTvMode, setCleanTvMode] = useState<boolean>(true);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(TV_TERMINAL_STORAGE_KEY);
      if (saved && saved.trim()) {
        const cleanTerm = saved.trim();
        const params = new URLSearchParams(window.location.search);
        if (params.get('pair') !== '1') {
          const qs = params.get('tv') === '0' ? '' : '?tv=1';
          navigate(`/display/${encodeURIComponent(cleanTerm)}${qs}`, { replace: true });
        }
      }
    } catch {
      // Abaikan error storage pada browser TV
    }
  }, [navigate]);

  const launchDisplay = (rawCode: string, useCleanTv = cleanTvMode) => {
    const clean = (rawCode || '').trim().toUpperCase();
    if (!clean) return;
    try {
      window.localStorage.setItem(TV_TERMINAL_STORAGE_KEY, clean);
    } catch {
      // Abaikan error storage
    }
    const qs = useCleanTv ? '?tv=1' : '';
    navigate(`/display/${encodeURIComponent(clean)}${qs}`);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    launchDisplay(terminalId, cleanTvMode);
  };

  const handleClearSaved = () => {
    try {
      window.localStorage.removeItem(TV_TERMINAL_STORAGE_KEY);
    } catch {
      // Abaikan error storage
    }
    setTerminalId('POS-01');
  };

  return (
    <div className="min-h-screen w-full bg-slate-950 text-white flex items-center justify-center p-6">
      <div className="w-full max-w-xl rounded-3xl border border-white/15 bg-slate-900/95 p-8 shadow-2xl space-y-6">
        <div className="flex items-center gap-4">
          <div className="h-14 w-14 rounded-2xl bg-indigo-600/25 border border-indigo-400/40 flex items-center justify-center shrink-0">
            <Tv className="h-7 w-7 text-indigo-300" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">Pairing Layar Smart TV (CFD)</h1>
            <p className="text-xs text-slate-300 mt-1">
              Masukkan kode terminal kasir memakai remote TV. Kode tersimpan otomatis untuk pembukaan berikutnya.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="tv-terminal-input" className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">
              Kode Terminal Kasir
            </label>
            <input
              id="tv-terminal-input"
              type="text"
              autoFocus
              value={terminalId}
              onChange={(e) => setTerminalId(e.target.value.toUpperCase())}
              placeholder="Contoh: POS-01"
              className="w-full rounded-2xl border border-white/20 bg-slate-950 px-4 py-3.5 text-xl font-mono font-extrabold tracking-wider text-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/40 outline-none"
            />
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-semibold text-slate-400">Pilihan Cepat Terminal:</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PRESET_TERMINALS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => launchDisplay(preset, cleanTvMode)}
                  className="rounded-xl border border-white/15 bg-white/5 hover:bg-indigo-600 hover:border-indigo-400 px-3 py-2.5 text-xs font-mono font-bold text-slate-100 hover:text-white transition"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={cleanTvMode}
              onChange={(e) => setCleanTvMode(e.target.checked)}
              className="h-4 w-4 rounded accent-indigo-500"
            />
            <span>Mode Bersih Smart TV (sembunyikan tombol melayang &amp; tombol tutup di sudut layar)</span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={handleClearSaved}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-3.5 py-2.5 text-xs font-semibold text-slate-300 transition"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Kode Tersimpan
            </button>

            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 hover:bg-indigo-500 px-6 py-3 text-sm font-extrabold text-white shadow-lg shadow-indigo-600/30 transition"
            >
              <Monitor className="h-4 w-4" />
              <span>Hubungkan Layar TV</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
