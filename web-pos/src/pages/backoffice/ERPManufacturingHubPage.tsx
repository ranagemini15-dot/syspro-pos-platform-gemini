import { lazy, Suspense, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Activity, ClipboardList, Layers, Wrench } from 'lucide-react';
import { PrintDocumentViewer } from '../../components/common/PrintDocumentViewer';
import { MenuPermissionBanner, MenuPermissionProvider } from '../../components/common/MenuPermissionScope';
import { LoadingSpinner } from '../../components/ui';
import { buildMWOPrintDoc, buildWOPrintDoc } from '../../components/backoffice/manufacturing/mfgPrintDocs';
import type { PrintableDocument } from '../../lib/documentPrintStandard';

const BOMRoutingTab = lazy(() =>
  import('../../components/backoffice/manufacturing/BOMRoutingTab').then((m) => ({ default: m.BOMRoutingTab })),
);
const WorkOrderLifecycleTab = lazy(() =>
  import('../../components/backoffice/manufacturing/WorkOrderLifecycleTab').then((m) => ({ default: m.WorkOrderLifecycleTab })),
);
const ShopFloorOEETab = lazy(() =>
  import('../../components/backoffice/manufacturing/ShopFloorOEETab').then((m) => ({ default: m.ShopFloorOEETab })),
);
const CMMSMaintenanceTab = lazy(() =>
  import('../../components/backoffice/manufacturing/CMMSMaintenanceTab').then((m) => ({ default: m.CMMSMaintenanceTab })),
);

type MfgTab = 'bom' | 'wo' | 'oee' | 'cmms';
const VALID_TABS: MfgTab[] = ['bom', 'wo', 'oee', 'cmms'];

export function ERPManufacturingHubPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = (searchParams.get('tab') || 'bom').toLowerCase() as MfgTab;
  const activeTab: MfgTab = VALID_TABS.includes(raw) ? raw : 'bom';
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);

  const setTab = (t: MfgTab) => {
    const next = new URLSearchParams(searchParams);
    if (t === 'bom') next.delete('tab');
    else next.set('tab', t);
    setSearchParams(next, { replace: true });
  };

  return (
    <MenuPermissionProvider formName="frmERPManufacturing">
    <div className="space-y-4">
      <MenuPermissionBanner />
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/60 p-2.5 text-indigo-600 dark:text-indigo-300">
            <Wrench className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              Manufaktur Core, Shop-Floor OEE &amp; Machine CMMS
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Multi-Level BOM &amp; Work Center, Siklus Work Order (WO → WOCI → WOR + WIP Variance), Pencatatan OEE Operator (`LBRF`), serta Preventive Maintenance &amp; MWO Mesin.
            </p>
          </div>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1 text-xs font-bold">
          {[
            { id: 'bom', label: '1. BOM & Work Center', icon: Layers },
            { id: 'wo', label: '2. Work Order (WOCI/WOR)', icon: ClipboardList },
            { id: 'oee', label: '3. Shop-Floor OEE (LBRF)', icon: Activity },
            { id: 'cmms', label: '4. Mesin & CMMS (PM/MWO)', icon: Wrench },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as MfgTab)}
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

      <Suspense fallback={<LoadingSpinner label="Memuat tab Manufaktur..." />}>
        {activeTab === 'bom' && <BOMRoutingTab />}
        {activeTab === 'wo' && <WorkOrderLifecycleTab onPrintWO={(wo) => setPrintDocs([buildWOPrintDoc(wo)])} />}
        {activeTab === 'oee' && <ShopFloorOEETab />}
        {activeTab === 'cmms' && <CMMSMaintenanceTab onPrintMWO={(m) => setPrintDocs([buildMWOPrintDoc(m)])} />}
      </Suspense>

      <PrintDocumentViewer
        open={printDocs !== null}
        documents={printDocs ?? []}
        defaultPaper={activeTab === 'cmms' ? 'A5_LANDSCAPE' : 'A4_PORTRAIT'}
        onClose={() => setPrintDocs(null)}
      />
    </div>
    </MenuPermissionProvider>
  );
}
