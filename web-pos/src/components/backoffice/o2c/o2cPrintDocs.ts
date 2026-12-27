import type {
  DeliveryOrder,
  SalesOrder,
  SalesQuotation,
  SalesReturnCN,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { DocumentLetterhead, PrintableDocument } from '../../../lib/documentPrintStandard';

export function buildSQPrintDoc(sq: SalesQuotation, letterhead?: DocumentLetterhead): PrintableDocument {
  return {
    id: `sq-${sq.quotation_no}`,
    title: 'PENAWARAN HARGA (SALES QUOTATION)',
    subtitle: 'Dokumen Penawaran Resmi B2B / Korporat',
    docNumber: sq.quotation_no,
    docDate: sq.quotation_date,
    statusBadge: sq.status,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `SQ-${sq.quotation_no}.pdf`,
    letterhead,
    meta: [
      { label: 'Pelanggan', value: `${sq.customer_name} (${sq.kode_customer})` },
      { label: 'Berlaku s/d', value: sq.valid_until || '-' },
      { label: 'Termin (TOP)', value: `${sq.payment_term_days} Hari` },
      { label: 'Revisi', value: `Rev #${sq.rev_no}` },
    ],
    columns: [
      { key: 'seq', label: '#', align: 'center', width: '40px' },
      { key: 'kode', label: 'SKU' },
      { key: 'nama', label: 'Deskripsi Barang' },
      { key: 'qty', label: 'Qty', align: 'right' },
      { key: 'price', label: 'Harga Satuan', align: 'right' },
      { key: 'disc', label: 'Disc %', align: 'right' },
      { key: 'total', label: 'Jumlah', align: 'right' },
    ],
    rows: (sq.items ?? []).map((it) => ({
      seq: it.seq,
      kode: it.kode_produk,
      nama: it.nama_produk,
      qty: `${it.qty} ${it.uom}`,
      price: formatCurrency(it.unit_price),
      disc: `${it.discount_pct}%`,
      total: formatCurrency(it.line_total),
    })),
    totals: [
      { label: 'Subtotal', value: formatCurrency(sq.subtotal) },
      { label: 'Diskon Header', value: formatCurrency(sq.discount_amount) },
      { label: `PPN (${sq.tax_pct}%)`, value: formatCurrency(sq.tax_amount) },
      { label: 'GRAND TOTAL', value: formatCurrency(sq.grand_total), bold: true },
    ],
    signatures: [
      { role: 'Disiapkan Oleh', name: sq.created_by || 'Sales / Admin' },
      { role: 'Disetujui Oleh', name: 'Manager Penjualan' },
      { role: 'Persetujuan Pelanggan', name: sq.customer_name },
    ],
    footerNote: sq.terms_and_conditions || sq.notes || 'Harga dan ketersediaan stok dapat berubah setelah masa berlaku berakhir.',
  };
}

export function buildSOPrintDoc(so: SalesOrder, letterhead?: DocumentLetterhead): PrintableDocument {
  return {
    id: `so-${so.so_no}`,
    title: 'KONFIRMASI PESANAN (SALES ORDER)',
    subtitle: 'Dokumen Pesanan Resmi B2B',
    docNumber: so.so_no,
    docDate: so.order_date,
    statusBadge: so.status,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `SO-${so.so_no}.pdf`,
    letterhead,
    meta: [
      { label: 'Pelanggan', value: `${so.customer_name} (${so.kode_customer})` },
      { label: 'PO Pelanggan', value: so.customer_po_no || '-' },
      { label: 'Gudang Kirim', value: so.warehouse_name || `#${so.warehouse_id}` },
      { label: 'Termin (TOP)', value: `${so.payment_term_days} Hari` },
      { label: 'Est. Kirim', value: so.expected_delivery_date || '-' },
      { label: 'Cek Kredit', value: so.credit_check_status },
    ],
    columns: [
      { key: 'seq', label: '#', align: 'center', width: '40px' },
      { key: 'kode', label: 'SKU' },
      { key: 'nama', label: 'Deskripsi Barang' },
      { key: 'qty', label: 'Qty', align: 'right' },
      { key: 'price', label: 'Harga Satuan', align: 'right' },
      { key: 'disc', label: 'Disc %', align: 'right' },
      { key: 'total', label: 'Jumlah', align: 'right' },
    ],
    rows: (so.items ?? []).map((it) => ({
      seq: it.seq,
      kode: it.kode_produk,
      nama: it.nama_produk,
      qty: `${it.qty_ordered} ${it.uom}`,
      price: formatCurrency(it.unit_price),
      disc: `${it.discount_pct}%`,
      total: formatCurrency(it.line_total),
    })),
    totals: [
      { label: 'Subtotal', value: formatCurrency(so.subtotal) },
      { label: 'Diskon Header', value: formatCurrency(so.discount_amount) },
      { label: `PPN (${so.tax_pct}%)`, value: formatCurrency(so.tax_amount) },
      { label: 'GRAND TOTAL', value: formatCurrency(so.grand_total), bold: true },
    ],
    signatures: [
      { role: 'Sales Admin', name: so.created_by || '-' },
      { role: 'Dikonfirmasi Oleh', name: so.confirmed_by || 'Manager' },
      { role: 'Pelanggan', name: so.customer_name },
    ],
    footerNote: so.notes || `Alamat Pengiriman: ${so.shipping_address || '-'}`,
  };
}

export function buildDOPrintDoc(d: DeliveryOrder, letterhead?: DocumentLetterhead): PrintableDocument {
  return {
    id: `do-${d.do_no}`,
    title: 'SURAT JALAN (DELIVERY ORDER)',
    subtitle: 'Bukti Pengiriman Barang Keluar Gudang',
    docNumber: d.do_no,
    docDate: d.do_date,
    statusBadge: d.status,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `DO-${d.do_no}.pdf`,
    letterhead,
    meta: [
      { label: 'Penerima', value: `${d.customer_name} (${d.kode_customer})` },
      { label: 'Ref. SO', value: d.so_no || '-' },
      { label: 'Gudang Asal', value: d.warehouse_name || `#${d.warehouse_id}` },
      { label: 'Supir / Nopol', value: [d.driver_name, d.vehicle_no].filter(Boolean).join(' / ') || '-' },
      { label: 'Ekspedisi / Resi', value: [d.courier_name, d.tracking_no].filter(Boolean).join(' • ') || '-' },
      { label: 'Alamat Kirim', value: d.shipping_address || '-' },
    ],
    columns: [
      { key: 'kode', label: 'SKU' },
      { key: 'nama', label: 'Nama Barang' },
      { key: 'batch', label: 'Batch / Exp' },
      { key: 'qty', label: 'Qty Kirim', align: 'right' },
      { key: 'notes', label: 'Catatan' },
    ],
    rows: (d.items ?? []).map((it) => ({
      kode: it.kode_produk,
      nama: it.nama_produk,
      batch: [it.batch_no, it.expiry_date].filter(Boolean).join(' / ') || '-',
      qty: `${it.qty_shipped} ${it.uom}`,
      notes: it.notes || '-',
    })),
    totals: [{ label: 'Total Qty Barang', value: String(d.total_qty), bold: true }],
    signatures: [
      { role: 'Petugas Gudang', name: d.shipped_by || '-' },
      { role: 'Supir / Kurir', name: d.driver_name || d.courier_name || '-' },
      { role: 'Penerima Barang', name: d.pod_received_by || d.customer_name },
    ],
    footerNote: d.notes || 'Barang telah diterima dalam kondisi baik dan jumlah sesuai surat jalan.',
  };
}

export function buildCNPrintDoc(cn: SalesReturnCN, letterhead?: DocumentLetterhead): PrintableDocument {
  return {
    id: `cn-${cn.cn_no}`,
    title: 'NOTA KREDIT / RETUR PENJUALAN B2B',
    subtitle: 'Sales Return & Credit Note',
    docNumber: cn.cn_no,
    docDate: cn.return_date,
    statusBadge: cn.status,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `CN-${cn.cn_no}.pdf`,
    letterhead,
    meta: [
      { label: 'Pelanggan', value: `${cn.customer_name} (${cn.kode_customer})` },
      { label: 'Gudang Retur', value: cn.warehouse_name || `#${cn.warehouse_id}` },
      { label: 'Restock Gudang', value: cn.restock_to_warehouse ? 'YA' : 'TIDAK' },
      { label: 'Alasan Retur', value: cn.reason },
    ],
    columns: [
      { key: 'kode', label: 'SKU' },
      { key: 'nama', label: 'Nama Barang' },
      { key: 'qty', label: 'Qty Retur', align: 'right' },
      { key: 'price', label: 'Harga Satuan', align: 'right' },
      { key: 'total', label: 'Nilai Kredit', align: 'right' },
    ],
    rows: (cn.items ?? []).map((it) => ({
      kode: it.kode_produk,
      nama: it.nama_produk,
      qty: `${it.qty_returned} ${it.uom}`,
      price: formatCurrency(it.unit_price),
      total: formatCurrency(it.line_total),
    })),
    totals: [
      { label: 'Subtotal Retur', value: formatCurrency(cn.subtotal) },
      { label: `PPN (${cn.tax_pct}%)`, value: formatCurrency(cn.tax_amount) },
      { label: 'TOTAL NOTA KREDIT', value: formatCurrency(cn.total_credit_amount), bold: true },
    ],
    signatures: [
      { role: 'Diajukan Oleh', name: cn.created_by || '-' },
      { role: 'Diposting Oleh', name: cn.posted_by || 'Finance / Admin' },
      { role: 'Pelanggan', name: cn.customer_name },
    ],
  };
}
