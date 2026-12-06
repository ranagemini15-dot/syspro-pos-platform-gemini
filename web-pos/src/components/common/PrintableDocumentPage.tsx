import { Building2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type {
  DocumentCalloutBlock,
  DocumentLetterhead,
  PaperFormat,
  PrintableDocument,
  PrintDensity,
} from '../../lib/documentPrintStandard';
import {
  DEFAULT_LETTERHEAD_DESIGN,
  formatOrgLineageWithDesign,
  type LetterheadDesignConfig,
} from '../../lib/documentTemplateEngine';

export const PAPER_SPECS: Record<
  PaperFormat,
  {
    label: string;
    shortDesc: string;
    widthClass: string;
    minHeightClass: string;
    rowsPerPage: number;
    compactRowsPerPage: number;
    cssPage: string;
    compactTable: boolean;
  }
> = {
  A4_PORTRAIT: {
    label: 'A4 Portrait',
    shortDesc: '210 × 297 mm',
    widthClass: 'w-[210mm] max-w-full',
    minHeightClass: 'min-h-[275mm]',
    rowsPerPage: 18,
    compactRowsPerPage: 26,
    cssPage: 'A4 portrait',
    compactTable: false,
  },
  A4_LANDSCAPE: {
    label: 'A4 Landscape',
    shortDesc: '297 × 210 mm (Tabel Lebar)',
    widthClass: 'w-[297mm] max-w-full',
    minHeightClass: 'min-h-[192mm]',
    rowsPerPage: 12,
    compactRowsPerPage: 18,
    cssPage: 'A4 landscape',
    compactTable: false,
  },
  A5_LANDSCAPE: {
    label: 'A5 Landscape',
    shortDesc: '210 × 148 mm',
    widthClass: 'w-[210mm] max-w-full',
    minHeightClass: 'min-h-[136mm]',
    rowsPerPage: 8,
    compactRowsPerPage: 12,
    cssPage: 'A5 landscape',
    compactTable: true,
  },
  A5_ROTATED: {
    label: 'A5 Portrait (Half A4)',
    shortDesc: '148 × 210 mm',
    widthClass: 'w-[148mm] max-w-full',
    minHeightClass: 'min-h-[192mm]',
    rowsPerPage: 11,
    compactRowsPerPage: 16,
    cssPage: 'A5 portrait',
    compactTable: true,
  },
};

const CALLOUT_TONE_CLASS: Record<NonNullable<DocumentCalloutBlock['tone']>, string> = {
  info: 'border-indigo-300 bg-indigo-50 text-indigo-950',
  success: 'border-emerald-300 bg-emerald-50 text-emerald-950',
  warning: 'border-amber-300 bg-amber-50 text-amber-950',
  danger: 'border-rose-300 bg-rose-50 text-rose-950',
};

export interface PrintableDocumentPageProps {
  doc: PrintableDocument;
  letterhead: DocumentLetterhead;
  letterheadDesign?: LetterheadDesignConfig;
  paper: PaperFormat;
  density: PrintDensity;
  showLetterhead: boolean;
  showSignatures: boolean;
  pageNo: number;
  totalPages: number;
  isVeryLastPage?: boolean;
  rows: Record<string, string | number>[];
  printedBy: string;
  printedAtWIB: string;
  auditFooterLabel?: string;
}

/**
 * Shared single-page WYSIWYG renderer used by both PrintDocumentViewer and DocumentDesignerPage
 * so what the admin designs in Document Designer matches 100% of printed/PDF output.
 */
export function PrintableDocumentPage({
  doc,
  letterhead: lh,
  letterheadDesign = DEFAULT_LETTERHEAD_DESIGN,
  paper,
  density,
  showLetterhead,
  showSignatures,
  pageNo,
  totalPages,
  isVeryLastPage = true,
  rows,
  printedBy,
  printedAtWIB,
  auditFooterLabel = 'SYSPro POS Platform',
}: PrintableDocumentPageProps) {
  const spec = PAPER_SPECS[paper];
  const isCompactText = spec.compactTable || density === 'compact';
  const isFirstPageOfDoc = pageNo === 1;
  const isLastPageOfDoc = pageNo === totalPages;

  const effectiveShowLetterhead = showLetterhead && letterheadDesign.showLetterhead !== false;
  const primaryOrgTitle =
    letterheadDesign.customTitleOverride?.trim() ||
    lh.entityLegalName ||
    lh.entityName ||
    lh.tenantName ||
    'SYSPro Enterprise';

  const orgLineage = formatOrgLineageWithDesign(lh, primaryOrgTitle, letterheadDesign);

  const contactBits = [
    letterheadDesign.showAddress && lh.address ? lh.address : null,
    letterheadDesign.showPhone && lh.phone ? `Telp: ${lh.phone}` : null,
    letterheadDesign.showEmail && lh.email ? `Email: ${lh.email}` : null,
    letterheadDesign.showWebsite && lh.website ? lh.website : null,
    letterheadDesign.showNpwp && lh.npwp ? `NPWP: ${lh.npwp}` : null,
  ].filter(Boolean) as string[];

  return (
    <section
      className={`${spec.widthClass} ${spec.minHeightClass} mx-auto bg-white text-slate-900 rounded-xl shadow-2xl p-6 sm:p-7 flex flex-col justify-between print:w-full print:min-h-0 print:shadow-none print:rounded-none print:p-0 ${
        isVeryLastPage ? 'print:break-after-auto' : 'print:break-after-page'
      }`}
    >
      <div>
        {/* 1. OFFICIAL ORGANIZATION LETTERHEAD (KOP SURAT) */}
        {effectiveShowLetterhead && (
          <header className="border-b-[3px] border-double border-slate-900 pb-3 mb-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                {letterheadDesign.showLogo &&
                  (lh.logoUrl ? (
                    <img
                      src={lh.logoUrl}
                      alt={primaryOrgTitle}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                      className="h-12 w-12 object-contain rounded-lg border border-slate-200 p-1 bg-white shrink-0"
                    />
                  ) : (
                    <div className="h-12 w-12 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center shrink-0">
                      <Building2 className="h-6 w-6 text-slate-700" />
                    </div>
                  ))}

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-black tracking-tight text-slate-950 uppercase leading-tight">
                      {primaryOrgTitle}
                    </span>
                    {letterheadDesign.showScopeBadge && lh.scopeBadge && (
                      <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-white uppercase">
                        {lh.scopeBadge}
                      </span>
                    )}
                  </div>

                  {orgLineage && (
                    <div className="text-[11px] font-semibold text-indigo-800 mt-0.5 leading-snug">
                      {orgLineage}
                    </div>
                  )}

                  {contactBits.length > 0 && (
                    <div className="text-[10px] text-slate-600 mt-0.5 leading-snug">
                      {contactBits.join('  ·  ')}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Document Control + Optional Vector QR Code */}
              <div className="shrink-0 flex items-stretch gap-2.5">
                <div className="text-right rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 min-w-[168px] flex flex-col justify-center">
                  <div className="text-[9px] font-bold uppercase tracking-widest text-slate-500">
                    {letterheadDesign.docControlBadgeText?.trim() || 'Dokumen Resmi Sistem'}
                  </div>
                  {doc.docNumber && (
                    <div className="font-mono text-xs font-black text-slate-950 mt-0.5">{doc.docNumber}</div>
                  )}
                  <div className="text-[10px] text-slate-600 mt-0.5">
                    Tgl: <span className="font-semibold text-slate-800">{doc.docDate || '—'}</span>
                  </div>
                  <div className="flex items-center justify-end gap-1.5 mt-1">
                    {doc.statusBadge && (
                      <span className="rounded border border-slate-400 bg-white px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-slate-800">
                        {doc.statusBadge}
                      </span>
                    )}
                    <span className="text-[9px] font-semibold text-slate-500">
                      Hal {pageNo}/{totalPages}
                    </span>
                  </div>
                </div>

                {isFirstPageOfDoc && doc.qrCode?.value && (
                  <div className="rounded-lg border border-slate-300 bg-white p-1.5 flex flex-col items-center justify-center shrink-0">
                    <QRCodeSVG value={doc.qrCode.value} size={64} level="M" includeMargin={false} />
                    {doc.qrCode.label && (
                      <div className="font-mono text-[8px] font-extrabold text-slate-900 mt-1 tracking-tight">
                        {doc.qrCode.label}
                      </div>
                    )}
                    {doc.qrCode.caption && (
                      <div className="text-[7px] text-slate-500 leading-none mt-0.5">{doc.qrCode.caption}</div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </header>
        )}

        {/* 2. DOCUMENT TITLE BANNER */}
        <div className="flex items-baseline justify-between gap-4 mb-3">
          <div>
            <h2 className="text-sm font-black uppercase tracking-wider text-slate-950">{doc.title}</h2>
            {doc.subtitle && <p className="text-[11px] font-medium text-slate-600 mt-0.5">{doc.subtitle}</p>}
          </div>
          {!effectiveShowLetterhead && (
            <div className="text-right text-[11px] font-mono text-slate-700 shrink-0">
              {doc.docNumber} · {doc.docDate} · Hal {pageNo}/{totalPages}
            </div>
          )}
        </div>

        {/* 3. METADATA SUMMARY BOX */}
        {doc.meta && doc.meta.length > 0 && (
          <div
            className={`grid ${
              paper === 'A4_LANDSCAPE' ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-3'
            } gap-x-4 gap-y-1.5 mb-3 text-[11px] bg-slate-50 px-3 py-2.5 rounded-lg border border-slate-200`}
          >
            {doc.meta.map((m, idx) => (
              <div key={`${m.label}-${idx}`} className="leading-snug">
                <span className="text-slate-500">{m.label}: </span>
                <span className="font-bold text-slate-900">{m.value}</span>
              </div>
            ))}
          </div>
        )}

        {/* 3B. OPTIONAL HIGHLIGHT CALLOUT */}
        {isFirstPageOfDoc && doc.callout && (
          <div
            className={`mb-3 rounded-lg border px-3 py-2 text-[10.5px] leading-snug ${
              CALLOUT_TONE_CLASS[doc.callout.tone ?? 'info']
            }`}
          >
            <div className="font-extrabold uppercase tracking-wide text-[10px]">{doc.callout.title}</div>
            <div className="mt-0.5">{doc.callout.message}</div>
          </div>
        )}

        {/* 4. STANDARDIZED ENTERPRISE DATA TABLE */}
        <table
          className={`w-full border-collapse border border-slate-300 ${
            isCompactText ? 'text-[10px]' : 'text-[11px]'
          }`}
        >
          <thead>
            <tr className="bg-slate-900 text-white">
              {doc.columns.map((c) => (
                <th
                  key={c.key}
                  style={c.width ? { width: c.width } : undefined}
                  className={`border border-slate-700 px-2 ${
                    density === 'compact' ? 'py-1' : 'py-1.5'
                  } font-bold tracking-wide ${
                    c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left'
                  }`}
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={doc.columns.length} className="border border-slate-300 px-3 py-6 text-center text-slate-400">
                  Tidak ada baris data untuk ditampilkan.
                </td>
              </tr>
            ) : (
              rows.map((r, rIdx) => (
                <tr key={rIdx} className="even:bg-slate-50/80">
                  {doc.columns.map((c) => (
                    <td
                      key={c.key}
                      className={`border border-slate-300 px-2 ${
                        density === 'compact' ? 'py-1' : 'py-1.5'
                      } ${
                        c.align === 'right'
                          ? 'text-right tabular-nums'
                          : c.align === 'center'
                            ? 'text-center'
                            : 'text-left'
                      }`}
                    >
                      {r[c.key] ?? ''}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* 5. TOTALS SUMMARY */}
        {isLastPageOfDoc && doc.totals && doc.totals.length > 0 && (
          <div className="mt-3.5 flex justify-end">
            <div className="w-80 rounded-lg border border-slate-300 bg-slate-50/80 px-3.5 py-2.5 space-y-1 text-[11px]">
              {doc.totals.map((t) => (
                <div
                  key={t.label}
                  className={`flex justify-between gap-4 ${
                    t.bold ? 'font-black text-xs text-slate-950 border-t border-slate-400 pt-1.5 mt-1' : 'text-slate-700'
                  }`}
                >
                  <span>{t.label}</span>
                  <span className="tabular-nums font-bold">{t.value}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 6. STRUCTURED SIGNATURE BLOCKS */}
        {isLastPageOfDoc && showSignatures && doc.signatures && doc.signatures.length > 0 && (
          <div
            className="mt-6 pt-3 grid gap-6 text-center text-[11px]"
            style={{
              gridTemplateColumns: `repeat(${Math.min(4, doc.signatures.length)}, minmax(0, 1fr))`,
            }}
          >
            {doc.signatures.map((sig, sIdx) => (
              <div key={sIdx} className="flex flex-col items-center">
                <div className="font-bold text-slate-800">{sig.role}</div>
                {sig.subtitle && <div className="text-[10px] text-slate-500">{sig.subtitle}</div>}
                <div className="h-14 w-full" />
                <div className="w-4/5 border-b border-slate-700 pb-0.5 font-semibold text-slate-900">
                  {sig.name || '\u00A0'}
                </div>
                <div className="text-[9px] text-slate-500 mt-0.5">Nama Terang &amp; Tanda Tangan</div>
              </div>
            ))}
          </div>
        )}

        {/* Optional footer note */}
        {isLastPageOfDoc && doc.footerNote && (
          <p className="mt-4 pt-2 border-t border-dashed border-slate-300 text-[10px] text-slate-600">
            {doc.footerNote}
          </p>
        )}
      </div>

      {/* 7. SYSTEM AUDIT FOOTER ON EVERY PAGE */}
      <footer className="mt-5 pt-2 border-t border-slate-200 flex items-center justify-between text-[9px] text-slate-500">
        <div>
          Dicetak melalui <span className="font-bold text-slate-700">{auditFooterLabel}</span> · Oleh: {printedBy} ·{' '}
          {printedAtWIB}
        </div>
        <div className="font-mono">
          {doc.docNumber ? `${doc.docNumber} · ` : ''}
          Hal {pageNo} / {totalPages}
        </div>
      </footer>
    </section>
  );
}
