import type {
  WMSBinMove,
  WMSPickWave,
  WMSPutawayTask,
  WMSReplenishmentSuggestion,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { PrintableDocument } from '../../../lib/documentPrintStandard';

export function buildPickWavePrintDoc(wave: WMSPickWave): PrintableDocument {
  return {
    id: `wave-${wave.wave_no}`,
    title: `DAFTAR PENGAMBILAN BARANG (PICK LIST — ${wave.strategy})`,
    docNumber: wave.wave_no,
    docDate: wave.created_at?.slice(0, 10) || '',
    statusBadge: wave.status,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `PICK-${wave.wave_no}.pdf`,
    meta: [
      { label: 'Gudang', value: wave.warehouse_name || `#${wave.warehouse_id}` },
      { label: 'Strategi Alokasi', value: wave.strategy },
      { label: 'Ref. Dokumen', value: [wave.source_doc_type, wave.source_doc_no].filter(Boolean).join(' ') || '-' },
      { label: 'Jumlah Koli', value: wave.packed_packages ? `${wave.packed_packages} koli` : '-' },
    ],
    columns: [
      { key: 'seq', label: '#', align: 'center', width: '36px' },
      { key: 'bin', label: 'Rak/Bin' },
      { key: 'kode', label: 'SKU' },
      { key: 'nama', label: 'Nama Barang' },
      { key: 'batch', label: 'Batch / Exp' },
      { key: 'qty', label: 'Qty Ambil', align: 'right' },
      { key: 'status', label: 'Status', align: 'center' },
    ],
    rows: (wave.items ?? []).map((it) => ({
      seq: it.seq,
      bin: it.location_code || '-',
      kode: it.kode_produk,
      nama: it.nama_produk,
      batch: [it.batch_no || '-', it.expiry_date || ''].filter(Boolean).join(' / '),
      qty: String(it.qty_requested),
      status: it.pick_status,
    })),
    signatures: [
      { role: 'Picker', name: wave.picker_name || '-' },
      { role: 'Packer', name: wave.packer_name || '-' },
      { role: 'Supervisor Gudang', name: '-' },
    ],
    footerNote: wave.notes,
  };
}

export function buildPutawayPrintDoc(t: WMSPutawayTask): PrintableDocument {
  return {
    id: `put-${t.putaway_no}`,
    title: 'SLIP PUTAWAY & PEMERIKSAAN QC GUDANG',
    docNumber: t.putaway_no,
    docDate: t.created_at?.slice(0, 10) || '',
    statusBadge: `${t.status} / ${t.qc_status}`,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `PUT-${t.putaway_no}.pdf`,
    meta: [
      { label: 'Gudang', value: t.warehouse_name || `#${t.warehouse_id}` },
      { label: 'Ref. GRN', value: t.grn_no || '-' },
      { label: 'Bin Tujuan', value: t.to_location_code || '-' },
      { label: 'Petugas', value: t.assigned_to || '-' },
    ],
    columns: [
      { key: 'kode', label: 'SKU' },
      { key: 'nama', label: 'Nama Barang' },
      { key: 'batch', label: 'Batch / Exp' },
      { key: 'exp', label: 'Qty Rencana', align: 'right' },
      { key: 'act', label: 'Qty Putaway', align: 'right' },
      { key: 'qc', label: 'Hasil QC', align: 'center' },
    ],
    rows: [
      {
        kode: t.kode_produk,
        nama: t.nama_produk,
        batch: [t.batch_no || '-', t.expiry_date || ''].filter(Boolean).join(' / '),
        exp: String(t.qty_expected),
        act: String(t.qty_putaway),
        qc: t.qc_status,
      },
    ],
    signatures: [
      { role: 'Petugas Receiving / QC', name: t.created_by || '-' },
      { role: 'Operator Putaway', name: t.completed_by || t.assigned_to || '-' },
    ],
    footerNote: t.qc_notes,
  };
}

export function buildBinMovePrintDoc(m: WMSBinMove): PrintableDocument {
  return {
    id: `mov-${m.move_no}`,
    title: 'TIKET PINDAH RAK / BIN-TO-BIN MOVE',
    docNumber: m.move_no,
    docDate: m.moved_at?.slice(0, 10) || '',
    statusBadge: m.status,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `MOV-${m.move_no}.pdf`,
    meta: [
      { label: 'Gudang', value: m.warehouse_name || `#${m.warehouse_id}` },
      { label: 'Alasan', value: m.reason },
      { label: 'Bin Asal', value: m.from_location_code || `#${m.from_location_id}` },
      { label: 'Bin Tujuan', value: m.to_location_code || `#${m.to_location_id}` },
    ],
    columns: [
      { key: 'kode', label: 'SKU' },
      { key: 'nama', label: 'Nama Barang' },
      { key: 'batch', label: 'Batch' },
      { key: 'qty', label: 'Qty Dipindah', align: 'right' },
    ],
    rows: [{ kode: m.kode_produk, nama: m.nama_produk, batch: m.batch_no || '-', qty: String(m.qty) }],
    signatures: [
      { role: 'Operator Gudang', name: m.moved_by || '-' },
      { role: 'Verifikator', name: '-' },
    ],
  };
}

export function buildReplenishmentPrintDoc(rows: WMSReplenishmentSuggestion[], warehouseLabel: string): PrintableDocument {
  const needed = rows.filter((r) => r.needs_reorder);
  const grandTotal = needed.reduce((acc, r) => acc + r.est_line_total, 0);
  return {
    id: `replenish-${Date.now()}`,
    title: 'LAPORAN SARAN PENGISIAN ULANG (MIN/MAX REPLENISHMENT)',
    docNumber: `RPL-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`,
    docDate: new Date().toISOString().slice(0, 10),
    statusBadge: `${needed.length} SKU PERLU ORDER`,
    preferredPaper: 'A4_LANDSCAPE',
    pdfFileName: `REPLENISHMENT-${new Date().toISOString().slice(0, 10)}.pdf`,
    meta: [{ label: 'Gudang', value: warehouseLabel }],
    columns: [
      { key: 'kode', label: 'SKU' },
      { key: 'nama', label: 'Nama Barang' },
      { key: 'atp', label: 'Stok ATP', align: 'right' },
      { key: 'min', label: 'Min', align: 'right' },
      { key: 'max', label: 'Max', align: 'right' },
      { key: 'sugg', label: 'Saran Order', align: 'right' },
      { key: 'est', label: 'Est. Nilai', align: 'right' },
    ],
    rows: needed.map((r) => ({
      kode: r.kode_produk,
      nama: r.nama_produk,
      atp: String(r.qty_atp),
      min: String(r.min_qty),
      max: String(r.max_qty),
      sugg: String(r.suggested_order_qty),
      est: formatCurrency(r.est_line_total),
    })),
    totals: [{ label: 'Total Estimasi Pengadaan', value: formatCurrency(grandTotal), bold: true }],
    signatures: [
      { role: 'PPIC / Staf Gudang', name: '-' },
      { role: 'Purchasing', name: '-' },
    ],
  };
}
