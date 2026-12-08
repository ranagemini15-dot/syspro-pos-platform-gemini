import type {
  DeduksiReportRow,
  EventCommissionRow,
  OrgHierarchyResult,
  PembelianRow,
  ReturRow,
  ReturnDetailRow,
  SalesDetailGridRow,
  SalesReportResult,
  StockHistoryRow,
  StockLocationRow,
  TenantBranding,
  WarehouseItem,
} from './backofficeApi';
import { formatCurrency } from './format';
import {
  resolveDocumentLetterhead,
  type DocumentLetterhead,
  type PrintableDocument,
} from './documentPrintStandard';

export interface QAPrintContext {
  org?: Partial<OrgHierarchyResult> | null;
  branding?: Partial<TenantBranding> | null;
  warehouses?: WarehouseItem[];
  entityId?: number | null;
  warehouseId?: number | null;
  outletCode?: string | null;
  actorName?: string | null;
}

function getTodayWIB(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  return `${parts.find((p) => p.type === 'year')?.value ?? '2026'}-${parts.find((p) => p.type === 'month')?.value ?? '01'}-${parts.find((p) => p.type === 'day')?.value ?? '01'}`;
}

function makeQALetterhead(ctx?: QAPrintContext): DocumentLetterhead | undefined {
  if (!ctx?.org && !ctx?.branding && !ctx?.warehouses) return undefined;
  return resolveDocumentLetterhead(ctx.org, ctx.branding, {
    entityId: ctx.entityId,
    warehouseId: ctx.warehouseId,
    outletCode: ctx.outletCode,
    warehouses: ctx.warehouses,
  });
}

/**
 * 1. Laporan Resmi Penjualan & Laba Rugi (Profit) — QA Keuangan & Operasional
 */
export function buildSalesReportPrintableDoc(
  report: SalesReportResult,
  opts: { tglAwal: string; tglAkhir: string; lokasiLabel?: string },
  ctx?: QAPrintContext,
): PrintableDocument {
  const daily = report.daily_trend ?? [];
  const docNo = `RPT-SLS-${opts.tglAwal.replace(/-/g, '')}-${opts.tglAkhir.replace(/-/g, '')}`;
  const netSales = report.grand_total ?? 0;
  const estProfit = report.gross_profit ?? 0;
  const marginPct = (report.profit_margin_pct ?? (netSales > 0 ? (estProfit / netSales) * 100 : 0)).toFixed(2);
  const paySummary = (report.payment_breakdown ?? [])
    .map((p) => `${p.payment_method}: ${formatCurrency(p.total_amount)} (${p.tx_count} trx)`)
    .join(' · ');

  return {
    id: `sales-rpt-${opts.tglAwal}-${opts.tglAkhir}`,
    templateKey: 'POS_SALES_REPORT',
    title: 'LAPORAN RESMI PENJUALAN & LABA RUGI (PROFIT)',
    subtitle: `Periode ${opts.tglAwal} s/d ${opts.tglAkhir} · ${opts.lokasiLabel || 'Semua Lokasi / Outlet'}`,
    docNumber: docNo,
    docDate: getTodayWIB(),
    statusBadge: 'VERIFIED REPORT',
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `${docNo}_LaporanPenjualanProfit`,
    qrCode: { value: docNo, label: docNo, caption: 'Audit Penjualan' },
    letterhead: makeQALetterhead(ctx),
    meta: [
      { label: 'Periode Laporan', value: `${opts.tglAwal} s/d ${opts.tglAkhir}` },
      { label: 'Lokasi / Pameran', value: opts.lokasiLabel || 'Semua Lokasi / Outlet' },
      { label: 'Total Transaksi', value: `${(report.transaction_count ?? 0).toLocaleString('id-ID')} faktur` },
      { label: 'Rata-Rata Transaksi', value: formatCurrency(report.avg_basket_size ?? 0) },
      { label: 'Margin Profit Rata-Rata', value: `${marginPct}%` },
      { label: 'Disiapkan Oleh', value: ctx?.actorName || 'Admin Backoffice' },
    ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '34px' },
      { key: 'tanggal', label: 'Tanggal (WIB)', width: '105px' },
      { key: 'tx_count', label: 'Jumlah Trx', align: 'right', width: '85px' },
      { key: 'discount', label: 'Total Diskon', align: 'right', width: '125px' },
      { key: 'grand_total', label: 'Omzet Bersih (Net)', align: 'right', width: '140px' },
    ],
    rows: daily.map((d, idx) => ({
      no: idx + 1,
      tanggal: d.tanggal,
      tx_count: d.tx_count,
      discount: formatCurrency(d.total_discount),
      grand_total: formatCurrency(d.grand_total),
    })),
    totals: [
      { label: 'Total Omzet Kotor (Gross)', value: formatCurrency(report.total_gross ?? 0) },
      { label: 'Total Potongan / Diskon', value: `-${formatCurrency(report.total_discount ?? 0)}` },
      { label: 'Total Omzet Bersih (Net Sales)', value: formatCurrency(netSales), bold: true },
      { label: 'Total HPP (COGS)', value: formatCurrency(report.total_cogs ?? 0) },
      { label: `Estimasi Laba Kotor (Margin ${marginPct}%)`, value: formatCurrency(estProfit), bold: true },
    ],
    signatures: [
      { role: 'Disiapkan Oleh', subtitle: 'Admin Toko / Backoffice', name: ctx?.actorName || undefined },
      { role: 'Diperiksa Oleh', subtitle: 'SPV Operasional / Finance' },
      { role: 'Disetujui Oleh', subtitle: 'Manager / Pimpinan Unit' },
    ],
    footerNote: paySummary ? `Rincian Metode Pembayaran: ${paySummary}` : undefined,
  };
}

