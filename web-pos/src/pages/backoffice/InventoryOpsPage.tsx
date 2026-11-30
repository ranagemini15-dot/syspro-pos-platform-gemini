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

// import { useState } from 'react';
// import { useQuery, useQueryClient } from '@tanstack/react-query';
// import {
//   ClipboardCheck,
//   Eye,
//   PackagePlus,
//   Plus,
//   RotateCcw,
//   Search,
//   Sparkles,
//   Trash2,
//   Upload,
//   X,
// } from 'lucide-react';
// import {
//   backofficeApi,
//   type PaketBundlingRow,
//   type PembelianRow,
//   type ReturRow,
//   type ReturnDetailRow,
//   type StockHistoryRow,
//   type StockLocationRow,
// } from '../../lib/backofficeApi';
// import { APIError } from '../../lib/api';
// import { formatCurrency } from '../../lib/format';
// import type { DataGridColumn } from '../../hooks/useDataGrid';
// import { FormTemplateMasterDetailListNoDetail } from '../../components/templates/FormTemplateMasterDetailListNoDetail';
// import { PrintDocumentViewer, type PrintableDocument } from '../../components/common/PrintDocumentViewer';
// import { InventoryImportModal } from '../../components/common/InventoryImportModal';
// import type {
//   ImportedInventoryRow,
//   InventoryImportParseResult,
//   InventoryImportTarget,
// } from '../../lib/inventoryImportUtils';
// import { StockIntelligencePanel } from '../../components/backoffice/StockIntelligencePanel';

// export type InventoryViewMode = 'stok' | 'history-stok' | 'pembelian' | 'retur' | 'stok-opname' | 'paket';

// interface PurchaseDraftItem {
//   kode_produk: string;
//   nama_produk: string;
//   qty: number;
//   harga_beli: number;
//   satuan?: string;
//   kode_isbn?: string;
//   kode_barcode?: string;
// }

// /**
//  * Operational Inventory, Sales Return, Stock Opname, & Receiving module (Paket B):
//  * - frmReportStok (/backoffice/reports/stok) -> t_stok_lokasi + fallback t_stok_pameran + Smart Restock (DOI) & Dead-Stock
//  * - frmHistoryStok (/backoffice/reports/history-stok) -> t_stok_histori
//  * - frmPembelian (/backoffice/transaksi/pembelian) -> t_pembelian + Create Purchase Receiving & Excel/XML Import
//  * - frmReturPameran (/backoffice/transaksi/retur) -> t_retur_master + Create Return, Detail & Excel/XML Import
//  * - frmStokOpname (/backoffice/transaksi/stok-opname) -> Interactive Stock Opname & Batch Excel/XML Import
//  * - frmMasterPaket / Bundling (/backoffice/transaksi/paket)
//  */
// export function InventoryOpsPage({ view }: { view: InventoryViewMode }) {
//   const queryClient = useQueryClient();
//   const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);
//   const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

//   // --- Tab Laporan Stok: Posisi Stok vs Smart Restock (DOI) & Dead-Stock ---
//   const [stockTab, setStockTab] = useState<'posisi' | 'intelligence'>('posisi');

//   // --- Excel / XML Import Modal State ---
//   const [importTarget, setImportTarget] = useState<InventoryImportTarget | null>(null);
//   const [importApplying, setImportApplying] = useState(false);

//   // --- Return Modal State ---
//   const [showCreateReturn, setShowCreateReturn] = useState(false);
//   const [retInvoiceNo, setRetInvoiceNo] = useState('');
//   const [retKodePameran, setRetKodePameran] = useState('PMR-007');
//   const [retRemark, setRetRemark] = useState('');
//   const [retItems, setRetItems] = useState<Array<{ kode_produk: string; nama_produk: string; jumlah: number }>>([]);
//   const [retManualCode, setRetManualCode] = useState('');
//   const [retManualQty, setRetManualQty] = useState(1);
//   const [retLoadingInvoice, setRetLoadingInvoice] = useState(false);
//   const [retSubmitting, setRetSubmitting] = useState(false);
//   const [detailReturnNomor, setDetailReturnNomor] = useState<string | null>(null);
//   const [detailReturnItems, setDetailReturnItems] = useState<ReturnDetailRow[]>([]);
//   const [detailLoading, setDetailLoading] = useState(false);

//   // --- Stock Opname Modal State ---
//   const [showOpnameModal, setShowOpnameModal] = useState(false);
//   const [opnCabang, setOpnCabang] = useState('PMR-007');
//   const [opnKodeProduk, setOpnKodeProduk] = useState('');
//   const [opnNamaProduk, setOpnNamaProduk] = useState('');
//   const [opnQtySistem, setOpnQtySistem] = useState<number>(0);
//   const [opnQtyBaru, setOpnQtyBaru] = useState<string>('0');
//   const [opnKeterangan, setOpnKeterangan] = useState('');
//   const [opnSubmitting, setOpnSubmitting] = useState(false);

//   // --- Purchase / Receiving Modal State ---
//   const [showPurchaseModal, setShowPurchaseModal] = useState(false);
//   const [poNoFaktur, setPoNoFaktur] = useState('');
//   const [poCabang, setPoCabang] = useState('OUT01');
//   const [poStatus, setPoStatus] = useState('LUNAS');
//   const [poKeterangan, setPoKeterangan] = useState('');
//   const [poItems, setPoItems] = useState<PurchaseDraftItem[]>([]);
//   const [poPickCode, setPoPickCode] = useState('');
//   const [poPickQty, setPoPickQty] = useState(10);
//   const [poPickHarga, setPoPickHarga] = useState(0);
//   const [poSubmitting, setPoSubmitting] = useState(false);

//   const stockQ = useQuery({
//     queryKey: ['bo-stock-report'],
//     queryFn: () => backofficeApi.listStockReport(''),
//     enabled: view === 'stok' || view === 'stok-opname' || view === 'paket',
//   });
//   const historyQ = useQuery({
//     queryKey: ['bo-stock-history'],
//     queryFn: () => backofficeApi.listStockHistory(''),
//     enabled: view === 'history-stok',
//   });
//   const purchaseQ = useQuery({
//     queryKey: ['bo-purchases'],
//     queryFn: backofficeApi.listPurchases,
//     enabled: view === 'pembelian',
//   });
//   const returnQ = useQuery({
//     queryKey: ['bo-returns'],
//     queryFn: backofficeApi.listReturns,
//     enabled: view === 'retur',
//   });
//   const paketQ = useQuery({
//     queryKey: ['bo-paket'],
//     queryFn: backofficeApi.listPaket,
//     enabled: view === 'paket',
//   });
//   const productsQ = useQuery({
//     queryKey: ['bo-products-picker'],
//     queryFn: () => backofficeApi.listProducts({ status_aktif: 'Y', limit: 200 }),
//     enabled:
//       showCreateReturn ||
//       showOpnameModal ||
//       showPurchaseModal ||
//       Boolean(importTarget) ||
//       view === 'paket',
//     staleTime: 60_000,
//   });

//   // --- Paket Bundling State ---
//   const [showPaketModal, setShowPaketModal] = useState(false);
//   const [pktCode, setPktCode] = useState('');
//   const [pktName, setPktName] = useState('');
//   const [pktHarga, setPktHarga] = useState(0);
//   const [pktDiskon, setPktDiskon] = useState(0);
//   const [pktRemark, setPktRemark] = useState('');
//   const [pktItems, setPktItems] = useState<Array<{ kode_produk: string; nama_produk: string; jumlah: number; harga: number }>>([]);
//   const [pktPickCode, setPktPickCode] = useState('');
//   const [pktPickQty, setPktPickQty] = useState(1);
//   const [pktSubmitting, setPktSubmitting] = useState(false);

//   const productOptions = productsQ.data?.items ?? [];

