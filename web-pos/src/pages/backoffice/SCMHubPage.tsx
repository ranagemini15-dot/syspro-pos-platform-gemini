import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowRightLeft,
  BarChart3,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  FileCheck2,
  FilePlus2,
  Gift,
  PackageCheck,
} from 'lucide-react';
import { backofficeApi } from '../../lib/backofficeApi';
import { SCMInventoryRequestTab } from '../../components/backoffice/scm/SCMInventoryRequestTab';
import { SCMPurchaseOrderTab } from '../../components/backoffice/scm/SCMPurchaseOrderTab';
import { SCMGoodsReceiptTab } from '../../components/backoffice/scm/SCMGoodsReceiptTab';
import { SCMTransferTab } from '../../components/backoffice/scm/SCMTransferTab';
import { SCMSupplierStockSalesTab } from '../../components/backoffice/scm/SCMSupplierStockSalesTab';
import { SCMSupplierSettlementTab } from '../../components/backoffice/scm/SCMSupplierSettlementTab';
import { SCMDailyStockTab } from '../../components/backoffice/scm/SCMDailyStockTab';
import { SCMStockOpnameTab } from '../../components/backoffice/scm/SCMStockOpnameTab';
import { SCMGoodsIssueTab } from '../../components/backoffice/scm/SCMGoodsIssueTab';

type SCMTabId =
  | 'ir'
  | 'po'
  | 'grn'
  | 'transfer'
  | 'supplier-report'
  | 'supplier-closing'
  | 'daily-stock'
  | 'opname'
  | 'goods-issue';

export function SCMHubPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as SCMTabId) || 'grn';
  const [activeTab, setActiveTab] = useState<SCMTabId>(initialTab);
  const [preselectedPoId, setPreselectedPoId] = useState<number | null>(null);
  const [preselectedRequestId, setPreselectedRequestId] = useState<number | null>(null);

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
    { id: 'ir', label: '1. Inventory Request & Support Event', icon: <FilePlus2 className="h-4 w-4" /> },
    { id: 'po', label: '2. Purchase Order (PO)', icon: <ClipboardList className="h-4 w-4" /> },
    { id: 'grn', label: '3. Penerimaan Barang (GRN)', icon: <PackageCheck className="h-4 w-4" /> },
    { id: 'transfer', label: '4. Transfer Antar Gudang / PT', icon: <ArrowRightLeft className="h-4 w-4" /> },
    { id: 'supplier-report', label: '5. Laporan Penjualan & Stok Supplier', icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'supplier-closing', label: '6. Closing & Pembayaran Supplier', icon: <FileCheck2 className="h-4 w-4" /> },
    { id: 'daily-stock', label: '7. Daily Stock (Posisi Harian)', icon: <CalendarClock className="h-4 w-4" /> },
    { id: 'opname', label: '8. Stock Opname (Full / Cycle)', icon: <ClipboardCheck className="h-4 w-4" /> },
    { id: 'goods-issue', label: '9. Pengeluaran Non-Penjualan (Hadiah/Sponsor)', icon: <Gift className="h-4 w-4" /> },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
          Supply Chain Management (IR / PO → GRN → Transfer → Daily Stock &amp; Opname)
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Mendukung Inventory Request, Purchase Order, penerimaan GRN multi-sumber, mutasi antar gudang/PT, laporan &amp;
          closing supplier, posisi stok historis harian (As-Of Date), serta Stock Opname (Full / Cycle / Blind Count).
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => switchTab(t.id)}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold transition ${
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

      {activeTab === 'ir' && (
        <SCMInventoryRequestTab
          entities={entities}
          warehouses={warehouses}
          onStartGRNFromRequest={(reqId) => {
            setPreselectedRequestId(reqId);
            setPreselectedPoId(null);
            switchTab('grn');
          }}
        />
      )}

      {activeTab === 'po' && (
        <SCMPurchaseOrderTab
          warehouses={warehouses}
          onStartGRNFromPO={(poId) => {
            setPreselectedPoId(poId);
            setPreselectedRequestId(null);
            switchTab('grn');
          }}
        />
      )}

      {activeTab === 'grn' && (
        <SCMGoodsReceiptTab
          entities={entities}
          warehouses={warehouses}
          preselectedPoId={preselectedPoId}
          preselectedRequestId={preselectedRequestId}
          onClearPreselected={() => {
            setPreselectedPoId(null);
            setPreselectedRequestId(null);
          }}
        />
      )}

      {activeTab === 'transfer' && <SCMTransferTab warehouses={warehouses} />}

      {activeTab === 'supplier-report' && (
        <SCMSupplierStockSalesTab entities={entities} warehouses={warehouses} />
      )}

      {activeTab === 'supplier-closing' && <SCMSupplierSettlementTab />}

      {activeTab === 'daily-stock' && <SCMDailyStockTab entities={entities} warehouses={warehouses} />}

      {activeTab === 'opname' && <SCMStockOpnameTab warehouses={warehouses} />}

      {activeTab === 'goods-issue' && <SCMGoodsIssueTab warehouses={warehouses} org={org} />}
    </div>
  );
}
