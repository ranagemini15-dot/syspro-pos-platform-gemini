import { AppDateInput } from '../../ui/AppDateInput';
import { lazy, Suspense, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileCode2 } from 'lucide-react';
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
import {
  ActionIconButton,
  CrudButton,
  DataGridTable,
  FeedbackAlert,
  FilterToolbar,
  RowActionGroup,
  StatCard,
  StatCardGrid,
  useDataGrid,
  type DataGridColumn,
} from '../../ui';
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
  const [onlyUnsettled, setOnlyUnsettled] = useState(true);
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
    queryKey: ['bo-scm-supplier-stock-sales', tglAwal, tglAkhir, entityId, warehouseId, search, onlyUnsettled],
    queryFn: () =>
      backofficeApi.listSupplierStockSales({
        tgl_awal: tglAwal,
        tgl_akhir: tglAkhir,
        entity_id: entityId > 0 ? entityId : undefined,
        warehouse_id: warehouseId > 0 ? warehouseId : undefined,
        q: search,
        only_unsettled: onlyUnsettled,
      }),
  });

  const { data: detailData, isFetching: detailLoading } = useQuery({
    queryKey: ['bo-scm-supplier-stock-sales-detail', selectedSup?.kode_suplier, tglAwal, tglAkhir, entityId, warehouseId, onlyUnsettled],
    queryFn: () =>
      backofficeApi.getSupplierStockSalesDetails(selectedSup!.kode_suplier, {
        tgl_awal: tglAwal,
        tgl_akhir: tglAkhir,
        entity_id: entityId > 0 ? entityId : undefined,
        warehouse_id: warehouseId > 0 ? warehouseId : undefined,
        only_unsettled: onlyUnsettled,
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

  const supColumns = useMemo<DataGridColumn<SupplierStockSalesRow>[]>(
    () => [
      {
        key: 'nama_suplier',
        header: 'Supplier',
        accessor: (r) => `${r.nama_suplier} ${r.kode_suplier} ${r.kota_suplier ?? ''}`,
        render: (r) => (
          <div>
            <div className="font-bold text-slate-900 dark:text-white">{r.nama_suplier}</div>
            <div className="text-[10px] font-mono text-slate-400">
              {r.kode_suplier}{r.kota_suplier ? ` · ${r.kota_suplier}` : ''}
            </div>
          </div>
        ),
      },
      {
        key: 'total_sku',
        header: 'SKU',
        align: 'right',
        render: (r) => <span className="font-mono tabular-nums">{r.total_sku}</span>,
      },
      {
        key: 'qty_diterima_grn',
        header: 'Masuk (GRN)',
        align: 'right',
        render: (r) => <span className="font-mono text-indigo-600 font-semibold tabular-nums">{r.qty_diterima_grn}</span>,
      },
      {
        key: 'qty_terjual',
        header: 'Terjual (POS)',
        align: 'right',
        render: (r) => (
          <div className="text-right tabular-nums">
            <div className="font-mono text-emerald-600 font-bold">{r.qty_terjual}</div>
            {(r.qty_already_settled ?? 0) > 0 && (
              <div
                className="text-[9.5px] font-semibold text-amber-600 dark:text-amber-400"
                title="Qty penjualan pada periode ini yang sudah pernah dikunci di Tab 6 Closing Supplier"
              >
                Terkunci: {r.qty_already_settled} pcs
              </div>
            )}
          </div>
        ),
      },
      {
        key: 'stok_saat_ini',
        header: 'Sisa Stok',
        align: 'right',
        render: (r) => <span className="font-mono text-amber-600 font-bold tabular-nums">{r.stok_saat_ini}</span>,
      },
      {
        key: 'sell_through_pct',
        header: 'Sell-Through',
        align: 'right',
        render: (r) => <span className="font-mono tabular-nums">{r.sell_through_pct.toFixed(1)}%</span>,
      },
      {
        key: 'omzet_bersih',
        header: 'Omzet Bersih',
        isMoney: true,
        align: 'right',
        render: (r) => <span className="font-bold tabular-nums">{formatCurrency(r.omzet_bersih)}</span>,
      },
      {
        key: 'total_hpp',
        header: 'HPP Terjual',
        isMoney: true,
        align: 'right',
        render: (r) => <span className="tabular-nums text-slate-600 dark:text-slate-300">{formatCurrency(r.total_hpp)}</span>,
      },
      {
        key: 'nilai_stok_saat_ini',
        header: 'Valuasi Stok',
        isMoney: true,
        align: 'right',
        render: (r) => <span className="font-semibold tabular-nums text-sky-600">{formatCurrency(r.nilai_stok_saat_ini)}</span>,
      },
      {
        key: '_actions',
        header: 'Aksi',
        align: 'right',
        sortable: false,
        filterable: false,
        render: (r) => (
          <RowActionGroup
            extra={
              <button
                type="button"
                onClick={() => void handleExportERPXml([r.kode_suplier], r.kode_suplier)}
                disabled={exportingXml}
                title="Export XML Detail ERP khusus supplier ini"
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 px-2 py-1 text-[10.5px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 disabled:opacity-40"
              >
                <FileCode2 className="h-3 w-3" /> XML
              </button>
            }
            onPrint={() => void handlePrintHardcopy([r.kode_suplier])}
            printTitle="Cetak Hardcopy Laporan Supplier ini"
            onView={() => setSelectedSup(r)}
            viewTitle="Lihat Rincian Detail SKU"
          />
        ),
      },
    ],
    [exportingXml, printingHardcopy, tglAwal, tglAkhir, entityId, warehouseId],
  );

  const supGrid = useDataGrid({
    rows,
    columns: supColumns,
    getRowId: (r) => r.kode_suplier,
    pageSize: 50,
  });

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
        only_unsettled: onlyUnsettled,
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
        only_unsettled: onlyUnsettled,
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
      <FilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari supplier..."
        hasActiveFilter={entityId > 0 || warehouseId > 0 || search !== ''}
        onResetFilter={() => {
          setEntityId(0);
          setWarehouseId(0);
          setSearch('');
        }}
        actions={
          <>
            <CrudButton
              variant="primary"
              size="sm"
              icon="export"
              loading={exportingXml}
              loadingText="Menyiapkan..."
              disabled={rows.length === 0}
              title="Export Detail SKU format XML .NET DataSet (status_pajak, kode_barang, qty_all, disc_avg)"
              onClick={() => void handleExportERPXml()}
            >
              {selectedCodes.length > 0 ? `XML Detail (${selectedCodes.length})` : 'Export XML Detail'}
            </CrudButton>
            <CrudButton
              variant="secondary"
              size="sm"
              icon="print"
              loading={printingHardcopy}
              loadingText="Menyiapkan..."
              disabled={rows.length === 0}
              title="Cetak Hardcopy / PDF Laporan Penjualan & Stok per Supplier (1 dokumen per supplier)"
              onClick={() => void handlePrintHardcopy()}
            >
              {selectedCodes.length > 0 ? `Hardcopy (${selectedCodes.length})` : 'Cetak Hardcopy'}
            </CrudButton>
            <CrudButton
              variant="success"
              size="sm"
              icon="exportExcel"
              disabled={rows.length === 0}
              onClick={handleExportExcel}
            >
              Excel
            </CrudButton>
          </>
        }
      >
        <div className="flex items-center gap-1.5 text-xs">
          <span className="font-bold text-slate-500">Periode:</span>
          <AppDateInput
            value={tglAwal}
            onChange={(val) => setTglAwal(val)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
          />
          <span>s/d</span>
          <AppDateInput
            value={tglAkhir}
            onChange={(val) => setTglAkhir(val)}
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
        <label
          title="Kecualikan penjualan yang sudah di-Closing & dikunci pada Tab 6 agar tidak terlaporkan 2x ke Supplier"
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 cursor-pointer select-none"
        >
          <input
            type="checkbox"
            checked={onlyUnsettled}
            onChange={(e) => setOnlyUnsettled(e.target.checked)}
            className="rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500"
          />
          Hanya Belum Di-Closing (Anti-Double)
        </label>
      </FilterToolbar>

      {selectedCodes.length > 0 && (
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="font-bold text-indigo-900 dark:text-indigo-200">
            {selectedCodes.length} Supplier dicentang siap diserahkan (File XML Detail ERP + Hardcopy Print)
          </div>
          <div className="flex items-center gap-2">
            <CrudButton variant="primary" size="xs" icon="export" loading={exportingXml} onClick={() => void handleExportERPXml(selectedCodes)}>
              Unduh XML Detail
            </CrudButton>
            <CrudButton variant="secondary" size="xs" icon="print" loading={printingHardcopy} onClick={() => void handlePrintHardcopy(selectedCodes)}>
              Cetak Hardcopy ({selectedCodes.length} Dok)
            </CrudButton>
            <CrudButton variant="indigoSoft" size="xs" icon="reset" onClick={() => setCheckedSuppliers(new Set())}>
              Reset Pilihan
            </CrudButton>
          </div>
        </div>
      )}

      {notice && (
        <FeedbackAlert tone="info" onDismiss={() => setNotice(null)}>
          {notice}
        </FeedbackAlert>
      )}

      {/* KPI Strip */}
      <StatCardGrid cols={5}>
        <StatCard tone="indigo" label="Masuk GRN (Periode)" value={`${totals.grnQty.toLocaleString('id-ID')} pcs`} />
        <StatCard tone="emerald" label="Terjual POS (Periode)" value={`${totals.soldQty.toLocaleString('id-ID')} pcs`} />
        <StatCard tone="neutral" label="Omzet Bersih" value={formatCurrency(totals.omzet)} />
        <StatCard tone="amber" label="Sisa Stok Saat Ini" value={`${totals.stockQty.toLocaleString('id-ID')} pcs`} />
        <StatCard tone="sky" label="Valuasi Sisa Stok (HPP)" value={formatCurrency(totals.stockVal)} />
      </StatCardGrid>

      <DataGridTable
        rows={supGrid.visibleRows}
        exportRows={supGrid.sortedRows}
        columns={supColumns}
        getRowId={(r) => r.kode_suplier}
        loading={isLoading}
        sortKey={supGrid.sortKey}
        sortDir={supGrid.sortDir}
        onSort={supGrid.toggleSort}
        showInlineFilter
        columnFilters={supGrid.columnFilters}
        onColumnFilterChange={supGrid.setColumnFilter}
        selectable
        selectedIds={checkedSuppliers}
        onToggleSelectRow={(id) => toggleOne(String(id))}
        onToggleSelectAll={() => toggleAll(!allChecked)}
        activeRowId={selectedSup?.kode_suplier ?? null}
        onRowClick={(r) => setSelectedSup(r)}
        hasMore={supGrid.hasMore}
        onLoadMore={supGrid.loadMore}
        exportTitle="Laporan Penjualan & Posisi Stok per Supplier (SCM)"
        exportSubtitle={`Periode ${tglAwal} s/d ${tglAkhir} · ${lokasiLabel}`}
        exportFileName={`Laporan_Penjualan_Stok_Supplier_${tglAwal}_sd_${tglAkhir}`}
        hideFooterExport
        emptyText="Tidak ada data supplier untuk filter ini."
      />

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
              <CrudButton
                variant="primary"
                size="xs"
                icon="export"
                loading={exportingXml}
                onClick={() => void handleExportERPXml([selectedSup.kode_suplier], selectedSup.kode_suplier)}
              >
                Export XML Detail
              </CrudButton>
              <CrudButton
                variant="secondary"
                size="xs"
                icon="print"
                loading={printingHardcopy}
                onClick={() => void handlePrintHardcopy([selectedSup.kode_suplier])}
              >
                Cetak Hardcopy
              </CrudButton>
              <ActionIconButton icon="close" title="Tutup Detail SKU" onClick={() => setSelectedSup(null)} />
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
