import {
  GRN_SOURCE_META,
  type GoodsReceipt,
  type GRNReceiptSource,
  type InventoryRequest,
  type OrgHierarchyResult,
  type PurchaseOrder,
  type StockTransfer,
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
    title: 'PURCHASE ORDER (SURAT PESANAN PEMBELIAN)',
    subtitle: `Kepada Supplier: ${po.supplier_name || po.kode_suplier}`,
    docNumber: po.po_no,
    docDate: po.po_date,
    statusBadge: po.status,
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

  return {
    id: `grn-${grn.grn_id}`,
    title: 'BUKTI PENERIMAAN BARANG (GOODS RECEIPT NOTE)',
    subtitle: srcMeta.label,
    docNumber: grn.grn_no,
    docDate: grn.grn_date,
    statusBadge: grn.status,
    letterhead: makeLetterhead(ctx, {
      entityId: grn.entity_id,
      warehouseId: grn.warehouse_id,
    }),
    meta: [
      { label: 'Sumber Penerimaan', value: srcMeta.label },
      { label: 'Referensi Dokumen', value: refLabel },
      { label: 'Pengirim / Supplier', value: senderLabel },
      { label: 'No. Surat Jalan', value: grn.supplier_doc_no || '—' },
      { label: 'Gudang Penerima', value: `${grn.warehouse_code || ''} — ${grn.warehouse_name || ''}` },
      { label: 'Diterima Oleh', value: grn.received_by || 'SYSTEM' },
    ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '36px' },
      { key: 'kode', label: 'Kode SKU', width: '105px' },
      { key: 'nama', label: 'Nama Barang' },
      { key: 'rak', label: 'Rak', align: 'center', width: '60px' },
      { key: 'batch', label: 'Batch / Exp', align: 'center', width: '95px' },
      { key: 'qty', label: 'Qty', align: 'right', width: '58px' },
      { key: 'cost', label: 'Landed HPP', align: 'right', width: '92px' },
      { key: 'subtotal', label: 'Subtotal', align: 'right', width: '102px' },
    ],
    rows: (grn.items ?? []).map((it, idx) => ({
      no: idx + 1,
      kode: it.kode_produk,
      nama: it.nama_produk || it.kode_produk,
      rak: it.location_code || 'MAIN',
      batch: [it.batch_no, it.expiry_date].filter(Boolean).join(' / ') || '—',
      qty: it.qty_received,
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
    footerNote: grn.notes ? `Catatan Penerimaan: ${grn.notes}` : undefined,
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

  const today = new Date().toISOString().slice(0, 10);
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
