import {
  buildReceiptTextLines,
  getPaperCharWidth,
  normalizePaperSize,
  type DeduksiSlipRole,
} from '../../lib/receiptLayout';
import type { ReceiptPayload } from '../../types/pos';

interface ThermalReceiptPreviewProps {
  receipt: ReceiptPayload;
  paperSize?: string | null;
  logoUrl?: string | null;
  showLogo?: boolean;
  deduksiSlipRole?: DeduksiSlipRole;
  payrollPeriod?: string;
  payrollTenor?: number;
  showSizeBadge?: boolean;
}

export function ThermalReceiptPreview({
  receipt,
  paperSize,
  logoUrl,
  showLogo = true,
  deduksiSlipRole = '',
  payrollPeriod,
  payrollTenor,
  showSizeBadge = true,
}: ThermalReceiptPreviewProps) {
  const normPaper = normalizePaperSize(paperSize);
  const chars = getPaperCharWidth(normPaper);
  const isDotMatrix = normPaper === '78mm';
  const lines = buildReceiptTextLines(receipt, {
    paperSize: normPaper,
    deduksiSlipRole,
    payrollPeriod,
    payrollTenor,
  });

  const hasTopCopy = lines.length > 0 && lines[0].text.startsWith('*** COPY ');
  const topCopyLine = hasTopCopy ? lines[0] : null;
  const bodyLines = hasTopCopy ? lines.slice(1) : lines;

  const badgeLabel =
    normPaper === '58mm'
      ? '58mm Thermal • 32 Kolom'
      : normPaper === '78mm'
        ? '78mm Dot Matrix • 40 Kolom'
        : '80mm Thermal • 48 Kolom';

  const cardWidthClass =
    normPaper === '58mm' ? 'max-w-[264px]' : normPaper === '78mm' ? 'max-w-[322px]' : 'max-w-[382px]';

  return (
    <div className="flex flex-col items-center">
      {showSizeBadge && (
        <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full bg-slate-200/80 dark:bg-slate-800 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
          <span>Preview 1:1 Printout</span>
          <span>•</span>
          <span>{badgeLabel}</span>
        </div>
      )}
      <div
        className={`w-full ${cardWidthClass} bg-white text-slate-950 border border-dashed border-slate-300 rounded-xl px-3 py-3.5 shadow-sm print:border-0 print:shadow-none`}
      >
        {topCopyLine && (
          <div className="text-center font-mono font-bold text-[11px] leading-[1.35] mb-1.5 whitespace-pre">
            {topCopyLine.text}
          </div>
        )}

        {!isDotMatrix && showLogo && logoUrl?.trim() && (
          <div className="mb-2 flex justify-center">
            <img
              src={logoUrl}
              alt="Logo Toko"
              className="w-full max-w-full max-h-[84px] object-contain"
            />
          </div>
        )}

        <div
          className="font-mono text-[11px] leading-[1.38] tracking-normal overflow-x-auto"
          style={{ minWidth: `${chars}ch` }}
        >
          {bodyLines.map((ln, idx) => (
            <div
              key={idx}
              className={`whitespace-pre ${ln.align === 'center' ? 'text-center' : 'text-left'} ${
                ln.bold ? 'font-bold text-slate-950' : 'font-normal text-slate-800'
              }`}
            >
              {ln.text || ' '}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}