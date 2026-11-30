import { FileSpreadsheet, FileText } from 'lucide-react';

interface ExportButtonsProps {
  onExportExcel?: () => void;
  onExportPdf?: () => void;
  disabled?: boolean;
  size?: 'xs' | 'sm';
  excelLabel?: string;
  pdfLabel?: string;
}

/**
 * Standardized reusable Export Excel (.xlsx) + Export PDF button pair for all Backoffice modules.
 */
export function ExportButtons({
  onExportExcel,
  onExportPdf,
  disabled = false,
  size = 'sm',
  excelLabel = 'Excel',
  pdfLabel = 'PDF',
}: ExportButtonsProps) {
  if (!onExportExcel && !onExportPdf) return null;

  const padCls = size === 'xs' ? 'px-2 py-1 text-[11px] rounded-lg' : 'px-2.5 py-1.5 text-xs rounded-xl';
  const iconCls = size === 'xs' ? 'h-3 w-3' : 'h-3.5 w-3.5';

  return (
    <div className="inline-flex items-center gap-1.5">
      {onExportExcel && (
        <button
          type="button"
          disabled={disabled}
          onClick={onExportExcel}
          title="Export ke Microsoft Excel (.xlsx)"
          className={`inline-flex items-center gap-1.5 border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 font-bold transition disabled:opacity-40 ${padCls}`}
        >
          <FileSpreadsheet className={iconCls} />
          <span>{excelLabel}</span>
        </button>
      )}
      {onExportPdf && (
        <button
          type="button"
          disabled={disabled}
          onClick={onExportPdf}
          title="Export / Cetak Dokumen PDF"
          className={`inline-flex items-center gap-1.5 border border-rose-200 dark:border-rose-800/80 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 font-bold transition disabled:opacity-40 ${padCls}`}
        >
          <FileText className={iconCls} />
          <span>{pdfLabel}</span>
        </button>
      )}
    </div>
  );
}
