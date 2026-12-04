import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, FileDown, Printer, X } from 'lucide-react';
import { backofficeApi } from '../../lib/backofficeApi';
import { useAuthStore } from '../../store/authStore';
import { useBrandingStore } from '../../store/brandingStore';
import {
  formatPrintTimestampWIB,
  resolveDocumentLetterhead,
  type DocumentLetterhead,
  type DocumentSignatureBlock,
  type PaperFormat,
  type PrintableDocument,
} from '../../lib/documentPrintStandard';

export type { DocumentLetterhead, DocumentSignatureBlock, PaperFormat, PrintableDocument };

interface PrintDocumentViewerProps {
  open: boolean;
  documents: PrintableDocument[];
  defaultPaper?: PaperFormat;
  onClose: () => void;
}

const PAPER_SPECS: Record<
  PaperFormat,
  {
    label: string;
    shortDesc: string;
    widthClass: string;
    minHeightClass: string;
    rowsPerPage: number;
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
    cssPage: 'A4 portrait',
    compactTable: false,
  },
  A4_LANDSCAPE: {
    label: 'A4 Landscape',
    shortDesc: '297 × 210 mm (Tabel Lebar)',
    widthClass: 'w-[297mm] max-w-full',
    minHeightClass: 'min-h-[192mm]',
    rowsPerPage: 12,
    cssPage: 'A4 landscape',
    compactTable: false,
  },
  A5_LANDSCAPE: {
    label: 'A5 Landscape',
    shortDesc: '210 × 148 mm',
    widthClass: 'w-[210mm] max-w-full',
    minHeightClass: 'min-h-[136mm]',
    rowsPerPage: 8,
    cssPage: 'A5 landscape',
    compactTable: true,
  },
  A5_ROTATED: {
    label: 'A5 Portrait (Half A4)',
    shortDesc: '148 × 210 mm',
    widthClass: 'w-[148mm] max-w-full',
    minHeightClass: 'min-h-[192mm]',
    rowsPerPage: 11,
    cssPage: 'A5 portrait',
    compactTable: true,
  },
};

/**
 * SYSPro Enterprise Standard Document Print Engine:
 * - Supports A4 Portrait, A4 Landscape, A5 Landscape, and A5 Portrait (Half A4)
 * - Official Organization Letterhead (Kop Surat) cascading from Outlet -> Branch -> Entity (PT) -> Tenant (Holding)
 * - Structured signature blocks, status badges, automatic WIB audit footer, & multi-document pagination
 */
