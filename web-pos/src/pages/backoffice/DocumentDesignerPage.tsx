import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Eye,
  Palette,
  Printer,
  RotateCcw,
  Save,
  Search,
  Sparkles,
} from 'lucide-react';
import { backofficeApi } from '../../lib/backofficeApi';
import { useAuthStore } from '../../store/authStore';
import { useBrandingStore } from '../../store/brandingStore';
import {
  formatPrintTimestampWIB,
  resolveDocumentLetterhead,
  type PaperFormat,
} from '../../lib/documentPrintStandard';
import {
  applyTemplateConfigToDocument,
  DOCUMENT_TEMPLATE_CATALOG,
  findDocumentTemplateDef,
  resolveEffectiveLetterheadDesign,
  type DocumentTemplateCategory,
  type DocumentTemplateConfig,
} from '../../lib/documentTemplateEngine';
import { PrintableDocumentPage } from '../../components/common/PrintableDocumentPage';
import { DocumentTemplateEditorPanel } from '../../components/backoffice/designer/DocumentTemplateEditorPanel';
import { useDocumentPrintStudio } from '../../hooks/useDocumentPrintStudio';

const CATEGORIES: ('ALL' | DocumentTemplateCategory)[] = [
  'ALL',
  'Kop Surat Global',
  'Acara & Wisata Quran',
  'Supply Chain & Gudang',
  'Penjualan & Kasir',
];

function cloneConfig(cfg: DocumentTemplateConfig): DocumentTemplateConfig {
  return JSON.parse(JSON.stringify(cfg)) as DocumentTemplateConfig;
}

