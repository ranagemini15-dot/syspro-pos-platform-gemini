import { lazy, Suspense, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Eye, FileCode2, Printer, Search, X } from 'lucide-react';
import {
  backofficeApi,
  type OrgEntityOption,
  type SupplierStockSalesRow,
  type WarehouseItem,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { exportToExcel } from '../../../lib/exportUtils';
import { downloadERPSalesXml } from '../../../lib/erpSalesXmlExport';
import { resolveDocumentLetterhead } from '../../../lib/documentPrintStandard';
import { useBrandingStore } from '../../../store/brandingStore';
import type { PrintableDocument } from '../../common/PrintDocumentViewer';
import { buildSupplierSalesHardcopyDocs } from './scmPrintDocs';

const PrintDocumentViewer = lazy(() =>
  import('../../common/PrintDocumentViewer').then((m) => ({ default: m.PrintDocumentViewer })),
);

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
  const [checkedSuppliers, setCheckedSuppliers] = useState<Set<string>>(new Set());
  const [exportingXml, setExportingXml] = useState(false);
  const [printingHardcopy, setPrintingHardcopy] = useState(false);
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const branding = useBrandingStore((s) => s.branding);

  const { data: org } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    staleTime: 60_000,
  });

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
  const selectedCodes = useMemo(
    () => rows.filter((r) => checkedSuppliers.has(r.kode_suplier)).map((r) => r.kode_suplier),
    [rows, checkedSuppliers],
  );
  const allChecked = rows.length > 0 && selectedCodes.length === rows.length;

  const toggleAll = (checked: boolean) => {
    if (checked) setCheckedSuppliers(new Set(rows.map((r) => r.kode_suplier)));
    else setCheckedSuppliers(new Set());
  };

  const toggleOne = (kode: string) => {
    setCheckedSuppliers((prev) => {
      const next = new Set(prev);
      if (next.has(kode)) next.delete(kode);
      else next.add(kode);
      return next;
    });
  };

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

  const lokasiLabel = useMemo(() => {
    const wh = warehouses.find((w) => w.warehouse_id === warehouseId);
    const ent = entities.find((e) => e.entity_id === entityId);
    if (wh) return `${wh.warehouse_code} — ${wh.warehouse_name}`;
    if (ent) return `${ent.entity_code} — ${ent.entity_name}`;
    return 'Semua Entitas & Gudang';
  }, [warehouses, entities, warehouseId, entityId]);

  const handleExportExcel = () => {
    const targetRows = selectedCodes.length > 0 ? rows.filter((r) => checkedSuppliers.has(r.kode_suplier)) : rows;
    void exportToExcel({
      title: 'Laporan Penjualan & Posisi Stok per Supplier (SCM)',
      subtitle: `Periode ${tglAwal} s/d ${tglAkhir} · ${lokasiLabel}`,
      fileName: `Laporan_Penjualan_Stok_Supplier_${tglAwal}_sd_${tglAkhir}`,
      rows: targetRows,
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

  const handleExportERPXml = async (supplierCodes?: string[], labelSuffix?: string) => {
    const codes = supplierCodes && supplierCodes.length > 0 ? supplierCodes : selectedCodes;
    setExportingXml(true);
    setNotice(null);
    try {
      const res = await backofficeApi.exportSupplierStockSalesItems({
        tgl_awal: tglAwal,
        tgl_akhir: tglAkhir,
        entity_id: entityId > 0 ? entityId : undefined,
        warehouse_id: warehouseId > 0 ? warehouseId : undefined,
        kode_supliers: codes.length > 0 ? codes : undefined,
        only_sold: true,
      });
      const items = res.items ?? [];
      if (items.length === 0) {
        setNotice('Tidak ada barang terjual (qty > 0) untuk supplier terpilih pada periode ini.');
        return;
      }
      const suffix =
        labelSuffix || (codes.length === 1 ? codes[0] : codes.length > 1 ? `${codes.length}_SUPPLIER` : 'SEMUA_SUPPLIER');
      downloadERPSalesXml(items, `Laporan_Penjualan_Detail_ERP_${suffix}_${tglAwal}_sd_${tglAkhir}`);
      setNotice(
        `Berhasil mengunduh XML Detail ERP (${items.length} SKU dari ${codes.length > 0 ? codes.length + ' supplier terpilih' : 'semua supplier'}) — siap di-import ke ERP Pusat.`,
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Gagal mengekspor XML ERP');
    } finally {
      setExportingXml(false);
    }
  };

  const handlePrintHardcopy = async (supplierCodes?: string[]) => {
    const codes = supplierCodes && supplierCodes.length > 0 ? supplierCodes : selectedCodes;
    setPrintingHardcopy(true);
    setNotice(null);
    try {
      const res = await backofficeApi.exportSupplierStockSalesItems({
        tgl_awal: tglAwal,
        tgl_akhir: tglAkhir,
        entity_id: entityId > 0 ? entityId : undefined,
        warehouse_id: warehouseId > 0 ? warehouseId : undefined,
        kode_supliers: codes.length > 0 ? codes : undefined,
        only_sold: false,
      });
      const items = (res.items ?? []).filter((it) => it.qty_terjual > 0 || it.qty_diterima_grn > 0 || it.stok_saat_ini > 0);
      if (items.length === 0) {
        setNotice('Tidak ada rincian barang penjualan/stok untuk dicetak pada supplier terpilih.');
        return;
      }
      const letterhead = resolveDocumentLetterhead(org, branding, {
        entityId: entityId > 0 ? entityId : undefined,
        warehouseId: warehouseId > 0 ? warehouseId : undefined,
        warehouses,
      });
      const docs = buildSupplierSalesHardcopyDocs(items, `${tglAwal} s/d ${tglAkhir}`, lokasiLabel, letterhead);
      setPrintDocs(docs);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Gagal menyiapkan cetak hardcopy supplier');
    } finally {
      setPrintingHardcopy(false);
    }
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

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExportERPXml()}
            disabled={exportingXml || rows.length === 0}
            title="Export Detail SKU format XML .NET DataSet (status_pajak, kode_barang, qty_all, disc_avg)"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-40"
          >
            <FileCode2 className="h-3.5 w-3.5" />
            {exportingXml
              ? 'Menyiapkan...'
              : selectedCodes.length > 0
                ? `Export XML Detail (${selectedCodes.length} Supplier)`
                : 'Export XML Detail (Semua)'}
          </button>
          <button
            type="button"
            onClick={() => void handlePrintHardcopy()}
            disabled={printingHardcopy || rows.length === 0}
            title="Cetak Hardcopy / PDF Laporan Penjualan & Stok per Supplier (1 dokumen per supplier)"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 dark:bg-slate-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-900 disabled:opacity-40"
          >
            <Printer className="h-3.5 w-3.5" />
            {printingHardcopy
              ? 'Menyiapkan...'
              : selectedCodes.length > 0
                ? `Cetak Hardcopy (${selectedCodes.length} Supplier)`
                : 'Cetak Hardcopy'}
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> Excel
          </button>
        </div>
      </div>

      {selectedCodes.length > 0 && (
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="font-bold text-indigo-900 dark:text-indigo-200">
            {selectedCodes.length} Supplier dicentang siap diserahkan (File XML Detail ERP + Hardcopy Print)
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExportERPXml(selectedCodes)}
              disabled={exportingXml}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-indigo-700"
            >
              <FileCode2 className="h-3 w-3" /> Unduh XML Detail
            </button>
            <button
              type="button"
              onClick={() => void handlePrintHardcopy(selectedCodes)}
              disabled={printingHardcopy}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-slate-700 px-3 py-1 text-[11px] font-bold text-white hover:bg-slate-800"
            >
              <Printer className="h-3 w-3" /> Cetak Hardcopy ({selectedCodes.length} Dok)
            </button>
            <button
              type="button"
              onClick={() => setCheckedSuppliers(new Set())}
              className="rounded-lg border border-indigo-300 dark:border-indigo-700 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300"
            >
              Reset Pilihan
            </button>
          </div>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 px-4 py-2 text-xs font-medium text-indigo-800 dark:text-indigo-200 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-indigo-500 hover:text-indigo-700">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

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
              <th className="px-3 py-2.5 text-center w-10">
                <input
                  type="checkbox"
                  checked={allChecked}
                  onChange={(e) => toggleAll(e.target.checked)}
                  title="Pilih Semua Supplier"
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                />
              </th>
              <th className="px-3 py-2.5 text-left font-bold">Supplier</th>
              <th className="px-3 py-2.5 text-right font-bold">SKU</th>
              <th className="px-3 py-2.5 text-right font-bold">Masuk (GRN)</th>
              <th className="px-3 py-2.5 text-right font-bold">Terjual (POS)</th>
              <th className="px-3 py-2.5 text-right font-bold">Sisa Stok</th>
              <th className="px-3 py-2.5 text-right font-bold">Sell-Through</th>
              <th className="px-3 py-2.5 text-right font-bold">Omzet Bersih</th>
              <th className="px-3 py-2.5 text-right font-bold">HPP Terjual</th>
              <th className="px-3 py-2.5 text-right font-bold">Valuasi Stok</th>
              <th className="px-3 py-2.5 text-right font-bold">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {isLoading ? (
              <tr>
                <td colSpan={11} className="px-4 py-8 text-center text-slate-400">Menghitung konsolidasi supplier...</td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={11} className="px-4 py-8 text-center text-slate-400">Tidak ada data supplier untuk filter ini.</td>
              </tr>
            ) : (
              rows.map((r) => {
                const isChecked = checkedSuppliers.has(r.kode_suplier);
                return (
                  <tr
                    key={r.kode_suplier}
                    className={
                      isChecked
                        ? 'bg-indigo-50/50 dark:bg-indigo-950/25'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                    }
                  >
                    <td className="px-3 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleOne(r.kode_suplier)}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                      />
                    </td>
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
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleExportERPXml([r.kode_suplier], r.kode_suplier)}
                          disabled={exportingXml}
                          title="Export XML Detail ERP khusus supplier ini"
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 px-2 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
                        >
                          <FileCode2 className="h-3 w-3" /> XML
                        </button>
                        <button
                          type="button"
                          onClick={() => void handlePrintHardcopy([r.kode_suplier])}
                          disabled={printingHardcopy}
                          title="Cetak Hardcopy Laporan Supplier ini"
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200"
                        >
                          <Printer className="h-3 w-3" /> Print
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedSup(r)}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-bold hover:bg-indigo-100 hover:text-indigo-700"
                        >
                          <Eye className="h-3 w-3" /> SKU
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {selectedSup && (
        <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-extrabold text-sm text-slate-900 dark:text-white">
                Rincian Detail SKU — {selectedSup.nama_suplier} ({selectedSup.kode_suplier})
              </div>
              <div className="text-[11px] text-slate-500">
                Detail per SKU (`status_pajak`, `kode_barang`, `qty_all`, `disc_avg`) yang diekspor ke XML ERP &amp; Hardcopy
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleExportERPXml([selectedSup.kode_suplier], selectedSup.kode_suplier)}
                disabled={exportingXml}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-indigo-700"
              >
                <FileCode2 className="h-3 w-3" /> Export XML Detail
              </button>
              <button
                type="button"
                onClick={() => void handlePrintHardcopy([selectedSup.kode_suplier])}
                disabled={printingHardcopy}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1 text-[11px] font-bold text-white hover:bg-slate-900"
              >
                <Printer className="h-3 w-3" /> Cetak Hardcopy
              </button>
              <button type="button" onClick={() => setSelectedSup(null)} className="rounded-lg p-1 text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-96">
            <table className="min-w-full text-xs divide-y divide-slate-100 dark:divide-slate-800">
              <thead className="bg-slate-50 dark:bg-slate-800/60 sticky top-0">
                <tr>
                  <th className="px-2.5 py-2 text-center">Pajak</th>
                  <th className="px-2.5 py-2 text-left">Kode &amp; Nama Barang</th>
                  <th className="px-2.5 py-2 text-right">Masuk GRN</th>
                  <th className="px-2.5 py-2 text-right">Qty Terjual</th>
                  <th className="px-2.5 py-2 text-right">Disc Avg %</th>
                  <th className="px-2.5 py-2 text-right">Sisa Stok</th>
                  <th className="px-2.5 py-2 text-right">Omzet Bersih</th>
                  <th className="px-2.5 py-2 text-right">HPP Terjual</th>
                  <th className="px-2.5 py-2 text-right">Valuasi Sisa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {detailLoading ? (
                  <tr>
                    <td colSpan={9} className="py-6 text-center text-slate-400">Memuat rincian SKU...</td>
                  </tr>
                ) : (
                  (detailData?.items ?? []).map((p) => (
                    <tr key={p.kode_produk}>
                      <td className="px-2.5 py-2 text-center">
                        <span className="inline-flex rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold">
                          {p.status_pajak || 'E'}
                        </span>
                      </td>
                      <td className="px-2.5 py-2">
                        <div className="font-semibold">{p.nama_produk}</div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {p.kode_produk}{p.kode_barcode ? ` · ${p.kode_barcode}` : ''}
                        </div>
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono text-indigo-600">{p.qty_diterima_grn}</td>
                      <td className="px-2.5 py-2 text-right font-mono font-bold text-emerald-600">{p.qty_terjual}</td>
                      <td className="px-2.5 py-2 text-right font-mono text-slate-600 dark:text-slate-300">
                        {(p.disc_avg ?? 0).toFixed(2)}%
                      </td>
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

      {printDocs && (
        <Suspense fallback={null}>
          <PrintDocumentViewer
            open={Boolean(printDocs)}
            documents={printDocs}
            defaultPaper="A4_LANDSCAPE"
            onClose={() => setPrintDocs(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
