import { getAppTodayIso } from '../../../lib/regional';
import {
  GRN_SOURCE_META,
  type ASNShipment,
  type DailyStockLedgerRow,
  type DailyStockResult,
  type DailyStockRow,
  type GoodsIssue,
  type GoodsReceipt,
  type GRNReceiptSource,
  type InventoryRequest,
  type OrgHierarchyResult,
  type PurchaseOrder,
  type SCMOpname,
  type StockTransfer,
  type SupplierSettlement,
  type SupplierStockSalesProductRow,
  type TenantBranding,
  type WarehouseItem,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import {
  resolveDocumentLetterhead,
  type DocumentLetterhead,
  type PrintableDocument,
} from '../../../lib/documentPrintStandard';

export interface SCMPrintContext {
  org?: Partial<OrgHierarchyResult> | null;
  branding?: Partial<TenantBranding> | null;
  warehouses?: WarehouseItem[];
}

const IR_TYPE_LABEL: Record<string, string> = {
  STORE_REPLENISHMENT: 'Permintaan Stok Toko (Reguler)',
  EVENT_SUPPORT: 'Permintaan Support Barang Pameran / Event',
  INTERNAL_PROCUREMENT: 'Permintaan Barang Internal Group',
};

function makeLetterhead(
  ctx: SCMPrintContext | undefined,
  opts: { entityId?: number | null; warehouseId?: number | null; outletCode?: string | null },
): DocumentLetterhead | undefined {
  if (!ctx?.org && !ctx?.branding && !ctx?.warehouses) return undefined;
  return resolveDocumentLetterhead(ctx?.org, ctx?.branding, {
    entityId: opts.entityId,
    warehouseId: opts.warehouseId,
    outletCode: opts.outletCode,
    warehouses: ctx?.warehouses,
  });
}

export function buildInventoryRequestPrintableDoc(
  ir: InventoryRequest,
  ctx?: SCMPrintContext,
): PrintableDocument {
  const typeLabel = IR_TYPE_LABEL[ir.request_type] ?? ir.request_type;
  const items = ir.items ?? [];
  const totalReq = items.reduce((acc, it) => acc + it.qty_requested, 0);
  const totalEst = items.reduce((acc, it) => acc + it.qty_requested * it.est_unit_cost, 0);

  return {
    id: `ir-${ir.request_id}`,
    templateKey: 'SCM_INVENTORY_REQUEST',
    title: 'FORMULIR PERMINTAAN BARANG (INVENTORY REQUEST)',
    subtitle: typeLabel,
    docNumber: ir.request_no,
    docDate: ir.request_date,
    statusBadge: ir.status,
    letterhead: makeLetterhead(ctx, {
      entityId: ir.request_entity_id,
      warehouseId: ir.request_warehouse_id,
    }),
    meta: [
      { label: 'Jenis Permintaan', value: typeLabel },
      { label: 'Toko / Gudang Peminta', value: `${ir.request_warehouse_code || ''} — ${ir.request_warehouse_name || ''}` },
      { label: 'Ditujukan Ke (Group)', value: ir.source_entity_name || 'Gudang Pusat / Holding' },
      { label: 'Event / Pameran', value: ir.event_name || '—' },
      { label: 'Tanggal Dibutuhkan', value: ir.needed_date || 'Segera' },
      { label: 'Pembuat Dokumen', value: ir.created_by || 'Staff' },
    ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '36px' },
      { key: 'kode', label: 'Kode SKU', width: '110px' },
      { key: 'nama', label: 'Nama Barang' },
      { key: 'uom', label: 'Satuan', align: 'center', width: '58px' },
      { key: 'qty_req', label: 'Qty Diminta', align: 'right', width: '75px' },
      { key: 'qty_ful', label: 'Terpenuhi', align: 'right', width: '70px' },
      { key: 'est_cost', label: 'Est. HPP', align: 'right', width: '95px' },
      { key: 'subtotal', label: 'Est. Nilai', align: 'right', width: '105px' },
    ],
    rows: items.map((it, idx) => ({
      no: idx + 1,
      kode: it.kode_produk,
      nama: it.nama_produk || it.kode_produk,
      uom: it.uom || 'PCS',
      qty_req: it.qty_requested,
      qty_ful: it.qty_fulfilled,
      est_cost: formatCurrency(it.est_unit_cost),
      subtotal: formatCurrency(it.qty_requested * it.est_unit_cost),
    })),
    totals: [
      { label: 'Total Kuantitas Diminta', value: `${totalReq} pcs` },
      { label: 'Estimasi Total Nilai Barang', value: formatCurrency(totalEst), bold: true },
    ],
    signatures: [
      { role: 'Diminta Oleh', subtitle: 'Unit Toko / Pameran', name: ir.created_by || undefined },
      { role: 'Disetujui Oleh', subtitle: 'Supervisor / Manager', name: ir.approved_by || undefined },
      { role: 'Diterima & Disiapkan', subtitle: 'Gudang Pengirim / Group' },
    ],
    footerNote: ir.notes ? `Catatan Permintaan: ${ir.notes}` : undefined,
  };
}

export function buildPurchaseOrderPrintableDoc(po: PurchaseOrder, ctx?: SCMPrintContext): PrintableDocument {
  const items = po.items ?? [];
  const totalQty = items.reduce((acc, it) => acc + it.qty_ordered, 0);

  return {
    id: `po-${po.po_id}`,
    templateKey: 'SCM_PURCHASE_ORDER',
    templateVars: { supplier_name: po.supplier_name || po.kode_suplier },
    title: 'PURCHASE ORDER (SURAT PESANAN PEMBELIAN)',
    subtitle: `Kepada Supplier: ${po.supplier_name || po.kode_suplier}`,
    docNumber: po.po_no,
    docDate: po.po_date,
    statusBadge: po.status,
    pdfFileName: `${po.po_no}_PurchaseOrder`,
    qrCode: { value: po.po_no, label: po.po_no, caption: 'Ref. PO Digital' },
    letterhead: makeLetterhead(ctx, {
      entityId: po.entity_id,
      warehouseId: po.warehouse_id,
    }),
    meta: [
      { label: 'Supplier', value: `${po.kode_suplier} — ${po.supplier_name}` },
      { label: 'Entitas Pemesan (PT)', value: po.entity_name || '—' },
      { label: 'Gudang Tujuan Kirim', value: `${po.warehouse_code || ''} — ${po.warehouse_name || ''}` },
      { label: 'Estimasi Tiba', value: po.expected_date || '—' },
      { label: 'Termin Pembayaran', value: po.payment_term_day > 0 ? `NET ${po.payment_term_day} Hari` : 'Tunai / COD' },
      { label: 'Mata Uang', value: po.currency_code || 'IDR' },
    ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '36px' },
      { key: 'kode', label: 'Kode SKU', width: '110px' },
      { key: 'nama', label: 'Nama Barang' },
      { key: 'uom', label: 'Sat', align: 'center', width: '50px' },
      { key: 'qty', label: 'Qty Pesan', align: 'right', width: '70px' },
      { key: 'cost', label: 'Harga Satuan', align: 'right', width: '95px' },
      { key: 'disc', label: 'Disc', align: 'right', width: '52px' },
      { key: 'subtotal', label: 'Subtotal', align: 'right', width: '105px' },
    ],
    rows: items.map((it, idx) => ({
      no: idx + 1,
      kode: it.kode_produk,
      nama: it.nama_produk || it.kode_produk,
      uom: it.uom || 'PCS',
      qty: it.qty_ordered,
      cost: formatCurrency(it.unit_cost),
      disc: `${it.discount_pct || 0}%`,
      subtotal: formatCurrency(it.line_total),
    })),
    totals: [
      { label: 'Total Kuantitas Pesanan', value: `${totalQty} pcs` },
      { label: 'Subtotal', value: formatCurrency(po.subtotal) },
      ...(po.discount_amount > 0 ? [{ label: 'Diskon PO', value: `-${formatCurrency(po.discount_amount)}` }] : []),
      ...(po.tax_amount > 0 ? [{ label: 'PPN / Pajak', value: formatCurrency(po.tax_amount) }] : []),
      { label: 'Grand Total PO', value: formatCurrency(po.grand_total), bold: true },
    ],
    signatures: [
      { role: 'Dibuat Oleh', subtitle: 'Purchasing / Admin', name: po.created_by || undefined },
      { role: 'Disetujui Oleh', subtitle: 'Manager / Direksi', name: po.approved_by || undefined },
      { role: 'Konfirmasi Supplier', subtitle: po.supplier_name || 'Vendor' },
    ],
    footerNote: po.notes ? `Syarat & Catatan PO: ${po.notes}` : undefined,
  };
}

