import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRightLeft, Boxes, PackageCheck, RefreshCw, Warehouse } from 'lucide-react';
import { backofficeApi } from '../../lib/backofficeApi';
import { PrintDocumentViewer } from '../../components/common/PrintDocumentViewer';
import { MenuPermissionBanner, MenuPermissionProvider } from '../../components/common/MenuPermissionScope';
import { WMSLotATPTab } from '../../components/backoffice/wms/WMSLotATPTab';
import { WMSPutawayBinMoveTab } from '../../components/backoffice/wms/WMSPutawayBinMoveTab';
import { WMSWavePickPackTab } from '../../components/backoffice/wms/WMSWavePickPackTab';
import { WMSReplenishmentTab } from '../../components/backoffice/wms/WMSReplenishmentTab';
import {
  buildBinMovePrintDoc,
  buildPickWavePrintDoc,
  buildPutawayPrintDoc,
  buildReplenishmentPrintDoc,
} from '../../components/backoffice/wms/wmsPrintDocs';
import type { PrintableDocument } from '../../lib/documentPrintStandard';

export function WMSEnterpriseHubPage() {
  const [tab, setTab] = useState<'lot' | 'putaway' | 'wave' | 'replenish'>('lot');
  const [warehouseId, setWarehouseId] = useState<number | undefined>(undefined);
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);

  const whQ = useQuery({
    queryKey: ['bo-wh-wms'],
    queryFn: () => backofficeApi.listWarehouses({}),
  });

  return (
    <MenuPermissionProvider formName="frmWMSEnterprise">
    <div className="space-y-4">
      <MenuPermissionBanner />
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/60 p-2.5 text-indigo-600 dark:text-indigo-300">
              <Warehouse className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                WMS Enterprise — Lot/Batch FEFO, ATP, Putaway/QC, Bin Move &amp; Auto-Replenishment
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Kelola saldo lot/batch &amp; kedaluwarsa, reservasi stok Available-to-Promise (ATP), antrean Putaway &amp; QC, mutasi bin-to-bin, Wave Pick/Pack FEFO/FIFO, dan auto-PR Min/Max.
              </p>
            </div>
          </div>

          <select
            value={warehouseId ?? ''}
            onChange={(e) => setWarehouseId(e.target.value ? Number(e.target.value) : undefined)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-semibold"
          >
            <option value="">Semua Gudang</option>
            {(whQ.data?.items ?? []).map((w) => (
              <option key={w.warehouse_id} value={w.warehouse_id}>
                {w.warehouse_name}
              </option>
            ))}
          </select>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1 text-xs font-bold">
          {[
            { id: 'lot', label: '1. Lot / Batch & ATP', icon: Boxes },
            { id: 'putaway', label: '2. Putaway / QC & Bin Move', icon: ArrowRightLeft },
            { id: 'wave', label: '3. Wave Pick / Pack', icon: PackageCheck },
            { id: 'replenish', label: '4. Auto-Replenishment (Min/Max)', icon: RefreshCw },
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

      {tab === 'lot' && <WMSLotATPTab warehouseId={warehouseId} />}
      {tab === 'putaway' && (
        <WMSPutawayBinMoveTab
          warehouseId={warehouseId}
          onPrintPutaway={(t) => setPrintDocs([buildPutawayPrintDoc(t)])}
          onPrintBinMove={(m) => setPrintDocs([buildBinMovePrintDoc(m)])}
        />
      )}
      {tab === 'wave' && (
        <WMSWavePickPackTab
          warehouseId={warehouseId}
          onPrintWave={(w) => setPrintDocs([buildPickWavePrintDoc(w)])}
        />
      )}
      {tab === 'replenish' && (
        <WMSReplenishmentTab
          warehouseId={warehouseId}
          onPrintSuggestions={(rows, label) => setPrintDocs([buildReplenishmentPrintDoc(rows, label)])}
        />
      )}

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
