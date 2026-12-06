import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { Building2, FileDown, Printer, X } from 'lucide-react';
import { backofficeApi } from '../../lib/backofficeApi';
import { isSupplierRole, resolveSessionRoleId } from '../../lib/roleAccess';
import { useAuthStore } from '../../store/authStore';
import { useBrandingStore } from '../../store/brandingStore';
import {
  formatPrintTimestampWIB,
  loadPrintStudioPrefs,
  resolveDocumentLetterhead,
  resolveSuggestedPaper,
  sanitizePrintFileName,
  savePrintStudioPrefs,
  type DocumentCalloutBlock,
  type DocumentLetterhead,
  type DocumentQRCodeBlock,
  type DocumentSignatureBlock,
  type PaperFormat,
  type PrintableDocument,
  type PrintDensity,
} from '../../lib/documentPrintStandard';

export type {
  DocumentCalloutBlock,
  DocumentLetterhead,
  DocumentQRCodeBlock,
  DocumentSignatureBlock,
  PaperFormat,
  PrintableDocument,
  PrintDensity,
};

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

/**
 * SYSPro Enterprise Standard Document Print Engine:
 * - Unified preview & print/PDF studio across Backoffice, SCM, Reports & B2B Supplier Portal
 * - Supports A4 Portrait, A4 Landscape, A5 Landscape, and A5 Portrait (Half A4)
 * - Official Organization Letterhead (Kop Surat) cascading Outlet -> Branch -> Entity -> Holding
 * - Native vector QR Code block (e-Surat Jalan ASN, PO, GRN, Settlement verification)
 * - Highlighted Callout banners, Density control, Keyboard shortcuts (Esc / Ctrl+P),
 *   automatic clean PDF filename, structured signatures, & WIB audit footer
 */
