import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Barcode,
  CheckCircle2,
  Code2,
  Copy,
  Crosshair,
  Printer,
  RefreshCw,
  Search,
  Settings,
  TestTube2,
  X,
} from 'lucide-react';
import { backofficeApi } from '../../lib/backofficeApi';
import { posApi } from '../../lib/api';
import { formatCurrency } from '../../lib/format';
import { listLocalBridgePrinters, wrapTsplTitle } from '../../lib/printBridge';
import {
  buildRawLabelCommands,
  buildSensorCalibrationCommands,
  defaultLabelConfigFromHardware,
  expandLabelSlots,
  getSlotPositionLabel,
  printReport108Sheet,
  renderBarcodeSvgMarkup,
  resolveTagBarcodeValue,
  sendRawLabelCommands,
  type LabelOutputMode,
  type LabelPrintJobConfig,
  type TagPriceQueueItem,
} from '../../lib/labelPrintEngine';
import { exportToExcel, exportToPDF } from '../../lib/exportUtils';
import { ExportButtons } from '../../components/common/ExportButtons';
import { useAuthStore } from '../../store/authStore';
import type { Product } from '../../types/pos';

/**
 * Porting penuh legacy frmPrintTagPrice.vb + ModBarcodePrinter.vb (menu_id: 86) sesuai README §6:
 * - Grid Master Produk Aktif (t_produk) dengan Checkbox Pilih, Kode Barcode (EAN-8), Qty Cetak inline,
 *   Pilih Semua, Terapkan Qty Massal, & Double-Click Quick Print.
 * - Banner status Printer Label dari Pengaturan Hardware (t_terminal_setting) + Kalibrasi Sensor & Test Label.
 * - Dialog Konfirmasi Cetak (dlgPrintLabelModern + dlgThermalPreviewConfirm):
 *   * 3 Mode Output: Direct Thermal (TSPL / ZPL), Report rptLabelHarga108 (5 Kolom), Report rptLabelHarga108EAN (EAN-8)
 *   * Posisi Cepat Kolom (Kiri / Tengah / Kanan) & Mulai Slot ke- (SKIP slot kosong)
 *   * BACKFEED 1 baris otomatis (TSPL) untuk mengisi sisa kolom kosong pada roll stiker
 *   * Toggle elemen label: Nama Produk, Harga Jual, Angka Barcode, Tanggal Cetak, Nomor Urut
 *   * Live Visual Preview baris pertama + Inspektor & Salin kode RAW TSPL/ZPL
 */
