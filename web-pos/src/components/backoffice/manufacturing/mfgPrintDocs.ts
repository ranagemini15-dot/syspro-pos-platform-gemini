import type { CMMSMaintWO, MfgWorkOrder } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { PrintableDocument } from '../../../lib/documentPrintStandard';

export function buildWOPrintDoc(wo: MfgWorkOrder): PrintableDocument {
  return {
    id: `wo-${wo.wo_no}`,
    title: 'SURAT PERINTAH KERJA PRODUKSI (WORK ORDER)',
    docNumber: wo.wo_no,
    docDate: wo.start_date,
    statusBadge: wo.status,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `${wo.wo_no}.pdf`,
    meta: [
      { label: 'Produk Jadi', value: `${wo.kode_produk} — ${wo.nama_produk}` },
      { label: 'Gudang Produksi', value: wo.warehouse_name || `#${wo.warehouse_id}` },
      { label: 'Target / Selesai / Reject', value: `${wo.qty_planned} / ${wo.qty_completed} / ${wo.qty_scrapped}` },
      { label: 'Jadwal', value: `${wo.start_date} s/d ${wo.due_date}` },
    ],
    columns: [
      { key: 'seq', label: '#', align: 'center', width: '36px' },
      { key: 'sku', label: 'SKU Bahan' },
      { key: 'name', label: 'Nama Bahan' },
      { key: 'req', label: 'Qty Wajib', align: 'right' },
      { key: 'iss', label: 'Qty Keluar', align: 'right' },
      { key: 'cost', label: 'Nilai Std', align: 'right' },
    ],
    rows: (wo.materials ?? []).map((m) => ({
      seq: m.seq,
      sku: m.component_kode_produk,
      name: m.component_nama_produk,
      req: String(m.qty_required),
      iss: String(m.qty_issued),
      cost: formatCurrency(m.total_cost),
    })),
    totals: [
      { label: 'Biaya Bahan Aktual', value: formatCurrency(wo.actual_material_cost) },
      { label: 'Biaya BTKL & BOP Aktual', value: formatCurrency(wo.actual_labor_bop_cost) },
      { label: 'WIP Variance (Bahan)', value: formatCurrency(wo.wip_variance_cost), bold: true },
    ],
    signatures: [
      { role: 'PPIC', name: wo.created_by || '-' },
      { role: 'Kepala Produksi', name: '-' },
      { role: 'Gudang Bahan', name: '-' },
    ],
  };
}

export function buildMWOPrintDoc(m: CMMSMaintWO): PrintableDocument {
  return {
    id: `mwo-${m.mwo_no}`,
    title: `WORK ORDER MAINTENANCE MESIN (${m.maint_type})`,
    docNumber: m.mwo_no,
    docDate: m.reported_date,
    statusBadge: m.status,
    preferredPaper: 'A5_LANDSCAPE',
    pdfFileName: `${m.mwo_no}.pdf`,
    meta: [
      { label: 'Mesin', value: `${m.machine_code || ''} — ${m.machine_name || ''}` },
      { label: 'Prioritas', value: m.priority },
      { label: 'Teknisi', value: m.technician_name || '-' },
      { label: 'Downtime', value: `${m.downtime_hours} jam` },
    ],
    columns: [
      { key: 'desc', label: 'Keterangan' },
      { key: 'val', label: 'Nilai', align: 'right' },
    ],
    rows: [
      { desc: `Keluhan: ${m.issue_summary}`, val: '-' },
      { desc: 'Biaya Suku Cadang (Sparepart)', val: formatCurrency(m.parts_cost) },
      { desc: 'Biaya Tenaga Kerja Teknisi', val: formatCurrency(m.labor_cost) },
    ],
    totals: [{ label: 'Total Biaya Maintenance', value: formatCurrency(m.parts_cost + m.labor_cost), bold: true }],
    signatures: [
      { role: 'Pelapor', name: m.created_by || '-' },
      { role: 'Teknisi', name: m.technician_name || '-' },
    ],
    footerNote: m.resolution_note,
  };
}
