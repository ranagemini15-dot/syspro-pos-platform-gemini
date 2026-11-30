import { useMemo, useState } from 'react';
import { FileDown, Printer, X } from 'lucide-react';

export type PaperFormat = 'A4_PORTRAIT' | 'A5_LANDSCAPE' | 'A5_ROTATED';

export interface PrintableDocument {
  id: string;
  title: string;
  subtitle?: string;
  docNumber?: string;
  docDate?: string;
  meta?: { label: string; value: string }[];
  columns: { key: string; label: string; align?: 'left' | 'right' | 'center' }[];
  rows: Record<string, string | number>[];
  totals?: { label: string; value: string; bold?: boolean }[];
  footerNote?: string;
}

interface PrintDocumentViewerProps {
  open: boolean;
  documents: PrintableDocument[];
  defaultPaper?: PaperFormat;
  onClose: () => void;
}

const PAPER_SPECS: Record<PaperFormat, { label: string; widthClass: string; rowsPerPage: number; cssPage: string }> = {
  A4_PORTRAIT: { label: 'A4 Portrait', widthClass: 'max-w-[210mm]', rowsPerPage: 22, cssPage: 'A4 portrait' },
  A5_LANDSCAPE: { label: 'A5 Landscape', widthClass: 'max-w-[210mm]', rowsPerPage: 10, cssPage: 'A5 landscape' },
  A5_ROTATED: { label: 'A5 Rotated (Half A4)', widthClass: 'max-w-[148mm]', rowsPerPage: 14, cssPage: 'A5 portrait' },
};

/**
 * Official pure-React PrintDocumentViewer per README §7:
 * - Height-budget pagination per paper format (A5 Landscape / A5 Rotated / A4 Portrait)
 * - Supports Print, Save/Export PDF via browser print engine, and merged multi-document output.
 */
export function PrintDocumentViewer({
  open,
  documents,
  defaultPaper = 'A4_PORTRAIT',
  onClose,
}: PrintDocumentViewerProps) {
  const [paper, setPaper] = useState<PaperFormat>(defaultPaper);

  const paginatedPages = useMemo(() => {
    const budget = PAPER_SPECS[paper].rowsPerPage;
    const pages: { doc: PrintableDocument; pageNo: number; totalPages: number; rows: Record<string, string | number>[] }[] = [];

    for (const doc of documents) {
      const totalPages = Math.max(1, Math.ceil(doc.rows.length / budget));
      for (let p = 0; p < totalPages; p++) {
        pages.push({
          doc,
          pageNo: p + 1,
          totalPages,
          rows: doc.rows.slice(p * budget, (p + 1) * budget),
        });
      }
    }
    return pages;
  }, [documents, paper]);

  if (!open) return null;

  const spec = PAPER_SPECS[paper];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex flex-col">
      <style>{`@media print { @page { size: ${spec.cssPage}; margin: 8mm; } }`}</style>

      {/* Toolbar (hidden on print) */}
      <div className="print:hidden flex flex-wrap items-center justify-between gap-3 bg-slate-900 text-white px-5 py-3 border-b border-slate-700">
        <div className="flex items-center gap-3">
          <Printer className="h-4 w-4 text-indigo-400" />
          <span className="text-sm font-bold">
            Print Document Viewer ({documents.length} dokumen · {paginatedPages.length} halaman)
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={paper}
            onChange={(e) => setPaper(e.target.value as PaperFormat)}
            className="rounded-lg bg-slate-800 border border-slate-700 px-3 py-1.5 text-xs text-slate-100"
          >
            {(Object.keys(PAPER_SPECS) as PaperFormat[]).map((k) => (
              <option key={k} value={k}>
                {PAPER_SPECS[k].label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3.5 py-1.5 text-xs font-bold"
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak Dokumen
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3.5 py-1.5 text-xs font-bold"
          >
            <FileDown className="h-3.5 w-3.5" />
            Export PDF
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

      {/* Paginated preview area */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-800/80">
        <div id="syspro-doc-print-area" className="space-y-6">
          {paginatedPages.map((pg, i) => (
            <section
              key={`${pg.doc.id}-${pg.pageNo}-${i}`}
              className={`${spec.widthClass} mx-auto bg-white text-slate-900 rounded-lg shadow-xl p-6 print:shadow-none print:rounded-none print:break-after-page`}
            >
              <div className="flex items-start justify-between border-b-2 border-slate-900 pb-3 mb-4">
                <div>
                  <h2 className="text-base font-extrabold uppercase tracking-wide">{pg.doc.title}</h2>
                  {pg.doc.subtitle && <p className="text-xs text-slate-600">{pg.doc.subtitle}</p>}
                </div>
                <div className="text-right text-xs">
                  {pg.doc.docNumber && <div className="font-mono font-bold">{pg.doc.docNumber}</div>}
                  {pg.doc.docDate && <div className="text-slate-600">{pg.doc.docDate}</div>}
                  <div className="text-[10px] text-slate-400">
                    Hal. {pg.pageNo} / {pg.totalPages}
                  </div>
                </div>
              </div>

              {pg.doc.meta && pg.doc.meta.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-4 text-xs bg-slate-50 p-2.5 rounded border border-slate-200">
                  {pg.doc.meta.map((m) => (
                    <div key={m.label}>
                      <span className="text-slate-500">{m.label}: </span>
                      <span className="font-semibold">{m.value}</span>
                    </div>
                  ))}
                </div>
              )}

              <table className="w-full text-xs border-collapse border border-slate-300">
                <thead className="bg-slate-100">
                  <tr>
                    {pg.doc.columns.map((c) => (
                      <th
                        key={c.key}
                        className={`border border-slate-300 px-2 py-1.5 font-bold ${
                          c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left'
                        }`}
                      >
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pg.rows.map((r, rIdx) => (
                    <tr key={rIdx}>
                      {pg.doc.columns.map((c) => (
                        <td
                          key={c.key}
                          className={`border border-slate-300 px-2 py-1.5 ${
                            c.align === 'right' ? 'text-right tabular-nums' : c.align === 'center' ? 'text-center' : 'text-left'
                          }`}
                        >
                          {r[c.key] ?? ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>

              {pg.pageNo === pg.totalPages && pg.doc.totals && pg.doc.totals.length > 0 && (
                <div className="mt-4 flex justify-end">
                  <div className="w-64 space-y-1 text-xs">
                    {pg.doc.totals.map((t) => (
                      <div
                        key={t.label}
                        className={`flex justify-between ${t.bold ? 'font-extrabold text-sm border-t border-slate-800 pt-1' : ''}`}
                      >
                        <span>{t.label}</span>
                        <span className="tabular-nums">{t.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {pg.doc.footerNote && (
                <p className="mt-5 pt-2 border-t border-dashed border-slate-300 text-[10px] text-slate-500">
                  {pg.doc.footerNote}
                </p>
              )}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