export function DocumentDesignerPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const scopes = useAuthStore((s) => s.scopes);
  const activeOutlet = useAuthStore((s) => s.activeOutlet);
  const branding = useBrandingStore((s) => s.branding);
  const { openPrintStudio, PrintStudioPortal } = useDocumentPrintStudio();

  const initialDoc = searchParams.get('doc')?.toUpperCase() || 'GLOBAL_LETTERHEAD';
  const [selectedDocType, setSelectedDocType] = useState<string>(
    findDocumentTemplateDef(initialDoc)?.docType || 'GLOBAL_LETTERHEAD',
  );
  const [searchText, setSearchText] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | DocumentTemplateCategory>('ALL');
  const [previewZoom, setPreviewZoom] = useState<number>(75);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmRevertOpen, setConfirmRevertOpen] = useState(false);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 4000);
  };

  const { data: org } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    staleTime: 60_000,
  });

  const { data: savedTemplates = [], isLoading } = useQuery({
    queryKey: ['bo-document-templates'],
    queryFn: backofficeApi.listDocumentTemplates,
    staleTime: 30_000,
  });

  const savedMap = useMemo(() => {
    const m = new Map<string, (typeof savedTemplates)[number]>();
    for (const row of savedTemplates) {
      m.set(row.doc_type.toUpperCase(), row);
    }
    return m;
  }, [savedTemplates]);

  const currentDef = useMemo(
    () => findDocumentTemplateDef(selectedDocType) ?? DOCUMENT_TEMPLATE_CATALOG[0],
    [selectedDocType],
  );

  const savedCurrent = savedMap.get(currentDef.docType);
  const savedGlobal = savedMap.get('GLOBAL_LETTERHEAD');

  const buildInitialDraft = (docType: string): DocumentTemplateConfig => {
    const def = findDocumentTemplateDef(docType) ?? DOCUMENT_TEMPLATE_CATALOG[0];
    const saved = savedMap.get(def.docType);
    if (saved?.config_json) {
      return cloneConfig({
        ...def.defaultConfig,
        ...saved.config_json,
        letterhead: saved.config_json.letterhead
          ? { ...(def.defaultConfig.letterhead ?? {}), ...saved.config_json.letterhead }
          : def.defaultConfig.letterhead
            ? { ...def.defaultConfig.letterhead }
            : undefined,
      });
    }
    return cloneConfig(def.defaultConfig);
  };

  const [draft, setDraft] = useState<DocumentTemplateConfig>(() => buildInitialDraft(selectedDocType));

  // Sync draft whenever selected document or server data refreshes
  useEffect(() => {
    setDraft(buildInitialDraft(selectedDocType));
  }, [selectedDocType, savedTemplates]);

  const selectDoc = (docType: string) => {
    setSelectedDocType(docType);
    setSearchParams({ doc: docType }, { replace: true });
  };

  const filteredCatalog = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return DOCUMENT_TEMPLATE_CATALOG.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.docType.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [searchText, categoryFilter]);

  const saveMutation = useMutation({
    mutationFn: () =>
      backofficeApi.saveDocumentTemplate(currentDef.docType, {
        template_name: currentDef.name,
        config_json: draft,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['bo-document-templates'] });
      showToast('ok', `Template "${currentDef.name}" berhasil disimpan dan langsung aktif di seluruh cetakan!`);
    },
    onError: (err: unknown) => {
      showToast('err', err instanceof Error ? err.message : 'Gagal menyimpan template dokumen');
    },
  });

  const revertMutation = useMutation({
    mutationFn: () => backofficeApi.resetDocumentTemplate(currentDef.docType),
    onSuccess: async () => {
      setConfirmRevertOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['bo-document-templates'] });
      setDraft(cloneConfig(currentDef.defaultConfig));
      showToast('ok', `Template "${currentDef.name}" telah dikembalikan ke template standar awal sistem.`);
    },
    onError: (err: unknown) => {
      setConfirmRevertOpen(false);
      showToast('err', err instanceof Error ? err.message : 'Gagal mengembalikan template awal');
    },
  });

  const scopedBranchId = useMemo(
    () => scopes?.find((sc) => sc.branch_id && sc.branch_id > 0)?.branch_id ?? undefined,
    [scopes],
  );
  const scopedEntityId = useMemo(
    () => scopes?.find((sc) => sc.entity_id && sc.entity_id > 0)?.entity_id ?? undefined,
    [scopes],
  );

  const liveLetterhead = useMemo(
    () =>
      resolveDocumentLetterhead(org, branding, {
        outletId: activeOutlet?.outlet_id ?? undefined,
        outletCode: activeOutlet?.outlet_code ?? undefined,
        branchId: activeOutlet?.branch_id ?? scopedBranchId,
        entityId: scopedEntityId,
      }),
    [org, branding, activeOutlet, scopedBranchId, scopedEntityId],
  );

  const globalLetterheadDesign = useMemo(
    () =>
      resolveEffectiveLetterheadDesign(
        currentDef.isGlobalLetterhead ? draft : savedGlobal?.config_json,
        undefined,
      ),
    [currentDef.isGlobalLetterhead, draft, savedGlobal],
  );

  const livePreview = useMemo(() => {
    const sample = currentDef.buildSampleDoc();
    if (currentDef.isGlobalLetterhead) {
      return applyTemplateConfigToDocument(sample, undefined, draft);
    }
    return applyTemplateConfigToDocument(sample, draft, savedGlobal?.config_json);
  }, [currentDef, draft, savedGlobal]);

  const effectivePaper: PaperFormat =
    livePreview.doc.preferredPaper || draft.preferredPaper || currentDef.defaultConfig.preferredPaper || 'A4_PORTRAIT';
  const effectiveDensity = draft.density || currentDef.defaultConfig.density || 'normal';

  const handleTestPrint = () => {
    openPrintStudio(
      {
        ...livePreview.doc,
        letterhead: liveLetterhead,
      },
      { defaultPaper: effectivePaper },
    );
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-11 w-11 rounded-xl bg-indigo-600/10 border border-indigo-500/20 flex items-center justify-center shrink-0">
              <Palette className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div>
              <h1 className="text-lg font-black text-slate-900 dark:text-white tracking-tight">
                Desainer Dokumen &amp; Template Cetak
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-2xl">
                Pilih dokumen yang ingin disesuaikan (Kop Surat, Judul, Kepada Yth., Kotak Perihal, Kolom TTD, dan
                Footer) tanpa hardcoding. Perubahan langsung berlaku di Print Studio dan bisa{' '}
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  dikembalikan ke template awal (Revert)
                </span>{' '}
                kapan saja.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTestPrint}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              <Printer className="h-3.5 w-3.5" />
              Uji Cetak / PDF
            </button>

            <button
              type="button"
              onClick={() => {
                if (savedCurrent) {
                  setConfirmRevertOpen(true);
                } else {
                  setDraft(cloneConfig(currentDef.defaultConfig));
                  showToast('ok', 'Draft lokal dikembalikan ke template standar awal.');
                }
              }}
              disabled={revertMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 px-3.5 py-2 text-xs font-bold text-amber-800 dark:text-amber-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Kembalikan ke Template Awal
            </button>

            <button
              type="button"
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 px-4 py-2 text-xs font-bold text-white shadow-sm"
            >
              <Save className="h-3.5 w-3.5" />
              {saveMutation.isPending ? 'Menyimpan...' : 'Simpan Template'}
            </button>
          </div>
        </div>

        {toast && (
          <div
            className={`mt-3 rounded-xl px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 ${
              toast.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {toast.text}
          </div>
        )}

        {/* Document Picker Bar: Search + Dropdown + Category Chips */}
        <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-4">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Cari Dokumen
              </label>
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Ketik: Wisata Quran, GA, PO, GRN, Kop..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="lg:col-span-5">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Pilih Template Dokumen ({filteredCatalog.length} tersedia)
              </label>
              <select
                value={currentDef.docType}
                onChange={(e) => selectDoc(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
              >
                {filteredCatalog.map((item) => {
                  const isCustom = savedMap.has(item.docType);
                  return (
                    <option key={item.docType} value={item.docType}>
                      [{item.category}] {item.name} {isCustom ? '★ (Kustom)' : '(Standar)'}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="lg:col-span-3 flex items-center justify-between lg:justify-end gap-2">
              {savedCurrent ? (
                <div className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-[11px]">
                  <div className="font-extrabold text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5" />
                    Template Kustom Aktif
                  </div>
                  <div className="text-[10px] text-emerald-700/80 dark:text-emerald-400">
                    Diubah oleh {savedCurrent.updated_by || 'Admin'}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-[11px]">
                  <div className="font-bold text-slate-700 dark:text-slate-200">Template Standar Sistem</div>
                  <div className="text-[10px] text-slate-500">
                    {isLoading ? 'Memuat status...' : 'Belum ada kustomisasi'}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                  categoryFilter === cat
                    ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                }`}
              >
                {cat === 'ALL' ? 'Semua Kategori' : cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Split Workspace: Left Editor + Right Live WYSIWYG Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left Editor Panel */}
        <div className="xl:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
          <div className="mb-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              {currentDef.docType}
            </div>
            <div className="text-sm font-black text-slate-900 dark:text-white">{currentDef.name}</div>
            <p className="text-[11px] text-slate-500 mt-0.5">{currentDef.description}</p>
          </div>

          <DocumentTemplateEditorPanel
            def={currentDef}
            draft={draft}
            globalLetterhead={globalLetterheadDesign}
            onChange={setDraft}
          />
        </div>

        {/* Right Real-Time Preview Panel */}
        <div className="xl:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-900 text-white overflow-hidden shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-950 border-b border-slate-800">
            <div className="flex items-center gap-2 text-xs font-bold">
              <Eye className="h-4 w-4 text-emerald-400" />
              Pratinjau Real-Time (WYSIWYG)
              <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                {effectivePaper}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={previewZoom}
                onChange={(e) => setPreviewZoom(Number(e.target.value))}
                className="rounded-lg bg-slate-800 border border-slate-700 px-2 py-1 text-[11px] text-slate-200"
              >
                <option value={60}>Zoom 60%</option>
                <option value={75}>Zoom 75%</option>
                <option value={85}>Zoom 85%</option>
                <option value={100}>Zoom 100%</option>
              </select>
            </div>
          </div>

          <div className="overflow-auto p-5 bg-slate-800/90 max-h-[82vh]">
            <div style={{ zoom: `${previewZoom}%` }}>
              <PrintableDocumentPage
                doc={livePreview.doc}
                letterhead={liveLetterhead}
                letterheadDesign={livePreview.letterheadDesign}
                paper={effectivePaper}
                density={effectiveDensity}
                showLetterhead={livePreview.letterheadDesign.showLetterhead !== false}
                showSignatures={draft.showSignatures !== false}
                pageNo={1}
                totalPages={1}
                isVeryLastPage={true}
                rows={livePreview.doc.rows}
                printedBy={user?.user_name || 'Administrator'}
                printedAtWIB={formatPrintTimestampWIB()}
                auditFooterLabel={livePreview.auditFooterLabel}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Revert Confirmation Modal */}
      {confirmRevertOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-amber-100 dark:bg-amber-950/60 flex items-center justify-center shrink-0">
                <RotateCcw className="h-5 w-5 text-amber-700 dark:text-amber-300" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                  Kembalikan ke Template Standar Awal?
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  Seluruh kustomisasi untuk <strong>{currentDef.name}</strong> akan dihapus dan dikembalikan 100% ke
                  desain bawaan sistem SYSPro.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRevertOpen(false)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={revertMutation.isPending}
                onClick={() => revertMutation.mutate()}
                className="rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 text-xs font-bold"
              >
                {revertMutation.isPending ? 'Mengembalikan...' : 'Ya, Kembalikan ke Awal'}
              </button>
            </div>
          </div>
        </div>
      )}

      {PrintStudioPortal}
    </div>
  );
}
