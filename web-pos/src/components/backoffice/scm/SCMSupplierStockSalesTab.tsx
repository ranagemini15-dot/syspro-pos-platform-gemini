import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Eye, Search, X } from 'lucide-react';
import {
  backofficeApi,
  type OrgEntityOption,
  type SupplierStockSalesRow,
  type WarehouseItem,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { exportToExcel } from '../../../lib/exportUtils';

interface SCMSupplierStockSalesTabProps {
  entities: OrgEntityOption[];
  warehouses: WarehouseItem[];
}

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

export function SCMSupplierStockSalesTab({ entities, warehouses }: SCMSupplierStockSalesTabProps) {
  const [tglAwal, setTglAwal] = useState(() => isoDaysAgo(30));
  const [tglAkhir, setTglAkhir] = useState(() => isoDaysAgo(0));
  const [entityId, setEntityId] = useState<number>(0);
  const [warehouseId, setWarehouseId] = useState<number>(0);
  const [search, setSearch] = useState('');
  const [selectedSup, setSelectedSup] = useState<SupplierStockSalesRow | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['bo-scm-supplier-stock-sales', tglAwal, tglAkhir, entityId, warehouseId, search],
    queryFn: () =>
      backofficeApi.listSupplierStockSales({
        tgl_awal: tglAwal,
        tgl_akhir: tglAkhir,
        entity_id: entityId > 0 ? entityId : undefined,
        warehouse_id: warehouseId > 0 ? warehouseId : undefined,
        q: search,
      }),
  });

  const { data: detailData, isFetching: detailLoading } = useQuery({
    queryKey: ['bo-scm-supplier-stock-sales-detail', selectedSup?.kode_suplier, tglAwal, tglAkhir, entityId, warehouseId],
    queryFn: () =>
      backofficeApi.getSupplierStockSalesDetails(selectedSup!.kode_suplier, {
        tgl_awal: tglAwal,
        tgl_akhir: tglAkhir,
        entity_id: entityId > 0 ? entityId : undefined,
        warehouse_id: warehouseId > 0 ? warehouseId : undefined,
      }),
    enabled: Boolean(selectedSup),
  });

  const rows = data?.items ?? [];

  const totals = useMemo(
    () =>
      rows.reduce(
        (acc, r) => {
          acc.grnQty += r.qty_diterima_grn;
          acc.soldQty += r.qty_terjual;
          acc.stockQty += r.stok_saat_ini;
          acc.omzet += r.omzet_bersih;
          acc.hpp += r.total_hpp;
          acc.stockVal += r.nilai_stok_saat_ini;
          return acc;
        },
        { grnQty: 0, soldQty: 0, stockQty: 0, omzet: 0, hpp: 0, stockVal: 0 },
      ),
    [rows],
  );

  const handleExport = () => {
    void exportToExcel({
      title: 'Laporan Penjualan & Posisi Stok per Supplier (SCM)',
      subtitle: `Periode ${tglAwal} s/d ${tglAkhir}`,
      fileName: `Laporan_Penjualan_Stok_Supplier_${tglAwal}_sd_${tglAkhir}`,
      rows,
      columns: [
        { key: 'kode_suplier', header: 'Kode Supplier' },
        { key: 'nama_suplier', header: 'Nama Supplier' },
        { key: 'total_sku', header: 'Total SKU', isNumber: true, align: 'right' },
        { key: 'qty_diterima_grn', header: 'Qty Masuk (GRN)', isNumber: true, align: 'right' },
        { key: 'nilai_diterima_grn', header: 'Nilai Masuk (GRN)', isMoney: true, align: 'right' },
        { key: 'qty_terjual', header: 'Qty Terjual (POS)', isNumber: true, align: 'right' },
        { key: 'omzet_bersih', header: 'Omzet Bersih', isMoney: true, align: 'right' },
        { key: 'total_hpp', header: 'Total HPP Terjual', isMoney: true, align: 'right' },
        { key: 'estimasi_margin', header: 'Estimasi Margin', isMoney: true, align: 'right' },
        { key: 'stok_saat_ini', header: 'Sisa Stok Saat Ini', isNumber: true, align: 'right' },
        { key: 'nilai_stok_saat_ini', header: 'Nilai Sisa Stok (HPP)', isMoney: true, align: 'right' },
        {
          key: 'sell_through_pct',
          header: 'Sell-Through (%)',
          isNumber: true,
          align: 'right',
          accessor: (r) => Number(r.sell_through_pct.toFixed(1)),
        },
      ],
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
        <div className="flex items-center gap-1.5 text-xs">
          <span className="font-bold text-slate-500">Periode:</span>
          <input
            type="date"
            value={tglAwal}
            onChange={(e) => setTglAwal(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
          />
          <span>s/d</span>
          <input
            type="date"
            value={tglAkhir}
            onChange={(e) => setTglAkhir(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
          />
        </div>

        <select
          value={entityId}
          onChange={(e) => setEntityId(Number(e.target.value) || 0)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
        >
          <option value={0}>Semua Entitas (PT)</option>
          {entities.map((ent) => (
            <option key={ent.entity_id} value={ent.entity_id}>
              {ent.entity_code} — {ent.entity_name}
            </option>
          ))}
        </select>

        <select
          value={warehouseId}
          onChange={(e) => setWarehouseId(Number(e.target.value) || 0)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
        >
          <option value={0}>Semua Gudang</option>
          {warehouses.map((w) => (
            <option key={w.warehouse_id} value={w.warehouse_id}>
              {w.warehouse_code} — {w.warehouse_name}
            </option>
          ))}
        </select>

        <div className="relative">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari supplier..."
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs w-44"
          />
        </div>

        <button
          type="button"
          onClick={handleExport}
          disabled={rows.length === 0}
          className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
        >
          <Download className="h-3.5 w-3.5" /> Export Excel
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
          <div className="text-[11px] text-slate-500">Masuk GRN (Periode)</div>
          <div className="text-lg font-extrabold text-indigo-600">{totals.grnQty.toLocaleString('id-ID')} pcs</div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
          <div className="text-[11px] text-slate-500">Terjual POS (Periode)</div>
          <div className="text-lg font-extrabold text-emerald-600">{totals.soldQty.toLocaleString('id-ID')} pcs</div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
          <div className="text-[11px] text-slate-500">Omzet Bersih</div>
          <div className="text-lg font-extrabold text-slate-900 dark:text-white">{formatCurrency(totals.omzet)}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
          <div className="text-[11px] text-slate-500">Sisa Stok Saat Ini</div>
          <div className="text-lg font-extrabold text-amber-600">{totals.stockQty.toLocaleString('id-ID')} pcs</div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
          <div className="text-[11px] text-slate-500">Valuasi Sisa Stok (HPP)</div>
          <div className="text-lg font-extrabold text-sky-600">{formatCurrency(totals.stockVal)}</div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70">
            <tr>
              <th className="px-3 py-2.5 text-left font-bold">Supplier</th>
              <th className="px-3 py-2.5 text-right font-bold">SKU</th>
              <th className="px-3 py-2.5 text-right font-bold">Masuk (GRN)</th>
              <th className="px-3 py-2.5 text-right font-bold">Terjual (POS)</th>
              <th className="px-3 py-2.5 text-right font-bold">Sisa Stok</th>
              <th className="px-3 py-2.5 text-right font-bold">Sell-Through</th>
              <th className="px-3 py-2.5 text-right font-bold">Omzet Bersih</th>
              <th className="px-3 py-2.5 text-right font-bold">HPP Terjual</th>
              <th className="px-3 py-2.5 text-right font-bold">Valuasi Stok</th>
              <th className="px-3 py-2.5 text-right font-bold">Rincian</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {isLoading ? (
              <tr>
                <td colSpan={10} className="px-4 py-8 text-center text-slate-400">Menghitung konsolidasi supplier...</td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-8 text-center text-slate-400">Tidak ada data supplier untuk filter ini.</td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.kode_suplier} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-3 py-2.5">
                    <div className="font-bold text-slate-900 dark:text-white">{r.nama_suplier}</div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {r.kode_suplier}{r.kota_suplier ? ` · ${r.kota_suplier}` : ''}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">{r.total_sku}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-indigo-600 font-semibold">{r.qty_diterima_grn}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-emerald-600 font-bold">{r.qty_terjual}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-amber-600 font-bold">{r.stok_saat_ini}</td>
                  <td className="px-3 py-2.5 text-right font-mono">{r.sell_through_pct.toFixed(1)}%</td>
                  <td className="px-3 py-2.5 text-right font-bold tabular-nums">{formatCurrency(r.omzet_bersih)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                    {formatCurrency(r.total_hpp)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-sky-600">
                    {formatCurrency(r.nilai_stok_saat_ini)}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedSup(r)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-bold hover:bg-indigo-100 hover:text-indigo-700"
                    >
                      <Eye className="h-3 w-3" /> SKU
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {selectedSup && (
        <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-extrabold text-sm text-slate-900 dark:text-white">
                Rincian SKU — {selectedSup.nama_suplier} ({selectedSup.kode_suplier})
              </div>
              <div className="text-[11px] text-slate-500">
                Rekonsiliasi Barang Masuk (GRN), Penjualan POS, &amp; Sisa Stok Aktif untuk laporan ke Supplier / Konsinyasi
              </div>
            </div>
            <button type="button" onClick={() => setSelectedSup(null)} className="rounded-lg p-1 text-slate-400 hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="overflow-x-auto max-h-96">
            <table className="min-w-full text-xs divide-y divide-slate-100 dark:divide-slate-800">
              <thead className="bg-slate-50 dark:bg-slate-800/60 sticky top-0">
                <tr>
                  <th className="px-2.5 py-2 text-left">Produk</th>
                  <th className="px-2.5 py-2 text-right">HPP</th>
                  <th className="px-2.5 py-2 text-right">Masuk GRN</th>
                  <th className="px-2.5 py-2 text-right">Terjual</th>
                  <th className="px-2.5 py-2 text-right">Sisa Stok</th>
                  <th className="px-2.5 py-2 text-right">Omzet Bersih</th>
                  <th className="px-2.5 py-2 text-right">HPP Terjual</th>
                  <th className="px-2.5 py-2 text-right">Valuasi Sisa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {detailLoading ? (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-slate-400">Memuat rincian SKU...</td>
                  </tr>
                ) : (
                  (detailData?.items ?? []).map((p) => (
                    <tr key={p.kode_produk}>
                      <td className="px-2.5 py-2">
                        <div className="font-semibold">{p.nama_produk}</div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {p.kode_produk}{p.kode_barcode ? ` · ${p.kode_barcode}` : ''}
                        </div>
                      </td>
                      <td className="px-2.5 py-2 text-right tabular-nums">{formatCurrency(p.hpp)}</td>
                      <td className="px-2.5 py-2 text-right font-mono text-indigo-600">{p.qty_diterima_grn}</td>
                      <td className="px-2.5 py-2 text-right font-mono font-bold text-emerald-600">{p.qty_terjual}</td>
                      <td className="px-2.5 py-2 text-right font-mono font-bold text-amber-600">{p.stok_saat_ini}</td>
                      <td className="px-2.5 py-2 text-right font-bold tabular-nums">{formatCurrency(p.omzet_bersih)}</td>
                      <td className="px-2.5 py-2 text-right tabular-nums">{formatCurrency(p.total_hpp)}</td>
                      <td className="px-2.5 py-2 text-right tabular-nums text-sky-600">
                        {formatCurrency(p.nilai_stok_saat_ini)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