//   const handleLoadInvoiceForReturn = async () => {
//     const code = retInvoiceNo.trim();
//     if (!code) return;
//     setRetLoadingInvoice(true);
//     setFeedback(null);
//     try {
//       const res = await backofficeApi.getPenjualanDetails(code);
//       if ((res.items ?? []).length === 0) {
//         setFeedback({ type: 'err', text: `Detail faktur "${code}" tidak ditemukan.` });
//       } else {
//         setRetItems(
//           res.items.map((it) => ({
//             kode_produk: it.kode_produk,
//             nama_produk: it.nama_produk || it.kode_produk,
//             jumlah: it.jumlah,
//           })),
//         );
//       }
//     } catch (err) {
//       setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal memuat item faktur.' });
//     } finally {
//       setRetLoadingInvoice(false);
//     }
//   };

//   const handleSubmitReturn = async () => {
//     const valid = retItems.filter((i) => i.kode_produk.trim() && i.jumlah > 0);
//     if (valid.length === 0) {
//       setFeedback({ type: 'err', text: 'Tambahkan minimal 1 produk yang diretur.' });
//       return;
//     }
//     setRetSubmitting(true);
//     setFeedback(null);
//     try {
//       const created = await backofficeApi.createReturn({
//         kode_pameran: retKodePameran.trim() || 'STORE',
//         kode_penjualan: retInvoiceNo.trim(),
//         remark: retRemark.trim(),
//         items: valid.map((i) => ({ kode_produk: i.kode_produk, jumlah: i.jumlah })),
//       });
//       setFeedback({
//         type: 'ok',
//         text: `Retur ${created.nomor_retur} berhasil disimpan. Stok telah dikembalikan & tercatat di History Stok.`,
//       });
//       setShowCreateReturn(false);
//       setRetInvoiceNo('');
//       setRetRemark('');
//       setRetItems([]);
//       void returnQ.refetch();
//       void queryClient.invalidateQueries({ queryKey: ['bo-stock-report'] });
//       void queryClient.invalidateQueries({ queryKey: ['bo-stock-history'] });
//       void queryClient.invalidateQueries({ queryKey: ['bo-stock-intelligence'] });
//     } catch (err) {
//       setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan dokumen retur.' });
//     } finally {
//       setRetSubmitting(false);
//     }
//   };

//   const handleOpenReturnDetail = async (nomor: string) => {
//     setDetailReturnNomor(nomor);
//     setDetailLoading(true);
//     try {
//       const res = await backofficeApi.getReturnDetails(nomor);
//       setDetailReturnItems(res.items ?? []);
//     } catch {
//       setDetailReturnItems([]);
//     } finally {
//       setDetailLoading(false);
//     }
//   };

//   const openOpnameForRow = (r: StockLocationRow) => {
//     setFeedback(null);
//     setOpnCabang(r.kode_cabang || 'PMR-007');
//     setOpnKodeProduk(r.kode_produk);
//     setOpnNamaProduk(r.nama_produk);
//     setOpnQtySistem(r.qty_fisik);
//     setOpnQtyBaru(String(r.qty_fisik));
//     setOpnKeterangan('');
//     setShowOpnameModal(true);
//   };

//   const handleSubmitOpname = async () => {
//     const qtyNum = Math.max(0, Math.floor(Number(opnQtyBaru) || 0));
//     if (!opnCabang.trim() || !opnKodeProduk.trim()) {
//       setFeedback({ type: 'err', text: 'Cabang/Lokasi dan Kode Produk wajib diisi.' });
//       return;
//     }
//     setOpnSubmitting(true);
//     setFeedback(null);
//     try {
//       const res = await backofficeApi.recordStockOpname({
//         kode_cabang: opnCabang.trim(),
//         kode_produk: opnKodeProduk.trim(),
//         qty_fisik_baru: qtyNum,
//         keterangan: opnKeterangan.trim(),
//       });
//       const sign = res.selisih > 0 ? `+${res.selisih}` : String(res.selisih);
//       setFeedback({
//         type: 'ok',
//         text: `Stok Opname ${res.no_transaksi} tersimpan (${res.kode_produk}: ${res.qty_sistem} → ${res.qty_fisik_baru}, selisih ${sign} pcs).`,
//       });
//       setShowOpnameModal(false);
//       void stockQ.refetch();
//       void queryClient.invalidateQueries({ queryKey: ['bo-stock-history'] });
//       void queryClient.invalidateQueries({ queryKey: ['bo-stock-intelligence'] });
//     } catch (err) {
//       setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan stok opname.' });
//     } finally {
//       setOpnSubmitting(false);
//     }
//   };

//   const handleSubmitPurchase = async () => {
//     if (!poCabang.trim() || poItems.length === 0) {
//       setFeedback({ type: 'err', text: 'Kode Cabang dan minimal 1 item pembelian wajib diisi.' });
//       return;
//     }
//     setPoSubmitting(true);
//     setFeedback(null);
//     try {
//       const created = await backofficeApi.createPurchase({
//         no_faktur_beli: poNoFaktur.trim() || undefined,
//         kode_cabang: poCabang.trim(),
//         status: poStatus,
//         keterangan: poKeterangan.trim(),
//         items: poItems.map((i) => ({
//           kode_produk: i.kode_produk,
//           qty: i.qty,
//           harga_beli: i.harga_beli,
//           nama_produk: i.nama_produk,
//           satuan: i.satuan,
//           kode_isbn: i.kode_isbn,
//           kode_barcode: i.kode_barcode,
//           harga_jual: i.harga_beli,
//         })),
//       });
//       setFeedback({
//         type: 'ok',
//         text: `Pembelian ${created.no_faktur_beli} (${created.total_item} pcs) berhasil disimpan & menambah stok cabang ${created.kode_cabang}.`,
//       });
//       setShowPurchaseModal(false);
//       setPoNoFaktur('');
//       setPoKeterangan('');
//       setPoItems([]);
//       void purchaseQ.refetch();
//       void queryClient.invalidateQueries({ queryKey: ['bo-stock-report'] });
//       void queryClient.invalidateQueries({ queryKey: ['bo-stock-history'] });
//       void queryClient.invalidateQueries({ queryKey: ['bo-stock-intelligence'] });
//       void queryClient.invalidateQueries({ queryKey: ['bo-products'] });
//       void queryClient.invalidateQueries({ queryKey: ['bo-products-picker'] });
//     } catch (err) {
//       setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan transaksi pembelian.' });
//     } finally {
//       setPoSubmitting(false);
//     }
//   };

//   const handleConfirmImport = async (
//     parsed: InventoryImportParseResult,
//     validRows: ImportedInventoryRow[],
//   ) => {
//     if (importTarget === 'pembelian') {
//       if (parsed.header.no_faktur) setPoNoFaktur(parsed.header.no_faktur);
//       if (parsed.header.kode_cabang) setPoCabang(parsed.header.kode_cabang);
//       if (parsed.header.status === 'LUNAS' || parsed.header.status === 'HUTANG') {
//         setPoStatus(parsed.header.status);
//       }
//       if (parsed.header.keterangan) setPoKeterangan(parsed.header.keterangan);

//       setPoItems((prev) => [
//         ...prev,
//         ...validRows.map((r) => ({
//           kode_produk: r.kode_produk,
//           nama_produk: r.nama_produk,
//           qty: r.qty,
//           harga_beli: r.harga_beli,
//           satuan: r.satuan,
//           kode_isbn: r.kode_isbn,
//           kode_barcode: r.kode_barcode,
//         })),
//       ]);
//       setImportTarget(null);
//       setShowPurchaseModal(true);
//       setFeedback({
//         type: 'ok',
//         text: `${validRows.length} item pembelian dimuat dari ${parsed.fileName} (${parsed.fileType}). Periksa detail lalu klik Simpan & Tambah Stok.`,
//       });
//       return;
//     }