export function buildGRNPrintableDoc(grn: GoodsReceipt, ctx?: SCMPrintContext): PrintableDocument {
  const srcMeta = GRN_SOURCE_META[grn.receipt_source as GRNReceiptSource] ?? {
    label: grn.receipt_source || 'Penerimaan Barang',
  };
  const refLabel = grn.po_no
    ? `PO: ${grn.po_no}`
    : grn.request_no
      ? `Inventory Request: ${grn.request_no}`
      : grn.event_name
        ? `Event: ${grn.event_name}`
        : 'Tanpa Referensi PO/IR';
  const senderLabel = grn.source_entity_name
    ? `${grn.source_entity_name} (Internal Group)`
    : grn.supplier_name || grn.kode_suplier || 'Internal / Langsung';

  const items = grn.items ?? [];
  const hasAnyExpected = items.some((it) => (it.qty_expected ?? 0) > 0 || (it.qty_damaged ?? 0) > 0);
  const footerParts = [
    grn.has_discrepancy
      ? `BERITA ACARA SELISIH (DISCREPANCY): ${grn.discrepancy_summary || 'Terdapat perbedaan qty kirim vs terima / barang rusak (lihat detail foto bukti di portal B2B).'}`
      : '',
    grn.notes ? `Catatan Penerimaan: ${grn.notes}` : '',
  ].filter(Boolean);

  return {
    id: `grn-${grn.grn_id}`,
    templateKey: 'SCM_GOODS_RECEIPT',
    title: 'BUKTI PENERIMAAN BARANG (GOODS RECEIPT NOTE)',
    subtitle: `${srcMeta.label}${grn.has_discrepancy ? ' • DENGAN CATATAN SELISIH' : ''}`,
    docNumber: grn.grn_no,
    docDate: grn.grn_date,
    statusBadge: grn.has_discrepancy ? `${grn.status} · SELISIH` : grn.status,
    pdfFileName: `${grn.grn_no}_GRN`,
    qrCode: { value: grn.grn_no, label: grn.grn_no, caption: 'Bukti GRN Resmi' },
    callout: grn.has_discrepancy
      ? {
          tone: 'danger',
          title: 'Berita Acara Selisih Penerimaan (Discrepancy)',
          message:
            grn.discrepancy_summary ||
            'Terdapat perbedaan kuantitas kirim vs terima atau barang rusak. Foto bukti gudang tersedia pada Portal B2B Supplier.',
        }
      : undefined,
    letterhead: makeLetterhead(ctx, {
      entityId: grn.entity_id,
      warehouseId: grn.warehouse_id,
    }),
    meta: [
      { label: 'Sumber Penerimaan', value: srcMeta.label },
      { label: 'Referensi Dokumen', value: refLabel },
      { label: 'Pengirim / Supplier', value: senderLabel },
      {
        label: 'No. Surat Jalan / ASN',
        value: [grn.supplier_doc_no, grn.asn_no ? `ASN: ${grn.asn_no}` : ''].filter(Boolean).join(' • ') || '—',
      },
      { label: 'Gudang Penerima', value: `${grn.warehouse_code || ''} — ${grn.warehouse_name || ''}` },
      { label: 'Diterima Oleh', value: grn.received_by || 'SYSTEM' },
    ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '34px' },
      { key: 'kode', label: 'Kode SKU', width: '98px' },
      { key: 'nama', label: 'Nama Barang' },
      { key: 'rak', label: 'Rak', align: 'center', width: '56px' },
      { key: 'batch', label: 'Batch / Exp', align: 'center', width: '90px' },
      ...(hasAnyExpected ? [{ key: 'qty_exp', label: 'Kirim', align: 'right' as const, width: '52px' }] : []),
      { key: 'qty', label: 'Terima', align: 'right', width: '54px' },
      ...(hasAnyExpected ? [{ key: 'qty_dmg', label: 'Rusak', align: 'right' as const, width: '50px' }] : []),
      { key: 'cost', label: 'Landed HPP', align: 'right', width: '88px' },
      { key: 'subtotal', label: 'Subtotal', align: 'right', width: '98px' },
    ],
    rows: items.map((it, idx) => ({
      no: idx + 1,
      kode: it.kode_produk,
      nama:
        (it.nama_produk || it.kode_produk) +
        (it.discrepancy_reason
          ? ` [${it.discrepancy_reason}${it.discrepancy_note ? `: ${it.discrepancy_note}` : ''}]`
          : ''),
      rak: it.location_code || 'MAIN',
      batch: [it.batch_no, it.expiry_date].filter(Boolean).join(' / ') || '—',
      ...(hasAnyExpected ? { qty_exp: it.qty_expected ?? 0 } : {}),
      qty: it.qty_received,
      ...(hasAnyExpected ? { qty_dmg: it.qty_damaged ?? 0 } : {}),
      cost: formatCurrency(it.landed_unit_cost),
      subtotal: formatCurrency(it.qty_received * it.landed_unit_cost),
    })),
    totals: [
      { label: 'Total Kuantitas Diterima', value: `${grn.total_qty} pcs` },
      { label: 'Nilai Barang', value: formatCurrency(grn.total_cost) },
      ...(grn.landed_cost_add > 0 ? [{ label: 'Biaya Kirim / Landed Cost', value: formatCurrency(grn.landed_cost_add) }] : []),
      { label: 'Total Nilai Penerimaan', value: formatCurrency(grn.total_cost + grn.landed_cost_add), bold: true },
    ],
    signatures: [
      { role: 'Diserahkan Oleh', subtitle: senderLabel },
      { role: 'Diterima & Dicek', subtitle: 'Gudang Penerima', name: grn.received_by || undefined },
      { role: 'Disetujui Oleh', subtitle: 'Kepala Toko / SPV' },
    ],
    footerNote: footerParts.length > 0 ? footerParts.join(' | ') : undefined,
  };
}

