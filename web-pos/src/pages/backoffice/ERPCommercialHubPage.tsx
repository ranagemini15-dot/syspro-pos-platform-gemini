import { lazy, Suspense, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CreditCard, FileSpreadsheet, Landmark, ReceiptText } from 'lucide-react';
import { PrintDocumentViewer } from '../../components/common/PrintDocumentViewer';
import { MenuPermissionBanner, MenuPermissionProvider } from '../../components/common/MenuPermissionScope';
import { LoadingSpinner } from '../../components/ui';
import {
  buildGiroPrintDoc,
  buildMktBatchPrintDoc,
  buildTaxInvoicePrintDoc,
} from '../../components/backoffice/commercial/commercialPrintDocs';
import type { PrintableDocument } from '../../lib/documentPrintStandard';

const ConsolidatedBillingTab = lazy(() =>
  import('../../components/backoffice/commercial/ConsolidatedBillingTab').then((m) => ({
    default: m.ConsolidatedBillingTab,
  })),
);
const MarketplaceSettlementTab = lazy(() =>
  import('../../components/backoffice/commercial/MarketplaceSettlementTab').then((m) => ({
    default: m.MarketplaceSettlementTab,
  })),
);
const GiroChequeTab = lazy(() =>
  import('../../components/backoffice/commercial/GiroChequeTab').then((m) => ({
    default: m.GiroChequeTab,
  })),
);
const TaxInvoiceCoreTaxTab = lazy(() =>
  import('../../components/backoffice/commercial/TaxInvoiceCoreTaxTab').then((m) => ({
    default: m.TaxInvoiceCoreTaxTab,
  })),
);

type ComTab = 'billing' | 'marketplace' | 'giro' | 'tax';
const VALID_TABS: ComTab[] = ['billing', 'marketplace', 'giro', 'tax'];

export function ERPCommercialHubPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = (searchParams.get('tab') || 'billing').toLowerCase() as ComTab;
  const activeTab: ComTab = VALID_TABS.includes(raw) ? raw : 'billing';
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);

  const setTab = (t: ComTab) => {
    const next = new URLSearchParams(searchParams);
    if (t === 'billing') next.delete('tab');
    else next.set('tab', t);
    setSearchParams(next, { replace: true });
  };

  return (
    <MenuPermissionProvider formName="frmERPCommercial">
    <div className="space-y-4">
      <MenuPermissionBanner />
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/60 p-2.5 text-indigo-600 dark:text-indigo-300">
            <ReceiptText className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              Commercial, Marketplace Settlement, Giro/Cek &amp; CoreTax Faktur Pajak
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Konsolidasi Multi-DO → AR &amp; Multi-GRN → AP (3-Way Match PPV), Rekonsiliasi Marketplace multi-platform + PPh 22, Giro/Cek Mundur, serta Seri Faktur Pajak (NSFP) &amp; ekspor XML CoreTax DJP.
            </p>
          </div>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1 text-xs font-bold">
          {[
            { id: 'billing', label: '1. Multi-DO/GRN Billing & Termin', icon: FileSpreadsheet },
            { id: 'marketplace', label: '2. Marketplace Settlement', icon: CreditCard },
            { id: 'giro', label: '3. Giro / Cek Mundur', icon: Landmark },
            { id: 'tax', label: '4. NSFP & CoreTax XML', icon: ReceiptText },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as ComTab)}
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

      <Suspense fallback={<LoadingSpinner label="Memuat tab Commercial..." />}>
        {activeTab === 'billing' && <ConsolidatedBillingTab />}
        {activeTab === 'marketplace' && (
          <MarketplaceSettlementTab onPrintBatch={(b) => setPrintDocs([buildMktBatchPrintDoc(b)])} />
        )}
        {activeTab === 'giro' && (
          <GiroChequeTab onPrintGiro={(g) => setPrintDocs([buildGiroPrintDoc(g)])} />
        )}
        {activeTab === 'tax' && (
          <TaxInvoiceCoreTaxTab onPrintTaxInvoice={(ti) => setPrintDocs([buildTaxInvoicePrintDoc(ti)])} />
        )}
      </Suspense>

      <PrintDocumentViewer
        open={printDocs !== null}
        documents={printDocs ?? []}
        defaultPaper={activeTab === 'marketplace' ? 'A4_LANDSCAPE' : activeTab === 'giro' ? 'A5_LANDSCAPE' : 'A4_PORTRAIT'}
        onClose={() => setPrintDocs(null)}
      />
    </div>
    </MenuPermissionProvider>
  );
}