export function PrintDocumentViewer({
  open,
  documents,
  defaultPaper = 'A4_PORTRAIT',
  onClose,
}: PrintDocumentViewerProps) {
  const initialPrefs = useMemo(loadPrintStudioPrefs, []);
  const suggestedPaper = useMemo(
    () => resolveSuggestedPaper(documents, defaultPaper),
    [documents, defaultPaper],
  );

  const [paper, setPaper] = useState<PaperFormat>(suggestedPaper);
  const [showLetterhead, setShowLetterhead] = useState(initialPrefs.showLetterhead);
  const [showSignatures, setShowSignatures] = useState(initialPrefs.showSignatures);
  const [density, setDensity] = useState<PrintDensity>(initialPrefs.density);
  const [previewZoom, setPreviewZoom] = useState<number>(suggestedPaper === 'A4_LANDSCAPE' ? 85 : 100);

  const branding = useBrandingStore((s) => s.branding);
  const user = useAuthStore((s) => s.user);
  const role = useAuthStore((s) => s.role);
  const scopes = useAuthStore((s) => s.scopes);
  const activeOutlet = useAuthStore((s) => s.activeOutlet);

  const roleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  const isSupplier = isSupplierRole(roleId);

  // Sync paper format whenever a new document set opens
  useEffect(() => {
    if (!open) return;
    setPaper(suggestedPaper);
    setPreviewZoom(suggestedPaper === 'A4_LANDSCAPE' ? 85 : 100);
  }, [open, suggestedPaper]);

  // Persist user's print studio toggles
  useEffect(() => {
    savePrintStudioPrefs({ showLetterhead, showSignatures, density });
  }, [showLetterhead, showSignatures, density]);

  const { data: org } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    enabled: open && !isSupplier,
    staleTime: 60_000,
  });

  const fallbackLetterhead = useMemo(
    () =>
      resolveDocumentLetterhead(isSupplier ? undefined : org, branding, {
        outletId: activeOutlet?.outlet_id ?? undefined,
        outletCode: activeOutlet?.outlet_code ?? undefined,
      }),
    [isSupplier, org, branding, activeOutlet],
  );

  const printedAtWIB = useMemo(() => formatPrintTimestampWIB(), [open]);
  const printedBy = user?.user_name || (isSupplier ? 'Mitra Supplier' : 'Operator Backoffice');

  const triggerPrintWithFileName = useCallback(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const prevTitle = document.title;
    const first = documents[0];
    const cleanName = sanitizePrintFileName(
      first?.pdfFileName ||
        (first?.docNumber ? `${first.docNumber}_${first.title}` : first?.title),
    );
    document.title = cleanName;
    const restore = () => {
      document.title = prevTitle;
      window.removeEventListener('afterprint', restore);
    };
    window.addEventListener('afterprint', restore);
    window.print();
    window.setTimeout(restore, 1500);
  }, [documents]);

  const paginatedPages = useMemo(() => {
    const spec = PAPER_SPECS[paper];
    const budget = density === 'compact' ? spec.compactRowsPerPage : spec.rowsPerPage;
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
  }, [documents, paper, density, fallbackLetterhead]);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    document.body.classList.add('syspro-doc-viewer-open');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        triggerPrintWithFileName();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.classList.remove('syspro-doc-viewer-open');
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose, triggerPrintWithFileName]);

  if (!open) return null;

  const spec = PAPER_SPECS[paper];
  const isCompactText = spec.compactTable || density === 'compact';

  const viewerNode = (
    <div
      id="syspro-print-portal"
      className="fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-xs flex flex-col print:static print:inset-auto print:bg-white print:block"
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
              {documents.length} dokumen · {paginatedPages.length} halaman · {spec.label} ({spec.shortDesc}) ·{' '}
              <span className="text-slate-300">Ctrl+P Cetak · Esc Tutup</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
            value={density}
            onChange={(e) => setDensity(e.target.value as PrintDensity)}
            title="Kepadatan baris tabel per halaman"
            className="rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="normal">Baris: Normal</option>
            <option value="compact">Baris: Padat</option>
          </select>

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
            onClick={triggerPrintWithFileName}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3.5 py-1.5 text-xs font-bold shadow-sm"
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak Dokumen
          </button>

          <button
            type="button"
            onClick={triggerPrintWithFileName}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3.5 py-1.5 text-xs font-bold shadow-sm"
          >
            <FileDown className="h-3.5 w-3.5" />
            Simpan PDF
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-800 hover:bg-slate-700 p-1.5 text-slate-300"
            title="Tutup (Esc)"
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
            const isFirstPageOfDoc = pg.pageNo === 1;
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

                        {/* Right Document Control + Optional Vector QR Code */}
                        <div className="shrink-0 flex items-stretch gap-2.5">
                          <div className="text-right rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 min-w-[168px] flex flex-col justify-center">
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

                          {isFirstPageOfDoc && pg.doc.qrCode?.value && (
                            <div className="rounded-lg border border-slate-300 bg-white p-1.5 flex flex-col items-center justify-center shrink-0">
                              <QRCodeSVG value={pg.doc.qrCode.value} size={64} level="M" includeMargin={false} />
                              {pg.doc.qrCode.label && (
                                <div className="font-mono text-[8px] font-extrabold text-slate-900 mt-1 tracking-tight">
                                  {pg.doc.qrCode.label}
                                </div>
                              )}
                              {pg.doc.qrCode.caption && (
                                <div className="text-[7px] text-slate-500 leading-none mt-0.5">
                                  {pg.doc.qrCode.caption}
                                </div>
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
                      } gap-x-4 gap-y-1.5 mb-3 text-[11px] bg-slate-50 px-3 py-2.5 rounded-lg border border-slate-200`}
                    >
                      {pg.doc.meta.map((m) => (
                        <div key={m.label} className="leading-snug">
                          <span className="text-slate-500">{m.label}: </span>
                          <span className="font-bold text-slate-900">{m.value}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 3B. OPTIONAL HIGHLIGHT CALLOUT (DISCREPANCY / ANTI-DOUBLE / STATUS) */}
                  {isFirstPageOfDoc && pg.doc.callout && (
                    <div
                      className={`mb-3 rounded-lg border px-3 py-2 text-[10.5px] leading-snug ${
                        CALLOUT_TONE_CLASS[pg.doc.callout.tone ?? 'info']
                      }`}
                    >
                      <div className="font-extrabold uppercase tracking-wide text-[10px]">
                        {pg.doc.callout.title}
                      </div>
                      <div className="mt-0.5">{pg.doc.callout.message}</div>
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
                        {pg.doc.columns.map((c) => (
                          <th
                            key={c.key}
                            style={c.width ? { width: c.width } : undefined}
                            className={`border border-slate-700 px-2 ${
                              density === 'compact' ? 'py-1' : 'py-1.5'
                            } font-bold tracking-wide ${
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
                      {pg.rows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={pg.doc.columns.length}
                            className="border border-slate-300 px-3 py-6 text-center text-slate-400"
                          >
                            Tidak ada baris data untuk ditampilkan.
                          </td>
                        </tr>
                      ) : (
                        pg.rows.map((r, rIdx) => (
                          <tr key={rIdx} className="even:bg-slate-50/80">
                            {pg.doc.columns.map((c) => (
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