export function buildStockTransferPrintableDoc(tr: StockTransfer, ctx?: SCMPrintContext): PrintableDocument {
  const modeLabel =
    tr.transfer_mode === 'INTER_COMPANY'
      ? 'Transfer Antar Entitas (Inter-Company)'
      : 'Transfer Internal Antar Gudang / Cabang';
  const items = tr.items ?? [];

  return {
    id: `trf-${tr.transfer_id}`,
    templateKey: 'SCM_STOCK_TRANSFER',
    title: 'SURAT JALAN TRANSFER STOK (DELIVERY ORDER)',
    subtitle: `${modeLabel}${tr.interco_invoice_no ? ` · Ref. Inter-Company: ${tr.interco_invoice_no}` : ''}`,
    docNumber: tr.transfer_no,
    docDate: tr.transfer_date,
    statusBadge: tr.status,
    letterhead: makeLetterhead(ctx, {
      entityId: tr.from_entity_id,
      warehouseId: tr.from_warehouse_id,
    }),
    meta: [
      { label: 'Mode Transfer', value: modeLabel },
      { label: 'Gudang Asal (Pengirim)', value: `${tr.from_warehouse_code || ''} — ${tr.from_warehouse_name || ''} (${tr.from_entity_name || ''})` },
      { label: 'Gudang Tujuan (Penerima)', value: `${tr.to_warehouse_code || ''} — ${tr.to_warehouse_name || ''} (${tr.to_entity_name || ''})` },
      { label: 'Ref. Inter-Company', value: tr.interco_invoice_no || '—' },
      { label: 'Dikirim Oleh', value: tr.shipped_by || tr.created_by || '—' },
      { label: 'Diterima Oleh', value: tr.received_by || 'Belum diterima' },
    ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '36px' },
      { key: 'kode', label: 'Kode SKU', width: '105px' },
      { key: 'nama', label: 'Nama Barang' },
      { key: 'qty_req', label: 'Diminta', align: 'right', width: '65px' },
      { key: 'qty_ship', label: 'Dikirim', align: 'right', width: '65px' },
      { key: 'qty_rcv', label: 'Diterima', align: 'right', width: '68px' },
      { key: 'price', label: 'Harga Transfer', align: 'right', width: '95px' },
      { key: 'subtotal', label: 'Total Nilai', align: 'right', width: '105px' },
    ],
    rows: items.map((it, idx) => ({
      no: idx + 1,
      kode: it.kode_produk,
      nama: it.nama_produk || it.kode_produk,
      qty_req: it.qty_requested,
      qty_ship: it.qty_shipped,
      qty_rcv: it.qty_received,
      price: formatCurrency(it.transfer_price),
      subtotal: formatCurrency((it.qty_shipped || it.qty_requested) * it.transfer_price),
    })),
    totals: [
      { label: 'Total Qty Dikirim / Diterima', value: `${tr.total_qty_shipped} / ${tr.total_qty_received} pcs` },
      { label: 'Total Nilai Transfer', value: formatCurrency(tr.total_value), bold: true },
    ],
    signatures: [
      { role: 'Gudang Pengirim', subtitle: tr.from_warehouse_name || 'Asal', name: tr.shipped_by || undefined },
      { role: 'Ekspedisi / Kurir', subtitle: 'Pengantar Barang' },
      { role: 'Gudang Penerima', subtitle: tr.to_warehouse_name || 'Tujuan', name: tr.received_by || undefined },
    ],
    footerNote: tr.notes ? `Catatan Pengiriman: ${tr.notes}` : undefined,
  };
}

/**
 * Builds one official printable hardcopy document per Supplier from detailed per-SKU items,
 * ready to be printed in A4 Landscape / exported to PDF and handed over alongside the ERP XML file.
 */
export function buildSupplierSalesHardcopyDocs(
  items: SupplierStockSalesProductRow[],
  periodeLabel: string,
  lokasiLabel: string,
  letterhead?: DocumentLetterhead,
): PrintableDocument[] {
  const bySupplier = new Map<string, { kode: string; nama: string; rows: SupplierStockSalesProductRow[] }>();
  for (const it of items) {
    const kode = it.kode_suplier || 'UNASSIGNED';
    const nama = it.nama_suplier || kode;
    const entry = bySupplier.get(kode) ?? { kode, nama, rows: [] };
    entry.rows.push(it);
    bySupplier.set(kode, entry);
  }

  const today = getAppTodayIso();
  const docs: PrintableDocument[] = [];

  for (const grp of bySupplier.values()) {
    const totGrn = grp.rows.reduce((a, b) => a + b.qty_diterima_grn, 0);
    const totSold = grp.rows.reduce((a, b) => a + b.qty_terjual, 0);
    const totOmzetKotor = grp.rows.reduce((a, b) => a + (b.omzet_kotor ?? 0), 0);
    const totOmzetBersih = grp.rows.reduce((a, b) => a + b.omzet_bersih, 0);
    const totHpp = grp.rows.reduce((a, b) => a + b.total_hpp, 0);
    const totStock = grp.rows.reduce((a, b) => a + b.stok_saat_ini, 0);
    const totStockVal = grp.rows.reduce((a, b) => a + b.nilai_stok_saat_ini, 0);

    docs.push({
      id: `sup-rpt-${grp.kode}`,
      title: 'LAPORAN PENJUALAN & POSISI STOK KEPADA SUPPLIER',
      subtitle: `Ditujukan Kepada: ${grp.nama} (${grp.kode})`,
      docNumber: `RPT-SUP-${grp.kode}`,
      docDate: today,
      statusBadge: 'FINAL',
      letterhead,
      meta: [
        { label: 'Kode Supplier', value: grp.kode },
        { label: 'Nama Supplier', value: grp.nama },
        { label: 'Periode Penjualan', value: periodeLabel },
        { label: 'Asal Laporan / Lokasi', value: lokasiLabel },
        { label: 'Jumlah SKU', value: `${grp.rows.length} SKU` },
        { label: 'Lampiran Digital', value: 'File XML Detail ERP (status_pajak, kode_barang, qty_all, disc_avg)' },
      ],
      columns: [
        { key: 'no', label: 'No', align: 'center', width: '34px' },
        { key: 'pajak', label: 'Pajak', align: 'center', width: '48px' },
        { key: 'kode', label: 'Kode Barang', width: '105px' },
        { key: 'nama', label: 'Nama Barang' },
        { key: 'grn', label: 'Masuk', align: 'right', width: '60px' },
        { key: 'qty', label: 'Terjual', align: 'right', width: '62px' },
        { key: 'disc', label: 'Disc%', align: 'right', width: '60px' },
        { key: 'net', label: 'Omzet Bersih', align: 'right', width: '105px' },
        { key: 'hpp', label: 'HPP Terjual', align: 'right', width: '105px' },
        { key: 'stok', label: 'Sisa Stok', align: 'right', width: '68px' },
        { key: 'val_stok', label: 'Valuasi Sisa', align: 'right', width: '105px' },
      ],
      rows: grp.rows.map((r, idx) => ({
        no: idx + 1,
        pajak: r.status_pajak || 'E',
        kode: r.kode_produk,
        nama: r.nama_produk,
        grn: r.qty_diterima_grn,
        qty: r.qty_terjual,
        disc: `${(r.disc_avg ?? 0).toFixed(2)}%`,
        net: formatCurrency(r.omzet_bersih),
        hpp: formatCurrency(r.total_hpp),
        stok: r.stok_saat_ini,
        val_stok: formatCurrency(r.nilai_stok_saat_ini),
      })),
      totals: [
        { label: 'Total Masuk (GRN) / Terjual / Sisa Stok', value: `${totGrn} / ${totSold} / ${totStock} pcs` },
        { label: 'Total Omzet Kotor', value: formatCurrency(totOmzetKotor) },
        { label: 'Total Omzet Bersih', value: formatCurrency(totOmzetBersih), bold: true },
        { label: 'Total HPP Terjual (Dasar Tagihan)', value: formatCurrency(totHpp), bold: true },
        { label: 'Valuasi Sisa Stok di Toko (HPP)', value: formatCurrency(totStockVal) },
      ],
      signatures: [
        { role: 'Diserahkan Oleh Toko', subtitle: lokasiLabel },
        { role: 'Diperiksa & Diverifikasi', subtitle: 'SPV / Finance' },
        { role: 'Diterima Oleh Supplier', subtitle: grp.nama },
      ],
    });
  }

  return docs;
}

