import { useEffect, useState } from 'react';

interface MoneyInputProps {
  value: number;
  onChange: (val: number) => void;
  prefix?: string;
  decimals?: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  id?: string;
}

function formatNumber(n: number, decimals: number): string {
  if (!Number.isFinite(n)) return '0';
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(n);
}

function parseLocalized(raw: string): number {
  const cleaned = raw.replace(/[^\d,-]/g, '').replace(/\./g, '').replace(',', '.');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Currency/financial input with automatic Indonesian thousand separator formatting
 * and decimal validation per README §7.
 */
export function MoneyInput({
  value,
  onChange,
  prefix = 'Rp',
  decimals = 0,
  min = 0,
  max,
  disabled = false,
  placeholder = '0',
  className = '',
  id,
}: MoneyInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => formatNumber(value, decimals));

  useEffect(() => {
    if (!focused) {
      setDraft(formatNumber(value, decimals));
    }
  }, [value, decimals, focused]);

  const commit = (raw: string) => {
    let parsed = parseLocalized(raw);
    if (min !== undefined && parsed < min) parsed = min;
    if (max !== undefined && parsed > max) parsed = max;
    onChange(parsed);
    setDraft(formatNumber(parsed, decimals));
  };

  return (
    <div className={`relative flex items-center ${className}`}>
      {prefix && (
        <span className="pointer-events-none absolute left-3 text-xs font-semibold text-slate-400 dark:text-slate-500">
          {prefix}
        </span>
      )}
      <input
        id={id}
        type="text"
        inputMode="decimal"
        disabled={disabled}
        placeholder={placeholder}
        value={draft}
        onFocus={() => {
          setFocused(true);
          setDraft(value === 0 ? '' : String(value));
        }}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          let parsed = parseLocalized(next);
          if (min !== undefined && parsed < min) parsed = min;
          if (max !== undefined && parsed > max) parsed = max;
          onChange(parsed);
        }}
        onBlur={() => {
          setFocused(false);
          commit(draft);
        }}
        className={`w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 ${
          prefix ? 'pl-9' : 'pl-3'
        } pr-3 py-2 text-sm text-right font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60`}
      />
    </div>
  );
}
