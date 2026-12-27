import { lazy, Suspense, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Banknote, Building2, Coins, FileSpreadsheet } from 'lucide-react';
import { PrintDocumentViewer } from '../../components/common/PrintDocumentViewer';
import { MenuPermissionBanner, MenuPermissionProvider } from '../../components/common/MenuPermissionScope';
import { LoadingSpinner } from '../../components/ui';
import {
  buildCashAdvancePrintDoc,
  buildCashFlowReportPrintDoc,
  buildFADeprRunPrintDoc,
  buildRosettaReportPrintDoc,
} from '../../components/backoffice/finance-enterprise/financeEnterprisePrintDocs';
import type { PrintableDocument } from '../../lib/documentPrintStandard';

const FixedAssetsTab = lazy(() =>
  import('../../components/backoffice/finance-enterprise/FixedAssetsTab').then((m) => ({
    default: m.FixedAssetsTab,
  })),
);
const MultiCurrencyForexTab = lazy(() =>
  import('../../components/backoffice/finance-enterprise/MultiCurrencyForexTab').then((m) => ({
    default: m.MultiCurrencyForexTab,
  })),
);
const TreasuryCrossBudgetTab = lazy(() =>
  import('../../components/backoffice/finance-enterprise/TreasuryCrossBudgetTab').then((m) => ({
    default: m.TreasuryCrossBudgetTab,
  })),
);
const CashFlowRosettaTab = lazy(() =>
  import('../../components/backoffice/finance-enterprise/CashFlowRosettaTab').then((m) => ({
    default: m.CashFlowRosettaTab,
  })),
);

type FeTab = 'assets' | 'currency' | 'treasury' | 'cashflow';
const VALID_TABS: FeTab[] = ['assets', 'currency', 'treasury', 'cashflow'];

export function ERPFinanceEnterpriseHubPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = (searchParams.get('tab') || 'assets').toLowerCase() as FeTab;
  const activeTab: FeTab = VALID_TABS.includes(raw) ? raw : 'assets';
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);

  const setTab = (t: FeTab) => {
    const next = new URLSearchParams(searchParams);
    if (t === 'assets') next.delete('tab');
    else next.set('tab', t);
    setSearchParams(next, { replace: true });
  };

  return (
    <MenuPermissionProvider formName="frmERPFinanceEnterprise">
    <div className="space-y-4">
      <MenuPermissionBanner />
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/60 p-2.5 text-indigo-600 dark:text-indigo-300">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              Finance Enterprise: Fixed Assets, Multi-Currency, Treasury &amp; Rosetta
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Siklus Aset Tetap &amp; Penyusutan Otomatis GL, Master Kurs &amp; Forex Revaluation, Bon Sementara / Dropping &amp; Cross-Budget, serta Arus Kas Direct/Indirect &amp; Rosetta Mapper.
            </p>
          </div>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1 text-xs font-bold">
          {[
            { id: 'assets', label: '1. Fixed Assets (FA/DEP)', icon: Building2 },
            { id: 'currency', label: '2. Multi-Currency & Forex', icon: Coins },
            { id: 'treasury', label: '3. Bon Sementara & Cross-Budget', icon: Banknote },
            { id: 'cashflow', label: '4. Arus Kas & Rosetta', icon: FileSpreadsheet },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as FeTab)}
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

      <Suspense fallback={<LoadingSpinner label="Memuat tab Finance Enterprise..." />}>
        {activeTab === 'assets' && (
          <FixedAssetsTab onPrintDeprRun={(run) => setPrintDocs([buildFADeprRunPrintDoc(run)])} />
        )}
        {activeTab === 'currency' && <MultiCurrencyForexTab />}
        {activeTab === 'treasury' && (
          <TreasuryCrossBudgetTab onPrintAdvance={(adv) => setPrintDocs([buildCashAdvancePrintDoc(adv)])} />
        )}
        {activeTab === 'cashflow' && (
          <CashFlowRosettaTab
            onPrintCashFlow={(rep) => setPrintDocs([buildCashFlowReportPrintDoc(rep)])}
            onPrintRosetta={(rep) => setPrintDocs([buildRosettaReportPrintDoc(rep)])}
          />
        )}
      </Suspense>

      <PrintDocumentViewer
        open={printDocs !== null}
        documents={printDocs ?? []}
        defaultPaper={activeTab === 'assets' ? 'A4_LANDSCAPE' : activeTab === 'treasury' ? 'A5_LANDSCAPE' : 'A4_PORTRAIT'}
        onClose={() => setPrintDocs(null)}
      />
    </div>
    </MenuPermissionProvider>
  );
}