export function buildSupplierSettlementPrintableDoc(
  st: SupplierSettlement,
  ctx?: SCMPrintContext,
): PrintableDocument {
  const isOmzetBasis = (st.calc_basis || 'HPP').toUpperCase() === 'OMZET_MARGIN';
  const showRetail = Boolean(st.show_retail_price) || isOmzetBasis;
  const skus = st.sku_summary ?? [];
  const grossPayable = st.gross_payable_amount ?? st.total_hpp_payable;
  const marginPct = st.margin_pct ?? 0;
  const storeMargin = st.store_margin_amount ?? 0;
  const basisLabel = isOmzetBasis
    ? `Omzet Bersih − Margin Toko ${marginPct}%`
    : 'HPP / Harga Beli Produk';
  const statusLabel =
    st.status === 'PAID'
      ? 'LUNAS / DIBAYAR'
      : st.status === 'SUPPLIER_CONFIRMED'
        ? 'DISETUJUI SUPPLIER'
        : st.status === 'VOIDED'
          ? 'DIBATALKAN (VOID)'
          : 'CLOSED (TERKUNCI)';

  const footParts = [
    `Kunci Anti-Double Reporting: Seluruh ${st.total_transactions} faktur (${st.total_qty_sold} pcs) dalam berita acara ini telah dikunci permanen pada ${st.settlement_no} dan tidak akan terlaporkan ulang di periode berikutnya.`,
    st.payment_ref ? `Pembayaran: ${st.payment_method || 'Transfer'} · Ref: ${st.payment_ref}` : '',
    st.notes ? `Catatan: ${st.notes}` : '',
  ].filter(Boolean);

  return {
    id: `stl-${st.settlement_id}`,
    templateKey: 'SCM_SUPPLIER_SETTLEMENT',
    title: 'BERITA ACARA CLOSING PENJUALAN & PEMBAYARAN SUPPLIER',
    subtitle: `${st.supplier_name} (${st.kode_suplier}) • Periode ${st.period_start} s/d ${st.period_end}`,
    docNumber: st.settlement_no,
    docDate: st.closed_at?.slice(0, 10) || st.period_end,
    statusBadge: statusLabel,
    pdfFileName: `${st.settlement_no}_Closing_${st.kode_suplier}`,
    qrCode: { value: st.settlement_no, label: st.settlement_no, caption: 'Kunci Anti-Double' },
    callout: {
      tone: st.status === 'PAID' ? 'success' : st.status === 'VOIDED' ? 'danger' : 'info',
      title:
        st.status === 'PAID'
          ? `LUNAS / SUDAH DIBAYAR (${st.payment_method || 'Transfer'} · Ref: ${st.payment_ref || '-'})`
          : 'Kunci Anti-Double Reporting Aktif',
      message: `Seluruh ${st.total_transactions} transaksi (${st.total_qty_sold.toLocaleString('id-ID')} pcs) pada periode ${st.period_start} s/d ${st.period_end} telah dikunci permanen di bawah nomor ${st.settlement_no} (${basisLabel}).`,
    },
    letterhead: makeLetterhead(ctx, {}),
    meta: [
      { label: 'Kode & Nama Supplier', value: `${st.kode_suplier} — ${st.supplier_name}` },
      { label: 'Periode Penjualan', value: `${st.period_start} s/d ${st.period_end}` },
      { label: 'Dasar Perhitungan', value: basisLabel },
      { label: 'Total Transaksi / SKU', value: `${st.total_transactions} faktur • ${st.total_sku} SKU` },
      { label: 'Di-Closing Oleh', value: st.closed_by || 'Admin' },
      {
        label: 'Status Pembayaran',
        value:
          st.status === 'PAID'
            ? `PAID (${st.payment_method || 'Transfer'} • Ref: ${st.payment_ref || '-'})`
            : statusLabel,
      },
    ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '34px' },
      { key: 'kode', label: 'Kode SKU', width: '105px' },
      { key: 'nama', label: 'Nama Produk' },
      { key: 'qty', label: 'Qty', align: 'right', width: '58px' },
      ...(isOmzetBasis
        ? [
            { key: 'retail', label: 'Omzet Bersih', align: 'right' as const, width: '105px' },
            { key: 'payable', label: `Hak Supplier (${100 - marginPct}%)`, align: 'right' as const, width: '115px' },
          ]
        : [
            { key: 'hpp', label: 'HPP / Unit', align: 'right' as const, width: '92px' },
            { key: 'payable', label: 'Total Hak Supplier', align: 'right' as const, width: '110px' },
            ...(showRetail ? [{ key: 'retail', label: 'Omzet Retail', align: 'right' as const, width: '105px' }] : []),
          ]),
    ],
    rows: skus.map((r, idx) => ({
      no: idx + 1,
      kode: r.kode_produk,
      nama: r.nama_produk,
      qty: r.qty_sold,
      hpp: formatCurrency(r.unit_hpp),
      payable: formatCurrency(r.line_payable ?? r.total_hpp),
      ...(showRetail ? { retail: formatCurrency(r.retail_net ?? 0) } : {}),
    })),
    totals: [
      { label: 'Total Kuantitas Terjual (Terkunci)', value: `${st.total_qty_sold.toLocaleString('id-ID')} pcs` },
      ...(isOmzetBasis
        ? [
            { label: 'Total Omzet Retail Bersih', value: formatCurrency(st.total_retail_net ?? 0) },
            ...(marginPct > 0
              ? [{ label: `Margin / Komisi Toko (${marginPct}%)`, value: `-${formatCurrency(storeMargin)}` }]
              : []),
            { label: 'Hak Kotor Supplier', value: formatCurrency(grossPayable) },
          ]
        : [{ label: 'Subtotal Hak Supplier (HPP)', value: formatCurrency(grossPayable) }]),
      ...(st.deduction_amount > 0
        ? [
            {
              label: `Potongan / Retur${st.deduction_note ? ` (${st.deduction_note})` : ''}`,
              value: `-${formatCurrency(st.deduction_amount)}`,
            },
          ]
        : []),
      { label: 'TOTAL NET DIBAYARKAN KE SUPPLIER', value: formatCurrency(st.net_payable_amount), bold: true },
      ...(!isOmzetBasis && showRetail
        ? [{ label: 'Total Omzet Retail Bersih (Referensi)', value: formatCurrency(st.total_retail_net ?? 0) }]
        : []),
    ],
    signatures: [
      { role: 'Di-Closing Oleh', subtitle: 'Admin / Purchasing', name: st.closed_by || undefined },
      {
        role: 'Disetujui Supplier',
        subtitle: st.supplier_name,
        name: st.supplier_confirmed_by || undefined,
      },
      { role: 'Dibayarkan Oleh', subtitle: 'Finance / Direksi', name: st.paid_by || undefined },
    ],
    footerNote: footParts.join(' | '),
  };
}

