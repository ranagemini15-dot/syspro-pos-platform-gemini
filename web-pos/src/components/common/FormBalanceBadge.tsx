import { AlertTriangle, CheckCircle2 } from 'lucide-react';

interface FormBalanceBadgeProps {
  debit: number;
  credit: number;
  labelDebit?: string;
  labelCredit?: string;
}

const fmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

/**
 * Visual Debit vs Credit balance indicator badge per README §7:
 * green when balanced, red when variance exists.
 */
export function FormBalanceBadge({
  debit,
  credit,
  labelDebit = 'Debit',
  labelCredit = 'Kredit',
}: FormBalanceBadgeProps) {
  const diff = Math.round((debit - credit) * 100) / 100;
  const balanced = Math.abs(diff) < 0.01;

  return (
    <div
      className={`inline-flex flex-wrap items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold tabular-nums ${
        balanced
          ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
          : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
      }`}
    >
      {balanced ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
      <span>{balanced ? 'BALANCE' : `SELISIH Rp ${fmt.format(Math.abs(diff))}`}</span>
      <span className="text-[11px] opacity-80">
        ({labelDebit}: Rp {fmt.format(debit)} | {labelCredit}: Rp {fmt.format(credit)})
      </span>
    </div>
  );
}