//     if (importTarget === 'retur') {
//       if (parsed.header.kode_cabang) setRetKodePameran(parsed.header.kode_cabang);
//       if (parsed.header.kode_penjualan) setRetInvoiceNo(parsed.header.kode_penjualan);
//       if (parsed.header.keterangan) setRetRemark(parsed.header.keterangan);

//       setRetItems((prev) => [
//         ...prev,
//         ...validRows.map((r) => ({
//           kode_produk: r.kode_produk,
//           nama_produk: r.nama_produk,
//           jumlah: r.qty,
//         })),
//       ]);
//       setImportTarget(null);
//       setShowCreateReturn(true);
//       setFeedback({
//         type: 'ok',
//         text: `${validRows.length} item retur dimuat dari ${parsed.fileName} (${parsed.fileType}). Lengkapi alasan retur lalu klik Simpan.`,
//       });
//       return;
//     }

//     if (importTarget === 'stok-opname') {
//       setImportApplying(true);
//       let okCount = 0;
//       const failed: string[] = [];
//       try {
//         for (const row of validRows) {
//           try {
//             await backofficeApi.recordStockOpname({
//               kode_cabang: row.kode_cabang || 'PMR-007',
//               kode_produk: row.kode_produk,
//               qty_fisik_baru: row.qty,
//               keterangan:
//                 row.keterangan ||
//                 parsed.header.keterangan ||
//                 `Import ${parsed.fileType}: ${parsed.fileName}`,
//             });
//             okCount++;
//           } catch (err) {
//             failed.push(
//               `${row.kode_produk} (${err instanceof APIError ? err.message : 'gagal'})`,
//             );
//           }
//         }
//         setImportTarget(null);
//         void stockQ.refetch();
//         void queryClient.invalidateQueries({ queryKey: ['bo-stock-history'] });
//         void queryClient.invalidateQueries({ queryKey: ['bo-stock-intelligence'] });
//         setFeedback({
//           type: failed.length === 0 ? 'ok' : 'err',
//           text:
//             failed.length === 0
//               ? `Batch Stok Opname selesai: ${okCount} SKU berhasil diperbarui dari ${parsed.fileName}.`
//               : `Stok Opname selesai sebagian: ${okCount} berhasil, ${failed.length} gagal (${failed.slice(0, 3).join(', ')}).`,
//         });
//       } finally {
//         setImportApplying(false);
//       }
//     }
//   };

//   const feedbackBanner = feedback ? (
//     <div
//       className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${feedback.type === 'ok'
//           ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
//           : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
//         }`}
//     >
//       {feedback.text}
//     </div>
//   ) : null;

//   const importModalEl = (
//     <InventoryImportModal
//       open={Boolean(importTarget)}
//       target={importTarget ?? 'pembelian'}
//       products={productOptions}
//       stockRows={stockQ.data?.items ?? []}
//       defaultCabang={
//         view === 'pembelian'
//           ? poCabang
//           : stockQ.data?.items?.[0]?.kode_cabang || 'PMR-007'
//       }
//       applying={importApplying}
//       onClose={() => setImportTarget(null)}
//       onConfirm={handleConfirmImport}
//     />
//   );

//   // --- 1. HISTORY MUTASI STOK ---
//   if (view === 'history-stok') {
//     const rows = historyQ.data?.items ?? [];
//     const cols: DataGridColumn<StockHistoryRow>[] = [
//       { key: 'tanggal', header: 'Tanggal' },
//       { key: 'no_transaksi', header: 'No. Transaksi', render: (r) => <span className="font-mono font-bold">{r.no_transaksi}</span> },
//       { key: 'kode_pameran', header: 'Cabang / Pameran' },
//       { key: 'kode_produk', header: 'Kode Produk', render: (r) => <span className="font-mono">{r.kode_produk}</span> },
//       { key: 'nama_produk', header: 'Nama Produk' },
//       {
//         key: 'jumlah',
//         header: 'Mutasi Qty',
//         align: 'right',
//         render: (r) => (
//           <span className={r.jumlah < 0 ? 'text-rose-600 dark:text-rose-400 font-bold' : 'text-emerald-600 dark:text-emerald-400 font-bold'}>
//             {r.jumlah > 0 ? `+${r.jumlah}` : r.jumlah}
//           </span>
//         ),
//       },
//       { key: 'keterangan', header: 'Keterangan' },
//     ];
//     return (
//       <>
//         <FormTemplateMasterDetailListNoDetail
//           title="History Mutasi Stok (frmHistoryStok)"
//           subtitle="Log pergerakan stok masuk/keluar otomatis dari Penjualan, Retur, Stok Opname, dan Pembelian (public.t_stok_histori)."
//           rows={rows}
//           columns={cols}
//           getRowId={(r) => `${r.tanggal}-${r.no_transaksi}-${r.kode_produk}-${r.jumlah}`}
//           loading={historyQ.isLoading}
//           onRefresh={() => void historyQ.refetch()}
//           onPrint={(picked) =>
//             setPrintDocs([
//               {
//                 id: 'history-stok',
//                 title: 'Laporan History Mutasi Stok',
//                 columns: [
//                   { key: 'tanggal', label: 'Tanggal' },
//                   { key: 'no_transaksi', label: 'No. Transaksi' },
//                   { key: 'kode_produk', label: 'Produk' },
//                   { key: 'jumlah', label: 'Qty', align: 'right' },
//                   { key: 'keterangan', label: 'Keterangan' },
//                 ],
//                 rows: picked.map((x) => ({
//                   tanggal: x.tanggal,
//                   no_transaksi: x.no_transaksi,
//                   kode_produk: `${x.kode_produk} - ${x.nama_produk}`,
//                   jumlah: x.jumlah,
//                   keterangan: x.keterangan,
//                 })),
//               },
//             ])
//           }
//         />
//         <PrintDocumentViewer open={Boolean(printDocs)} documents={printDocs ?? []} onClose={() => setPrintDocs(null)} />
//       </>
//     );
//   }

//   // --- 2. PEMBELIAN / STOK MASUK ---
//   if (view === 'pembelian') {
//     const rows = purchaseQ.data?.items ?? [];
//     const cols: DataGridColumn<PembelianRow>[] = [
//       { key: 'no_faktur_beli', header: 'No. Faktur Beli', render: (r) => <span className="font-mono font-bold">{r.no_faktur_beli}</span> },
//       { key: 'tanggal', header: 'Tanggal' },
//       { key: 'kode_cabang', header: 'Cabang' },
//       { key: 'total_item', header: 'Total Item', align: 'right' },
//       { key: 'total_harga', header: 'Total Harga', isMoney: true, align: 'right' },
//       { key: 'status', header: 'Status', align: 'center' },
//       { key: 'user_entry', header: 'User' },
//     ];
//     return (
//       <>
//         <FormTemplateMasterDetailListNoDetail
//           title="Pembelian / Penerimaan Stok Masuk"
//           subtitle="Catat penerimaan barang masuk ke public.t_pembelian (manual atau import Excel/XML) sekaligus menambah stok cabang & kartu stok."
//           rows={rows}
//           columns={cols}
//           getRowId={(r) => r.no_faktur_beli}
//           loading={purchaseQ.isLoading}
//           onRefresh={() => void purchaseQ.refetch()}
//           filterSlot={
//             <div className="space-y-2">
//               <div className="flex flex-wrap items-center justify-end gap-2">
//                 <button
//                   type="button"
//                   onClick={() => {
//                     setFeedback(null);
//                     setImportTarget('pembelian');
//                   }}
//                   className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-bold shadow-xs"
//                 >
//                   <Upload className="h-4 w-4" />
//                   Import Excel / XML
//                 </button>
//                 <button
//                   type="button"
//                   onClick={() => {
//                     setFeedback(null);
//                     setShowPurchaseModal(true);
//                   }}
//                   className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold shadow-xs"
//                 >
//                   <PackagePlus className="h-4 w-4" />
//                   Catat Pembelian / Stok Masuk
//                 </button>
//               </div>
//               {feedbackBanner}
//             </div>
//           }
//         />