/**
 * 2. Berita Acara Rekap Potong Gaji HRD (Deduksi Karyawan) — QA Payroll & Finance
 */
export function buildDeduksiPayrollPrintableDoc(
  items: DeduksiReportRow[],
  opts: { tglAwal: string; tglAkhir: string },
  ctx?: QAPrintContext,
): PrintableDocument {
  const docNo = `BA-DED-${opts.tglAwal.replace(/-/g, '')}-${opts.tglAkhir.replace(/-/g, '')}`;
  const totalAmount = items.reduce((s, r) => s + (r.amount || 0), 0);
  const uniqueEmployees = new Set(items.map((r) => r.cust_kode || r.cust_name)).size;

  return {
    id: `deduksi-${opts.tglAwal}-${opts.tglAkhir}`,
    templateKey: 'HRD_DEDUKSI_RECAP',
    title: 'BERITA ACARA REKAP POTONG GAJI KARYAWAN (DEDUKSI)',
    subtitle: `Periode Belanja ${opts.tglAwal} s/d ${opts.tglAkhir} · Pengajuan Pemotongan Payroll HRD`,
    docNumber: docNo,
    docDate: getTodayWIB(),
    statusBadge: 'PAYROLL SUBMISSION',
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `${docNo}_RekapDeduksiHRD`,
    qrCode: { value: docNo, label: docNo, caption: 'Audit Payroll HRD' },
    callout: {
      tone: 'info',
      title: 'Dasar Pemotongan Gaji Karyawan (Payroll)',
      message: `Dokumen ini merupakan rekap resmi transaksi belanja karyawan menggunakan metode pembayaran Deduksi/Potong Gaji sebanyak ${items.length} faktur (${uniqueEmployees} karyawan) senilai total ${formatCurrency(totalAmount)}.`,
    },
    letterhead: makeQALetterhead(ctx),
    meta: [
      { label: 'Periode Transaksi', value: `${opts.tglAwal} s/d ${opts.tglAkhir}` },
      { label: 'Jumlah Karyawan', value: `${uniqueEmployees} karyawan` },
      { label: 'Jumlah Faktur Deduksi', value: `${items.length} faktur` },
      { label: 'Total Nominal Potongan', value: formatCurrency(totalAmount) },
      { label: 'Diajukan Oleh', value: ctx?.actorName || 'Admin Toko' },
      { label: 'Ditujukan Kepada', value: 'Departemen HRD / Payroll & Finance' },
    ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '34px' },
      { key: 'faktur', label: 'No. Faktur', width: '120px' },
      { key: 'tanggal', label: 'Tanggal', width: '88px' },
      { key: 'nik', label: 'NIK / Kode', width: '88px' },
      { key: 'nama', label: 'Nama Karyawan' },
      { key: 'ket', label: 'Periode / Tenor' },
      { key: 'amount', label: 'Nominal Potong', align: 'right', width: '108px' },
    ],
    rows: items.map((r, idx) => ({
      no: idx + 1,
      faktur: r.kode_penjualan,
      tanggal: r.tanggal,
      nik: r.cust_kode || '-',
      nama: r.cust_name || '-',
      ket: r.keterangan || '-',
      amount: formatCurrency(r.amount),
    })),
    totals: [
      { label: 'Total Karyawan / Faktur', value: `${uniqueEmployees} karyawan · ${items.length} faktur` },
      { label: 'TOTAL NOMINAL PEMOTONGAN GAJI', value: formatCurrency(totalAmount), bold: true },
    ],
    signatures: [
      { role: 'Diajukan Oleh', subtitle: 'Admin Toko / Kasir', name: ctx?.actorName || undefined },
      { role: 'Diverifikasi Oleh', subtitle: 'HRD / Payroll' },
      { role: 'Disetujui Oleh', subtitle: 'Finance & Accounting' },
    ],
    footerNote: 'Lampiran rincian item per faktur dapat diverifikasi langsung melalui modul Laporan Deduksi SYSPro POS.',
  };
}

/**
 * 3. Berita Acara Perhitungan & Pencairan Komisi PIC Event — QA Finance & Sales
 */
