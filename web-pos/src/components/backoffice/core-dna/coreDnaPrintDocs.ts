import type { FinStdCostRun, WMSAssembly } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { PrintableDocument } from '../../../lib/documentPrintStandard';

export function buildAssemblyPrintDoc(asm: WMSAssembly): PrintableDocument {
  const isDis = asm.assembly_type === 'DISASSEMBLY';
  return {
    id: `asm-${asm.assembly_no}`,
    title: isDis ? 'BUKTI PEMBONGKARAN / DISASSEMBLY GUDANG' : 'BUKTI ASSEMBLY / KITTING GUDANG',
    docNumber: asm.assembly_no,
    docDate: asm.assembly_date || asm.created_at?.slice(0, 10) || '',
    statusBadge: asm.status,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `${asm.assembly_no}.pdf`,
    meta: [
      { label: 'Gudang', value: asm.warehouse_name || `#${asm.warehouse_id}` },
      { label: 'Tipe Proses', value: asm.assembly_type },
      { label: 'Produk Induk / Paket', value: `${asm.parent_kode_produk} — ${asm.parent_nama_produk}` },
      { label: 'Qty Hasil', value: `${asm.qty_parent} unit (${formatCurrency(asm.unit_cost)}/unit)` },
    ],
    columns: [
      { key: 'seq', label: '#', align: 'center', width: '36px' },
      { key: 'kode', label: 'SKU Komponen' },
      { key: 'nama', label: 'Nama Komponen' },
      { key: 'perParent', label: 'Qty/Set', align: 'right' },
      { key: 'scrap', label: 'Scrap %', align: 'right' },
      { key: 'totalQty', label: 'Total Qty', align: 'right' },
      { key: 'unitCost', label: 'HPP/Unit', align: 'right' },
      { key: 'totalCost', label: 'Subtotal', align: 'right' },
    ],
    rows: (asm.items ?? []).map((it) => ({
      seq: it.seq,
      kode: it.component_kode_produk,
      nama: it.component_nama_produk,
      perParent: String(it.qty_per_parent),
      scrap: `${it.scrap_pct}%`,
      totalQty: String(it.total_qty),
      unitCost: formatCurrency(it.unit_cost),
      totalCost: formatCurrency(it.total_cost),
    })),
    totals: [
      { label: 'Total Nilai Komponen / HPP Assembly', value: formatCurrency(asm.total_cost), bold: true },
    ],
    signatures: [
      { role: 'Operator Gudang', name: asm.created_by || '-' },
      { role: 'Supervisor / Checker', name: asm.posted_by || '-' },
    ],
    footerNote: asm.notes,
  };
}

export function buildStdCostRunPrintDoc(run: FinStdCostRun): PrintableDocument {
  return {
    id: `sct-${run.run_no}`,
    title: 'LAPORAN STANDARD COST REVIEW & REVALUASI HPP',
    docNumber: run.run_no,
    docDate: run.created_at?.slice(0, 10) || '',
    statusBadge: run.status,
    preferredPaper: 'A4_LANDSCAPE',
    pdfFileName: `${run.run_no}.pdf`,
    meta: [
      { label: 'Nama Review', value: run.run_name },
      { label: 'Lookback Histori', value: `${run.lookback_days} hari` },
      { label: 'Ambang Deviasi', value: `${run.deviation_threshold_pct}%` },
      { label: 'Total Item / High Var', value: `${run.total_items} item (${run.high_variance_items} deviasi tinggi)` },
    ],
    columns: [
      { key: 'kode', label: 'SKU' },
      { key: 'nama', label: 'Nama Produk' },
      { key: 'qty', label: 'Stok OH', align: 'right' },
      { key: 'cur', label: 'HPP Lama', align: 'right' },
      { key: 'calc', label: 'HPP Hitung', align: 'right' },
      { key: 'dev', label: 'Deviasi %', align: 'right' },
      { key: 'flag', label: 'Flag', align: 'center' },
      { key: 'decision', label: 'Keputusan', align: 'center' },
      { key: 'final', label: 'HPP Final', align: 'right' },
      { key: 'impact', label: 'Dampak Reval', align: 'right' },
    ],
    rows: (run.items ?? []).map((it) => ({
      kode: it.kode_produk,
      nama: it.nama_produk,
      qty: String(it.qty_on_hand),
      cur: formatCurrency(it.current_cost),
      calc: formatCurrency(it.calc_cost),
      dev: `${it.deviation_pct.toFixed(1)}%`,
      flag: it.variance_flag,
      decision: it.decision,
      final: formatCurrency(it.final_cost),
      impact: formatCurrency(it.reval_impact),
    })),
    totals: [
      { label: 'Total Dampak Revaluasi Persediaan', value: formatCurrency(run.total_reval_impact), bold: true },
    ],
    signatures: [
      { role: 'Disiapkan (Costing/Accounting)', name: run.created_by || '-' },
      { role: 'Disetujui (Finance Manager)', name: run.posted_by || '-' },
    ],
    footerNote: run.notes || (run.journal_id ? `Jurnal GL terposting: #${run.journal_id}` : undefined),
  };
}