//         {showPurchaseModal && (
//           <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
//             <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
//               <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
//                 <span className="font-bold text-sm flex items-center gap-2">
//                   <PackagePlus className="h-4 w-4 text-emerald-400" />
//                   Catat Pembelian / Stok Masuk Baru
//                 </span>
//                 <div className="flex items-center gap-2">
//                   <button
//                     type="button"
//                     onClick={() => setImportTarget('pembelian')}
//                     className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-bold"
//                   >
//                     <Upload className="h-3.5 w-3.5" />
//                     Import Excel/XML
//                   </button>
//                   <button type="button" onClick={() => setShowPurchaseModal(false)} className="p-1 rounded hover:bg-slate-800">
//                     <X className="h-4 w-4" />
//                   </button>
//                 </div>
//               </div>
//               <div className="p-5 overflow-y-auto space-y-4 text-xs">
//                 <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
//                   <div>
//                     <label className="font-semibold text-slate-600 dark:text-slate-300">No. Faktur (Opsional)</label>
//                     <input
//                       value={poNoFaktur}
//                       onChange={(e) => setPoNoFaktur(e.target.value)}
//                       placeholder="Auto PO-YYMMDD-XXXX"
//                       className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
//                     />
//                   </div>
//                   <div>
//                     <label className="font-semibold text-slate-600 dark:text-slate-300">Kode Cabang Tujuan *</label>
//                     <input
//                       value={poCabang}
//                       onChange={(e) => setPoCabang(e.target.value)}
//                       placeholder="OUT01 / PMR-007"
//                       className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
//                     />
//                   </div>
//                   <div>
//                     <label className="font-semibold text-slate-600 dark:text-slate-300">Status</label>
//                     <select
//                       value={poStatus}
//                       onChange={(e) => setPoStatus(e.target.value)}
//                       className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
//                     >
//                       <option value="LUNAS">LUNAS</option>
//                       <option value="HUTANG">HUTANG</option>
//                     </select>
//                   </div>
//                 </div>

//                 <div>
//                   <label className="font-semibold text-slate-600 dark:text-slate-300">Keterangan / Supplier</label>
//                   <input
//                     value={poKeterangan}
//                     onChange={(e) => setPoKeterangan(e.target.value)}
//                     placeholder="Contoh: Restock gudang pusat batch November"
//                     className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
//                   />
//                 </div>

//                 <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3 space-y-2">
//                   <div className="font-bold text-slate-700 dark:text-slate-200">Tambah Item Barang Masuk</div>
//                   <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
//                     <select
//                       value={poPickCode}
//                       onChange={(e) => {
//                         const code = e.target.value;
//                         setPoPickCode(code);
//                         const found = productOptions.find((p) => p.kode_produk === code);
//                         if (found) setPoPickHarga(found.hpp || Math.round(found.harga * 0.6));
//                       }}
//                       className="sm:col-span-6 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2"
//                     >
//                       <option value="">-- Pilih Produk --</option>
//                       {productOptions.map((p) => (
//                         <option key={p.kode_produk} value={p.kode_produk}>
//                           {p.kode_produk} — {p.nama_produk}
//                         </option>
//                       ))}
//                     </select>
//                     <input
//                       type="number"
//                       min={1}
//                       value={poPickQty}
//                       onChange={(e) => setPoPickQty(Math.max(1, Number(e.target.value) || 1))}
//                       placeholder="Qty"
//                       className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-right tabular-nums"
//                     />
//                     <input
//                       type="number"
//                       min={0}
//                       value={poPickHarga}
//                       onChange={(e) => setPoPickHarga(Math.max(0, Number(e.target.value) || 0))}
//                       placeholder="Harga Beli"
//                       className="sm:col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-right tabular-nums"
//                     />
//                     <button
//                       type="button"
//                       onClick={() => {
//                         if (!poPickCode) return;
//                         const found = productOptions.find((p) => p.kode_produk === poPickCode);
//                         setPoItems((prev) => [
//                           ...prev,
//                           {
//                             kode_produk: poPickCode,
//                             nama_produk: found?.nama_produk || poPickCode,
//                             qty: poPickQty,
//                             harga_beli: poPickHarga,
//                             satuan: found?.satuan ?? undefined,
//                             kode_isbn: found?.kode_isbn ?? undefined,
//                             kode_barcode: found?.kode_barcode ?? undefined,
//                           },
//                         ]);
//                         setPoPickCode('');
//                       }}
//                       className="sm:col-span-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center py-2"
//                     >
//                       <Plus className="h-4 w-4" />
//                     </button>
//                   </div>
//                 </div>

//                 {poItems.length > 0 && (
//                   <div className="space-y-1.5">
//                     <div className="flex items-center justify-between text-[11px] text-slate-500">
//                       <span>
//                         Daftar item siap masuk: <b>{poItems.length}</b> baris (
//                         <b>{poItems.reduce((s, i) => s + i.qty, 0)}</b> pcs)
//                       </span>
//                       <button
//                         type="button"
//                         onClick={() => setPoItems([])}
//                         className="text-rose-600 hover:underline font-semibold"
//                       >
//                         Kosongkan Semua
//                       </button>
//                     </div>
//                     <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden max-h-60 overflow-y-auto">
//                       <table className="w-full text-xs tabular-nums">
//                         <thead className="bg-slate-100 dark:bg-slate-800 text-[11px] sticky top-0">
//                           <tr>
//                             <th className="py-2 px-3 text-left">Produk</th>
//                             <th className="py-2 px-3 text-right w-24">Qty</th>
//                             <th className="py-2 px-3 text-right w-32">Harga Beli</th>
//                             <th className="py-2 px-3 text-right">Subtotal</th>
//                             <th className="py-2 px-2 w-8"></th>
//                           </tr>
//                         </thead>
//                         <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
//                           {poItems.map((it, idx) => (
//                             <tr key={`${it.kode_produk}-${idx}`}>
//                               <td className="py-2 px-3">
//                                 <div className="font-medium">{it.nama_produk}</div>
//                                 <div className="text-[10px] font-mono text-slate-400">
//                                   {it.kode_produk}
//                                   {it.satuan ? ` · ${it.satuan}` : ''}
//                                   {it.kode_isbn ? ` · ISBN ${it.kode_isbn}` : ''}
//                                 </div>
//                               </td>
//                               <td className="py-2 px-3 text-right">
//                                 <input
//                                   type="number"
//                                   min={1}
//                                   value={it.qty}
//                                   onChange={(e) => {
//                                     const v = Math.max(1, Number(e.target.value) || 1);
//                                     setPoItems((prev) =>
//                                       prev.map((x, i) => (i === idx ? { ...x, qty: v } : x)),
//                                     );
//                                   }}
//                                   className="w-20 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-right font-bold"
//                                 />
//                               </td>
//                               <td className="py-2 px-3 text-right">
//                                 <input
//                                   type="number"
//                                   min={0}
//                                   value={it.harga_beli}
//                                   onChange={(e) => {
//                                     const v = Math.max(0, Number(e.target.value) || 0);
//                                     setPoItems((prev) =>
//                                       prev.map((x, i) => (i === idx ? { ...x, harga_beli: v } : x)),
//                                     );
//                                   }}
//                                   className="w-28 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-right"
//                                 />
//                               </td>
//                               <td className="py-2 px-3 text-right font-bold">
//                                 {formatCurrency(it.qty * it.harga_beli)}
//                               </td>
//                               <td className="py-2 px-2 text-right">
//                                 <button
//                                   type="button"
//                                   onClick={() => setPoItems((prev) => prev.filter((_, i) => i !== idx))}
//                                   className="text-rose-500 hover:text-rose-700"
//                                 >
//                                   <Trash2 className="h-3.5 w-3.5" />
//                                 </button>
//                               </td>
//                             </tr>
//                           ))}
//                         </tbody>
//                       </table>
//                     </div>
//                   </div>
//                 )}
//               </div>
//               <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
//                 <div className="text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
//                   Total: {formatCurrency(poItems.reduce((s, i) => s + i.qty * i.harga_beli, 0))}
//                 </div>
//                 <div className="flex gap-2">
//                   <button
//                     type="button"
//                     onClick={() => setShowPurchaseModal(false)}
//                     className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
//                   >
//                     Batal
//                   </button>
//                   <button
//                     type="button"
//                     disabled={poSubmitting || poItems.length === 0}
//                     onClick={() => void handleSubmitPurchase()}
//                     className="rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-5 py-2 text-xs font-bold"
//                   >
//                     {poSubmitting ? 'Menyimpan...' : 'Simpan & Tambah Stok'}
//                   </button>
//                 </div>
//               </div>
//             </div>
//           </div>
//         )}