export function buildPICCommissionPrintableDoc(
  items: EventCommissionRow[],
  opts: { tglAwal: string; tglAkhir: string; filterSummary?: string },
  ctx?: QAPrintContext,
): PrintableDocument {
  const docNo = `BA-KOM-${opts.tglAwal.replace(/-/g, '')}-${opts.tglAkhir.replace(/-/g, '')}`;
  const totalSales = items.reduce((s, r) => s + (r.total_omzet || 0), 0);
  const totalOwnOmzet = items.reduce((s, r) => s + (r.own_supplier_omzet || 0), 0);
  const totalEligible = items.reduce((s, r) => s + (r.commissionable_omzet || 0), 0);
  const totalComm = items.reduce((s, r) => s + (r.commission_amount || 0), 0);
  const totalPaid = items.filter((r) => r.is_paid).reduce((s, r) => s + (r.commission_amount || 0), 0);
  const totalUnpaid = totalComm - totalPaid;

  return {
    id: `komisi-pic-${opts.tglAwal}-${opts.tglAkhir}`,
    templateKey: 'EVENT_PIC_COMMISSION',
    title: 'BERITA ACARA PERHITUNGAN & PENCAIRAN KOMISI PIC EVENT',
    subtitle: `Periode ${opts.tglAwal} s/d ${opts.tglAkhir}${opts.filterSummary ? ` · ${opts.filterSummary}` : ''}`,
    docNumber: docNo,
    docDate: getTodayWIB(),
    statusBadge: totalUnpaid <= 0 && items.length > 0 ? 'ALL SETTLED' : 'COMMISSION AUDIT',
    preferredPaper: 'A4_LANDSCAPE',
    pdfFileName: `${docNo}_BeritaAcaraKomisiPIC`,
    qrCode: { value: docNo, label: docNo, caption: 'Audit Komisi PIC' },
    callout: {
      tone: 'info',
      title: 'Kebijakan Pemisahan Omzet vs Komisi Lintas Supplier',
      message:
        'Penjualan produk dari supplier asal tempat PIC bernaung dicatat sebagai Omzet Pribadi PIC (tidak dikomisi). Komisi hanya dihitung atas penjualan produk lintas supplier sesuai persentase PIC masing-masing.',
    },
    letterhead: makeQALetterhead(ctx),
    meta: [
      { label: 'Periode Perhitungan', value: `${opts.tglAwal} s/d ${opts.tglAkhir}` },
      { label: 'Filter Aktif', value: opts.filterSummary || 'Semua Event & Semua PIC' },
      { label: 'Jumlah Baris Event × PIC', value: `${items.length} baris` },
      { label: 'Total Omzet Keseluruhan', value: formatCurrency(totalSales) },
      { label: 'Sudah Dibayar / Belum', value: `${formatCurrency(totalPaid)} / ${formatCurrency(totalUnpaid)}` },
      { label: 'Disiapkan Oleh', value: ctx?.actorName || 'Admin Event / Finance' },
    ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '32px' },
      { key: 'event', label: 'Event / Pameran' },
      { key: 'pic', label: 'Nama PIC & Asal Supplier' },
      { key: 'trx', label: 'Trx', align: 'right', width: '42px' },
      { key: 'own', label: 'Omzet Sendiri', align: 'right', width: '98px' },
      { key: 'elig', label: 'Omzet Lintas Sup', align: 'right', width: '105px' },
      { key: 'pct', label: 'Kom%', align: 'right', width: '48px' },
      { key: 'comm', label: 'Nominal Komisi', align: 'right', width: '102px' },
      { key: 'status', label: 'Status', align: 'center', width: '74px' },
    ],
    rows: items.map((r, idx) => ({
      no: idx + 1,
      event: `${r.nama_event} (${r.kode_event})`,
      pic: `${r.nama_pic} [${r.pic_type || 'KARYAWAN'}${r.origin_supplier_code ? ` · Asal: ${r.origin_supplier_code}` : ''}]`,
      trx: r.tx_count,
      own: formatCurrency(r.own_supplier_omzet ?? 0),
      elig: formatCurrency(r.commissionable_omzet ?? r.total_omzet ?? 0),
      pct: `${r.commission_percentage}%`,
      comm: formatCurrency(r.commission_amount),
      status: r.is_paid ? 'DIBAYAR' : 'BELUM',
    })),
    totals: [
      { label: 'Total Omzet Pribadi PIC (Supplier Asal — Tanpa Komisi)', value: formatCurrency(totalOwnOmzet) },
      { label: 'Total Omzet Lintas Supplier (Dasar Hitung Komisi)', value: formatCurrency(totalEligible) },
      { label: 'Total Komisi Sudah Dibayar', value: formatCurrency(totalPaid) },
      { label: 'Total Komisi Belum Dibayar (Sisa Kewajiban)', value: formatCurrency(totalUnpaid) },
      { label: 'TOTAL KOMISI PIC PERIODE INI', value: formatCurrency(totalComm), bold: true },
    ],
    signatures: [
      { role: 'Dihitung & Disiapkan', subtitle: 'Admin Event / Toko', name: ctx?.actorName || undefined },
      { role: 'Diperiksa & Disetujui', subtitle: 'SPV Event / Manager' },
      { role: 'Dibayarkan Oleh', subtitle: 'Finance / Kasir Pusat' },
    ],
  };
}

