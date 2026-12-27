import type {
  LandedCostVoucher,
  PurchaseRequisition,
  PurchaseReturnDN,
  PurchaseRFQ,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { PrintableDocument } from '../../../lib/documentPrintStandard';

export function buildPRPrintDoc(pr: PurchaseRequisition): PrintableDocument {
  return {
    id: `pr-${pr.pr_no}`,
    title: 'PERMINTAAN PEMBELIAN (PURCHASE REQUISITION)',
    docNumber: pr.pr_no,
    docDate: pr.pr_date,
    statusBadge: pr.status,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `PR-${pr.pr_no}.pdf`,
    meta: [
      { label: 'Jenis PR', value: pr.pr_type },
      { label: 'Gudang Tujuan', value: pr.warehouse_name || `#${pr.warehouse_id}` },
      { label: 'Pemohon / Dept', value: [pr.requester_name, pr.department].filter(Boolean).join(' / ') || '-' },
      { label: 'Cost Center', value: pr.cost_center || '-' },
      { label: 'Tgl Dibutuhkan', value: pr.needed_date || '-' },
    ],
    columns: [
      { key: 'seq', label: '#', align: 'center', width: '40px' },
      { key: 'kode', label: 'SKU' },
      { key: 'nama', label: 'Deskripsi Barang' },
      { key: 'qty', label: 'Qty', align: 'right' },
      { key: 'est', label: 'Est. Harga', align: 'right' },
      { key: 'total', label: 'Est. Total', align: 'right' },
    ],
    rows: (pr.items ?? []).map((it) => ({
      seq: it.seq,
      kode: it.kode_produk,
      nama: it.item_desc,
      qty: `${it.qty_requested} ${it.uom}`,
      est: formatCurrency(it.est_unit_cost),
      total: formatCurrency(it.est_line_total),
    })),
    totals: [{ label: 'Total Estimasi', value: formatCurrency(pr.estimated_total), bold: true }],
    signatures: [
      { role: 'Pemohon', name: pr.requester_name || pr.created_by || '-' },
      { role: 'Disetujui Oleh', name: pr.approved_by || 'Manager' },
      { role: 'Purchasing', name: '-' },
    ],
    footerNote: pr.notes,
  };
}

export function buildRFQPrintDoc(rfq: PurchaseRFQ): PrintableDocument {
  return {
    id: `rfq-${rfq.rfq_no}`,
    title: 'PERMINTAAN PENAWARAN HARGA (RFQ)',
    subtitle: rfq.title,
    docNumber: rfq.rfq_no,
    docDate: rfq.rfq_date,
    statusBadge: rfq.status,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `RFQ-${rfq.rfq_no}.pdf`,
    meta: [
      { label: 'Gudang Tujuan', value: rfq.warehouse_name || `#${rfq.warehouse_id}` },
      { label: 'Batas Penawaran', value: rfq.closing_date || '-' },
      { label: 'Pemenang', value: rfq.awarded_supplier_code || '-' },
    ],
    columns: [
      { key: 'seq', label: '#', align: 'center', width: '40px' },
      { key: 'kode', label: 'SKU' },
      { key: 'nama', label: 'Deskripsi Barang' },
      { key: 'qty', label: 'Qty Diminta', align: 'right' },
    ],
    rows: (rfq.items ?? []).map((it) => ({
      seq: it.seq,
      kode: it.kode_produk,
      nama: it.item_desc,
      qty: `${it.qty_requested} ${it.uom}`,
    })),
    signatures: [
      { role: 'Purchasing', name: rfq.created_by || '-' },
      { role: 'Manager Pengadaan', name: '-' },
    ],
    footerNote: rfq.notes || 'Mohon kirimkan penawaran harga, TOP, dan estimasi waktu pengiriman sebelum tanggal penutupan.',
  };
}

export function buildRTVPrintDoc(d: PurchaseReturnDN): PrintableDocument {
  return {
    id: `dn-${d.dn_no}`,
    title: 'RETUR PEMBELIAN & NOTA DEBIT (RTV / DN)',
    docNumber: d.dn_no,
    docDate: d.return_date,
    statusBadge: d.status,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `DN-${d.dn_no}.pdf`,
    meta: [
      { label: 'Supplier', value: `${d.supplier_name} (${d.kode_suplier})` },
      { label: 'Gudang Asal', value: d.warehouse_name || `#${d.warehouse_id}` },
      { label: 'Potong Stok', value: d.deduct_stock ? 'YA' : 'TIDAK' },
      { label: 'Alasan Retur', value: d.reason },
    ],
    columns: [
      { key: 'kode', label: 'SKU' },
      { key: 'nama', label: 'Nama Barang' },
      { key: 'qty', label: 'Qty Retur', align: 'right' },
      { key: 'cost', label: 'Harga Beli', align: 'right' },
      { key: 'total', label: 'Nilai Debit', align: 'right' },
    ],
    rows: (d.items ?? []).map((it) => ({
      kode: it.kode_produk,
      nama: it.nama_produk,
      qty: `${it.qty_returned} ${it.uom}`,
      cost: formatCurrency(it.unit_cost),
      total: formatCurrency(it.line_total),
    })),
    totals: [
      { label: 'Subtotal', value: formatCurrency(d.subtotal) },
      { label: `PPN (${d.tax_pct}%)`, value: formatCurrency(d.tax_amount) },
      { label: 'TOTAL NOTA DEBIT', value: formatCurrency(d.total_debit_amount), bold: true },
    ],
    signatures: [
      { role: 'Gudang', name: d.created_by || '-' },
      { role: 'Finance / AP', name: d.posted_by || '-' },
      { role: 'Supplier', name: d.supplier_name },
    ],
  };
}

export function buildLandedCostPrintDoc(lc: LandedCostVoucher): PrintableDocument {
  return {
    id: `lc-${lc.lc_no}`,
    title: 'LEMBAR ALOKASI BIAYA PEROLEHAN (LANDED COST)',
    docNumber: lc.lc_no,
    docDate: lc.cost_date,
    statusBadge: lc.status,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `LC-${lc.lc_no}.pdf`,
    meta: [
      { label: 'Ref. GRN', value: lc.grn_no || `#${lc.grn_id}` },
      { label: 'Kategori Biaya', value: lc.cost_category },
      { label: 'Metode Alokasi', value: lc.allocation_method },
      { label: 'Vendor Biaya', value: lc.vendor_name || lc.vendor_code || '-' },
    ],
    columns: [
      { key: 'kode', label: 'SKU' },
      { key: 'nama', label: 'Nama Barang' },
      { key: 'qty', label: 'Qty GRN', align: 'right' },
      { key: 'base', label: 'Nilai Dasar', align: 'right' },
      { key: 'alloc', label: 'Alokasi Biaya', align: 'right' },
      { key: 'unit', label: '+HPP/Unit', align: 'right' },
    ],
    rows: (lc.items ?? []).map((it) => ({
      kode: it.kode_produk,
      nama: it.nama_produk,
      qty: it.qty_received,
      base: formatCurrency(it.base_value),
      alloc: formatCurrency(it.allocated_cost),
      unit: formatCurrency(it.added_unit_cost),
    })),
    totals: [{ label: 'TOTAL BIAYA DIALOKASIKAN', value: formatCurrency(lc.total_cost), bold: true }],
    signatures: [
      { role: 'Dibuat Oleh', name: lc.created_by || '-' },
      { role: 'Diposting Oleh', name: lc.posted_by || 'Accounting' },
    ],
    footerNote: lc.notes,
  };
}
