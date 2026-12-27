import type { InternalRequestPB, PrintEstimate, UnplannedRIU } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { PrintableDocument } from '../../../lib/documentPrintStandard';

export function buildPrintEstimateDoc(e: PrintEstimate): PrintableDocument {
  return {
    id: `est-${e.estimate_no}`,
    title: 'KALKULASI ESTIMASI BIAYA CETAK BUKU',
    docNumber: e.estimate_no,
    docDate: e.estimate_date,
    statusBadge: e.status,
    preferredPaper: 'A4_LANDSCAPE',
    pdfFileName: `${e.estimate_no}.pdf`,
    meta: [
      { label: 'Judul Buku / Proyek', value: e.book_title },
      { label: 'Pelanggan', value: e.customer_name || '-' },
      { label: 'Oplah / Ukuran / Jilid', value: `${e.oplah} ex • ${e.trim_width_cm}×${e.trim_height_cm} cm • ${e.binding_type}` },
      { label: 'Target Margin', value: `${e.margin_pct}%` },
    ],
    columns: [
      { key: 'seq', label: '#', align: 'center', width: '32px' },
      { key: 'type', label: 'Tipe' },
      { key: 'name', label: 'Komponen' },
      { key: 'plano', label: 'Plano', align: 'right' },
      { key: 'mat', label: 'Bahan', align: 'right' },
      { key: 'plate', label: 'Plate', align: 'right' },
      { key: 'bop', label: 'BOP/BTKL', align: 'right' },
      { key: 'fin', label: 'Finishing', align: 'right' },
      { key: 'sub', label: 'Subtotal', align: 'right' },
    ],
    rows: (e.components ?? []).map((c) => ({
      seq: c.seq,
      type: c.comp_type,
      name: c.comp_name,
      plano: c.plano_sheets ? String(c.plano_sheets) : '-',
      mat: formatCurrency(c.material_cost),
      plate: `${c.plate_qty} (${formatCurrency(c.plate_cost)})`,
      bop: formatCurrency(c.machine_bop_btkl),
      fin: formatCurrency(c.finishing_cost),
      sub: formatCurrency(c.subtotal_cost),
    })),
    totals: [
      { label: 'Total HPP Produksi', value: formatCurrency(e.total_hpp), bold: true },
      { label: 'HPP per Eksemplar', value: formatCurrency(e.hpp_per_copy), bold: true },
      { label: 'Rekomendasi Harga Jual / Eksemplar', value: formatCurrency(e.suggested_price_per_copy), bold: true },
    ],
    signatures: [
      { role: 'Estimator / PPIC', name: e.created_by || '-' },
      { role: 'Manajer Produksi', name: '-' },
    ],
    footerNote: e.converted_sq_no ? `Telah dikonversi ke Sales Quotation: ${e.converted_sq_no}` : e.notes,
  };
}

export function buildPBPrintDoc(pb: InternalRequestPB): PrintableDocument {
  return {
    id: `pb-${pb.pb_no}`,
    title: 'SLIP PERMINTAAN BARANG INTERNAL (PB) & PACKING LIST',
    docNumber: pb.pb_no,
    docDate: pb.pb_date,
    statusBadge: pb.status,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `${pb.pb_no}.pdf`,
    meta: [
      { label: 'Gudang Asal → Tujuan', value: `${pb.from_warehouse_name || pb.from_warehouse_id} → ${pb.to_warehouse_name || 'Pemakaian Internal'}` },
      { label: 'Departemen / Peminta', value: `${pb.department || '-'} / ${pb.requester_name || '-'}` },
      { label: 'Keperluan', value: pb.purpose_type },
      { label: 'Jumlah Koli Packing', value: pb.packed_colli ? `${pb.packed_colli} koli` : '-' },
    ],
    columns: [
      { key: 'seq', label: '#', align: 'center', width: '36px' },
      { key: 'sku', label: 'SKU' },
      { key: 'name', label: 'Nama Barang' },
      { key: 'batch', label: 'Batch' },
      { key: 'req', label: 'Qty Minta', align: 'right' },
      { key: 'iss', label: 'Qty Keluar', align: 'right' },
    ],
    rows: (pb.items ?? []).map((it) => ({
      seq: it.seq,
      sku: it.kode_produk,
      name: it.nama_produk,
      batch: it.batch_no || '-',
      req: String(it.qty_requested),
      iss: String(it.qty_issued),
    })),
    signatures: [
      { role: 'Peminta', name: pb.requester_name || pb.created_by || '-' },
      { role: 'Disetujui', name: pb.approved_by || '-' },
      { role: 'Petugas Gudang', name: pb.issued_by || '-' },
    ],
    footerNote: pb.packing_note || pb.notes,
  };
}

export function buildRIUPrintDoc(r: UnplannedRIU): PrintableDocument {
  return {
    id: `riu-${r.riu_no}`,
    title: `BUKTI ${r.tx_direction === 'RECEIPT' ? 'PENERIMAAN' : 'PENGELUARAN'} UNPLANNED (${r.reason_code})`,
    docNumber: r.riu_no,
    docDate: r.tx_date,
    statusBadge: r.status,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `${r.riu_no}.pdf`,
    meta: [
      { label: 'Gudang', value: r.warehouse_name || `#${r.warehouse_id}` },
      { label: 'Arah / Alasan', value: `${r.tx_direction} — ${r.reason_code}` },
      { label: 'Penerima / Cost Center', value: `${r.recipient_name || '-'} (${r.cost_center || '-'})` },
      { label: 'Jurnal GL', value: r.journal_id ? `#${r.journal_id}` : '-' },
    ],
    columns: [
      { key: 'seq', label: '#', align: 'center', width: '36px' },
      { key: 'sku', label: 'SKU' },
      { key: 'name', label: 'Nama Barang' },
      { key: 'qty', label: 'Qty', align: 'right' },
      { key: 'cost', label: 'HPP/Unit', align: 'right' },
      { key: 'val', label: 'Total Nilai', align: 'right' },
    ],
    rows: (r.items ?? []).map((it) => ({
      seq: it.seq,
      sku: it.kode_produk,
      name: it.nama_produk,
      qty: String(it.qty),
      cost: formatCurrency(it.unit_cost),
      val: formatCurrency(it.line_value),
    })),
    totals: [
      { label: 'Total Nilai Transaksi', value: formatCurrency(r.total_value), bold: true },
    ],
    signatures: [
      { role: 'Dibuat Oleh', name: r.created_by || '-' },
      { role: 'Diposting Oleh', name: r.posted_by || '-' },
    ],
    footerNote: r.notes,
  };
}
