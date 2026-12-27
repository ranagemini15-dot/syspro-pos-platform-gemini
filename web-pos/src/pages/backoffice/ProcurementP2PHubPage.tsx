import { useState } from 'react';
import { Coins, FilePlus2, RotateCcw, Scale } from 'lucide-react';
import { PrintDocumentViewer } from '../../components/common/PrintDocumentViewer';
import { MenuPermissionBanner, MenuPermissionProvider } from '../../components/common/MenuPermissionScope';
import { PurchaseRequisitionTab } from '../../components/backoffice/p2p/PurchaseRequisitionTab';
import { RFQComparisonTab } from '../../components/backoffice/p2p/RFQComparisonTab';
import { PurchaseReturnDNTab } from '../../components/backoffice/p2p/PurchaseReturnDNTab';
import { LandedCostTab } from '../../components/backoffice/p2p/LandedCostTab';
import {
  buildLandedCostPrintDoc,
  buildPRPrintDoc,
  buildRFQPrintDoc,
  buildRTVPrintDoc,
} from '../../components/backoffice/p2p/p2pPrintDocs';
import type { PrintableDocument } from '../../lib/documentPrintStandard';

export function ProcurementP2PHubPage() {
  const [tab, setTab] = useState<'pr' | 'rfq' | 'rtv' | 'lc'>('pr');
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);

  return (
    <MenuPermissionProvider formName="frmProcurementP2P">
    <div className="space-y-4">
      <MenuPermissionBanner />
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/60 p-2.5 text-indigo-600 dark:text-indigo-300">
            <FilePlus2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              Pengadaan ERP — Procure-to-Pay (PR → RFQ → PO → RTV/DN &amp; Landed Cost)
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Lengkapi siklus pengadaan dari permintaan pembelian formal (PR), perbandingan penawaran multi-vendor (RFQ), retur ke supplier &amp; Nota Debit (RTV/DN), hingga alokasi ongkos kirim / bea masuk ke HPP stok gudang (Landed Cost).
            </p>
          </div>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1 text-xs font-bold">
          {[
            { id: 'pr', label: '1. Purchase Requisition (PR)', icon: FilePlus2 },
            { id: 'rfq', label: '2. RFQ & Vendor Compare', icon: Scale },
            { id: 'rtv', label: '3. Retur Pembelian / DN', icon: RotateCcw },
            { id: 'lc', label: '4. Landed Cost (HPP)', icon: Coins },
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

      {tab === 'pr' && (
        <PurchaseRequisitionTab
          onPrint={(pr) => setPrintDocs([buildPRPrintDoc(pr)])}
          onConvertedToRFQ={() => setTab('rfq')}
        />
      )}
      {tab === 'rfq' && <RFQComparisonTab onPrint={(rfq) => setPrintDocs([buildRFQPrintDoc(rfq)])} />}
      {tab === 'rtv' && <PurchaseReturnDNTab onPrint={(dn) => setPrintDocs([buildRTVPrintDoc(dn)])} />}
      {tab === 'lc' && <LandedCostTab onPrint={(lc) => setPrintDocs([buildLandedCostPrintDoc(lc)])} />}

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