/**
 * 4A. Bukti Retur Penjualan Resmi (Per Nomor Retur) — QA Gudang, Kasir & Pelanggan
 */
export function buildSalesReturnPrintableDoc(
  ret: ReturRow,
  items: ReturnDetailRow[],
  ctx?: QAPrintContext,
): PrintableDocument {
  const totalQty = items.reduce((s, it) => s + (it.jumlah || 0), 0);

  return {
    id: `ret-${ret.nomor_retur}`,
    templateKey: 'POS_SALES_RETURN',
    title: 'BUKTI RETUR PENJUALAN & PENGEMBALIAN STOK',
    subtitle: `Dokumen Retur ${ret.nomor_retur} · Lokasi: ${ret.kode_pameran}`,
    docNumber: ret.nomor_retur,
    docDate: ret.tanggal,
    statusBadge: 'STOK DIKEMBALIKAN',
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `${ret.nomor_retur}_BuktiReturPenjualan`,
    qrCode: { value: ret.nomor_retur, label: ret.nomor_retur, caption: 'Bukti Retur Resmi' },
    callout: {
      tone: 'warning',
      title: 'Konfirmasi Pengembalian Barang ke Persediaan',
      message: `Sebanyak ${totalQty.toLocaleString('id-ID')} pcs barang dari retur ${ret.nomor_retur} telah dikembalikan ke saldo stok lokasi ${ret.kode_pameran} dan tercatat pada Kartu Stok (t_stok_histori).`,
    },
    letterhead: makeQALetterhead({ ...ctx, outletCode: ctx?.outletCode ?? ret.kode_pameran }),
    meta: [
      { label: 'Nomor Dokumen Retur', value: ret.nomor_retur },
      { label: 'Tanggal Retur', value: ret.tanggal },
      { label: 'Cabang / Lokasi Pameran', value: ret.kode_pameran || '-' },
      { label: 'Dicatat Oleh', value: ret.user_entry || ctx?.actorName || 'Admin' },
      { label: 'Alasan / Keterangan', value: ret.remark || '—' },
    ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '36px' },
      { key: 'kode', label: 'Kode Produk / SKU', width: '130px' },
      { key: 'nama', label: 'Nama Barang' },
      { key: 'qty', label: 'Qty Retur', align: 'right', width: '90px' },
    ],
    rows: items.map((it, idx) => ({
      no: idx + 1,
      kode: it.kode_produk,
      nama: it.nama_produk || it.kode_produk,
      qty: it.jumlah,
    })),
    totals: [
      { label: 'Jumlah Jenis SKU Diretur', value: `${items.length} SKU` },
      { label: 'Total Kuantitas Dikembalikan ke Stok', value: `${totalQty.toLocaleString('id-ID')} pcs`, bold: true },
    ],
    signatures: [
      { role: 'Diserahkan Oleh', subtitle: 'Pelanggan / Pembeli' },
      { role: 'Diterima & Dicek Fisik', subtitle: 'Kasir / Petugas Toko', name: ret.user_entry || undefined },
      { role: 'Disetujui Oleh', subtitle: 'Kepala Toko / SPV' },
    ],
    footerNote: ret.remark ? `Catatan Retur: ${ret.remark}` : undefined,
  };
}

/**
 * 4B. Rekap Daftar Retur Penjualan — QA Audit Retur
 */
export function buildSalesReturnRecapPrintableDoc(
  rows: ReturRow[],
  ctx?: QAPrintContext,
): PrintableDocument {
  const docNo = `RPT-RET-${getTodayWIB().replace(/-/g, '')}`;

  return {
    id: `ret-recap-${docNo}`,
    templateKey: 'POS_SALES_RETURN_RECAP',
    title: 'REKAPITULASI DOKUMEN RETUR PENJUALAN',
    subtitle: `Total ${rows.length} dokumen retur penjualan`,
    docNumber: docNo,
    docDate: getTodayWIB(),
    statusBadge: 'AUDIT RECAP',
    preferredPaper: 'A4_LANDSCAPE',
    pdfFileName: `${docNo}_RekapReturPenjualan`,
    qrCode: { value: docNo, label: docNo, caption: 'Audit Retur' },
    letterhead: makeQALetterhead(ctx),
    meta: [
      { label: 'Tanggal Cetak', value: getTodayWIB() },
      { label: 'Total Dokumen Retur', value: `${rows.length} dokumen` },
      { label: 'Disiapkan Oleh', value: ctx?.actorName || 'Admin Backoffice' },
    ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '34px' },
      { key: 'nomor', label: 'No. Retur', width: '130px' },
      { key: 'tgl', label: 'Tanggal', width: '95px' },
      { key: 'cabang', label: 'Lokasi', width: '85px' },
      { key: 'user', label: 'Petugas', width: '95px' },
      { key: 'remark', label: 'Alasan / Keterangan' },
    ],
    rows: rows.map((r, idx) => ({
      no: idx + 1,
      nomor: r.nomor_retur,
      tgl: r.tanggal,
      cabang: r.kode_pameran,
      user: r.user_entry || '-',
      remark: r.remark || '—',
    })),
    totals: [
      { label: 'Total Dokumen Retur Penjualan', value: `${rows.length} dokumen`, bold: true },
    ],
    signatures: [
      { role: 'Disiapkan Oleh', subtitle: 'Admin Toko', name: ctx?.actorName || undefined },
      { role: 'Diperiksa Oleh', subtitle: 'SPV Operasional' },
      { role: 'Disetujui Oleh', subtitle: 'Finance / Audit' },
    ],
  };
}

