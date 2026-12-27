import { lazy, Suspense, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarRange, FileText, Wallet } from 'lucide-react';
import { PrintDocumentViewer } from '../../components/common/PrintDocumentViewer';
import { MenuPermissionBanner, MenuPermissionProvider } from '../../components/common/MenuPermissionScope';
import { LoadingSpinner } from '../../components/ui';
import {
  buildCashRequestPrintDoc,
  buildMRPRunPrintDoc,
} from '../../components/backoffice/planning-dms/planningDmsPrintDocs';
import type { PrintableDocument } from '../../lib/documentPrintStandard';

const MRPCRPPlanningTab = lazy(() =>
  import('../../components/backoffice/planning-dms/MRPCRPPlanningTab').then((m) => ({
    default: m.MRPCRPPlanningTab,
  })),
);
const CashRequestTab = lazy(() =>
  import('../../components/backoffice/planning-dms/CashRequestTab').then((m) => ({
    default: m.CashRequestTab,
  })),
);
const DMSRevisionsTab = lazy(() =>
  import('../../components/backoffice/planning-dms/DMSRevisionsTab').then((m) => ({
    default: m.DMSRevisionsTab,
  })),
);

type PlanTab = 'mrp' | 'cashreq' | 'dms';
const VALID_TABS: PlanTab[] = ['mrp', 'cashreq', 'dms'];

export function ERPPlanningDMSHubPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = (searchParams.get('tab') || 'mrp').toLowerCase() as PlanTab;
  const activeTab: PlanTab = VALID_TABS.includes(raw) ? raw : 'mrp';
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);

  const setTab = (t: PlanTab) => {
    const next = new URLSearchParams(searchParams);
    if (t === 'mrp') next.delete('tab');
    else next.set('tab', t);
    setSearchParams(next, { replace: true });
  };

  return (
    <MenuPermissionProvider formName="frmERPPlanningDMS">
    <div className="space-y-4">
      <MenuPermissionBanner />
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/60 p-2.5 text-indigo-600 dark:text-indigo-300">
            <CalendarRange className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              Closed-Loop MRP, CRP, Cash Request &amp; DMS Revisions
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Perencanaan kebutuhan material &amp; kapasitas mesin (MRP/CRP), pengajuan kas dengan Budget Hard-Limit Gate, arsip dokumen terversi (DMS), serta thread catatan lintas dokumen.
            </p>
          </div>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1 text-xs font-bold">
          {[
            { id: 'mrp', label: '1. MRP & CRP Heatmap', icon: CalendarRange },
            { id: 'cashreq', label: '2. Cash Request & Budget Gate', icon: Wallet },
            { id: 'dms', label: '3. DMS & Catatan Dokumen', icon: FileText },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as PlanTab)}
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

      <Suspense fallback={<LoadingSpinner label="Memuat tab Perencanaan & DMS..." />}>
        {activeTab === 'mrp' && (
          <MRPCRPPlanningTab onPrintRun={(run) => setPrintDocs([buildMRPRunPrintDoc(run)])} />
        )}
        {activeTab === 'cashreq' && (
          <CashRequestTab onPrintCRQ={(crq) => setPrintDocs([buildCashRequestPrintDoc(crq)])} />
        )}
        {activeTab === 'dms' && <DMSRevisionsTab />}
      </Suspense>

      <PrintDocumentViewer
        open={printDocs !== null}
        documents={printDocs ?? []}
        defaultPaper={activeTab === 'cashreq' ? 'A5_LANDSCAPE' : 'A4_LANDSCAPE'}
        onClose={() => setPrintDocs(null)}
      />
    </div>
    </MenuPermissionProvider>
  );
}