//         {importModalEl}
//       </>
//     );
//   }

//   // --- 3. RETUR PENJUALAN (frmReturPameran) ---
//   if (view === 'retur') {
//     const rows = returnQ.data?.items ?? [];
//     const cols: DataGridColumn<ReturRow>[] = [
//       { key: 'nomor_retur', header: 'Nomor Retur', render: (r) => <span className="font-mono font-bold text-indigo-700 dark:text-indigo-400">{r.nomor_retur}</span> },
//       { key: 'tanggal', header: 'Tanggal' },
//       { key: 'kode_pameran', header: 'Pameran / Cabang' },
//       { key: 'remark', header: 'Alasan / Referensi Faktur' },
//       { key: 'user_entry', header: 'User' },
//       {
//         key: '_detail',
//         header: 'Detail',
//         align: 'right',
//         sortable: false,
//         filterable: false,
//         render: (r) => (
//           <button
//             type="button"
//             onClick={(e) => {
//               e.stopPropagation();
//               void handleOpenReturnDetail(r.nomor_retur);
//             }}
//             className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-100 dark:hover:bg-indigo-950 px-2.5 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300"
//           >
//             <Eye className="h-3 w-3" /> Item
//           </button>
//         ),
//       },
//     ];
//     return (
//       <>
//         <FormTemplateMasterDetailListNoDetail
//           title="Retur Penjualan (frmReturPameran)"
//           subtitle="Catat retur barang pelanggan (t_retur_master + t_retur_detail) manual atau via Excel/XML sekaligus mengembalikan stok."
//           rows={rows}
//           columns={cols}
//           getRowId={(r) => r.nomor_retur}
//           loading={returnQ.isLoading}
//           onRefresh={() => void returnQ.refetch()}
//           onRowClick={(r) => void handleOpenReturnDetail(r.nomor_retur)}
//           filterSlot={
//             <div className="space-y-2">
//               <div className="flex flex-wrap items-center justify-end gap-2">
//                 <button
//                   type="button"
//                   onClick={() => {
//                     setFeedback(null);
//                     setImportTarget('retur');
//                   }}
//                   className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-bold shadow-xs"
//                 >
//                   <Upload className="h-4 w-4" />
//                   Import Excel / XML
//                 </button>
//                 <button
//                   type="button"
//                   onClick={() => {
//                     setFeedback(null);
//                     setShowCreateReturn(true);
//                   }}
//                   className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 text-xs font-bold shadow-xs"
//                 >
//                   <RotateCcw className="h-4 w-4" />
//                   Buat Retur Penjualan
//                 </button>
//               </div>
//               {feedbackBanner}
//             </div>
//           }
//         />

//         {/* Create Return Modal */}
//         {showCreateReturn && (
//           <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
//             <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
//               <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
//                 <span className="font-bold text-sm flex items-center gap-2">
//                   <RotateCcw className="h-4 w-4 text-rose-400" />
//                   Buat Dokumen Retur Penjualan
//                 </span>
//                 <div className="flex items-center gap-2">
//                   <button
//                     type="button"
//                     onClick={() => setImportTarget('retur')}
//                     className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-bold"
//                   >
//                     <Upload className="h-3.5 w-3.5" />
//                     Import Excel/XML
//                   </button>
//                   <button type="button" onClick={() => setShowCreateReturn(false)} className="p-1 rounded hover:bg-slate-800">
//                     <X className="h-4 w-4" />
//                   </button>
//                 </div>
//               </div>
//               <div className="p-5 overflow-y-auto space-y-4 text-xs">
//                 {/* Lookup original invoice */}
//                 <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/60 dark:bg-indigo-950/30 p-3 space-y-2">
//                   <label className="font-bold text-indigo-900 dark:text-indigo-200 block">
//                     Tarik Item dari Nomor Faktur Penjualan (Opsional)
//                   </label>
//                   <div className="flex gap-2">
//                     <input
//                       value={retInvoiceNo}
//                       onChange={(e) => setRetInvoiceNo(e.target.value)}
//                       placeholder="Contoh: PJL-26110001"
//                       className="flex-1 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
//                     />
//                     <button
//                       type="button"
//                       disabled={retLoadingInvoice || !retInvoiceNo.trim()}
//                       onClick={() => void handleLoadInvoiceForReturn()}
//                       className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-3.5 py-2 font-bold"
//                     >
//                       <Search className="h-3.5 w-3.5" />
//                       {retLoadingInvoice ? 'Memuat...' : 'Muat Item'}
//                     </button>
//                   </div>
//                 </div>

//                 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
//                   <div>
//                     <label className="font-semibold text-slate-600 dark:text-slate-300">Lokasi / Pameran Pengembalian Stok</label>
//                     <input
//                       value={retKodePameran}
//                       onChange={(e) => setRetKodePameran(e.target.value)}
//                       placeholder="PMR-007 / OUT01"
//                       className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
//                     />
//                   </div>
//                   <div>
//                     <label className="font-semibold text-slate-600 dark:text-slate-300">Alasan Retur *</label>
//                     <input
//                       value={retRemark}
//                       onChange={(e) => setRetRemark(e.target.value)}
//                       placeholder="Contoh: Salah cetak / Tukar ukuran / Rusak segel"
//                       className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
//                     />
//                   </div>
//                 </div>

//                 {/* Manual add product */}
//                 <div className="flex gap-2">
//                   <select
//                     value={retManualCode}
//                     onChange={(e) => setRetManualCode(e.target.value)}
//                     className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
//                   >
//                     <option value="">-- Atau tambah produk retur manual --</option>
//                     {productOptions.map((p) => (
//                       <option key={p.kode_produk} value={p.kode_produk}>
//                         {p.kode_produk} — {p.nama_produk}
//                       </option>
//                     ))}
//                   </select>
//                   <input
//                     type="number"
//                     min={1}
//                     value={retManualQty}
//                     onChange={(e) => setRetManualQty(Math.max(1, Number(e.target.value) || 1))}
//                     className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right tabular-nums"
//                   />
//                   <button
//                     type="button"
//                     onClick={() => {
//                       if (!retManualCode) return;
//                       const found = productOptions.find((p) => p.kode_produk === retManualCode);
//                       setRetItems((prev) => [
//                         ...prev,
//                         { kode_produk: retManualCode, nama_produk: found?.nama_produk || retManualCode, jumlah: retManualQty },
//                       ]);
//                       setRetManualCode('');
//                     }}
//                     className="rounded-lg bg-slate-900 dark:bg-indigo-600 text-white px-3 py-2 font-bold"
//                   >
//                     + Tambah
//                   </button>
//                 </div>

