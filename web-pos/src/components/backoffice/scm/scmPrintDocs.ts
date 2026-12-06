import {
  GRN_SOURCE_META,
  type ASNShipment,
  type GoodsReceipt,
  type GRNReceiptSource,
  type InventoryRequest,
  type OrgHierarchyResult,
  type PurchaseOrder,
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
