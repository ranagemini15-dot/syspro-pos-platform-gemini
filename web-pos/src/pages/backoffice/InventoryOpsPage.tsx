import { lazy, Suspense } from 'react';

export type InventoryViewMode = 'stok' | 'history-stok' | 'pembelian' | 'retur' | 'stok-opname' | 'paket';

const StockHistoryView = lazy(() =>
  import('../../components/backoffice/inventory/StockHistoryView').then((m) => ({ default: m.StockHistoryView })),
);
const PurchaseReceivingView = lazy(() =>
  import('../../components/backoffice/inventory/PurchaseReceivingView').then((m) => ({
    default: m.PurchaseReceivingView,
  })),
);
const SalesReturnView = lazy(() =>
  import('../../components/backoffice/inventory/SalesReturnView').then((m) => ({ default: m.SalesReturnView })),
);
const PaketBundlingView = lazy(() =>
  import('../../components/backoffice/inventory/PaketBundlingView').then((m) => ({ default: m.PaketBundlingView })),
);
const StockLocationOpnameView = lazy(() =>
  import('../../components/backoffice/inventory/StockLocationOpnameView').then((m) => ({
    default: m.StockLocationOpnameView,
  })),
);

/**
 * Dispatcher modul Inventori Backoffice (code-split per view + lazy-load Excel/XML & Smart Restock):
 * - stok / stok-opname -> StockLocationOpnameView
 * - history-stok       -> StockHistoryView
 * - pembelian          -> PurchaseReceivingView
 * - retur              -> SalesReturnView
 * - paket              -> PaketBundlingView
 */
export function InventoryOpsPage({ view }: { view: InventoryViewMode }) {
  return (
    <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">Memuat modul inventori...</div>}>
      {view === 'history-stok' ? (
        <StockHistoryView />
      ) : view === 'pembelian' ? (
        <PurchaseReceivingView />
      ) : view === 'retur' ? (
        <SalesReturnView />
      ) : view === 'paket' ? (
        <PaketBundlingView />
      ) : (
        <StockLocationOpnameView view={view} />
      )}
    </Suspense>
  );
}