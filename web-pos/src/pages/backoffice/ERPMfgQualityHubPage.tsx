import { lazy, Suspense, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ClipboardCheck, GitBranch, Layers, ShieldCheck } from 'lucide-react';
import { PrintDocumentViewer } from '../../components/common/PrintDocumentViewer';
import { MenuPermissionBanner, MenuPermissionProvider } from '../../components/common/MenuPermissionScope';
import { LoadingSpinner } from '../../components/ui';
import {
  buildQMSInspectionPrintDoc,
  buildQMSNCRPrintDoc,
  buildSimulatedPickListPrintDoc,
} from '../../components/backoffice/mfg-quality/mfgQualityPrintDocs';
import type { PrintableDocument } from '../../lib/documentPrintStandard';

const PrintingRateMastersTab = lazy(() =>
  import('../../components/backoffice/mfg-quality/PrintingRateMastersTab').then((m) => ({
    default: m.PrintingRateMastersTab,
  })),
);
const BOMAdvancedParetoTab = lazy(() =>
  import('../../components/backoffice/mfg-quality/BOMAdvancedParetoTab').then((m) => ({
    default: m.BOMAdvancedParetoTab,
  })),
);
const CMMSTemplateMeterTab = lazy(() =>
  import('../../components/backoffice/mfg-quality/CMMSTemplateMeterTab').then((m) => ({
    default: m.CMMSTemplateMeterTab,
  })),
);
const QMSInspectionNCRTab = lazy(() =>
  import('../../components/backoffice/mfg-quality/QMSInspectionNCRTab').then((m) => ({
    default: m.QMSInspectionNCRTab,
  })),
);

type MqTab = 'rates' | 'bom' | 'cmms' | 'qms';
const VALID_TABS: MqTab[] = ['rates', 'bom', 'cmms', 'qms'];

export function ERPMfgQualityHubPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = (searchParams.get('tab') || 'rates').toLowerCase() as MqTab;
  const activeTab: MqTab = VALID_TABS.includes(raw) ? raw : 'rates';
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);

  const setTab = (t: MqTab) => {
    const next = new URLSearchParams(searchParams);
    if (t === 'rates') next.delete('tab');
    else next.set('tab', t);
    setSearchParams(next, { replace: true });
  };

  return (
    <MenuPermissionProvider formName="frmERPMfgQuality">
    <div className="space-y-4">
      <MenuPermissionBanner />
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/60 p-2.5 text-indigo-600 dark:text-indigo-300">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              Tarif Cetak, BOM Lanjut, CMMS Pro &amp; Quality Management (QMS)
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Master tarif kertas/plate/imposisi/finishing/BOP/MOQ, Where-Used &amp; Simulated Pick List + Pareto Downtime, PM Checklist &amp; Meter Trigger, serta Inspeksi IQC/IPQC/FQC &amp; NCR/CAPA.
            </p>
          </div>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1 text-xs font-bold">
          {[
            { id: 'rates', label: '1. Master Tarif Cetak', icon: Layers },
            { id: 'bom', label: '2. BOM Lanjut & Pareto', icon: GitBranch },
            { id: 'cmms', label: '3. CMMS Pro & Meter', icon: ClipboardCheck },
            { id: 'qms', label: '4. QMS & NCR/CAPA', icon: ShieldCheck },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as MqTab)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <Suspense fallback={<LoadingSpinner label="Memuat tab Tarif Cetak, CMMS & QMS..." />}>
        {activeTab === 'rates' && <PrintingRateMastersTab />}
        {activeTab === 'bom' && (
          <BOMAdvancedParetoTab
            onPrintSimPick={(label, qty, rows) => setPrintDocs([buildSimulatedPickListPrintDoc(label, qty, rows)])}
          />
        )}
        {activeTab === 'cmms' && <CMMSTemplateMeterTab />}
        {activeTab === 'qms' && (
          <QMSInspectionNCRTab
            onPrintInspection={(i) => setPrintDocs([buildQMSInspectionPrintDoc(i)])}
            onPrintNCR={(n) => setPrintDocs([buildQMSNCRPrintDoc(n)])}
          />
        )}
      </Suspense>

      <PrintDocumentViewer
        open={printDocs !== null}
        documents={printDocs ?? []}
        defaultPaper="A4_PORTRAIT"
        onClose={() => setPrintDocs(null)}
      />
    </div>
    </MenuPermissionProvider>
  );
}