/**
 * Standardized printable e-Surat Jalan (Advance Shipping Notice / ASN) with embedded scannable QR Code.
 * Uses the exact same PrintDocumentViewer layout as PO, GRN, Transfer, and Settlement documents.
 */
export function buildASNShipmentPrintableDoc(
  asn: ASNShipment,
  ctx?: SCMPrintContext,
): PrintableDocument {
  const items = asn.items ?? [];
  return {
    id: `asn-${asn.asn_id}`,
    title: 'e-SURAT JALAN DIGITAL (ADVANCE SHIPPING NOTICE)',
    subtitle: `Pengiriman Supplier: ${asn.supplier_name || asn.kode_suplier} · Ref PO: ${asn.po_no || '—'}`,
    docNumber: asn.asn_no,
    docDate: asn.ship_date,
    statusBadge: asn.status,
    pdfFileName: `${asn.asn_no}_eSuratJalan`,
    preferredPaper: 'A4_PORTRAIT',
    qrCode: {
      value: asn.qr_token,
      label: asn.qr_token,
      caption: 'Scan QR di Gudang',
    },
    callout: {
      tone: 'info',
      title: 'Instruksi Paperless Receiving (Scan-to-Receive GRN)',
      message: `Tunjukkan QR Code ${asn.qr_token} kepada petugas gudang penerima untuk pengisian otomatis form GRN tanpa input manual.`,
    },
    letterhead: makeLetterhead(ctx, {
      entityId: asn.entity_id,
      warehouseId: asn.warehouse_id,
    }),
    meta: [
      { label: 'Supplier Pengirim', value: `${asn.kode_suplier} — ${asn.supplier_name || asn.kode_suplier}` },
      { label: 'Referensi PO', value: asn.po_no || '—' },
      { label: 'No. SJ Supplier', value: asn.supplier_sj_no || '—' },
      { label: 'Gudang Tujuan', value: `${asn.warehouse_code || ''} — ${asn.warehouse_name || ''}` },
      { label: 'Tgl Kirim / ETA', value: `${asn.ship_date} / ${asn.eta_date || '—'}` },
      { label: 'Kolli / Total Qty', value: `${asn.total_colli} kolli · ${asn.total_qty} pcs` },
      { label: 'Ekspedisi / Resi', value: [asn.carrier_name, asn.tracking_no].filter(Boolean).join(' · ') || '—' },
      { label: 'Supir / Kontak', value: [asn.driver_name, asn.driver_phone].filter(Boolean).join(' · ') || '—' },
      { label: 'Nomor GRN', value: asn.grn_no || 'Menunggu Scan Gudang' },
    ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '34px' },
      { key: 'kode', label: 'Kode SKU', width: '108px' },
      { key: 'nama', label: 'Nama Barang' },
      { key: 'batch', label: 'Batch / Exp', align: 'center', width: '105px' },
      { key: 'qty_ship', label: 'Qty Kirim', align: 'right', width: '78px' },
      { key: 'qty_recv', label: 'Diterima', align: 'right', width: '70px' },
    ],
    rows: items.map((it, idx) => ({
      no: idx + 1,
      kode: it.kode_produk,
      nama: it.nama_produk + (it.kode_barcode ? ` (BC: ${it.kode_barcode})` : ''),
      batch: [it.batch_no, it.expiry_date].filter(Boolean).join(' / ') || '—',
      qty_ship: `${it.qty_shipped} ${it.uom || 'PCS'}`,
      qty_recv: it.qty_received,
    })),
    totals: [
      { label: 'Jumlah SKU / Koli', value: `${items.length} SKU · ${asn.total_colli} kolli` },
      { label: 'Total Kuantitas Dikirim', value: `${asn.total_qty.toLocaleString('id-ID')} pcs`, bold: true },
    ],
    signatures: [
      { role: 'Pengirim (Supplier)', subtitle: asn.supplier_name || asn.kode_suplier, name: asn.created_by || undefined },
      { role: 'Kurir / Driver', subtitle: asn.carrier_name || 'Armada', name: asn.driver_name || undefined },
      { role: 'Penerima (Gudang)', subtitle: asn.warehouse_name || 'Gudang Tujuan', name: asn.grn_no ? `GRN: ${asn.grn_no}` : undefined },
    ],
    footerNote: asn.notes ? `Catatan Pengiriman: ${asn.notes}` : undefined,
  };
}

const OPNAME_SCOPE_LABEL: Record<string, string> = {
  FULL: 'Full Stock Opname (Seluruh SKU Gudang)',
  CYCLE_FSN: 'Cycle Count per Klasifikasi FSN',
  CYCLE_CATEGORY: 'Cycle Count per Kategori Produk',
  CYCLE_SUPPLIER: 'Cycle Count per Supplier',
  CUSTOM: 'Opname Terpilih (Custom SKU)',
};