export function PrintDocumentViewer({
  open,
  documents,
  defaultPaper = 'A4_PORTRAIT',
  onClose,
}: PrintDocumentViewerProps) {
  const [paper, setPaper] = useState<PaperFormat>(defaultPaper);
  const [showLetterhead, setShowLetterhead] = useState(true);
  const [showSignatures, setShowSignatures] = useState(true);
  const [previewZoom, setPreviewZoom] = useState<number>(defaultPaper === 'A4_LANDSCAPE' ? 85 : 100);

  const branding = useBrandingStore((s) => s.branding);
  const user = useAuthStore((s) => s.user);
  const activeOutlet = useAuthStore((s) => s.activeOutlet);

  const { data: org } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    enabled: open,
    staleTime: 60_000,
  });

  const fallbackLetterhead = useMemo(
    () =>
      resolveDocumentLetterhead(org, branding, {
        outletId: activeOutlet?.outlet_id ?? undefined,
        outletCode: activeOutlet?.outlet_code ?? undefined,
      }),
    [org, branding, activeOutlet],
  );

  const printedAtWIB = useMemo(() => formatPrintTimestampWIB(), [open]);
  const printedBy = user?.user_name || 'Operator Backoffice';

  const paginatedPages = useMemo(() => {
    const budget = PAPER_SPECS[paper].rowsPerPage;
    const pages: {
      doc: PrintableDocument;
      letterhead: DocumentLetterhead;
      pageNo: number;
      totalPages: number;
      rows: Record<string, string | number>[];
    }[] = [];

    for (const doc of documents) {
      const mergedLetterhead: DocumentLetterhead = {
        ...fallbackLetterhead,
        ...(doc.letterhead ?? {}),
        logoUrl: doc.letterhead?.logoUrl || fallbackLetterhead.logoUrl,
      };
      const totalPages = Math.max(1, Math.ceil(doc.rows.length / budget));
      for (let p = 0; p < totalPages; p++) {
        pages.push({
          doc,
          letterhead: mergedLetterhead,
          pageNo: p + 1,
          totalPages,
          rows: doc.rows.slice(p * budget, (p + 1) * budget),
        });
      }
    }
    return pages;
  }, [documents, paper, fallbackLetterhead]);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    document.body.classList.add('syspro-doc-viewer-open');
    return () => {
      document.body.classList.remove('syspro-doc-viewer-open');
    };
  }, [open]);

  if (!open) return null;

  const spec = PAPER_SPECS[paper];

  const viewerNode = (
    <div
      id="syspro-print-portal"
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex flex-col print:static print:inset-auto print:bg-white print:block"
    >
      <style>{`@media print { @page { size: ${spec.cssPage}; margin: 8mm; } }`}</style>

      {/* Enterprise Print Toolbar (hidden on print) */}
      <div className="print:hidden flex flex-wrap items-center justify-between gap-3 bg-slate-900 text-white px-5 py-3 border-b border-slate-700 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-lg bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center">
            <Printer className="h-4 w-4 text-indigo-400" />
          </div>
          <div>
            <div className="text-sm font-extrabold leading-tight">
              SYSPro Document Print Studio
            </div>
            <div className="text-[11px] text-slate-400">
              {documents.length} dokumen · {paginatedPages.length} halaman · {spec.label} ({spec.shortDesc})
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-200 cursor-pointer select-none bg-slate-800/80 border border-slate-700 rounded-lg px-2.5 py-1.5">
            <input
              type="checkbox"
              checked={showLetterhead}
              onChange={(e) => setShowLetterhead(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-600 text-indigo-500"
            />
            Kop Surat
          </label>

          <label className="inline-flex items-center gap-1.5 text-xs text-slate-200 cursor-pointer select-none bg-slate-800/80 border border-slate-700 rounded-lg px-2.5 py-1.5">
            <input
              type="checkbox"
              checked={showSignatures}
              onChange={(e) => setShowSignatures(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-600 text-indigo-500"
            />
            Kolom TTD
          </label>

          <select
            value={paper}
            onChange={(e) => {
              const next = e.target.value as PaperFormat;
              setPaper(next);
              setPreviewZoom(next === 'A4_LANDSCAPE' ? 85 : 100);
            }}
            className="rounded-lg bg-slate-800 border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-100"
          >
            {(Object.keys(PAPER_SPECS) as PaperFormat[]).map((k) => (
              <option key={k} value={k}>
                {PAPER_SPECS[k].label} ({PAPER_SPECS[k].shortDesc})
              </option>
            ))}
          </select>

          <select
            value={previewZoom}
            onChange={(e) => setPreviewZoom(Number(e.target.value))}
            title="Zoom pratinjau layar (tidak mempengaruhi ukuran cetak asli)"
            className="rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value={75}>Zoom 75%</option>
            <option value={85}>Zoom 85%</option>
            <option value={100}>Zoom 100%</option>
          </select>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3.5 py-1.5 text-xs font-bold shadow-sm"
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak Dokumen
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3.5 py-1.5 text-xs font-bold shadow-sm"
          >
            <FileDown className="h-3.5 w-3.5" />
            Simpan PDF
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-800 hover:bg-slate-700 p-1.5 text-slate-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Paginated Preview & Print Canvas */}
      <div className="flex-1 overflow-auto p-6 bg-slate-800/85 print:overflow-visible print:p-0 print:bg-white">
        <div
          id="syspro-doc-print-area"
          className="space-y-6 print:space-y-0 mx-auto"
          style={{
            zoom: `${previewZoom}%`,
          }}
        >
          {paginatedPages.map((pg, i) => {
            const lh = pg.letterhead;
            const isLastPageOfDoc = pg.pageNo === pg.totalPages;
            const isVeryLastPage = i === paginatedPages.length - 1;
            const primaryOrgTitle = lh.entityLegalName || lh.entityName || lh.tenantName || 'SYSPro Enterprise';
            const orgLineage = [
              lh.tenantName && lh.tenantName !== primaryOrgTitle ? lh.tenantName : null,
              lh.branchName ? `Cabang ${lh.branchName}` : null,
              lh.outletName ? `${lh.outletName}${lh.outletCode ? ` (${lh.outletCode})` : ''}` : null,
              lh.warehouseName ? `Gudang: ${lh.warehouseName}` : null,
            ]
              .filter(Boolean)
              .join('  ·  ');

            return (
              <section
                key={`${pg.doc.id}-${pg.pageNo}-${i}`}
                className={`${spec.widthClass} ${spec.minHeightClass} mx-auto bg-white text-slate-900 rounded-xl shadow-2xl p-6 sm:p-7 flex flex-col justify-between print:w-full print:min-h-0 print:shadow-none print:rounded-none print:p-0 ${
                  isVeryLastPage ? 'print:break-after-auto' : 'print:break-after-page'
                }`}
              >
                <div>
                  {/* 1. OFFICIAL ORGANIZATION LETTERHEAD (KOP SURAT) */}
                  {showLetterhead && (
                    <header className="border-b-[3px] border-double border-slate-900 pb-3 mb-4">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3.5 min-w-0">
                          {lh.logoUrl ? (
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
                          )}

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[15px] font-black tracking-tight text-slate-950 uppercase leading-tight">
                                {primaryOrgTitle}
                              </span>
                              {lh.scopeBadge && (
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

                            <div className="text-[10px] text-slate-600 mt-0.5 leading-snug space-x-2">
                              {lh.address && <span>{lh.address}</span>}
                              {lh.phone && <span>· Telp: {lh.phone}</span>}
                              {lh.npwp && <span>· NPWP: {lh.npwp}</span>}
                            </div>
                          </div>
                        </div>

                        {/* Right Document Control Box */}
                        <div className="shrink-0 text-right rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 min-w-[180px]">
                          <div className="text-[9px] font-bold uppercase tracking-widest text-slate-500">
                            Dokumen Resmi Sistem
                          </div>
                          {pg.doc.docNumber && (
                            <div className="font-mono text-xs font-black text-slate-950 mt-0.5">
                              {pg.doc.docNumber}
                            </div>
                          )}
                          <div className="text-[10px] text-slate-600 mt-0.5">
                            Tgl: <span className="font-semibold text-slate-800">{pg.doc.docDate || '—'}</span>
                          </div>
                          <div className="flex items-center justify-end gap-1.5 mt-1">
                            {pg.doc.statusBadge && (
                              <span className="rounded border border-slate-400 bg-white px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-slate-800">
                                {pg.doc.statusBadge}
                              </span>
                            )}
                            <span className="text-[9px] font-semibold text-slate-500">
                              Hal {pg.pageNo}/{pg.totalPages}
                            </span>
                          </div>
                        </div>
                      </div>
                    </header>
                  )}

                  {/* 2. DOCUMENT TITLE BANNER */}
                  <div className="flex items-baseline justify-between gap-4 mb-3">
                    <div>
                      <h2 className="text-sm font-black uppercase tracking-wider text-slate-950">
                        {pg.doc.title}
                      </h2>
                      {pg.doc.subtitle && (
                        <p className="text-[11px] font-medium text-slate-600 mt-0.5">{pg.doc.subtitle}</p>
                      )}
                    </div>
                    {!showLetterhead && (
                      <div className="text-right text-[11px] font-mono text-slate-700 shrink-0">
                        {pg.doc.docNumber} · {pg.doc.docDate} · Hal {pg.pageNo}/{pg.totalPages}
                      </div>
                    )}
                  </div>

                  {/* 3. METADATA SUMMARY BOX */}
                  {pg.doc.meta && pg.doc.meta.length > 0 && (
                    <div
                      className={`grid ${
                        paper === 'A4_LANDSCAPE' ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-3'
                      } gap-x-4 gap-y-1.5 mb-3.5 text-[11px] bg-slate-50 px-3 py-2.5 rounded-lg border border-slate-200`}
                    >
                      {pg.doc.meta.map((m) => (
                        <div key={m.label} className="leading-snug">
                          <span className="text-slate-500">{m.label}: </span>
                          <span className="font-bold text-slate-900">{m.value}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 4. STANDARDIZED ENTERPRISE DATA TABLE */}
                  <table
                    className={`w-full border-collapse border border-slate-300 ${
                      spec.compactTable ? 'text-[10px]' : 'text-[11px]'
                    }`}
                  >
                    <thead>
                      <tr className="bg-slate-900 text-white">
                        {pg.doc.columns.map((c) => (
                          <th
                            key={c.key}
                            style={c.width ? { width: c.width } : undefined}
                            className={`border border-slate-700 px-2 py-1.5 font-bold tracking-wide ${
                              c.align === 'right'
                                ? 'text-right'
                                : c.align === 'center'
                                  ? 'text-center'
                                  : 'text-left'
                            }`}
                          >
                            {c.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {pg.rows.map((r, rIdx) => (
                        <tr key={rIdx} className="even:bg-slate-50/80">
                          {pg.doc.columns.map((c) => (
                            <td
                              key={c.key}
                              className={`border border-slate-300 px-2 py-1.5 ${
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
                      ))}
                    </tbody>
                  </table>

                  {/* 5. TOTALS SUMMARY (LAST PAGE OF DOCUMENT) */}
                  {isLastPageOfDoc && pg.doc.totals && pg.doc.totals.length > 0 && (
                    <div className="mt-3.5 flex justify-end">
                      <div className="w-80 rounded-lg border border-slate-300 bg-slate-50/80 px-3.5 py-2.5 space-y-1 text-[11px]">
                        {pg.doc.totals.map((t) => (
                          <div
                            key={t.label}
                            className={`flex justify-between gap-4 ${
                              t.bold
                                ? 'font-black text-xs text-slate-950 border-t border-slate-400 pt-1.5 mt-1'
                                : 'text-slate-700'
                            }`}
                          >
                            <span>{t.label}</span>
                            <span className="tabular-nums font-bold">{t.value}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 6. STRUCTURED SIGNATURE BLOCKS (LAST PAGE OF DOCUMENT) */}
                  {isLastPageOfDoc && showSignatures && pg.doc.signatures && pg.doc.signatures.length > 0 && (
                    <div
                      className="mt-6 pt-3 grid gap-6 text-center text-[11px]"
                      style={{
                        gridTemplateColumns: `repeat(${Math.min(4, pg.doc.signatures.length)}, minmax(0, 1fr))`,
                      }}
                    >
                      {pg.doc.signatures.map((sig, sIdx) => (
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

                  {/* Optional plain footer note */}
                  {isLastPageOfDoc && pg.doc.footerNote && (
                    <p className="mt-4 pt-2 border-t border-dashed border-slate-300 text-[10px] text-slate-600">
                      {pg.doc.footerNote}
                    </p>
                  )}
                </div>

                {/* 7. SYSTEM AUDIT FOOTER ON EVERY PAGE */}
                <footer className="mt-5 pt-2 border-t border-slate-200 flex items-center justify-between text-[9px] text-slate-500">
                  <div>
                    Dicetak melalui <span className="font-bold text-slate-700">SYSPro POS Platform</span> · Oleh:{' '}
                    {printedBy} · {printedAtWIB}
                  </div>
                  <div className="font-mono">
                    {pg.doc.docNumber ? `${pg.doc.docNumber} · ` : ''}
                    Hal {pg.pageNo} / {pg.totalPages}
                  </div>
                </footer>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(viewerNode, document.body) : viewerNode;
}
