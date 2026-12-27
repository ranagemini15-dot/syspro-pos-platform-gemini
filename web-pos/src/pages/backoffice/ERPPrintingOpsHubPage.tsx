import { lazy, Suspense, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowRightLeft, Calculator, PackageCheck } from 'lucide-react';
import { PrintDocumentViewer } from '../../components/common/PrintDocumentViewer';
import { MenuPermissionBanner, MenuPermissionProvider } from '../../components/common/MenuPermissionScope';
import { LoadingSpinner } from '../../components/ui';
import {
  buildPBPrintDoc,
  buildPrintEstimateDoc,
  buildRIUPrintDoc,
} from '../../components/backoffice/printing-ops/printingOpsPrintDocs';
import type { PrintableDocument } from '../../lib/documentPrintStandard';

const PrintingEstimatorTab = lazy(() =>
  import('../../components/backoffice/printing-ops/PrintingEstimatorTab').then((m) => ({
    default: m.PrintingEstimatorTab,
  })),
);
const InternalRequestPBTab = lazy(() =>
  import('../../components/backoffice/printing-ops/InternalRequestPBTab').then((m) => ({
    default: m.InternalRequestPBTab,
  })),
);
const UnplannedRIUTab = lazy(() =>
  import('../../components/backoffice/printing-ops/UnplannedRIUTab').then((m) => ({
    default: m.UnplannedRIUTab,
  })),
);

type PrnTab = 'estimator' | 'pb' | 'riu';
const VALID_TABS: PrnTab[] = ['estimator', 'pb', 'riu'];

export function ERPPrintingOpsHubPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = (searchParams.get('tab') || 'estimator').toLowerCase() as PrnTab;
  const activeTab: PrnTab = VALID_TABS.includes(raw) ? raw : 'estimator';
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);

  const setTab = (t: PrnTab) => {
    const next = new URLSearchParams(searchParams);
    if (t === 'estimator') next.delete('tab');
    else next.set('tab', t);
    setSearchParams(next, { replace: true });
  };

  return (
    <MenuPermissionProvider formName="frmERPPrintingOps">
    <div className="space-y-4">
      <MenuPermissionBanner />
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/60 p-2.5 text-indigo-600 dark:text-indigo-300">
            <Calculator className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              Estimasi Cetak Buku, Permintaan Barang (`PB`) &amp; Unplanned (`RIU`)
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Kalkulator HPP Cetak modular (plano, imposisi, plate, BOP/BTKL, finishing → 1-klik SQ), Permintaan &amp; Packing Internal (`PB`), serta Receipt/Issue Unplanned (`RIU`) &amp; Sample.
            </p>
          </div>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1 text-xs font-bold">
          {[
            { id: 'estimator', label: '1. Kalkulator Cetak Buku', icon: Calculator },
            { id: 'pb', label: '2. Permintaan & Packing (PB)', icon: PackageCheck },
            { id: 'riu', label: '3. Unplanned & Sample (RIU)', icon: ArrowRightLeft },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as PrnTab)}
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

      <Suspense fallback={<LoadingSpinner label="Memuat tab Estimasi & Operasi..." />}>
        {activeTab === 'estimator' && (
          <PrintingEstimatorTab onPrintEstimate={(e) => setPrintDocs([buildPrintEstimateDoc(e)])} />
        )}
        {activeTab === 'pb' && (
          <InternalRequestPBTab onPrintPB={(pb) => setPrintDocs([buildPBPrintDoc(pb)])} />
        )}
        {activeTab === 'riu' && (
          <UnplannedRIUTab onPrintRIU={(r) => setPrintDocs([buildRIUPrintDoc(r)])} />
        )}
      </Suspense>

      <PrintDocumentViewer
        open={printDocs !== null}
        documents={printDocs ?? []}
        defaultPaper={activeTab === 'estimator' ? 'A4_LANDSCAPE' : 'A4_PORTRAIT'}
        onClose={() => setPrintDocs(null)}
      />
    </div>
    </MenuPermissionProvider>
  );
}
