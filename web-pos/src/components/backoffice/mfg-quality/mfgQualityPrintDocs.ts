import type { BOMSimulatedPickRow, QMSInspection, QMSNCR } from '../../../lib/backofficeApi';
import type { PrintableDocument } from '../../../lib/documentPrintStandard';

export function buildQMSInspectionPrintDoc(insp: QMSInspection): PrintableDocument {
  return {
    id: `qci-${insp.insp_no}`,
    title: `SERTIFIKAT INSPEKSI KUALITAS (${insp.insp_type})`,
    docNumber: insp.insp_no,
    docDate: insp.inspected_at.slice(0, 10),
    statusBadge: insp.result,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `${insp.insp_no}.pdf`,
    meta: [
      { label: 'Produk', value: `${insp.kode_produk} — ${insp.nama_produk || '-'}` },
      { label: 'Referensi', value: insp.ref_doc_no ? `${insp.ref_doc_type} #${insp.ref_doc_no}` : '-' },
      { label: 'Batch / Sample', value: `${insp.batch_no || '-'} / ${insp.qty_sample} unit` },
      { label: 'Inspector', value: insp.inspector_name || '-' },
    ],
    columns: [
      { key: 'param', label: 'Parameter Uji' },
      { key: 'spec', label: 'Standar / Spec' },
      { key: 'actual', label: 'Hasil Aktual' },
      { key: 'res', label: 'Status', align: 'center' },
    ],
    rows: (insp.items ?? []).map((it) => ({
      param: it.parameter_name,
      spec: it.spec_target,
      actual: it.actual_value,
      res: it.is_pass ? 'PASS' : 'FAIL',
    })),
    totals: [
      { label: 'Qty Lulus / Gagal', value: `${insp.qty_passed} / ${insp.qty_failed}` },
      { label: 'Keputusan Akhir QC', value: insp.result, bold: true },
    ],
    signatures: [
      { role: 'QC Inspector', name: insp.inspector_name || '-' },
      { role: 'QA Manager', name: '-' },
    ],
    footerNote: insp.notes || undefined,
  };
}

export function buildQMSNCRPrintDoc(ncr: QMSNCR): PrintableDocument {
  return {
    id: `ncr-${ncr.ncr_no}`,
    title: 'LAPORAN KETIDAKSESUAIAN & CAPA (NCR)',
    docNumber: ncr.ncr_no,
    docDate: ncr.created_at.slice(0, 10),
    statusBadge: ncr.status,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `${ncr.ncr_no}.pdf`,
    meta: [
      { label: 'SKU Produk', value: ncr.kode_produk || '-' },
      { label: 'Severity / Disposisi', value: `${ncr.severity} / ${ncr.disposition}` },
      { label: 'PIC', value: ncr.pic_name || '-' },
      { label: 'Ditutup Oleh', value: ncr.closed_by || '-' },
    ],
    columns: [
      { key: 'section', label: 'Bagian' },
      { key: 'detail', label: 'Uraian' },
    ],
    rows: [
      { section: 'Deskripsi Masalah', detail: ncr.issue_description },
      { section: 'Akar Masalah (Root Cause)', detail: ncr.root_cause || '-' },
      { section: 'Tindakan Korektif', detail: ncr.corrective_action || '-' },
      { section: 'Tindakan Preventif', detail: ncr.preventive_action || '-' },
    ],
    totals: [{ label: 'Status NCR', value: ncr.status, bold: true }],
    signatures: [
      { role: 'PIC', name: ncr.pic_name || '-' },
      { role: 'QA Manager', name: ncr.closed_by || '-' },
    ],
  };
}

export function buildSimulatedPickListPrintDoc(bomLabel: string, qtyPlan: number, rows: BOMSimulatedPickRow[]): PrintableDocument {
  const shortCount = rows.filter((r) => r.status === 'SHORT').length;
  return {
    id: `sim-pick-${Date.now()}`,
    title: 'SIMULASI PICK LIST BAHAN BAKU (PRE-WO)',
    docNumber: `SIM-${bomLabel}`,
    docDate: new Date().toISOString().slice(0, 10),
    statusBadge: shortCount > 0 ? 'SHORT' : 'OK',
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `SimPick-${bomLabel}.pdf`,
    meta: [
      { label: 'BOM', value: bomLabel },
      { label: 'Target Produksi', value: `${qtyPlan} unit` },
    ],
    columns: [
      { key: 'sku', label: 'SKU Bahan' },
      { key: 'name', label: 'Nama Bahan' },
      { key: 'req', label: 'Butuh', align: 'right' },
      { key: 'oh', label: 'Stok', align: 'right' },
      { key: 'short', label: 'Kurang', align: 'right' },
      { key: 'sub', label: 'Substitusi' },
    ],
    rows: rows.map((r) => ({
      sku: r.component_kode_produk,
      name: r.component_nama_produk,
      req: String(r.qty_required),
      oh: String(r.qty_on_hand),
      short: String(r.qty_short),
      sub: r.substitute_options || '-',
    })),
    totals: [{ label: 'Jumlah Item Kurang (SHORT)', value: `${shortCount} item`, bold: true }],
    signatures: [
      { role: 'PPIC', name: '-' },
      { role: 'Gudang Bahan', name: '-' },
    ],
  };
}
