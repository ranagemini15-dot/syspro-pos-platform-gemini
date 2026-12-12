import { useEffect, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';
import {
  formatAppDate,
  getRegionalSettings,
  parseDisplayDateToIso,
  subscribeRegionalChange,
} from '../../lib/regional';

export interface AppDateInputProps {
  value: string;
  onChange: (isoDate: string) => void;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  min?: string;
  max?: string;
  title?: string;
  id?: string;
  name?: string;
  'aria-label'?: string;
}

export function AppDateInput({
  value,
  onChange,
  className = '',
  placeholder,
  disabled = false,
  readOnly = false,
  required = false,
  min,
  max,
  title,
  id,
  name,
  'aria-label': ariaLabel,
}: AppDateInputProps) {
  const pickerRef = useRef<HTMLInputElement | null>(null);
  const [regVersion, setRegVersion] = useState(0);
  const [draft, setDraft] = useState(() => (value ? formatAppDate(value) : ''));
  const isLocked = disabled || readOnly;

  useEffect(() => subscribeRegionalChange(() => setRegVersion((v) => v + 1)), []);

  useEffect(() => {
    setDraft(value ? formatAppDate(value) : '');
  }, [value, regVersion]);

  const commitDraft = () => {
    if (isLocked) return;
    const trimmed = draft.trim();
    if (!trimmed) {
      if (!required && value !== '') onChange('');
      else setDraft(value ? formatAppDate(value) : '');
      return;
    }
    const parsed = parseDisplayDateToIso(trimmed);
    if (parsed && parsed !== '') {
      if (parsed !== value) onChange(parsed);
      setDraft(formatAppDate(parsed));
    } else {
      setDraft(value ? formatAppDate(value) : '');
    }
  };

  const openPicker = () => {
    if (isLocked) return;
    const el = pickerRef.current;
    if (!el) return;
    const withShowPicker = el as HTMLInputElement & { showPicker?: () => void };
    try {
      if (typeof withShowPicker.showPicker === 'function') {
        withShowPicker.showPicker();
      } else {
        el.focus();
        el.click();
      }
    } catch {
      el.focus();
      el.click();
    }
  };

  const fmtHint = placeholder || getRegionalSettings().dateFormat;
  const wrapperWidth = /\bw-full\b/.test(className) ? 'w-full' : '';

  return (
    <div className={`relative inline-flex items-center ${wrapperWidth}`}>
      <input
        id={id}
        name={name}
        aria-label={ariaLabel}
        type="text"
        inputMode="numeric"
        value={draft}
        disabled={disabled}
        readOnly={readOnly}
        required={required}
        placeholder={fmtHint}
        title={title || `Format tanggal: ${fmtHint}`}
        onChange={(e) => {
          if (!isLocked) setDraft(e.target.value);
        }}
        onBlur={commitDraft}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commitDraft();
          }
        }}
        className={`font-mono tabular-nums pr-7 ${className || 'rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs w-36'}`}
      />
      <button
        type="button"
        tabIndex={-1}
        disabled={isLocked}
        onClick={openPicker}
        title="Pilih tanggal dari kalender"
        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 disabled:opacity-40"
      >
        <Calendar className="h-3.5 w-3.5" />
      </button>
      <input
        ref={pickerRef}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        value={/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : ''}
        min={min}
        max={max}
        disabled={isLocked}
        onChange={(e) => {
          if (!isLocked && e.target.value) {
            onChange(e.target.value);
            setDraft(formatAppDate(e.target.value));
          }
        }}
        className="absolute right-0 bottom-0 w-px h-px opacity-0 pointer-events-none"
      />
    </div>
  );
}