/**
 * 5. Bukti / Rekap Pembelian & Stok Masuk Langsung (frmPembelian) — QA Penerimaan Gudang
 */
export function buildPurchaseReceivingPrintableDoc(
  rows: PembelianRow[],
  ctx?: QAPrintContext,
): PrintableDocument {
  const isSingle = rows.length === 1;
  const first = rows[0];
  const docNo = isSingle ? first.no_faktur_beli : `RPT-POB-${getTodayWIB().replace(/-/g, '')}`;
  const totalQty = rows.reduce((s, r) => s + (r.total_item || 0), 0);
  const totalCost = rows.reduce((s, r) => s + (r.total_harga || 0), 0);

  return {
    id: `pembelian-${docNo}`,
    templateKey: 'INV_PURCHASE_RECEIVING',
    title: isSingle ? 'BUKTI PENERIMAAN PEMBELIAN STOK LANGSUNG' : 'REKAPITULASI PEMBELIAN & STOK MASUK',
    subtitle: isSingle
      ? `No. Faktur Beli: ${first.no_faktur_beli} · Lokasi: ${first.kode_cabang}`
      : `Total ${rows.length} faktur pembelian · ${totalQty.toLocaleString('id-ID')} pcs masuk stok`,
    docNumber: docNo,
    docDate: isSingle ? first.tanggal : getTodayWIB(),
    statusBadge: isSingle ? first.status : 'PURCHASE RECAP',
    preferredPaper: isSingle ? 'A4_PORTRAIT' : 'A4_LANDSCAPE',
    pdfFileName: `${docNo}_PembelianStokMasuk`,
    qrCode: { value: docNo, label: docNo, caption: 'Audit Pembelian' },
    letterhead: makeQALetterhead({ ...ctx, outletCode: isSingle ? first.kode_cabang : ctx?.outletCode }),
    meta: isSingle
      ? [
          { label: 'No. Faktur Pembelian', value: first.no_faktur_beli },
          { label: 'Tanggal Pembelian', value: first.tanggal },
          { label: 'Cabang / Lokasi Penerima', value: first.kode_cabang },
          { label: 'Status Pembayaran', value: first.status },
          { label: 'Dicatat Oleh', value: first.user_entry || ctx?.actorName || 'Admin' },
          { label: 'Keterangan', value: first.keterangan || '—' },
        ]
      : [
          { label: 'Tanggal Cetak', value: getTodayWIB() },
          { label: 'Jumlah Faktur Pembelian', value: `${rows.length} faktur` },
          { label: 'Total Kuantitas Masuk', value: `${totalQty.toLocaleString('id-ID')} pcs` },
          { label: 'Total Nilai Pembelian', value: formatCurrency(totalCost) },
        ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '34px' },
      { key: 'faktur', label: 'No. Faktur Beli', width: '130px' },
      { key: 'tgl', label: 'Tanggal', width: '88px' },
      { key: 'cabang', label: 'Cabang', width: '80px' },
      { key: 'qty', label: 'Total Qty', align: 'right', width: '72px' },
      { key: 'total', label: 'Total Nilai Beli', align: 'right', width: '115px' },
      { key: 'status', label: 'Status', align: 'center', width: '74px' },
      { key: 'ket', label: 'Keterangan' },
    ],
    rows: rows.map((r, idx) => ({
      no: idx + 1,
      faktur: r.no_faktur_beli,
      tgl: r.tanggal,
      cabang: r.kode_cabang,
      qty: r.total_item,
      total: formatCurrency(r.total_harga),
      status: r.status,
      ket: r.keterangan || '—',
    })),
    totals: [
      { label: 'Total Kuantitas Masuk Stok', value: `${totalQty.toLocaleString('id-ID')} pcs` },
      { label: 'TOTAL NILAI PEMBELIAN', value: formatCurrency(totalCost), bold: true },
    ],
    signatures: [
      { role: 'Diserahkan Oleh', subtitle: 'Supplier / Pengirim' },
      { role: 'Diterima & Dicatat', subtitle: 'Gudang / Admin Toko', name: (isSingle ? first.user_entry : ctx?.actorName) || undefined },
      { role: 'Disetujui Oleh', subtitle: 'SPV / Finance' },
    ],
  };
}