export function buildStockOpnamePrintableDoc(
  op: SCMOpname,
  ctx?: SCMPrintContext,
  opts?: { onlyVariance?: boolean },
): PrintableDocument {
  const scopeLabel = OPNAME_SCOPE_LABEL[op.opname_scope] ?? op.opname_scope;
  const allItems = op.items ?? [];
  const items = opts?.onlyVariance ? allItems.filter((it) => it.qty_variance !== 0) : allItems;
  const isBlindLocked = op.blind_count && op.status === 'COUNTING';
  const filterDesc = [
    op.filter_classification ? `FSN: ${op.filter_classification}` : '',
    op.filter_category ? `Kategori: ${op.filter_category}` : '',
    op.filter_supplier ? `Supplier: ${op.filter_supplier}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return {
    id: `opn-${op.opname_id}`,
    templateKey: 'SCM_STOCK_OPNAME',
    title: 'BERITA ACARA STOCK OPNAME & PENYESUAIAN PERSEDIAAN',
    subtitle: `${scopeLabel}${filterDesc ? ` (${filterDesc})` : ''}${opts?.onlyVariance ? ' · KHUSUS ITEM SELISIH' : ''}`,
    docNumber: op.opname_no,
    docDate: op.opname_date,
    statusBadge: op.status,
    pdfFileName: `${op.opname_no}_BeritaAcaraOpname`,
    preferredPaper: 'A4_LANDSCAPE',
    qrCode: { value: op.opname_no, label: op.opname_no, caption: 'Audit Opname SCM' },
    callout:
      op.status === 'POSTED'
        ? {
            tone: 'success',
            title: 'Stok Sistem Telah Disesuaikan (POSTED)',
            message: `Hasil opname fisik telah diposting ke saldo gudang & kartu stok oleh ${op.approved_by || 'Admin'} pada ${op.posted_at ? op.posted_at.slice(0, 16).replace('T', ' ') : '-'} WIB.`,
          }
        : op.status === 'CANCELLED'
          ? {
              tone: 'danger',
              title: 'Sesi Opname Dibatalkan',
              message: `Dibatalkan oleh ${op.cancelled_by || 'Admin'}${op.cancel_reason ? ` — Alasan: ${op.cancel_reason}` : ''}.`,
            }
          : undefined,
    letterhead: makeLetterhead(ctx, {
      entityId: op.entity_id,
      warehouseId: op.warehouse_id,
    }),
    meta: [
      { label: 'Gudang / Lokasi', value: `${op.warehouse_code} — ${op.warehouse_name} (${op.entity_name || '-'})` },
      { label: 'Metode / Cakupan', value: `${scopeLabel}${op.blind_count ? ' · Blind Count' : ''}` },
      { label: 'Progres Hitung', value: `${op.total_counted} / ${op.total_items} SKU (${op.total_matched} cocok)` },
      { label: 'Dibuat / Dihitung', value: `${op.created_by || '-'} / ${op.counted_by || '-'}` },
      { label: 'Diajukan Review', value: op.submitted_by || 'Belum diajukan' },
      { label: 'Disetujui & Posting', value: op.approved_by || 'Belum diposting' },
    ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '34px' },
      { key: 'kode', label: 'Kode SKU', width: '100px' },
      { key: 'nama', label: 'Nama Produk' },
      { key: 'fsn', label: 'FSN', align: 'center', width: '74px' },
      ...(!isBlindLocked ? [{ key: 'sys', label: 'Stok Sistem', align: 'right' as const, width: '70px' }] : []),
      { key: 'phy', label: 'Stok Fisik', align: 'right', width: '70px' },
      ...(!isBlindLocked
        ? [
            { key: 'var_qty', label: 'Selisih Qty', align: 'right' as const, width: '72px' },
            { key: 'hpp', label: 'HPP/Unit', align: 'right' as const, width: '88px' },
            { key: 'var_val', label: 'Nilai Selisih', align: 'right' as const, width: '98px' },
          ]
        : []),
      { key: 'reason', label: 'Alasan / Catatan', width: '125px' },
    ],
    rows: items.map((it, idx) => ({
      no: idx + 1,
      kode: it.kode_produk,
      nama: it.nama_produk || it.kode_produk,
      fsn: it.stock_classification || '-',
      ...(!isBlindLocked ? { sys: it.qty_system } : {}),
      phy: it.is_counted ? it.qty_counted : 'Belum',
      ...(!isBlindLocked
        ? {
            var_qty: it.is_counted
              ? it.qty_variance > 0
                ? `+${it.qty_variance}`
                : `${it.qty_variance}`
              : '-',
            hpp: formatCurrency(it.unit_cost_hpp),
            var_val: it.is_counted
              ? `${it.variance_value > 0 ? '+' : ''}${formatCurrency(it.variance_value)}`
              : '-',
          }
        : {}),
      reason: it.reason || '—',
    })),
    totals: isBlindLocked
      ? [
          { label: 'Total SKU Dalam Lembar Hitung', value: `${op.total_items} SKU` },
          { label: 'Sudah Dihitung Fisik', value: `${op.total_counted} SKU`, bold: true },
        ]
      : [
          { label: 'Total SKU Dihitung / Cocok', value: `${op.total_counted} / ${op.total_items} SKU (${op.total_matched} cocok)` },
          {
            label: 'Total Surplus (Lebih Fisik)',
            value: `+${op.total_surplus_qty.toLocaleString('id-ID')} pcs (+${formatCurrency(op.surplus_value)})`,
          },
          {
            label: 'Total Shortage (Kurang Fisik)',
            value: `-${op.total_shortage_qty.toLocaleString('id-ID')} pcs (-${formatCurrency(op.shortage_value)})`,
          },
          {
            label: 'Selisih Bersih Valuasi Persediaan (HPP)',
            value: `${op.variance_value > 0 ? '+' : ''}${formatCurrency(op.variance_value)}`,
            bold: true,
          },
        ],
    signatures: [
      { role: 'Tim Penghitung (Counter)', subtitle: op.warehouse_name, name: op.counted_by || op.created_by || undefined },
      { role: 'Diperiksa (SPV / Audit)', subtitle: 'Verifikasi Selisih', name: op.submitted_by || undefined },
      { role: 'Disetujui & Posting', subtitle: 'Manager / Finance', name: op.approved_by || undefined },
    ],
    footerNote: op.notes ? `Catatan Sesi Opname: ${op.notes}` : undefined,
  };
}

/**
 * Laporan Resmi Posisi Stok Harian (As-Of Date / Time-Travel) — QA Audit Persediaan
 */
export function buildDailyStockPrintableDoc(
  result: DailyStockResult,
  rows: DailyStockRow[],
  opts: {
    entityId?: number;
    warehouseId?: number;
    filterLabel?: string;
    actorName?: string;
  },
  ctx?: SCMPrintContext,
): PrintableDocument {
  const docNo = `RPT-DSTK-${result.as_of_date.replace(/-/g, '')}`;
  const totalOpening = rows.reduce((s, r) => s + r.opening_qty, 0);
  const totalIn = rows.reduce((s, r) => s + r.qty_in, 0);
  const totalOut = rows.reduce((s, r) => s + r.qty_out, 0);
  const totalClosing = rows.reduce((s, r) => s + r.closing_qty, 0);
  const totalValHPP = rows.reduce((s, r) => s + r.valuation_hpp, 0);
  const totalValRetail = rows.reduce((s, r) => s + r.valuation_retail, 0);

  return {
    id: `daily-stock-${result.as_of_date}`,
    templateKey: 'SCM_DAILY_STOCK_REPORT',
    title: 'LAPORAN POSISI STOK HARIAN (DAILY STOCK POSITION)',
    subtitle: `Posisi Persediaan Per Tanggal ${result.as_of_date} WIB · ${opts.filterLabel || 'Seluruh Gudang & Entitas'}`,
    docNumber: docNo,
    docDate: result.as_of_date,
    statusBadge: result.has_locked_snapshot ? 'SNAPSHOT TERKUNCI' : 'REVERSE-LEDGER',
    preferredPaper: 'A4_LANDSCAPE',
    pdfFileName: `${docNo}_DailyStock`,
    qrCode: { value: docNo, label: docNo, caption: 'Audit Daily Stock' },
    callout: result.has_locked_snapshot
      ? {
          tone: 'success',
          title: 'Data Bersumber Dari Arsip Snapshot Terkunci',
          message: `Posisi stok tanggal ${result.as_of_date} telah dibekukan pada t_scm_daily_stock_snapshot oleh ${result.snapshot_locked_by || 'Admin'} (${result.snapshot_locked_at ? result.snapshot_locked_at.slice(0, 16).replace('T', ' ') : '-'} WIB).`,
        }
      : undefined,
    letterhead: makeLetterhead(ctx, {
      entityId: opts.entityId && opts.entityId > 0 ? opts.entityId : undefined,
      warehouseId: opts.warehouseId && opts.warehouseId > 0 ? opts.warehouseId : undefined,
    }),
    meta: [
      { label: 'Tanggal Posisi (As-Of)', value: `${result.as_of_date} (WIB)` },
      { label: 'Cakupan Filter', value: opts.filterLabel || 'Semua Entitas / Gudang' },
      { label: 'Sumber Data', value: result.has_locked_snapshot ? 'Snapshot Harian Terkunci' : 'Kalkulasi Reverse-Ledger Akurat' },
      { label: 'Jumlah SKU Tercetak', value: `${rows.length.toLocaleString('id-ID')} SKU` },
      { label: 'Total Saldo Akhir', value: `${totalClosing.toLocaleString('id-ID')} pcs` },
      { label: 'Disiapkan Oleh', value: opts.actorName || 'Admin Inventory / SCM' },
    ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '32px' },
      { key: 'wh', label: 'Gudang', width: '74px' },
      { key: 'kode', label: 'Kode SKU', width: '98px' },
      { key: 'nama', label: 'Nama Produk' },
      { key: 'fsn', label: 'FSN', align: 'center', width: '72px' },
      { key: 'awal', label: 'Awal', align: 'right', width: '56px' },
      { key: 'in', label: '+In', align: 'right', width: '48px' },
      { key: 'out', label: '-Out', align: 'right', width: '50px' },
      { key: 'akhir', label: 'Stok Akhir', align: 'right', width: '64px' },
      { key: 'hpp', label: 'HPP/Unit', align: 'right', width: '82px' },
      { key: 'val', label: 'Valuasi HPP', align: 'right', width: '100px' },
    ],
    rows: rows.map((r, idx) => ({
      no: idx + 1,
      wh: r.warehouse_code,
      kode: r.kode_produk,
      nama: r.nama_produk,
      fsn: r.stock_classification || 'REGULAR',
      awal: r.opening_qty,
      in: r.qty_in,
      out: r.qty_out,
      akhir: r.closing_qty,
      hpp: formatCurrency(r.unit_hpp),
      val: formatCurrency(r.valuation_hpp),
    })),
    totals: [
      {
        label: 'Ringkasan Kuantitas (Awal / +Masuk / -Keluar / Akhir)',
        value: `${totalOpening.toLocaleString('id-ID')} / +${totalIn.toLocaleString('id-ID')} / -${totalOut.toLocaleString('id-ID')} / ${totalClosing.toLocaleString('id-ID')} pcs`,
      },
      { label: 'Total Valuasi Harga Jual (Retail)', value: formatCurrency(totalValRetail) },
      { label: `TOTAL VALUASI PERSEDIAAN (HPP) PER ${result.as_of_date}`, value: formatCurrency(totalValHPP), bold: true },
    ],
    signatures: [
      { role: 'Disiapkan Oleh', subtitle: 'Admin Inventory / SCM', name: opts.actorName || undefined },
      { role: 'Diperiksa Oleh', subtitle: 'Kepala Gudang / SPV' },
      { role: 'Disetujui Oleh', subtitle: 'Finance & Accounting' },
    ],
  };
}

/**
 * Kartu Stok Resmi Per SKU (Drilldown s/d Tanggal As-Of) — QA Inventory Card
 */
export function buildDailyStockCardPrintableDoc(
  row: DailyStockRow,
  ledger: DailyStockLedgerRow[],
  asOfDate: string,
  actorName?: string,
  ctx?: SCMPrintContext,
): PrintableDocument {
  const docNo = `KST-${row.warehouse_code}-${row.kode_produk}-${asOfDate.replace(/-/g, '')}`;
  const totalIn = ledger.filter((l) => l.jumlah > 0).reduce((s, l) => s + l.jumlah, 0);
  const totalOut = ledger.filter((l) => l.jumlah < 0).reduce((s, l) => s + Math.abs(l.jumlah), 0);

  return {
    id: `stock-card-${row.warehouse_id}-${row.kode_produk}-${asOfDate}`,
    templateKey: 'SCM_STOCK_CARD',
    title: 'KARTU STOK PERSEDIAAN (BIN CARD / INVENTORY LEDGER)',
    subtitle: `${row.kode_produk} — ${row.nama_produk} · Riwayat s/d ${asOfDate} WIB`,
    docNumber: docNo,
    docDate: asOfDate,
    statusBadge: row.stock_classification || 'REGULAR',
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `${docNo}_KartuStok`,
    qrCode: { value: docNo, label: row.kode_produk, caption: 'Kartu Stok SKU' },
    letterhead: makeLetterhead(ctx, { warehouseId: row.warehouse_id }),
    meta: [
      { label: 'Kode SKU / Barcode', value: `${row.kode_produk}${row.kode_barcode ? ` · BC: ${row.kode_barcode}` : ''}` },
      { label: 'Nama Produk', value: row.nama_produk },
      { label: 'Gudang / Lokasi', value: `${row.warehouse_code} — ${row.warehouse_name} (${row.entity_name || '-'})` },
      { label: 'Kategori / Supplier', value: `${row.category || 'Umum'} · ${row.nama_suplier || row.kode_suplier || '-'}` },
      { label: `Saldo Akhir (${asOfDate})`, value: `${row.closing_qty.toLocaleString('id-ID')} ${row.satuan} (HPP: ${formatCurrency(row.valuation_hpp)})` },
      { label: 'Saldo Live Saat Ini', value: `${row.current_qty.toLocaleString('id-ID')} ${row.satuan}` },
    ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '34px' },
      { key: 'tanggal', label: 'Waktu (WIB)', width: '115px' },
      { key: 'trx', label: 'No. Transaksi', width: '130px' },
      { key: 'mutasi', label: 'Mutasi Qty', align: 'right', width: '75px' },
      { key: 'ket', label: 'Keterangan' },
    ],
    rows: ledger.map((l, idx) => ({
      no: idx + 1,
      tanggal: l.tanggal,
      trx: l.no_transaksi || '—',
      mutasi: l.jumlah >= 0 ? `+${l.jumlah}` : `${l.jumlah}`,
      ket: l.keterangan || '—',
    })),
    totals: [
      { label: 'Total Mutasi Tercatat (+Masuk / -Keluar)', value: `+${totalIn.toLocaleString('id-ID')} / -${totalOut.toLocaleString('id-ID')} ${row.satuan}` },
      { label: `Saldo Stok Akhir Per ${asOfDate}`, value: `${row.closing_qty.toLocaleString('id-ID')} ${row.satuan}`, bold: true },
      { label: 'Valuasi Stok (HPP)', value: formatCurrency(row.valuation_hpp), bold: true },
    ],
    signatures: [
      { role: 'Petugas Gudang', subtitle: row.warehouse_name, name: actorName || undefined },
      { role: 'Diperiksa Oleh', subtitle: 'SPV Inventory / Audit' },
      { role: 'Disetujui Oleh', subtitle: 'Kepala Toko / Manager' },
    ],
  };
}
const GI_TYPE_LABEL: Record<string, string> = {
  SPONSORSHIP: 'Sponsorship / Dukungan Mitra',
  HADIAH_EVENT: 'Hadiah Event / Doorprize',
  SAMPLE_DISPLAY: 'Sample / Display Toko',
  WAKAF_CSR: 'Wakaf / CSR / Sosial',
  KONSUMSI_INTERNAL: 'Konsumsi / Operasional Internal',
};

export function buildGoodsIssuePrintableDoc(
  doc: GoodsIssue,
  ctx?: SCMPrintContext,
): PrintableDocument {
  const typeLabel = GI_TYPE_LABEL[doc.issue_type] ?? doc.issue_type;
  const bearerLabel =
    doc.cost_bearer === 'SUPPLIER'
      ? 'SUPPLIER (Dukungan Promo Supplier - Tidak Ditagihkan Saat Closing)'
      : 'INTERNAL (Ditanggung Toko / Beban Promosi Marketing)';
  const items = doc.items ?? [];
  const docDateShort = doc.tanggal ? doc.tanggal.slice(0, 10) : '';

  return {
    id: `gi-${doc.issue_id}`,
    templateKey: 'SCM_GOODS_ISSUE',
    title: 'BERITA ACARA SERAH TERIMA BARANG (NON-PENJUALAN)',
    subtitle: `${typeLabel} • Penanggung Beban: ${doc.cost_bearer}`,
    docNumber: doc.no_issue,
    docDate: docDateShort,
    statusBadge: doc.status,
    pdfFileName: `${doc.no_issue}_BeritaAcara_GoodsIssue`,
    qrCode: { value: doc.no_issue, label: doc.no_issue, caption: 'Ref. Goods Issue Digital' },
    letterhead: makeLetterhead(ctx, {
      warehouseId: doc.warehouse_id ?? undefined,
      outletCode: doc.kode_pameran,
    }),
    callout:
      doc.status === 'VOIDED'
        ? {
            tone: 'danger',
            title: 'DOKUMEN DIBATALKAN (VOIDED)',
            message: doc.void_reason
              ? `Alasan Pembatalan: ${doc.void_reason} (oleh ${doc.voided_by || 'SPV'})`
              : 'Dokumen ini telah dibatalkan dan mutasi stok telah dikembalikan.',
          }
        : undefined,
    meta: [
      { label: 'Jenis Pengeluaran', value: typeLabel },
      { label: 'Penanggung Beban (Cost Bearer)', value: bearerLabel },
      {
        label: 'Penerima / Lembaga',
        value: [doc.recipient_name, doc.recipient_org].filter(Boolean).join(' — '),
      },
      {
        label: 'Cost Center / Event',
        value: [doc.cost_center, doc.event_code].filter(Boolean).join(' · '),
      },
      { label: 'Lokasi / Gudang Asal', value: doc.kode_pameran || doc.kode_cabang },
      { label: 'Disetujui Oleh (SPV/Manager)', value: doc.approved_by || 'Menunggu Persetujuan (DRAFT)' },
    ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '36px' },
      { key: 'kode', label: 'Kode SKU', width: '110px' },
      { key: 'nama', label: 'Nama Barang' },
      { key: 'uom', label: 'Sat', align: 'center', width: '50px' },
      { key: 'qty', label: 'Qty', align: 'right', width: '64px' },
      { key: 'hpp_unit', label: 'HPP Satuan', align: 'right', width: '95px' },
      { key: 'total_hpp', label: 'Total Beban HPP', align: 'right', width: '110px' },
    ],
    rows: items.map((it, idx) => ({
      no: idx + 1,
      kode: it.kode_produk,
      nama: it.item_note ? `${it.nama_produk} (${it.item_note})` : it.nama_produk,
      uom: it.satuan || 'PCS',
      qty: it.qty,
      hpp_unit: formatCurrency(it.hpp_unit),
      total_hpp: formatCurrency(it.total_hpp),
    })),
    totals: [
      { label: 'Total Kuantitas Diserahkan', value: `${doc.total_qty} pcs` },
      { label: 'Nilai Referensi Retail (Non-Omzet)', value: formatCurrency(doc.total_retail_ref) },
      { label: 'Total Beban HPP (Promosi / CSR / Sponsor)', value: formatCurrency(doc.total_hpp), bold: true },
    ],
    signatures: [
      { role: 'Diserahkan Oleh', subtitle: 'Gudang / Admin SCM', name: doc.created_by || undefined },
      { role: 'Disetujui Oleh', subtitle: 'Supervisor / Manager', name: doc.approved_by || undefined },
      {
        role: 'Diterima Oleh',
        subtitle: doc.recipient_org || 'Penerima Barang',
        name: doc.recipient_name || undefined,
      },
    ],
    footerNote: doc.notes
      ? `Catatan Pengeluaran: ${doc.notes} — Dokumen ini merupakan bukti sah pengeluaran barang non-penjualan (Omzet POS Rp 0).`
      : 'Dokumen ini merupakan bukti sah pengeluaran barang non-penjualan (Omzet POS Rp 0) dan tercatat pada Kartu Stok.',
  };
}