//                 {retItems.length > 0 && (
//                   <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
//                     <table className="w-full text-xs tabular-nums">
//                       <thead className="bg-slate-100 dark:bg-slate-800 text-[11px]">
//                         <tr>
//                           <th className="py-2 px-3 text-left">Produk</th>
//                           <th className="py-2 px-3 text-right w-28">Qty Retur</th>
//                           <th className="py-2 px-2 w-10"></th>
//                         </tr>
//                       </thead>
//                       <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
//                         {retItems.map((it, idx) => (
//                           <tr key={`${it.kode_produk}-${idx}`}>
//                             <td className="py-2 px-3">
//                               <div className="font-semibold">{it.nama_produk}</div>
//                               <div className="text-[10px] font-mono text-slate-400">{it.kode_produk}</div>
//                             </td>
//                             <td className="py-2 px-3 text-right">
//                               <input
//                                 type="number"
//                                 min={1}
//                                 value={it.jumlah}
//                                 onChange={(e) => {
//                                   const v = Math.max(1, Number(e.target.value) || 1);
//                                   setRetItems((prev) => prev.map((x, i) => (i === idx ? { ...x, jumlah: v } : x)));
//                                 }}
//                                 className="w-20 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-right font-bold"
//                               />
//                             </td>
//                             <td className="py-2 px-2 text-right">
//                               <button
//                                 type="button"
//                                 onClick={() => setRetItems((prev) => prev.filter((_, i) => i !== idx))}
//                                 className="text-rose-500 hover:text-rose-700"
//                               >
//                                 <Trash2 className="h-3.5 w-3.5" />
//                               </button>
//                             </td>
//                           </tr>
//                         ))}
//                       </tbody>
//                     </table>
//                   </div>
//                 )}
//               </div>
//               <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
//                 <button
//                   type="button"
//                   onClick={() => setShowCreateReturn(false)}
//                   className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
//                 >
//                   Batal
//                 </button>
//                 <button
//                   type="button"
//                   disabled={retSubmitting || retItems.length === 0}
//                   onClick={() => void handleSubmitReturn()}
//                   className="rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white px-5 py-2 text-xs font-bold"
//                 >
//                   {retSubmitting ? 'Menyimpan...' : 'Simpan Retur & Kembalikan Stok'}
//                 </button>
//               </div>
//             </div>
//           </div>
//         )}

//         {/* Return Detail Modal */}
//         {detailReturnNomor && (
//           <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
//             <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
//               <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
//                 <span className="font-bold text-sm font-mono">Detail Retur: {detailReturnNomor}</span>
//                 <button type="button" onClick={() => setDetailReturnNomor(null)} className="p-1 rounded hover:bg-slate-800">
//                   <X className="h-4 w-4" />
//                 </button>
//               </div>
//               <div className="p-4 max-h-80 overflow-y-auto">
//                 {detailLoading ? (
//                   <div className="py-8 text-center text-xs text-slate-400">Memuat item retur...</div>
//                 ) : detailReturnItems.length === 0 ? (
//                   <div className="py-8 text-center text-xs text-slate-400">Tidak ada baris detail retur.</div>
//                 ) : (
//                   <table className="w-full text-xs tabular-nums">
//                     <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
//                       <tr>
//                         <th className="py-2 text-left">Produk</th>
//                         <th className="py-2 text-right">Qty Retur</th>
//                       </tr>
//                     </thead>
//                     <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
//                       {detailReturnItems.map((it) => (
//                         <tr key={`${it.seq}-${it.kode_produk}`}>
//                           <td className="py-2">
//                             <div className="font-semibold">{it.nama_produk}</div>
//                             <div className="text-[10px] font-mono text-slate-400">{it.kode_produk}</div>
//                           </td>
//                           <td className="py-2 text-right font-bold text-emerald-600 dark:text-emerald-400">+{it.jumlah} pcs</td>
//                         </tr>
//                       ))}
//                     </tbody>
//                   </table>
//                 )}
//               </div>
//             </div>
//           </div>
//         )}

//         {importModalEl}
//       </>
//     );
//   }

//   // --- 4. PAKET BUNDLING (frmMasterPaket / t_paket + t_paket_detail) ---
//   if (view === 'paket') {
//     const pktRows = paketQ.data?.items ?? [];
//     const pktCols: DataGridColumn<PaketBundlingRow>[] = [
//       { key: 'kode_paket', header: 'Kode Paket', render: (r) => <span className="font-mono font-bold text-indigo-700 dark:text-indigo-400">{r.kode_paket}</span> },
//       { key: 'nama_paket', header: 'Nama Paket Bundling', render: (r) => <span className="font-bold">{r.nama_paket}</span> },
//       { key: 'harga_paket', header: 'Harga Paket', isMoney: true, align: 'right' },
//       { key: 'diskon_paket', header: 'Diskon %', align: 'right', render: (r) => `${r.diskon_paket}%` },
//       {
//         key: 'items',
//         header: 'Komposisi Isi',
//         sortable: false,
//         filterable: false,
//         render: (r) => (
//           <span className="text-[11px] text-slate-600 dark:text-slate-300">
//             {r.items.length > 0 ? r.items.map((i) => `${i.jumlah}x ${i.nama_produk || i.kode_produk}`).join(', ') : '-'}
//           </span>
//         ),
//       },
//       {
//         key: '_act',
//         header: 'Aksi',
//         align: 'right',
//         sortable: false,
//         filterable: false,
//         render: (r) => (
//           <div className="inline-flex gap-1.5" onClick={(e) => e.stopPropagation()}>
//             <button
//               type="button"
//               onClick={() => {
//                 setPktCode(r.kode_paket);
//                 setPktName(r.nama_paket);
//                 setPktHarga(r.harga_paket);
//                 setPktDiskon(r.diskon_paket);
//                 setPktRemark(r.remark);
//                 setPktItems(
//                   r.items.map((i) => ({
//                     kode_produk: i.kode_produk,
//                     nama_produk: i.nama_produk || i.kode_produk,
//                     jumlah: i.jumlah,
//                     harga: i.harga,
//                   })),
//                 );
//                 setShowPaketModal(true);
//               }}
//               className="rounded-lg bg-indigo-50 dark:bg-indigo-950 px-2.5 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300"
//             >
//               Edit
//             </button>
//             <button
//               type="button"
//               onClick={async () => {
//                 if (!window.confirm(`Hapus paket bundling "${r.nama_paket}"?`)) return;
//                 await backofficeApi.deletePaket(r.kode_paket);
//                 void paketQ.refetch();
//               }}
//               className="rounded-lg bg-rose-50 dark:bg-rose-950 px-2 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300"
//             >
//               Hapus
//             </button>
//           </div>
//         ),
//       },
//     ];

//     return (
//       <>
//         <FormTemplateMasterDetailListNoDetail
//           title="Master Paket Bundling (frmMasterPaket)"
//           subtitle="Kelola paket kombo / bundling produk dari public.t_paket + public.t_paket_detail."
//           rows={pktRows}
//           columns={pktCols}
//           getRowId={(r) => r.kode_paket}
//           loading={paketQ.isLoading}
//           onRefresh={() => void paketQ.refetch()}
//           filterSlot={
//             <div className="space-y-2">
//               <div className="flex justify-end">
//                 <button
//                   type="button"
//                   onClick={() => {
//                     setFeedback(null);
//                     setPktCode('');
//                     setPktName('');
//                     setPktHarga(0);
//                     setPktDiskon(0);
//                     setPktRemark('');
//                     setPktItems([]);
//                     setShowPaketModal(true);
//                   }}
//                   className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold shadow-xs"
//                 >
//                   <Plus className="h-4 w-4" /> Tambah Paket Bundling
//                 </button>
//               </div>
//               {feedbackBanner}
//             </div>
//           }
//         />