export function PrintTagPricePage() {
  const navigate = useNavigate();
  const { terminalId } = useAuthStore();

  const [search, setSearch] = useState('');
  const [selectedMap, setSelectedMap] = useState<Record<string, boolean>>({});
  const [qtyMap, setQtyMap] = useState<Record<string, number>>({});
  const [bulkQty, setBulkQty] = useState<number>(2);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [printing, setPrinting] = useState(false);

  // Print Confirmation Modal state (dlgPrintLabelModern)
  const [modalOpen, setModalOpen] = useState(false);
  const [modalProducts, setModalProducts] = useState<Product[]>([]);
  const [outputMode, setOutputMode] = useState<LabelOutputMode>('direct_thermal');
  const [singleQty, setSingleQty] = useState<number>(2);
  const [batchMultiplier, setBatchMultiplier] = useState<number>(1);
  const [startSlot, setStartSlot] = useState<number>(1);
  const [jobCfg, setJobCfg] = useState<LabelPrintJobConfig>(() => defaultLabelConfigFromHardware());
  const [showRawCode, setShowRawCode] = useState(false);

  // Load active products (t_produk status_aktif = 'Y')
  const productsQ = useQuery({
    queryKey: ['bo-products-tagprice'],
    queryFn: () => backofficeApi.listProducts({ status_aktif: 'Y', limit: 500 }),
  });

  // Load active terminal hardware settings (Tab 3: Printer Label)
  const hwQ = useQuery({
    queryKey: ['pos-hw-label', terminalId],
    queryFn: () => posApi.getHardwareSetting(terminalId),
    staleTime: 30_000,
  });

  // Load installed Windows printers (Local Print Bridge -> fallback Backend)
  const printersQ = useQuery({
    queryKey: ['local-printers-tagprice'],
    queryFn: async () => {
      const bridgeList = await listLocalBridgePrinters();
      if (bridgeList && bridgeList.length > 0) return bridgeList;
      try {
        const res = await backofficeApi.listSystemPrinters();
        return res.printers ?? [];
      } catch {
        return [];
      }
    },
    staleTime: 60_000,
  });

  const baseCfg = useMemo(() => defaultLabelConfigFromHardware(hwQ.data), [hwQ.data]);

  useEffect(() => {
    setJobCfg(baseCfg);
  }, [baseCfg]);

  const allProducts = productsQ.data?.items ?? [];
  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allProducts;
    return allProducts.filter(
      (p) =>
        p.kode_produk.toLowerCase().includes(q) ||
        p.nama_produk.toLowerCase().includes(q) ||
        (p.kode_barcode ?? '').toLowerCase().includes(q) ||
        (p.kode_isbn ?? '').toLowerCase().includes(q),
    );
  }, [allProducts, search]);

  const selectedProducts = useMemo(
    () => allProducts.filter((p) => Boolean(selectedMap[p.kode_produk])),
    [allProducts, selectedMap],
  );

  const totalSelectedLabels = useMemo(
    () => selectedProducts.reduce((sum, p) => sum + Math.max(1, qtyMap[p.kode_produk] ?? 1), 0),
    [selectedProducts, qtyMap],
  );

  const allFilteredChecked =
    filteredProducts.length > 0 && filteredProducts.every((p) => Boolean(selectedMap[p.kode_produk]));

  const toggleSelectAllFiltered = (checked: boolean) => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      for (const p of filteredProducts) {
        next[p.kode_produk] = checked;
      }
      return next;
    });
  };

  const applyBulkQty = () => {
    const val = Math.max(1, Math.min(9999, Math.floor(bulkQty || 1)));
    setBulkQty(val);
    const targets = selectedProducts.length > 0 ? selectedProducts : filteredProducts.slice(0, 1);
    if (targets.length === 0) return;
    setQtyMap((prev) => {
      const next = { ...prev };
      for (const p of targets) {
        next[p.kode_produk] = val;
      }
      return next;
    });
    if (selectedProducts.length === 0 && targets[0]) {
      setSelectedMap((prev) => ({ ...prev, [targets[0].kode_produk]: true }));
    }
    setFeedback({ type: 'ok', text: `Qty Cetak = ${val} diterapkan ke ${targets.length} produk terpilih.` });
  };

  const openPrintDialog = (targets: Product[]) => {
    if (targets.length === 0) {
      setFeedback({ type: 'err', text: 'Pilih / centang minimal satu produk terlebih dahulu!' });
      return;
    }
    setFeedback(null);
    setModalProducts(targets);
    setSingleQty(targets.length === 1 ? Math.max(1, qtyMap[targets[0].kode_produk] ?? 2) : 1);
    setBatchMultiplier(1);
    setStartSlot(1);
    setJobCfg({ ...baseCfg, backfeedOneRow: false });
    setOutputMode(baseCfg.printerName ? 'direct_thermal' : 'report_108_ean');
    setShowRawCode(false);
    setModalOpen(true);
  };

  const modalQueueItems: TagPriceQueueItem[] = useMemo(
    () =>
      modalProducts.map((p) => ({
        kode_produk: p.kode_produk,
        kode_barcode: resolveTagBarcodeValue(p),
        kode_isbn: p.kode_isbn,
        nama_produk: p.nama_produk,
        harga: p.harga,
        qty: modalProducts.length === 1 ? Math.max(1, singleQty) : Math.max(1, qtyMap[p.kode_produk] ?? 1),
      })),
    [modalProducts, singleQty, qtyMap],
  );

  const expandedSlots = useMemo(
    () => expandLabelSlots(modalQueueItems, startSlot, modalProducts.length > 1 ? batchMultiplier : 1),
    [modalQueueItems, startSlot, batchMultiplier, modalProducts.length],
  );

  const actualLabelCount = useMemo(() => expandedSlots.filter((s) => !s.isBlank).length, [expandedSlots]);
  const effectiveCols = outputMode === 'direct_thermal' ? Math.max(1, jobCfg.cols) : 5;
  const estimatedRows = Math.ceil(expandedSlots.length / effectiveCols);
  const rawPreviewCode = useMemo(
    () => (outputMode === 'direct_thermal' ? buildRawLabelCommands(expandedSlots, jobCfg) : ''),
    [outputMode, expandedSlots, jobCfg],
  );

  const handleExecutePrint = async () => {
    if (modalProducts.length === 1) {
      setQtyMap((prev) => ({ ...prev, [modalProducts[0].kode_produk]: Math.max(1, singleQty) }));
    }

    setPrinting(true);
    try {
      if (outputMode === 'direct_thermal') {
        if (!jobCfg.printerName.trim()) {
          setFeedback({ type: 'err', text: 'Pilih Target Printer Label Windows terlebih dahulu.' });
          setPrinting(false);
          return;
        }
        const raw = buildRawLabelCommands(expandedSlots, jobCfg);
        const res = await sendRawLabelCommands(
          raw,
          jobCfg.printerName,
          `Tag Price ${jobCfg.protocol} (${actualLabelCount} label)`,
        );
        setFeedback({ type: res.via === 'bridge' ? 'ok' : 'err', text: res.message });
        if (res.via === 'bridge') setModalOpen(false);
      } else {
        const res = printReport108Sheet(expandedSlots, outputMode === 'report_108_ean', jobCfg);
        setFeedback({ type: 'ok', text: res.message });
        setModalOpen(false);
      }
    } finally {
      setPrinting(false);
    }
  };

  const handleTestPrint = async () => {
    if (!baseCfg.printerName) {
      setFeedback({ type: 'err', text: 'Printer Label belum dikonfigurasi di Pengaturan Hardware.' });
      return;
    }
    setPrinting(true);
    try {
      const sampleItems: TagPriceQueueItem[] = Array.from({ length: Math.max(1, baseCfg.cols) }, (_, i) => ({
        kode_produk: `TEST-${i + 1}`,
        kode_barcode: `200000${i + 1}${((10 - ((2 * 3 + (i + 1) * 3) % 10)) % 10)}`,
        nama_produk: `TEST LABEL PRODUK KOLOM ${i + 1}`,
        harga: 15000 * (i + 1),
        qty: 1,
      }));
      const raw = buildRawLabelCommands(expandLabelSlots(sampleItems, 1, 1), baseCfg);
      const res = await sendRawLabelCommands(raw, baseCfg.printerName, 'Test Kalibrasi Label 1 Baris');
      setFeedback({ type: res.via === 'bridge' ? 'ok' : 'err', text: res.message });
    } finally {
      setPrinting(false);
    }
  };

  const handleCalibrateSensor = async () => {
    if (!baseCfg.printerName) {
      setFeedback({ type: 'err', text: 'Printer Label belum dikonfigurasi di Pengaturan Hardware.' });
      return;
    }
    setPrinting(true);
    try {
      const cmd = buildSensorCalibrationCommands(baseCfg);
      const res = await sendRawLabelCommands(cmd, baseCfg.printerName, `Kalibrasi Sensor ${baseCfg.protocol}`);
      setFeedback({ type: res.via === 'bridge' ? 'ok' : 'err', text: res.message });
    } finally {
      setPrinting(false);
    }
  };

  const buildTagExportCfg = () => {
    const source = selectedProducts.length > 0 ? selectedProducts : filteredProducts;
    return {
      title: 'Daftar Cetak Tag Price & Barcode Label (frmPrintTagPrice)',
      subtitle: selectedProducts.length > 0 ? `${selectedProducts.length} produk terpilih` : `Semua produk tampil (${source.length})`,
      fileName: 'cetak-tag-price-barcode',
      rows: source.map((p) => ({
        kode_produk: p.kode_produk,
        kode_barcode: resolveTagBarcodeValue(p),
        nama_produk: p.nama_produk,
        kode_isbn: p.kode_isbn ?? '',
        satuan: p.satuan ?? 'PCS',
        harga: p.harga,
        diskon: p.diskon,
        qty_cetak: qtyMap[p.kode_produk] ?? 1,
      })),
      columns: [
        { key: 'kode_produk', header: 'Kode Produk' },
        { key: 'kode_barcode', header: 'Kode Barcode (EAN-8)' },
        { key: 'nama_produk', header: 'Nama Produk' },
        { key: 'kode_isbn', header: 'Kode ISBN' },
        { key: 'satuan', header: 'Satuan' },
        { key: 'harga', header: 'Harga', isMoney: true, align: 'right' as const },
        { key: 'diskon', header: 'Diskon %', isNumber: true, align: 'right' as const },
        { key: 'qty_cetak', header: 'Qty Cetak', isNumber: true, align: 'right' as const },
      ],
    };
  };

  const estRowsSummary = Math.ceil(totalSelectedLabels / Math.max(1, baseCfg.cols));
  const printerChoices = useMemo(() => {
    const set = new Set<string>(printersQ.data ?? []);
    if (baseCfg.printerName) set.add(baseCfg.printerName);
    if (jobCfg.printerName) set.add(jobCfg.printerName);
    return Array.from(set);
  }, [printersQ.data, baseCfg.printerName, jobCfg.printerName]);

  return (
    <div className="space-y-4">
      {/* Header & Printer Info Banner (Legacy frmPrintTagPrice.UpdatePrinterBanner) */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Barcode className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            Cetak Tag Price &amp; Barcode Label (frmPrintTagPrice)
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 font-bold border ${baseCfg.printerName
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                }`}
            >
              <Printer className="h-3.5 w-3.5" />
              {baseCfg.printerName
                ? `Printer: ${baseCfg.printerName} (${baseCfg.cols} Kolom | ${baseCfg.widthMm}×${baseCfg.heightMm} mm | ${baseCfg.protocol} | ${baseCfg.mediaSensor})`
                : 'Printer Label: [Belum Diset — Atur di Pengaturan Hardware]'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportButtons
            onExportExcel={() => exportToExcel(buildTagExportCfg())}
            onExportPdf={() => exportToPDF(buildTagExportCfg())}
            disabled={filteredProducts.length === 0}
          />
          <button
            type="button"
            disabled={printing || !baseCfg.printerName}
            onClick={() => void handleTestPrint()}
            title="Cetak Test 1 Baris Penuh"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
          >
            <TestTube2 className="h-3.5 w-3.5 text-indigo-500" /> Test 1 Baris
          </button>
          <button
            type="button"
            disabled={printing || !baseCfg.printerName}
            onClick={() => void handleCalibrateSensor()}
            title="Kalibrasi Sensor GAP/BLINE (GAPDETECT / ~JC)"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
          >
            <Crosshair className="h-3.5 w-3.5 text-amber-500" /> Kalibrasi
          </button>
          <button
            type="button"
            onClick={() => navigate('/backoffice/settings/hardware')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-3 py-1.5 text-xs font-semibold"
          >
            <Settings className="h-3.5 w-3.5" /> Setting Printer
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 ${feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
            }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="opacity-60 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Batch Toolbar (Legacy: CePilihSemua, Jml + btnTerapkanQty, btnCetakCepat) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode, barcode EAN-8, nama produk, ISBN..."
              className="w-64 sm:w-80 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-3 py-1.5 text-xs"
            />
          </div>

          <label className="inline-flex items-center gap-2 font-bold cursor-pointer select-none">
            <input
              type="checkbox"
              checked={allFilteredChecked}
              onChange={(e) => toggleSelectAllFiltered(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            Pilih Semua ({filteredProducts.length})
          </label>

          <div className="flex items-center gap-1.5 pl-2 border-l border-slate-200 dark:border-slate-700">
            <span className="font-semibold text-slate-500">Qty Massal:</span>
            <input
              type="number"
              min={1}
              max={9999}
              value={bulkQty}
              onChange={(e) => setBulkQty(Math.max(1, Number(e.target.value) || 1))}
              className="w-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-amber-50 dark:bg-slate-800 px-2 py-1 text-right font-mono font-bold"
            />
            <button
              type="button"
              onClick={applyBulkQty}
              className="rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 px-2.5 py-1 font-bold"
            >
              Terapkan Qty
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void productsQ.refetch()}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Refresh Produk"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${productsQ.isFetching ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            disabled={selectedProducts.length === 0}
            onClick={() => openPrintDialog(selectedProducts)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white px-4 py-2 text-xs font-bold shadow-sm"
          >
            <Printer className="h-4 w-4" />
            Cetak Label ({selectedProducts.length} Produk · {totalSelectedLabels} Label)
          </button>
        </div>
      </div>

      {/* Selection Summary Strip (Legacy lbl_Summary) */}
      <div className="rounded-xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 px-4 py-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
        <span>
          Terpilih: <strong className="text-indigo-600 dark:text-indigo-400">{selectedProducts.length} produk</strong> | Total:{' '}
          <strong className="text-slate-900 dark:text-white">{totalSelectedLabels.toLocaleString('id-ID')} label</strong> | Estimasi:{' '}
          <strong>
            {estRowsSummary.toLocaleString('id-ID')} baris ({baseCfg.cols} kolom)
          </strong>
        </span>
        <span className="text-slate-400">Tip: Klik ganda (double-click) baris produk untuk Cetak Cepat 1 produk</span>
      </div>

      {/* Product Master Grid (Legacy gv_master) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
        <div className="overflow-auto max-h-[520px]">
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800/95 text-[11px] uppercase text-slate-500 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="px-3 py-2.5 text-center w-12">Pilih</th>
                <th className="px-3 py-2.5 text-left">Kode Produk</th>
                <th className="px-3 py-2.5 text-center">Kode Barcode (EAN-8)</th>
                <th className="px-3 py-2.5 text-left">Nama Produk</th>
                <th className="px-3 py-2.5 text-left">Kode ISBN</th>
                <th className="px-3 py-2.5 text-center">Satuan</th>
                <th className="px-3 py-2.5 text-right">Harga</th>
                <th className="px-3 py-2.5 text-right">Diskon</th>
                <th className="px-3 py-2.5 text-right w-24">Qty Cetak</th>
                <th className="px-3 py-2.5 text-right w-24">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {productsQ.isLoading ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-400">
                    Memuat katalog produk aktif (t_produk)...
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-400">
                    Tidak ada produk yang cocok dengan pencarian.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => {
                  const checked = Boolean(selectedMap[p.kode_produk]);
                  const qty = qtyMap[p.kode_produk] ?? 1;
                  const resolvedBc = resolveTagBarcodeValue(p);
                  return (
                    <tr
                      key={p.kode_produk}
                      onDoubleClick={() => openPrintDialog([p])}
                      className={`transition cursor-pointer ${checked
                          ? 'bg-indigo-50/70 dark:bg-indigo-950/35'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                    >
                      <td
                        className="px-3 py-2 text-center"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedMap((prev) => ({ ...prev, [p.kode_produk]: !prev[p.kode_produk] }));
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => { }}
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                        />
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300">{p.kode_produk}</td>
                      <td className="px-3 py-2 text-center font-mono font-bold text-indigo-700 dark:text-indigo-300">
                        {p.kode_barcode || <span className="text-slate-400 font-normal">{resolvedBc}</span>}
                      </td>
                      <td className="px-3 py-2 font-semibold text-slate-900 dark:text-white">{p.nama_produk}</td>
                      <td className="px-3 py-2 font-mono text-slate-500">{p.kode_isbn || '-'}</td>
                      <td className="px-3 py-2 text-center">{p.satuan || 'PCS'}</td>
                      <td className="px-3 py-2 text-right font-bold tabular-nums">{formatCurrency(p.harga)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{p.diskon ? `${p.diskon}%` : '-'}</td>
                      <td className="px-3 py-1.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="number"
                          min={1}
                          max={9999}
                          value={qty}
                          onChange={(e) => {
                            const val = Math.max(1, Math.min(9999, Number(e.target.value) || 1));
                            setQtyMap((prev) => ({ ...prev, [p.kode_produk]: val }));
                            setSelectedMap((prev) => ({ ...prev, [p.kode_produk]: true }));
                          }}
                          className="w-20 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50/90 dark:bg-amber-950/30 px-2 py-1 text-right font-mono font-bold text-slate-900 dark:text-amber-200"
                        />
                      </td>
                      <td className="px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => openPrintDialog([p])}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-600 text-indigo-700 dark:text-indigo-300 hover:text-white px-2.5 py-1 text-[11px] font-bold transition"
                        >
                          <Printer className="h-3 w-3" /> Cetak
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL KONFIRMASI & PREVIEW CETAK LABEL (Legacy dlgPrintLabelModern + dlgThermalPreviewConfirm) */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-4xl rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden text-xs my-auto">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950/60">
              <div>
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Printer className="h-4 w-4 text-indigo-600" />
                  Konfirmasi &amp; Pengaturan Cetak Label (frmPrintTagPrice)
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {modalProducts.length === 1
                    ? `${modalProducts[0].nama_produk} (${modalProducts[0].kode_produk}) · Barcode: ${resolveTagBarcodeValue(modalProducts[0])} · ${formatCurrency(modalProducts[0].harga)}`
                    : `${modalProducts.length} Produk Terpilih (Batch Print) — Menggunakan Barcode EAN-8 & Qty Cetak per baris`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Settings Panel (7 cols) */}
              <div className="lg:col-span-7 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 dark:text-slate-200">Template / Skema Output Cetak</label>
                    <select
                      value={outputMode}
                      onChange={(e) => setOutputMode(e.target.value as LabelOutputMode)}
                      className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-semibold"
                    >
                      <option value="direct_thermal">
                        Direct Thermal Label Printer ({jobCfg.protocol} — Xprinter / TSC / Zebra)
                      </option>
                      <option value="report_108_ean">Report rptLabelHarga108EAN (Stiker 108 · 5 Kolom Format EAN-8)</option>
                      <option value="report_108">Report rptLabelHarga108 (Stiker 108 · 5 Kolom Standar Code 39)</option>
                    </select>
                  </div>

                  {outputMode === 'direct_thermal' && (
                    <>
                      <div className="sm:col-span-2">
                        <label className="font-bold text-slate-700 dark:text-slate-200">Target Printer Label (Driver Windows)</label>
                        <select
                          value={jobCfg.printerName}
                          onChange={(e) => setJobCfg((c) => ({ ...c, printerName: e.target.value }))}
                          className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-semibold"
                        >
                          <option value="">-- Pilih Printer Label Windows --</option>
                          {printerChoices.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Protokol Thermal</label>
                        <select
                          value={jobCfg.protocol}
                          onChange={(e) => setJobCfg((c) => ({ ...c, protocol: e.target.value as 'TSPL' | 'ZPL' }))}
                          className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono font-bold"
                        >
                          <option value="TSPL">TSPL / TSPL2 (Xprinter, TSC)</option>
                          <option value="ZPL">ZPL (Zebra, Honeywell)</option>
                        </select>
                      </div>
                      <div>
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Jumlah Kolom Roll</label>
                        <select
                          value={jobCfg.cols}
                          onChange={(e) => setJobCfg((c) => ({ ...c, cols: Number(e.target.value) || 2 }))}
                          className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-bold"
                        >
                          <option value={1}>1 Kolom</option>
                          <option value={2}>2 Kolom (33×15 mm Standar)</option>
                          <option value={3}>3 Kolom</option>
                        </select>
                      </div>
                    </>
                  )}

                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-300">
                      {modalProducts.length === 1 ? 'Jumlah Label (Pcs)' : 'Pengali Copy (×)'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={2000}
                      value={modalProducts.length === 1 ? singleQty : batchMultiplier}
                      onChange={(e) => {
                        const val = Math.max(1, Number(e.target.value) || 1);
                        if (modalProducts.length === 1) setSingleQty(val);
                        else setBatchMultiplier(val);
                      }}
                      className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-300">Mulai Slot ke- (SKIP Awal)</label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={startSlot}
                      onChange={(e) => setStartSlot(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
                      className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono font-bold"
                    />
                  </div>
                </div>

                {/* Quick Position Buttons (Kiri / Tengah / Kanan) */}
                <div className="space-y-1.5">
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Posisi Cepat Kolom Awal</label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setStartSlot(1)}
                      className={`px-3 py-1.5 rounded-xl font-bold border transition ${startSlot === 1
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                        }`}
                    >
                      {startSlot === 1 ? '✓ ' : ''}Kiri (Slot 1)
                    </button>
                    {effectiveCols >= 3 && (
                      <button
                        type="button"
                        onClick={() => setStartSlot(2)}
                        className={`px-3 py-1.5 rounded-xl font-bold border transition ${startSlot === 2
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                          }`}
                      >
                        {startSlot === 2 ? '✓ ' : ''}Tengah (Slot 2)
                      </button>
                    )}
                    {effectiveCols >= 2 && (
                      <button
                        type="button"
                        onClick={() => setStartSlot(effectiveCols >= 3 ? 3 : 2)}
                        className={`px-3 py-1.5 rounded-xl font-bold border transition ${startSlot === (effectiveCols >= 3 ? 3 : 2)
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                          }`}
                      >
                        {startSlot === (effectiveCols >= 3 ? 3 : 2) ? '✓ ' : ''}Kanan (Slot {effectiveCols >= 3 ? 3 : 2})
                      </button>
                    )}
                  </div>
                </div>

                {/* TSPL BACKFEED 1 Row Option */}
                {outputMode === 'direct_thermal' && jobCfg.protocol === 'TSPL' && (
                  <label className="flex items-start gap-2.5 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={jobCfg.backfeedOneRow}
                      onChange={(e) => setJobCfg((c) => ({ ...c, backfeedOneRow: e.target.checked }))}
                      className="mt-0.5 h-4 w-4 rounded border-amber-400 text-amber-600"
                    />
                    <div>
                      <div className="font-bold text-amber-900 dark:text-amber-200">
                        Tarik mundur 1 baris otomatis (BACKFEED)
                      </div>
                      <div className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
                        Berguna saat mencetak 1 label di kolom kanan untuk mengisi sisa slot kosong pada baris roll sebelumnya.
                      </div>
                    </div>
                  </label>
                )}

                {/* Display Element Checkboxes */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
                  <div className="font-bold text-slate-700 dark:text-slate-200">Pengaturan Display Elemen pada Label</div>
                  <div className="flex flex-wrap gap-3">
                    {[
                      { key: 'showProductName' as const, label: 'Nama Produk' },
                      { key: 'showPrice' as const, label: 'Harga Jual' },
                      { key: 'showBarcodeText' as const, label: 'Angka Barcode' },
                      { key: 'showPrintDate' as const, label: 'Tanggal Cetak' },
                      { key: 'showSeqNumber' as const, label: 'Nomor Urut (#)' },
                    ].map((opt) => (
                      <label key={opt.key} className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={jobCfg[opt.key]}
                          onChange={(e) => setJobCfg((c) => ({ ...c, [opt.key]: e.target.checked }))}
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        {opt.label}
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right Live Visual Preview (5 cols — Legacy dlgThermalPreviewConfirm) */}
              <div className="lg:col-span-5 flex flex-col justify-between gap-4">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-slate-800 dark:text-slate-100">
                      Preview Baris Pertama ({effectiveCols} Kolom)
                    </span>
                    <span className="font-mono text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                      {actualLabelCount} label · {estimatedRows} baris
                    </span>
                  </div>

                  <div className="text-[11px] text-slate-500">
                    Mulai: <strong>{getSlotPositionLabel(startSlot, effectiveCols)}</strong>
                    {jobCfg.backfeedOneRow && outputMode === 'direct_thermal' && (
                      <span className="ml-2 text-amber-700 dark:text-amber-400 font-bold">• BACKFEED AKTIF</span>
                    )}
                  </div>

                  <div
                    className="grid gap-2"
                    style={{ gridTemplateColumns: `repeat(${Math.min(effectiveCols, 3)}, minmax(0, 1fr))` }}
                  >
                    {Array.from({ length: Math.min(effectiveCols, 3) }, (_, colIdx) => {
                      const slot = expandedSlots[colIdx];
                      const colCaption = getSlotPositionLabel(colIdx + 1, effectiveCols);
                      if (!slot || slot.isBlank) {
                        return (
                          <div key={colIdx} className="space-y-1">
                            <div className="text-[10px] text-slate-500 font-semibold">{colCaption}</div>
                            <div className="h-28 rounded-lg border border-dashed border-slate-400 bg-[repeating-linear-gradient(135deg,#e2e8f0_0_6px,#f8fafc_6px_12px)] flex items-center justify-center text-[10px] font-bold text-slate-500">
                              KOSONG / SKIP
                            </div>
                          </div>
                        );
                      }
                      const titleLines = jobCfg.showProductName ? wrapTsplTitle(slot.nama_produk, 22) : [];
                      const bcSvg = renderBarcodeSvgMarkup(
                        slot.kode_barcode,
                        outputMode === 'report_108_ean',
                        32,
                      );
                      const bottomParts: string[] = [];
                      if (jobCfg.showPrice) bottomParts.push(formatCurrency(slot.harga));
                      if (jobCfg.showPrintDate) {
                        const d = new Date();
                        bottomParts.push(
                          `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(-2)}`,
                        );
                      }
                      if (jobCfg.showSeqNumber && slot.nomor_urut > 0) bottomParts.push(`#${slot.nomor_urut}`);

                      return (
                        <div key={colIdx} className="space-y-1">
                          <div className="text-[10px] text-slate-500 font-semibold">{colCaption}</div>
                          <div className="h-28 rounded-lg border border-slate-300 bg-white text-slate-900 p-2 flex flex-col justify-between items-center text-center overflow-hidden shadow-xs">
                            {titleLines.length > 0 && (
                              <div className="w-full font-mono font-bold text-[9px] leading-tight">
                                {titleLines.map((ln, i) => (
                                  <div key={i} className="truncate">
                                    {ln}
                                  </div>
                                ))}
                              </div>
                            )}
                            <div
                              className="w-[92%]"
                              dangerouslySetInnerHTML={{ __html: bcSvg }}
                            />
                            {jobCfg.showBarcodeText && (
                              <div className="font-mono text-[9px] leading-none truncate w-full">{slot.kode_barcode}</div>
                            )}
                            {bottomParts.length > 0 && (
                              <div className="font-extrabold text-[10px] leading-none truncate w-full">
                                {bottomParts.join('  ')}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {outputMode === 'direct_thermal' && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => setShowRawCode((v) => !v)}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          <Code2 className="h-3.5 w-3.5" />
                          {showRawCode ? `Sembunyikan RAW ${jobCfg.protocol}` : `Inspeksi RAW ${jobCfg.protocol}`}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(rawPreviewCode);
                            setFeedback({ type: 'ok', text: `Perintah RAW ${jobCfg.protocol} disalin ke clipboard.` });
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white"
                        >
                          <Copy className="h-3 w-3" /> Salin RAW
                        </button>
                      </div>
                      {showRawCode && (
                        <pre className="rounded-xl bg-slate-950 text-emerald-300 p-3 text-[10px] font-mono overflow-auto max-h-36">
                          {rawPreviewCode}
                        </pre>
                      )}
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 px-3.5 py-2.5 text-[11px] font-bold text-indigo-800 dark:text-indigo-200">
                  Ringkasan: {actualLabelCount.toLocaleString('id-ID')} label · {estimatedRows.toLocaleString('id-ID')} baris ({effectiveCols} kolom)
                  {outputMode === 'direct_thermal' ? ` → Direct ${jobCfg.protocol} (${jobCfg.printerName || 'Belum pilih printer'})` : ` → ${outputMode === 'report_108_ean' ? 'rptLabelHarga108EAN' : 'rptLabelHarga108'}`}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Batal (Esc)
              </button>
              <button
                type="button"
                disabled={printing || actualLabelCount === 0}
                onClick={() => void handleExecutePrint()}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white px-5 py-2.5 font-extrabold shadow-sm"
              >
                <Printer className="h-4 w-4" />
                {printing
                  ? 'Mengirim ke Printer...'
                  : outputMode === 'direct_thermal'
                    ? `CETAK LANGSUNG (${jobCfg.protocol})`
                    : 'CETAK / PREVIEW LEMBAR 108'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
