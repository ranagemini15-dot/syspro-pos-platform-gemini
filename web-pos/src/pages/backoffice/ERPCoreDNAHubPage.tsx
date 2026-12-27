import { lazy, Suspense, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Calculator, Layers, Tag, Warehouse } from 'lucide-react';
import { PrintDocumentViewer } from '../../components/common/PrintDocumentViewer';
import { MenuPermissionBanner, MenuPermissionProvider } from '../../components/common/MenuPermissionScope';
import { LoadingSpinner } from '../../components/ui';
import {
  buildAssemblyPrintDoc,
  buildStdCostRunPrintDoc,
} from '../../components/backoffice/core-dna/coreDnaPrintDocs';
import type { PrintableDocument } from '../../lib/documentPrintStandard';

const ProductLineMatrixTab = lazy(() =>
  import('../../components/backoffice/core-dna/ProductLineMatrixTab').then((m) => ({
    default: m.ProductLineMatrixTab,
  })),
);
const PricelistEngineTab = lazy(() =>
  import('../../components/backoffice/core-dna/PricelistEngineTab').then((m) => ({
    default: m.PricelistEngineTab,
  })),
);
const WarehouseGovernanceAssemblyTab = lazy(() =>
  import('../../components/backoffice/core-dna/WarehouseGovernanceAssemblyTab').then((m) => ({
    default: m.WarehouseGovernanceAssemblyTab,
  })),
);
const StandardCostReviewTab = lazy(() =>
  import('../../components/backoffice/core-dna/StandardCostReviewTab').then((m) => ({
    default: m.StandardCostReviewTab,
  })),
);

type DNATab = 'matrix' | 'pricelist' | 'warehouse' | 'stdcost';
const VALID_TABS: DNATab[] = ['matrix', 'pricelist', 'warehouse', 'stdcost'];

export function ERPCoreDNAHubPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = (searchParams.get('tab') || 'matrix').toLowerCase() as DNATab;
  const activeTab: DNATab = VALID_TABS.includes(raw) ? raw : 'matrix';
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);

  const setTab = (t: DNATab) => {
    const next = new URLSearchParams(searchParams);
    if (t === 'matrix') next.delete('tab');
    else next.set('tab', t);
    setSearchParams(next, { replace: true });
  };

  return (
    <MenuPermissionProvider formName="frmERPCoreDNA">
    <div className="space-y-4">
      <MenuPermissionBanner />
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/60 p-2.5 text-indigo-600 dark:text-indigo-300">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              ERP Core DNA &amp; Pricing — 44-Key Matrix, Pricelist Engine, Assembly &amp; Standard Cost
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pusat konfigurasi inti ERP modern: Sub-Account GL 3-Segmen, matriks 44-key Product Line, Pricelist Multi-Tier + Simulator, Tata Kelola Gudang &amp; Assembly/Kitting, serta Standard Cost Review &amp; Revaluasi HPP.
            </p>
          </div>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1 text-xs font-bold">
          {[
            { id: 'matrix', label: '1. 44-Key GL & Sub-Account', icon: Layers },
            { id: 'pricelist', label: '2. Pricelist Engine & Simulator', icon: Tag },
            { id: 'warehouse', label: '3. WH Governance & Assembly', icon: Warehouse },
            { id: 'stdcost', label: '4. Standard Cost Review (SCT)', icon: Calculator },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as DNATab)}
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

      <Suspense fallback={<LoadingSpinner label="Memuat tab Core DNA..." />}>
        {activeTab === 'matrix' && <ProductLineMatrixTab />}
        {activeTab === 'pricelist' && <PricelistEngineTab />}
        {activeTab === 'warehouse' && (
          <WarehouseGovernanceAssemblyTab
            onPrintAssembly={(asm) => setPrintDocs([buildAssemblyPrintDoc(asm)])}
          />
        )}
        {activeTab === 'stdcost' && (
          <StandardCostReviewTab
            onPrintRun={(run) => setPrintDocs([buildStdCostRunPrintDoc(run)])}
          />
        )}
      </Suspense>

      <PrintDocumentViewer
        open={printDocs !== null}
        documents={printDocs ?? []}
        defaultPaper={activeTab === 'stdcost' ? 'A4_LANDSCAPE' : 'A4_PORTRAIT'}
        onClose={() => setPrintDocs(null)}
      />
    </div>
    </MenuPermissionProvider>
  );
}