//         {showPaketModal && (
//           <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
//             <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
//               <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
//                 <span className="font-bold text-sm">Paket Bundling Produk (t_paket)</span>
//                 <button type="button" onClick={() => setShowPaketModal(false)} className="p-1 rounded hover:bg-slate-800">
//                   <X className="h-4 w-4" />
//                 </button>
//               </div>
//               <div className="p-5 overflow-y-auto space-y-3 text-xs">
//                 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
//                   <div>
//                     <label className="font-semibold">Kode Paket *</label>
//                     <input value={pktCode} onChange={(e) => setPktCode(e.target.value)} placeholder="PKT-RAMADHAN-01" className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono" />
//                   </div>
//                   <div>
//                     <label className="font-semibold">Nama Paket *</label>
//                     <input value={pktName} onChange={(e) => setPktName(e.target.value)} placeholder="Paket Hemat Mushaf + Buku Anak" className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
//                   </div>
//                   <div>
//                     <label className="font-semibold">Harga Paket (Rp)</label>
//                     <input type="number" value={pktHarga} onChange={(e) => setPktHarga(Number(e.target.value) || 0)} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right tabular-nums" />
//                   </div>
//                   <div>
//                     <label className="font-semibold">Diskon Paket (%)</label>
//                     <input type="number" min={0} max={100} value={pktDiskon} onChange={(e) => setPktDiskon(Number(e.target.value) || 0)} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right tabular-nums" />
//                   </div>
//                 </div>
//                 <div>
//                   <label className="font-semibold">Keterangan</label>
//                   <input value={pktRemark} onChange={(e) => setPktRemark(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
//                 </div>
//                 <div className="flex gap-2">
//                   <select value={pktPickCode} onChange={(e) => setPktPickCode(e.target.value)} className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2">
//                     <option value="">-- Tambah Produk Komponen Paket --</option>
//                     {productOptions.map((p) => (
//                       <option key={p.kode_produk} value={p.kode_produk}>{p.kode_produk} — {p.nama_produk}</option>
//                     ))}
//                   </select>
//                   <input type="number" min={1} value={pktPickQty} onChange={(e) => setPktPickQty(Math.max(1, Number(e.target.value) || 1))} className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right" />
//                   <button
//                     type="button"
//                     onClick={() => {
//                       if (!pktPickCode) return;
//                       const f = productOptions.find((p) => p.kode_produk === pktPickCode);
//                       setPktItems((prev) => [...prev, { kode_produk: pktPickCode, nama_produk: f?.nama_produk || pktPickCode, jumlah: pktPickQty, harga: f?.harga ?? 0 }]);
//                       setPktPickCode('');
//                     }}
//                     className="rounded-lg bg-indigo-600 text-white px-3 py-2 font-bold"
//                   >
//                     + Item
//                   </button>
//                 </div>
//                 {pktItems.length > 0 && (
//                   <div className="rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
//                     {pktItems.map((it, idx) => (
//                       <div key={`${it.kode_produk}-${idx}`} className="px-3 py-2 flex items-center justify-between">
//                         <div>
//                           <span className="font-bold">{it.jumlah}x</span> {it.nama_produk} <span className="font-mono text-slate-400">({it.kode_produk})</span>
//                         </div>
//                         <button type="button" onClick={() => setPktItems((prev) => prev.filter((_, i) => i !== idx))} className="text-rose-500">
//                           <Trash2 className="h-3.5 w-3.5" />
//                         </button>
//                       </div>
//                     ))}
//                   </div>
//                 )}
//               </div>
//               <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
//                 <button type="button" onClick={() => setShowPaketModal(false)} className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold">Batal</button>
//                 <button
//                   type="button"
//                   disabled={pktSubmitting || !pktCode.trim() || !pktName.trim()}
//                   onClick={async () => {
//                     setPktSubmitting(true);
//                     try {
//                       await backofficeApi.upsertPaket({
//                         kode_paket: pktCode.trim(),
//                         nama_paket: pktName.trim(),
//                         harga_paket: pktHarga,
//                         diskon_paket: pktDiskon,
//                         remark: pktRemark.trim(),
//                         items: pktItems.map((i, idx) => ({ kode_produk: i.kode_produk, jumlah: i.jumlah, harga: i.harga, seq: idx + 1 })),
//                       });
//                       setShowPaketModal(false);
//                       setFeedback({ type: 'ok', text: `Paket Bundling "${pktCode}" berhasil disimpan.` });
//                       void paketQ.refetch();
//                     } catch (err) {
//                       setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan paket.' });
//                     } finally {
//                       setPktSubmitting(false);
//                     }
//                   }}
//                   className="rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-5 py-2 text-xs font-bold"
//                 >
//                   {pktSubmitting ? 'Menyimpan...' : 'Simpan Paket'}
//                 </button>
//               </div>
//             </div>
//           </div>
//         )}
//       </>
//     );
//   }

//   // --- 5A. SMART RESTOCK (DOI) & DEAD-STOCK TAB ---
//   if (view === 'stok' && stockTab === 'intelligence') {
//     return (
//       <div className="space-y-4">
//         <div className="flex flex-wrap items-center justify-between gap-3">
//           <div>
//             <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
//               <Sparkles className="h-5 w-5 text-amber-500" />
//               Smart Restock (DOI) &amp; Dead-Stock
//             </h1>
//             <p className="text-xs text-slate-500 dark:text-slate-400">
//               Prioritas restock otomatis berbasis kecepatan jual harian &amp; 1-klik promo clearance barang mati.
//             </p>
//           </div>
//           <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-bold">
//             <button
//               type="button"
//               onClick={() => setStockTab('posisi')}
//               className="px-3 py-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition"
//             >
//               Posisi Stok
//             </button>
//             <button
//               type="button"
//               onClick={() => setStockTab('intelligence')}
//               className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white shadow-xs"
//             >
//               Smart Restock &amp; Dead-Stock
//             </button>
//           </div>
//         </div>
//         <StockIntelligencePanel />
//       </div>
//     );
//   }

//   // --- 5B. LAPORAN STOK / STOK OPNAME ---
//   const rows = stockQ.data?.items ?? [];
//   const lowCount = rows.filter((r) => r.qty_available > 0 && r.qty_available <= 5).length;
//   const zeroCount = rows.filter((r) => r.qty_available <= 0).length;

//   const cols: DataGridColumn<StockLocationRow>[] = [
//     { key: 'kode_cabang', header: 'Cabang / Lokasi', render: (r) => <span className="font-mono font-bold">{r.kode_cabang}</span> },
//     { key: 'kode_produk', header: 'Kode Produk', render: (r) => <span className="font-mono">{r.kode_produk}</span> },
//     { key: 'kode_barcode', header: 'Barcode', accessor: (r) => r.kode_barcode ?? '-' },
//     { key: 'nama_produk', header: 'Nama Produk' },
//     { key: 'qty_fisik', header: 'Qty Fisik', align: 'right' },
//     { key: 'qty_booked', header: 'Booked', align: 'right' },
//     {
//       key: 'qty_available',
//       header: 'Tersedia',
//       align: 'right',
//       render: (r) => (
//         <span
//           className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${r.qty_available <= 0
//               ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
//               : r.qty_available <= 5
//                 ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
//                 : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
//             }`}
//         >
//           {r.qty_available}
//         </span>
//       ),
//     },
//     { key: 'harga', header: 'Harga Jual', isMoney: true, align: 'right' },
//     ...(view === 'stok-opname'
//       ? [
//         {
//           key: '_opname',
//           header: 'Opname',
//           align: 'right' as const,
//           sortable: false,
//           filterable: false,
//           render: (r: StockLocationRow) => (
//             <button
//               type="button"
//               onClick={(e) => {
//                 e.stopPropagation();
//                 openOpnameForRow(r);
//               }}
//               className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1 text-[11px] font-bold"
//             >
//               <ClipboardCheck className="h-3 w-3" /> Sesuaikan
//             </button>
//           ),
//         },
//       ]
//       : []),
//   ];

//   const titleMap: Record<'stok' | 'stok-opname' | 'paket', string> = {
//     stok: 'Laporan Stok Lokasi (frmReportStok)',
//     'stok-opname': 'Stok Opname & Audit Fisik',
//     paket: 'Produk Set & Komposisi Paket (frmMasterPaket)',
//   };

//   const opnVariance = Math.floor(Number(opnQtyBaru) || 0) - opnQtySistem;