/**
 * 6. Laporan Posisi Stok Lokasi / Berita Acara Penyesuaian Cepat (frmReportStok / frmStokOpname)
 */
export function buildStockLocationPrintableDoc(
  rows: StockLocationRow[],
  mode: 'stok' | 'stok-opname',
  ctx?: QAPrintContext,
): PrintableDocument {
  const today = getTodayWIB();
  const docNo = `${mode === 'stok-opname' ? 'BA-OPNLOC' : 'RPT-STK'}-${today.replace(/-/g, '')}`;
  const totalFisik = rows.reduce((s, r) => s + (r.qty_fisik || 0), 0);
  const totalAvail = rows.reduce((s, r) => s + (r.qty_available || 0), 0);
  const totalRetail = rows.reduce((s, r) => s + Math.max(0, r.qty_fisik || 0) * (r.harga || 0), 0);
  const uniqueLocations = Array.from(new Set(rows.map((r) => r.kode_cabang).filter(Boolean)));

  return {
    id: `stock-loc-${docNo}`,
    templateKey: mode === 'stok-opname' ? 'INV_STOCK_OPNAME_QUICK' : 'INV_STOCK_POSITION',
    title:
      mode === 'stok-opname'
        ? 'BERITA ACARA POSISI & AUDIT STOK LOKASI'
        : 'LAPORAN POSISI STOK AKTUAL PER LOKASI',
    subtitle: `Per Tanggal ${today} WIB · Lokasi: ${uniqueLocations.length > 0 ? uniqueLocations.join(', ') : 'Semua Lokasi'}`,
    docNumber: docNo,
    docDate: today,
    statusBadge: mode === 'stok-opname' ? 'AUDIT STOK' : 'LIVE POSITION',
    preferredPaper: 'A4_LANDSCAPE',
    pdfFileName: `${docNo}_${mode === 'stok-opname' ? 'AuditStokLokasi' : 'LaporanStokLokasi'}`,
    qrCode: { value: docNo, label: docNo, caption: 'Audit Posisi Stok' },
    letterhead: makeQALetterhead({
      ...ctx,
      outletCode: uniqueLocations.length === 1 ? uniqueLocations[0] : ctx?.outletCode,
    }),
    meta: [
      { label: 'Tanggal Posisi Stok', value: `${today} (WIB)` },
      { label: 'Lokasi / Cabang', value: uniqueLocations.join(', ') || 'Semua Lokasi' },
      { label: 'Jumlah SKU Tercetak', value: `${rows.length.toLocaleString('id-ID')} SKU` },
      { label: 'Total Qty Fisik / Tersedia', value: `${totalFisik.toLocaleString('id-ID')} / ${totalAvail.toLocaleString('id-ID')} pcs` },
      { label: 'Disiapkan Oleh', value: ctx?.actorName || 'Admin Gudang / Toko' },
    ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '34px' },
      { key: 'cabang', label: 'Cabang', width: '78px' },
      { key: 'kode', label: 'Kode SKU', width: '105px' },
      { key: 'barcode', label: 'Barcode', width: '108px' },
      { key: 'nama', label: 'Nama Produk' },
      { key: 'fisik', label: 'Fisik', align: 'right', width: '62px' },
      { key: 'booked', label: 'Booked', align: 'right', width: '60px' },
      { key: 'tersedia', label: 'Tersedia', align: 'right', width: '66px' },
      { key: 'harga', label: 'Harga Jual', align: 'right', width: '96px' },
    ],
    rows: rows.map((x, idx) => ({
      no: idx + 1,
      cabang: x.kode_cabang,
      kode: x.kode_produk,
      barcode: x.kode_barcode || '—',
      nama: x.nama_produk,
      fisik: x.qty_fisik,
      booked: x.qty_booked,
      tersedia: x.qty_available,
      harga: formatCurrency(x.harga),
    })),
    totals: [
      { label: 'Total SKU / Qty Fisik', value: `${rows.length.toLocaleString('id-ID')} SKU · ${totalFisik.toLocaleString('id-ID')} pcs` },
      { label: 'Total Qty Tersedia (Available)', value: `${totalAvail.toLocaleString('id-ID')} pcs` },
      { label: 'Estimasi Valuasi Retail (Harga Jual)', value: formatCurrency(totalRetail), bold: true },
    ],
    signatures: [
      { role: 'Disiapkan Oleh', subtitle: 'Admin Gudang / Toko', name: ctx?.actorName || undefined },
      { role: 'Diperiksa Oleh', subtitle: 'SPV Operasional' },
      { role: 'Disetujui Oleh', subtitle: 'Manager / Internal Audit' },
    ],
  };
}

