import type { PrjBOQ, SlsRoyaltyRun, WMSQRLabel } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { PrintableDocument } from '../../../lib/documentPrintStandard';

export function buildBOQPrintDoc(boq: PrjBOQ): PrintableDocument {
  return {
    id: `boq-${boq.boq_no}`,
    title: 'BILL OF QUANTITY PROYEK (BOQ)',
    docNumber: boq.boq_no,
    docDate: boq.boq_date,
    statusBadge: boq.status,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `${boq.boq_no}.pdf`,
    meta: [
      { label: 'No. Proyek', value: boq.project_no || `#${boq.project_id}` },
      { label: 'PR Terkait', value: boq.generated_pr_no || '-' },
      { label: 'Disetujui Oleh', value: boq.approved_by || '-' },
    ],
    columns: [
      { key: 'seq', label: '#', align: 'center', width: '36px' },
      { key: 'sku', label: 'SKU' },
      { key: 'desc', label: 'Uraian Item' },
      { key: 'qty', label: 'Qty', align: 'right' },
      { key: 'cost', label: 'Harga Est.', align: 'right' },
      { key: 'tot', label: 'Total Est.', align: 'right' },
    ],
    rows: (boq.items ?? []).map((it, i) => ({
      seq: String(it.seq ?? i + 1),
      sku: it.kode_produk,
      desc: it.item_desc,
      qty: `${it.qty_plan} ${it.uom}`,
      cost: formatCurrency(it.est_unit_cost),
      tot: formatCurrency(it.est_line_total ?? it.qty_plan * it.est_unit_cost),
    })),
    totals: [{ label: 'Total Estimasi BOQ', value: formatCurrency(boq.total_est_cost), bold: true }],
    signatures: [
      { role: 'Project Manager', name: '-' },
      { role: 'Procurement / Purchasing', name: '-' },
    ],
  };
}

export function buildRoyaltyRunPrintDoc(run: SlsRoyaltyRun): PrintableDocument {
  return {
    id: `ryl-${run.run_no}`,
    title: 'LAPORAN & SLIP PERHITUNGAN ROYALTI PENULIS',
    docNumber: run.run_no,
    docDate: run.period_ym,
    statusBadge: run.status,
    preferredPaper: 'A4_LANDSCAPE',
    pdfFileName: `${run.run_no}.pdf`,
    meta: [
      { label: 'Periode', value: run.period_ym },
      { label: 'Total Basis Penjualan', value: formatCurrency(run.total_sales_basis) },
      { label: 'Disetujui Oleh', value: run.approved_by || '-' },
    ],
    columns: [
      { key: 'author', label: 'Penulis / Mitra' },
      { key: 'sku', label: 'SKU' },
      { key: 'qty', label: 'Qty', align: 'right' },
      { key: 'sales', label: 'Penjualan', align: 'right' },
      { key: 'basis', label: 'Basis / Tarif', align: 'center' },
      { key: 'royalty', label: 'Royalti', align: 'right' },
    ],
    rows: (run.lines ?? []).map((l) => ({
      author: l.author_name,
      sku: l.kode_produk,
      qty: String(l.qty_sold),
      sales: formatCurrency(l.sales_amount),
      basis: l.calc_basis === 'FIXED_PER_UNIT' ? `${formatCurrency(l.rate_value)}/ex` : `${l.rate_value}%`,
      royalty: formatCurrency(l.royalty_amount),
    })),
    totals: [{ label: 'Total Royalti Terhitung', value: formatCurrency(run.total_royalty), bold: true }],
    signatures: [
      { role: 'Finance / Royalti', name: '-' },
      { role: 'Direktur', name: '-' },
    ],
  };
}

export function buildQRLabelSheetPrintDoc(labels: WMSQRLabel[]): PrintableDocument {
  return {
    id: `qr-sheet-${Date.now()}`,
    title: 'LEMBAR BATCH QR LABEL SMART LOGISTICS',
    docNumber: `QRL-${new Date().toISOString().slice(0, 10)}`,
    docDate: new Date().toISOString().slice(0, 10),
    statusBadge: 'READY',
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: 'QR-Labels-Batch.pdf',
    meta: [{ label: 'Jumlah Label', value: `${labels.length} label` }],
    columns: [
      { key: 'qr', label: 'Kode QR' },
      { key: 'type', label: 'Jenis', align: 'center' },
      { key: 'ref', label: 'Referensi' },
      { key: 'title', label: 'Label' },
      { key: 'cnt', label: 'Cetak ke-', align: 'center' },
    ],
    rows: labels.map((l) => ({
      qr: l.qr_code,
      type: l.label_type,
      ref: l.ref_code,
      title: l.label_title,
      cnt: String(l.print_count + 1),
    })),
    totals: [{ label: 'Total Label QR', value: `${labels.length} pcs`, bold: true }],
    signatures: [{ role: 'Gudang / Smart Logistics', name: '-' }],
  };
}