//   return (
//     <>
//       <FormTemplateMasterDetailListNoDetail
//         title={titleMap[view]}
//         subtitle="Posisi stok aktual per lokasi dari public.t_stok_lokasi + fallback public.t_stok_pameran."
//         rows={rows}
//         columns={cols}
//         getRowId={(r) => `${r.kode_cabang}-${r.kode_produk}`}
//         loading={stockQ.isLoading}
//         onRefresh={() => void stockQ.refetch()}
//         filterSlot={
//           <div className="space-y-2">
//             <div className="flex flex-wrap items-center justify-between gap-2">
//               <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums">
//                 <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
//                   Total SKU: <b>{rows.length}</b>
//                 </span>
//                 <span className="px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
//                   Stok Tipis (1–5): <b>{lowCount}</b>
//                 </span>
//                 <span className="px-2.5 py-1 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300">
//                   Stok Kosong (0): <b>{zeroCount}</b>
//                 </span>
//               </div>

//               {view === 'stok' && (
//                 <button
//                   type="button"
//                   onClick={() => setStockTab('intelligence')}
//                   className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 px-3.5 py-2 text-xs font-extrabold shadow-xs transition"
//                 >
//                   <Sparkles className="h-3.5 w-3.5" />
//                   Smart Restock (DOI) &amp; Dead-Stock →
//                 </button>
//               )}

//               {view === 'stok-opname' && (
//                 <div className="flex flex-wrap items-center gap-2">
//                   <button
//                     type="button"
//                     onClick={() => {
//                       setFeedback(null);
//                       setImportTarget('stok-opname');
//                     }}
//                     className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-bold shadow-xs"
//                   >
//                     <Upload className="h-4 w-4" />
//                     Import Excel / XML
//                   </button>
//                   <button
//                     type="button"
//                     onClick={() => {
//                       setFeedback(null);
//                       setOpnCabang(rows[0]?.kode_cabang || 'PMR-007');
//                       setOpnKodeProduk('');
//                       setOpnNamaProduk('');
//                       setOpnQtySistem(0);
//                       setOpnQtyBaru('0');
//                       setOpnKeterangan('');
//                       setShowOpnameModal(true);
//                     }}
//                     className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold shadow-xs"
//                   >
//                     <ClipboardCheck className="h-4 w-4" />
//                     Input Stok Opname Manual
//                   </button>
//                 </div>
//               )}
//             </div>
//             {feedbackBanner}
//           </div>
//         }
//         onPrint={(picked) =>
//           setPrintDocs([
//             {
//               id: 'laporan-stok',
//               title: titleMap[view],
//               columns: [
//                 { key: 'cabang', label: 'Cabang' },
//                 { key: 'kode', label: 'Kode' },
//                 { key: 'nama', label: 'Nama Produk' },
//                 { key: 'fisik', label: 'Fisik', align: 'right' },
//                 { key: 'tersedia', label: 'Tersedia', align: 'right' },
//                 { key: 'harga', label: 'Harga', align: 'right' },
//               ],
//               rows: picked.map((x) => ({
//                 cabang: x.kode_cabang,
//                 kode: x.kode_produk,
//                 nama: x.nama_produk,
//                 fisik: x.qty_fisik,
//                 tersedia: x.qty_available,
//                 harga: formatCurrency(x.harga),
//               })),
//             },
//           ])
//         }
//       />

//       {/* Stock Opname Adjustment Modal */}
//       {showOpnameModal && (
//         <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
//           <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
//             <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
//               <span className="font-bold text-sm flex items-center gap-2">
//                 <ClipboardCheck className="h-4 w-4 text-indigo-400" />
//                 Penyesuaian Stok Opname
//               </span>
//               <button type="button" onClick={() => setShowOpnameModal(false)} className="p-1 rounded hover:bg-slate-800">
//                 <X className="h-4 w-4" />
//               </button>
//             </div>
//             <div className="p-5 space-y-3.5 text-xs">
//               <div>
//                 <label className="font-semibold text-slate-600 dark:text-slate-300">Cabang / Lokasi *</label>
//                 <input
//                   value={opnCabang}
//                   onChange={(e) => setOpnCabang(e.target.value)}
//                   className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
//                 />
//               </div>
//               <div>
//                 <label className="font-semibold text-slate-600 dark:text-slate-300">Produk *</label>
//                 {opnNamaProduk ? (
//                   <div className="mt-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2">
//                     <div className="font-bold text-slate-900 dark:text-white">{opnNamaProduk}</div>
//                     <div className="text-[10px] font-mono text-slate-400">{opnKodeProduk}</div>
//                   </div>
//                 ) : (
//                   <select
//                     value={opnKodeProduk}
//                     onChange={(e) => {
//                       const code = e.target.value;
//                       setOpnKodeProduk(code);
//                       const found = rows.find((r) => r.kode_produk === code);
//                       if (found) {
//                         setOpnQtySistem(found.qty_fisik);
//                         setOpnQtyBaru(String(found.qty_fisik));
//                       }
//                     }}
//                     className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
//                   >
//                     <option value="">-- Pilih Produk --</option>
//                     {productOptions.map((p) => (
//                       <option key={p.kode_produk} value={p.kode_produk}>
//                         {p.kode_produk} — {p.nama_produk}
//                       </option>
//                     ))}
//                   </select>
//                 )}
//               </div>

//               <div className="grid grid-cols-3 gap-2 tabular-nums">
//                 <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-2.5 text-center border border-slate-200 dark:border-slate-700">
//                   <div className="text-[10px] text-slate-400">Qty Sistem</div>
//                   <div className="text-base font-extrabold">{opnQtySistem}</div>
//                 </div>
//                 <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/40 p-2 text-center border border-indigo-200 dark:border-indigo-800">
//                   <div className="text-[10px] text-indigo-600 dark:text-indigo-300">Qty Fisik Baru</div>
//                   <input
//                     type="number"
//                     min={0}
//                     value={opnQtyBaru}
//                     onChange={(e) => setOpnQtyBaru(e.target.value)}
//                     className="w-full bg-transparent text-center text-base font-extrabold focus:outline-none"
//                   />
//                 </div>
//                 <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-2.5 text-center border border-slate-200 dark:border-slate-700">
//                   <div className="text-[10px] text-slate-400">Selisih</div>
//                   <div
//                     className={`text-base font-extrabold ${opnVariance === 0
//                         ? 'text-slate-600'
//                         : opnVariance > 0
//                           ? 'text-emerald-600 dark:text-emerald-400'
//                           : 'text-rose-600 dark:text-rose-400'
//                       }`}
//                   >
//                     {opnVariance > 0 ? `+${opnVariance}` : opnVariance}
//                   </div>
//                 </div>
//               </div>

//               <div>
//                 <label className="font-semibold text-slate-600 dark:text-slate-300">Catatan Audit Opname</label>
//                 <input
//                   value={opnKeterangan}
//                   onChange={(e) => setOpnKeterangan(e.target.value)}
//                   placeholder="Contoh: Hasil hitung fisik rak display akhir bulan"
//                   className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
//                 />
//               </div>
//             </div>
//             <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
//               <button
//                 type="button"
//                 onClick={() => setShowOpnameModal(false)}
//                 className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
//               >
//                 Batal
//               </button>
//               <button
//                 type="button"
//                 disabled={opnSubmitting || !opnKodeProduk}
//                 onClick={() => void handleSubmitOpname()}
//                 className="rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-5 py-2 text-xs font-bold"
//               >
//                 {opnSubmitting ? 'Menyimpan...' : 'Simpan Opname & Log Mutasi'}
//               </button>
//             </div>
//           </div>
//         </div>
//       )}

//       {importModalEl}
//       <PrintDocumentViewer open={Boolean(printDocs)} documents={printDocs ?? []} onClose={() => setPrintDocs(null)} />
//     </>
//   );
// }