/**
 * 7. Laporan Audit Mutasi Stok / Kartu Stok Global (frmHistoryStok) — QA Inventory Ledger
 */
export function buildStockHistoryLedgerPrintableDoc(
  rows: StockHistoryRow[],
  ctx?: QAPrintContext,
): PrintableDocument {
  const today = getTodayWIB();
  const docNo = `RPT-LDG-${today.replace(/-/g, '')}`;
  const totalIn = rows.filter((r) => r.jumlah > 0).reduce((s, r) => s + r.jumlah, 0);
  const totalOut = rows.filter((r) => r.jumlah < 0).reduce((s, r) => s + Math.abs(r.jumlah), 0);
  const netMove = totalIn - totalOut;

  return {
    id: `stock-history-${docNo}`,
    templateKey: 'INV_STOCK_LEDGER',
    title: 'LAPORAN AUDIT MUTASI STOK (INVENTORY LEDGER)',
    subtitle: `Rekap Pergerakan Persediaan Masuk & Keluar · Dicetak ${today} WIB`,
    docNumber: docNo,
    docDate: today,
    statusBadge: 'STOCK LEDGER',
    preferredPaper: 'A4_LANDSCAPE',
    pdfFileName: `${docNo}_RiwayatMutasiStok`,
    qrCode: { value: docNo, label: docNo, caption: 'Audit Kartu Stok' },
    letterhead: makeQALetterhead(ctx),
    meta: [
      { label: 'Tanggal Cetak', value: `${today} (WIB)` },
      { label: 'Jumlah Baris Mutasi', value: `${rows.length.toLocaleString('id-ID')} baris` },
      { label: 'Total Mutasi Masuk (+)', value: `+${totalIn.toLocaleString('id-ID')} pcs` },
      { label: 'Total Mutasi Keluar (-)', value: `-${totalOut.toLocaleString('id-ID')} pcs` },
      { label: 'Pergerakan Bersih (Net)', value: `${netMove >= 0 ? '+' : ''}${netMove.toLocaleString('id-ID')} pcs` },
      { label: 'Disiapkan Oleh', value: ctx?.actorName || 'Admin Gudang / Audit' },
    ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '34px' },
      { key: 'tanggal', label: 'Waktu (WIB)', width: '112px' },
      { key: 'no_transaksi', label: 'No. Transaksi', width: '125px' },
      { key: 'cabang', label: 'Lokasi', width: '76px' },
      { key: 'kode_produk', label: 'Produk / SKU' },
      { key: 'jumlah', label: 'Mutasi Qty', align: 'right', width: '72px' },
      { key: 'keterangan', label: 'Keterangan' },
    ],
    rows: rows.map((x, idx) => ({
      no: idx + 1,
      tanggal: x.tanggal,
      no_transaksi: x.no_transaksi || '—',
      cabang: x.kode_pameran || '-',
      kode_produk: `${x.kode_produk} — ${x.nama_produk}`,
      jumlah: x.jumlah > 0 ? `+${x.jumlah}` : `${x.jumlah}`,
      keterangan: x.keterangan || '—',
    })),
    totals: [
      { label: 'Total Mutasi Masuk (+)', value: `+${totalIn.toLocaleString('id-ID')} pcs` },
      { label: 'Total Mutasi Keluar (-)', value: `-${totalOut.toLocaleString('id-ID')} pcs` },
      { label: 'Netto Pergerakan Stok', value: `${netMove >= 0 ? '+' : ''}${netMove.toLocaleString('id-ID')} pcs`, bold: true },
    ],
    signatures: [
      { role: 'Disiapkan Oleh', subtitle: 'Admin Inventory / Gudang', name: ctx?.actorName || undefined },
      { role: 'Diperiksa Oleh', subtitle: 'SPV Gudang / Operasional' },
      { role: 'Disetujui Oleh', subtitle: 'Finance / Internal Audit' },
    ],
  };
}

