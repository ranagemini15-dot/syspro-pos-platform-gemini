import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { ArrowRightLeft, BarChart3, ClipboardList, PackageCheck } from 'lucide-react';
import { backofficeApi } from '../../lib/backofficeApi';
import { SCMPurchaseOrderTab } from '../../components/backoffice/scm/SCMPurchaseOrderTab';
import { SCMGoodsReceiptTab } from '../../components/backoffice/scm/SCMGoodsReceiptTab';
import { SCMTransferTab } from '../../components/backoffice/scm/SCMTransferTab';
import { SCMSupplierStockSalesTab } from '../../components/backoffice/scm/SCMSupplierStockSalesTab';

type SCMTabId = 'po' | 'grn' | 'transfer' | 'supplier-report';

export function SCMHubPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as SCMTabId) || 'po';
  const [activeTab, setActiveTab] = useState<SCMTabId>(initialTab);
  const [preselectedPoId, setPreselectedPoId] = useState<number | null>(null);

  const { data: org } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    staleTime: 60_000,
  });
  const { data: whRes } = useQuery({
    queryKey: ['bo-warehouses-active-scm'],
    queryFn: () => backofficeApi.listWarehouses({ include_inactive: false }),
    staleTime: 60_000,
  });

  const entities = org?.entities ?? [];
  const warehouses = whRes?.items ?? [];

  const switchTab = (tab: SCMTabId) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const tabs: Array<{ id: SCMTabId; label: string; icon: React.ReactNode }> = [
    { id: 'po', label: '1. Purchase Order (PO)', icon: <ClipboardList className="h-4 w-4" /> },
    { id: 'grn', label: '2. Penerimaan Barang (GRN)', icon: <PackageCheck className="h-4 w-4" /> },
    { id: 'transfer', label: '3. Transfer Antar Gudang / PT', icon: <ArrowRightLeft className="h-4 w-4" /> },
    { id: 'supplier-report', label: '4. Laporan Penjualan & Stok Supplier', icon: <BarChart3 className="h-4 w-4" /> },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
          Supply Chain Management (PO → GRN → Transfer Antar Gudang/PT)
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Alur pengadaan ke supplier, penerimaan barang multi-rak/batch, mutasi stok lintas gudang &amp; antar Entitas (PT),
          serta laporan penjualan &amp; sisa stok kepada supplier.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => switchTab(t.id)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
              activeTab === t.id
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'po' && (
        <SCMPurchaseOrderTab
          warehouses={warehouses}
          onStartGRNFromPO={(poId) => {
            setPreselectedPoId(poId);
            switchTab('grn');
          }}
        />
      )}

      {activeTab === 'grn' && (
        <SCMGoodsReceiptTab
          warehouses={warehouses}
          preselectedPoId={preselectedPoId}
          onClearPreselectedPo={() => setPreselectedPoId(null)}
        />
      )}

      {activeTab === 'transfer' && <SCMTransferTab warehouses={warehouses} />}

      {activeTab === 'supplier-report' && (
        <SCMSupplierStockSalesTab entities={entities} warehouses={warehouses} />
      )}
    </div>
  );
}
