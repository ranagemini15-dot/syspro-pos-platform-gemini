import { Monitor } from 'lucide-react';
import { useCustomerDisplayToggle, type CFDToggleFeedback } from '../../hooks/useCustomerDisplayToggle';

interface CFDToggleButtonProps {
  terminalId?: string;
  variant?: 'header' | 'pill';
  className?: string;
  onFeedback?: (fb: CFDToggleFeedback) => void;
}

export function CFDToggleButton({
  terminalId,
  variant = 'header',
  className = '',
  onFeedback,
}: CFDToggleButtonProps) {
  const { terminalId: activeTerminal, isOpen, busy, toggleDisplay } = useCustomerDisplayToggle(terminalId);

  const handleClick = async () => {
    const fb = await toggleDisplay();
    onFeedback?.(fb);
  };

  if (variant === 'pill') {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleClick()}
        aria-pressed={isOpen}
        title={
          isOpen
            ? `Customer Display (${activeTerminal}) AKTIF — klik untuk mematikan`
            : `Customer Display (${activeTerminal}) NONAKTIF — klik untuk menyalakan di layar kedua (F11)`
        }
        className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition disabled:opacity-60 ${
          isOpen
            ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-500 shadow-sm shadow-emerald-500/30'
            : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
        } ${className}`}
      >
        <span className="relative inline-flex items-center">
          <Monitor className="h-3.5 w-3.5" />
          <span
            className={`absolute -top-0.5 -right-1 h-2 w-2 rounded-full ring-2 ${
              isOpen ? 'bg-emerald-300 ring-emerald-600' : 'bg-slate-500 ring-slate-800'
            }`}
          />
        </span>
        <span>{isOpen ? 'Customer Display: ON' : 'Customer Display: OFF'}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void handleClick()}
      aria-pressed={isOpen}
      title={
        isOpen
          ? `Customer Display (${activeTerminal}) AKTIF (ON) — klik untuk menutup`
          : `Customer Display (${activeTerminal}) NONAKTIF (OFF) — klik untuk membuka di layar kedua (F11)`
      }
      className={`relative inline-flex items-center justify-center p-2 rounded-lg border transition disabled:opacity-60 ${
        isOpen
          ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400/60 shadow-sm shadow-emerald-500/30'
          : 'bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-700 border-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-400 dark:hover:text-slate-200 dark:border-slate-700'
      } ${className}`}
    >
      <Monitor className="h-4 w-4" />
      {isOpen && (
        <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-300 ring-2 ring-white dark:ring-slate-900" />
      )}
    </button>
  );
}