function fmtExcelMoney(n: number): string {
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

/**
 * 8. Laporan Penjualan Toko — Format Grid 14 Kolom Excel Resmi (Kop Surat + QR + TTD)
 */
export function buildSalesDetailGridPrintableDoc(
  items: SalesDetailGridRow[],
  opts: {
    tglAwal: string;
    tglAkhir: string;
    lokasiLabel?: string;
    filterLabel?: string;
  },
  ctx?: QAPrintContext,
): PrintableDocument {
  const docNo = `RPT-PJL-${opts.tglAwal.replace(/-/g, '')}-${opts.tglAkhir.replace(/-/g, '')}`;
  const saleRows = items.filter((r) => r.row_type === 'SALE');
  const retRows = items.filter((r) => r.row_type !== 'SALE');
  const uniqueTx = new Set(saleRows.map((r) => r.nomor_transaksi).filter(Boolean)).size;
  const totalSaleQty = saleRows.reduce((s, r) => s + (r.qty || 0), 0);
  const totalRetQty = retRows.reduce((s, r) => s + (r.qty || 0), 0);
  const totalGross = saleRows.reduce((s, r) => s + (r.qty || 0) * (r.harga || 0), 0);
  const totalNet = saleRows.reduce((s, r) => s + (r.total || 0), 0);
  const totalDisc = Math.max(0, totalGross - totalNet);

  return {
    id: `sales-detail-grid-${opts.tglAwal}-${opts.tglAkhir}`,
    templateKey: 'POS_SALES_DETAIL_GRID',
    title: 'LAPORAN PENJUALAN TOKO',
    subtitle: `Periode ${opts.tglAwal} s/d ${opts.tglAkhir} · ${opts.lokasiLabel || 'Semua Lokasi'}${opts.filterLabel ? ` · ${opts.filterLabel}` : ''}`,
    docNumber: docNo,
    docDate: getTodayWIB(),
    statusBadge: 'DETAIL GRID',
    preferredPaper: 'A4_LANDSCAPE',
    pdfFileName: `${docNo}_LaporanPenjualanToko`,
    qrCode: { value: docNo, label: docNo, caption: 'Audit Penjualan Toko' },
    letterhead: makeQALetterhead(ctx),
    meta: [
      { label: 'Periode Laporan', value: `${opts.tglAwal} s/d ${opts.tglAkhir}` },
      { label: 'Lokasi / Toko', value: opts.lokasiLabel || 'Semua Lokasi / Outlet' },
      { label: 'Filter Aktif', value: opts.filterLabel || 'Semua Supplier, Event & Payment' },
      { label: 'Jumlah Faktur / Baris', value: `${uniqueTx.toLocaleString('id-ID')} faktur · ${items.length.toLocaleString('id-ID')} baris` },
      { label: 'Total Qty Terjual / Retur', value: `${totalSaleQty.toLocaleString('id-ID')} pcs${totalRetQty > 0 ? ` · Retur ${totalRetQty.toLocaleString('id-ID')} pcs` : ''}` },
      { label: 'Disiapkan Oleh', value: ctx?.actorName || 'Admin Toko' },
    ],
    columns: [
      { key: 'nomor_transaksi', label: 'Nomor Transaksi', width: '92px' },
      { key: 'tanggal_id', label: 'Tanggal', width: '64px' },
      { key: 'kode_event', label: 'Kode Event', width: '76px' },
      { key: 'nama_sales', label: 'Nama Sales', width: '72px' },
      { key: 'kategori_customer', label: 'Kategori Custo', width: '58px' },
      { key: 'nama_customer', label: 'Nama Customer', width: '72px' },
      { key: 'kode_barang', label: 'Kode Barang', width: '72px' },
      { key: 'nama_barang', label: 'Nama Barang' },
      { key: 'qty', label: 'Qty', align: 'right', width: '32px' },
      { key: 'harga', label: 'Harga', align: 'right', width: '68px' },
      { key: 'diskon', label: 'Diskon %', align: 'right', width: '42px' },
      { key: 'total', label: 'Total', align: 'right', width: '74px' },
      { key: 'nama_suplier', label: 'Nama Suplier', width: '68px' },
      { key: 'payment_type', label: 'Payment Type', width: '72px' },
    ],
    rows: items.map((r) => ({
      nomor_transaksi: r.row_type === 'RETURN' ? '' : r.nomor_transaksi,
      tanggal_id: r.tanggal_id || r.tanggal,
      kode_event: r.kode_event || '',
      nama_sales: r.nama_sales || '',
      kategori_customer: r.kategori_customer || '',
      nama_customer: r.nama_customer || '',
      kode_barang: r.kode_barang,
      nama_barang: r.nama_barang,
      qty: r.qty,
      harga: r.row_type === 'RETURN' && r.harga === 0 ? '' : fmtExcelMoney(r.harga),
      diskon: r.row_type === 'RETURN' && r.harga === 0 ? '' : r.diskon_persen,
      total: r.row_type === 'RETURN' && r.total === 0 ? '' : fmtExcelMoney(r.total),
      nama_suplier: r.nama_suplier || '',
      payment_type: r.payment_type || '',
    })),
    totals: [
      { label: 'Total Qty Terjual', value: `${totalSaleQty.toLocaleString('id-ID')} pcs${totalRetQty > 0 ? ` (Retur/Sponsor: ${totalRetQty.toLocaleString('id-ID')} pcs)` : ''}` },
      { label: 'Total Bruto (Harga × Qty)', value: formatCurrency(totalGross) },
      { label: 'Total Diskon', value: `-${formatCurrency(totalDisc)}` },
      { label: 'TOTAL PENJUALAN TOKO (NET)', value: formatCurrency(totalNet), bold: true },
    ],
    signatures: [
      { role: 'Disiapkan Oleh', subtitle: 'Admin Toko / Kasir', name: ctx?.actorName || undefined },
      { role: 'Diperiksa Oleh', subtitle: 'SPV Operasional' },
      { role: 'Disetujui Oleh', subtitle: 'Finance / Manager' },
    ],
  };
}
