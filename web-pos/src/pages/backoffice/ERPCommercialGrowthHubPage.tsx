import { lazy, Suspense, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Award, Briefcase, QrCode, TrendingUp } from 'lucide-react';
import { PrintDocumentViewer } from '../../components/common/PrintDocumentViewer';
import { MenuPermissionBanner, MenuPermissionProvider } from '../../components/common/MenuPermissionScope';
import { LoadingSpinner } from '../../components/ui';
import {
  buildBOQPrintDoc,
  buildQRLabelSheetPrintDoc,
  buildRoyaltyRunPrintDoc,
} from '../../components/backoffice/commercial-growth/commercialGrowthPrintDocs';
import type { PrintableDocument } from '../../lib/documentPrintStandard';

const ProjectBOQTab = lazy(() =>
  import('../../components/backoffice/commercial-growth/ProjectBOQTab').then((m) => ({
    default: m.ProjectBOQTab,
  })),
);
const SalesPlanFunnelTab = lazy(() =>
  import('../../components/backoffice/commercial-growth/SalesPlanFunnelTab').then((m) => ({
    default: m.SalesPlanFunnelTab,
  })),
);
const RoyaltyIncentiveTab = lazy(() =>
  import('../../components/backoffice/commercial-growth/RoyaltyIncentiveTab').then((m) => ({
    default: m.RoyaltyIncentiveTab,
  })),
);
const SmartLogisticsQRTab = lazy(() =>
  import('../../components/backoffice/commercial-growth/SmartLogisticsQRTab').then((m) => ({
    default: m.SmartLogisticsQRTab,
  })),
);

type CgTab = 'project' | 'funnel' | 'royalty' | 'logistics';
const VALID_TABS: CgTab[] = ['project', 'funnel', 'royalty', 'logistics'];

export function ERPCommercialGrowthHubPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = (searchParams.get('tab') || 'project').toLowerCase() as CgTab;
  const activeTab: CgTab = VALID_TABS.includes(raw) ? raw : 'project';
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);

  const setTab = (t: CgTab) => {
    const next = new URLSearchParams(searchParams);
    if (t === 'project') next.delete('tab');
    else next.set('tab', t);
    setSearchParams(next, { replace: true });
  };

  return (
    <MenuPermissionProvider formName="frmERPCommercialGrowth">
    <div className="space-y-4">
      <MenuPermissionBanner />
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/60 p-2.5 text-indigo-600 dark:text-indigo-300">
            <TrendingUp className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              Project/BOQ, Sales Plan/Funnel, Royalti &amp; Smart Logistics
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Proyek &amp; BOQ → 1-Klik PR, Target CSV &amp; Funnel Pipeline, Mesin Royalti Penulis &amp; Insentif Bertingkat, serta Sub-Lokasi &amp; Batch QR Label Smart Logistics.
            </p>
          </div>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1 text-xs font-bold">
          {[
            { id: 'project', label: '1. Project & BOQ → PR', icon: Briefcase },
            { id: 'funnel', label: '2. Sales Plan & Funnel', icon: TrendingUp },
            { id: 'royalty', label: '3. Royalti & Insentif', icon: Award },
            { id: 'logistics', label: '4. Smart Logistics QR', icon: QrCode },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as CgTab)}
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

      <Suspense fallback={<LoadingSpinner label="Memuat tab Commercial Growth..." />}>
        {activeTab === 'project' && <ProjectBOQTab onPrintBOQ={(boq) => setPrintDocs([buildBOQPrintDoc(boq)])} />}
        {activeTab === 'funnel' && <SalesPlanFunnelTab />}
        {activeTab === 'royalty' && <RoyaltyIncentiveTab onPrintRoyaltyRun={(run) => setPrintDocs([buildRoyaltyRunPrintDoc(run)])} />}
        {activeTab === 'logistics' && <SmartLogisticsQRTab onPrintQRLabels={(labels) => setPrintDocs([buildQRLabelSheetPrintDoc(labels)])} />}
      </Suspense>

      <PrintDocumentViewer
        open={printDocs !== null}
        documents={printDocs ?? []}
        defaultPaper={activeTab === 'royalty' ? 'A4_LANDSCAPE' : 'A4_PORTRAIT'}
        onClose={() => setPrintDocs(null)}
      />
    </div>
    </MenuPermissionProvider>
  );
}
