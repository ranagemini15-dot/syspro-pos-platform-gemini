import { useState } from 'react';
import { Building2, Calculator, Landmark, ReceiptText } from 'lucide-react';
import { PrintDocumentViewer } from '../../components/common/PrintDocumentViewer';
import { MenuPermissionBanner, MenuPermissionProvider } from '../../components/common/MenuPermissionScope';
import { BudgetVarianceTab } from '../../components/backoffice/controlling/BudgetVarianceTab';
import { BankReconcileTab } from '../../components/backoffice/controlling/BankReconcileTab';
import { InterCompanyConsolidationTab } from '../../components/backoffice/controlling/InterCompanyConsolidationTab';
import { TaxCenterTab } from '../../components/backoffice/controlling/TaxCenterTab';
import {
  buildBudgetVariancePrintDoc,
  buildConsolidationPrintDoc,
  buildTaxCenterPrintDoc,
} from '../../components/backoffice/controlling/controllingPrintDocs';
import type { PrintableDocument } from '../../lib/documentPrintStandard';

export function FinanceControllingHubPage() {
  const [tab, setTab] = useState<'budget' | 'bank' | 'interco' | 'tax'>('budget');
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);

  return (
    <MenuPermissionProvider formName="frmFinanceControlling">
    <div className="space-y-4">
      <MenuPermissionBanner />
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/60 p-2.5 text-indigo-600 dark:text-indigo-300">
            <Landmark className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              Finance &amp; Controlling ERP — Budget, Bank Auto-Reconcile, Konsolidasi &amp; Tax Center
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Kendalikan anggaran &amp; realisasi GL (Variance), impor &amp; rekonsiliasi otomatis rekening koran CSV/MT940, transaksi Inter-Company + laporan konsolidasi holding, serta Tax Center PPN/PPh siap ekspor e-Faktur.
            </p>
          </div>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1 text-xs font-bold">
          {[
            { id: 'budget', label: '1. Budget & Variance', icon: Calculator },
            { id: 'bank', label: '2. Bank Auto-Reconcile', icon: Landmark },
            { id: 'interco', label: '3. Inter-Company & Konsolidasi', icon: Building2 },
            { id: 'tax', label: '4. Tax Center (PPN/PPh)', icon: ReceiptText },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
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

      {tab === 'budget' && <BudgetVarianceTab onPrintVariance={(r) => setPrintDocs([buildBudgetVariancePrintDoc(r)])} />}
      {tab === 'bank' && <BankReconcileTab />}
      {tab === 'interco' && (
        <InterCompanyConsolidationTab onPrintConsolidation={(r) => setPrintDocs([buildConsolidationPrintDoc(r)])} />
      )}
      {tab === 'tax' && <TaxCenterTab onPrintTax={(r) => setPrintDocs([buildTaxCenterPrintDoc(r)])} />}

      <PrintDocumentViewer
        open={printDocs !== null}
        documents={printDocs ?? []}
        defaultPaper="A4_LANDSCAPE"
        onClose={() => setPrintDocs(null)}
      />
    </div>
    </MenuPermissionProvider>
  );
}
