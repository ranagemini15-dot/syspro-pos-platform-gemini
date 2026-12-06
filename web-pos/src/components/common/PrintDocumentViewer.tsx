import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { FileDown, Palette, Printer, X } from 'lucide-react';
import { backofficeApi } from '../../lib/backofficeApi';
import { isAdminOrDeveloperRole, isSupplierRole, resolveSessionRoleId } from '../../lib/roleAccess';
import { useAuthStore } from '../../store/authStore';
import { useBrandingStore } from '../../store/brandingStore';
import {
  formatPrintTimestampWIB,
  loadPrintStudioPrefs,
  mergeDocumentLetterhead,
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
import {
  applyTemplateConfigToDocument,
  type DocumentTemplateConfig,
  type LetterheadDesignConfig,
} from '../../lib/documentTemplateEngine';
import { PAPER_SPECS, PrintableDocumentPage } from './PrintableDocumentPage';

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

/**
 * SYSPro Enterprise Standard Document Print Engine:
 * - Unified preview & print/PDF studio across Backoffice, SCM, Reports & B2B Supplier Portal
 * - Automatically applies live tenant customizations saved in Desainer Dokumen (t_doc_print_template)
 * - Clean Organization Letterhead (Branch -> Entity -> Tenant -> Outlet) without hardcoded badges
 * - Native vector QR Code, Highlighted Callouts, Density control, Keyboard shortcuts (Esc / Ctrl+P)
 */
export function PrintDocumentViewer({
  open,
  documents,
  defaultPaper = 'A4_PORTRAIT',
  onClose,
}: PrintDocumentViewerProps) {
  const initialPrefs = useMemo(loadPrintStudioPrefs, []);

  const branding = useBrandingStore((s) => s.branding);
  const user = useAuthStore((s) => s.user);
  const role = useAuthStore((s) => s.role);
  const scopes = useAuthStore((s) => s.scopes);
  const activeOutlet = useAuthStore((s) => s.activeOutlet);

  const roleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  const isSupplier = isSupplierRole(roleId);
  const canDesignDocs = isAdminOrDeveloperRole(roleId);

  const { data: org } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    enabled: open && !isSupplier,
    staleTime: 60_000,
  });

  const { data: savedTemplates = [] } = useQuery({
    queryKey: ['bo-document-templates'],
    queryFn: backofficeApi.listDocumentTemplates,
    enabled: open && !isSupplier,
    staleTime: 60_000,
  });

  const templateMap = useMemo(() => {
    const map = new Map<string, DocumentTemplateConfig>();
    for (const tpl of savedTemplates) {
      if (tpl.is_active && tpl.doc_type) {
        map.set(tpl.doc_type.toUpperCase(), tpl.config_json ?? {});
      }
    }
    return map;
  }, [savedTemplates]);

  const resolvedEntries = useMemo(() => {
    const globalCfg = templateMap.get('GLOBAL_LETTERHEAD');
    return documents.map((rawDoc) => {
      const key = rawDoc.templateKey?.toUpperCase();
      const docCfg = key ? templateMap.get(key) : undefined;
      return applyTemplateConfigToDocument(rawDoc, docCfg, globalCfg);
    });
  }, [documents, templateMap]);

  const suggestedPaper = useMemo(
    () =>
      resolveSuggestedPaper(
        resolvedEntries.map((e) => e.doc),
        defaultPaper,
      ),
    [resolvedEntries, defaultPaper],
  );

  const [paper, setPaper] = useState<PaperFormat>(suggestedPaper);
  const [showLetterhead, setShowLetterhead] = useState(initialPrefs.showLetterhead);
  const [showSignatures, setShowSignatures] = useState(initialPrefs.showSignatures);
  const [density, setDensity] = useState<PrintDensity>(initialPrefs.density);
  const [previewZoom, setPreviewZoom] = useState<number>(suggestedPaper === 'A4_LANDSCAPE' ? 85 : 100);

  useEffect(() => {
    if (!open) return;
    setPaper(suggestedPaper);
    setPreviewZoom(suggestedPaper === 'A4_LANDSCAPE' ? 85 : 100);
  }, [open, suggestedPaper]);

  useEffect(() => {
    savePrintStudioPrefs({ showLetterhead, showSignatures, density });
  }, [showLetterhead, showSignatures, density]);

  const scopedBranchId = useMemo(
    () => scopes?.find((sc) => sc.branch_id && sc.branch_id > 0)?.branch_id ?? undefined,
    [scopes],
  );
  const scopedEntityId = useMemo(
    () => scopes?.find((sc) => sc.entity_id && sc.entity_id > 0)?.entity_id ?? undefined,
    [scopes],
  );

  const fallbackLetterhead = useMemo(
    () =>
      resolveDocumentLetterhead(isSupplier ? undefined : org, branding, {
        outletId: activeOutlet?.outlet_id ?? undefined,
        outletCode: activeOutlet?.outlet_code ?? undefined,
        branchId: activeOutlet?.branch_id ?? scopedBranchId,
        entityId: scopedEntityId,
      }),
    [isSupplier, org, branding, activeOutlet, scopedBranchId, scopedEntityId],
  );

  const printedAtWIB = useMemo(() => formatPrintTimestampWIB(), [open]);
  const printedBy = user?.user_name || (isSupplier ? 'Mitra Supplier' : 'Operator Backoffice');

  const triggerPrintWithFileName = useCallback(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const prevTitle = document.title;
    const first = resolvedEntries[0]?.doc;
    const cleanName = sanitizePrintFileName(
      first?.pdfFileName || (first?.docNumber ? `${first.docNumber}_${first.title}` : first?.title),
    );
    document.title = cleanName;
    const restore = () => {
      document.title = prevTitle;
      window.removeEventListener('afterprint', restore);
    };
    window.addEventListener('afterprint', restore);
    window.print();
    window.setTimeout(restore, 1500);
  }, [resolvedEntries]);

  const paginatedPages = useMemo(() => {
    const spec = PAPER_SPECS[paper];
    const budget = density === 'compact' ? spec.compactRowsPerPage : spec.rowsPerPage;
    const pages: {
      doc: PrintableDocument;
      letterhead: DocumentLetterhead;
      letterheadDesign: LetterheadDesignConfig;
      auditFooterLabel: string;
      pageNo: number;
      totalPages: number;
      rows: Record<string, string | number>[];
    }[] = [];

    for (const entry of resolvedEntries) {
      const mergedLetterhead = mergeDocumentLetterhead(fallbackLetterhead, entry.doc.letterhead);
      const totalPages = Math.max(1, Math.ceil(entry.doc.rows.length / budget));
      for (let p = 0; p < totalPages; p++) {
        pages.push({
          doc: entry.doc,
          letterhead: mergedLetterhead,
          letterheadDesign: entry.letterheadDesign,
          auditFooterLabel: entry.auditFooterLabel,
          pageNo: p + 1,
          totalPages,
          rows: entry.doc.rows.slice(p * budget, (p + 1) * budget),
        });
      }
    }
    return pages;
  }, [resolvedEntries, paper, density, fallbackLetterhead]);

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
  const firstTemplateKey = documents[0]?.templateKey || 'GLOBAL_LETTERHEAD';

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
            <div className="text-sm font-extrabold leading-tight">SYSPro Document Print Studio</div>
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

          {canDesignDocs && (
            <a
              href={`/backoffice/document-designer?doc=${encodeURIComponent(firstTemplateKey)}`}
              target="_blank"
              rel="noreferrer"
              title="Buka Desainer Dokumen untuk ubah template & Kop Surat tanpa coding"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 px-3 py-1.5 text-xs font-semibold text-amber-300"
            >
              <Palette className="h-3.5 w-3.5" />
              Desain Template
            </a>
          )}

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
          style={{ zoom: `${previewZoom}%` }}
        >
          {paginatedPages.map((pg, i) => (
            <PrintableDocumentPage
              key={`${pg.doc.id}-${pg.pageNo}-${i}`}
              doc={pg.doc}
              letterhead={pg.letterhead}
              letterheadDesign={pg.letterheadDesign}
              paper={paper}
              density={density}
              showLetterhead={showLetterhead}
              showSignatures={showSignatures}
              pageNo={pg.pageNo}
              totalPages={pg.totalPages}
              isVeryLastPage={i === paginatedPages.length - 1}
              rows={pg.rows}
              printedBy={printedBy}
              printedAtWIB={printedAtWIB}
              auditFooterLabel={pg.auditFooterLabel}
            />
          ))}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(viewerNode, document.body) : viewerNode;
}
