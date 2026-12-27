import type {
  FADepreciationRun,
  FinCashAdvance,
  FinCashFlowReport,
  FinRosettaReport,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { PrintableDocument } from '../../../lib/documentPrintStandard';

export function buildFADeprRunPrintDoc(run: FADepreciationRun): PrintableDocument {
  const lines = run.lines ?? [];
  return {
    id: `dep-${run.run_no}`,
    title: 'LAPORAN PENYUSUTAN ASET TETAP BULANAN',
    docNumber: run.run_no,
    docDate: run.period_ym,
    statusBadge: run.status,
    preferredPaper: 'A4_LANDSCAPE',
    pdfFileName: `${run.run_no}.pdf`,
    meta: [
      { label: 'Periode Penyusutan', value: run.period_ym },
      { label: 'Jumlah Aset Disusutkan', value: `${run.asset_count} aset` },
      { label: 'Total Beban Penyusutan', value: formatCurrency(run.total_depr_amount) },
      { label: 'Diposting Oleh', value: run.created_by || '-' },
    ],
    columns: [
      { key: 'no', label: 'No. Aset' },
      { key: 'name', label: 'Nama Aset' },
      { key: 'method', label: 'Metode', align: 'center' },
      { key: 'before', label: 'Akum. Awal', align: 'right' },
      { key: 'depr', label: 'Penyusutan', align: 'right' },
      { key: 'after', label: 'Akum. Akhir', align: 'right' },
      { key: 'nbv', label: 'Nilai Buku (NBV)', align: 'right' },
    ],
    rows: lines.map((l) => ({
      no: l.asset_no,
      name: l.asset_name,
      method: l.depr_method,
      before: formatCurrency(l.accum_before),
      depr: formatCurrency(l.depr_amount),
      after: formatCurrency(l.accum_after),
      nbv: formatCurrency(l.nbv_after),
    })),
    totals: [
      { label: 'Total Penyusutan Periode Ini', value: formatCurrency(run.total_depr_amount), bold: true },
    ],
    signatures: [
      { role: 'Akuntan', name: run.created_by || '-' },
      { role: 'Manajer Keuangan', name: '-' },
    ],
  };
}

export function buildCashAdvancePrintDoc(adv: FinCashAdvance): PrintableDocument {
  return {
    id: `adv-${adv.adv_no}`,
    title: `VOUCHER ${adv.adv_type.replace('_', ' ')}`,
    docNumber: adv.adv_no,
    docDate: adv.request_date,
    statusBadge: adv.status,
    preferredPaper: 'A5_LANDSCAPE',
    pdfFileName: `${adv.adv_no}.pdf`,
    meta: [
      { label: 'Pemegang / PIC', value: adv.holder_name },
      { label: 'Departemen', value: adv.department || '-' },
      { label: 'Jenis', value: adv.adv_type },
      { label: 'Disetujui Oleh', value: adv.approved_by || '-' },
    ],
    columns: [
      { key: 'desc', label: 'Keterangan' },
      { key: 'amount', label: 'Nominal', align: 'right' },
    ],
    rows: [
      { desc: `Keperluan: ${adv.purpose}`, amount: formatCurrency(adv.amount_requested) },
      { desc: 'Jumlah Dicairkan', amount: formatCurrency(adv.amount_disbursed) },
      { desc: 'Jumlah Realisasi', amount: formatCurrency(adv.amount_realized) },
      { desc: 'Pengembalian (Refund)', amount: formatCurrency(adv.amount_refunded) },
    ],
    totals: [{ label: 'Total Pengajuan', value: formatCurrency(adv.amount_requested), bold: true }],
    signatures: [
      { role: 'Pemegang', name: adv.holder_name || '-' },
      { role: 'Finance / Kasir', name: adv.approved_by || '-' },
    ],
    footerNote: adv.notes || undefined,
  };
}

export function buildCashFlowReportPrintDoc(rep: FinCashFlowReport): PrintableDocument {
  const period = rep.month > 0 ? `${rep.year}-${String(rep.month).padStart(2, '0')}` : `FY ${rep.year}`;
  return {
    id: `cf-${rep.method}-${period}`,
    title: `LAPORAN ARUS KAS (${rep.method})`,
    docNumber: `CF-${rep.method}-${period}`,
    docDate: period,
    statusBadge: 'REPORT',
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `CashFlow-${rep.method}-${period}.pdf`,
    meta: [
      { label: 'Periode', value: period },
      { label: 'Metode', value: rep.method },
    ],
    columns: [
      { key: 'section', label: 'Aktivitas' },
      { key: 'label', label: 'Uraian Pos' },
      { key: 'prefix', label: 'Prefix Akun', align: 'center' },
      { key: 'amount', label: 'Nominal', align: 'right' },
    ],
    rows: rep.lines.map((l) => ({
      section: l.section,
      label: l.line_label,
      prefix: `${l.account_prefix}*`,
      amount: formatCurrency(l.amount),
    })),
    totals: [
      { label: 'Arus Kas Operasi', value: formatCurrency(rep.operating_total) },
      { label: 'Arus Kas Investasi', value: formatCurrency(rep.investing_total) },
      { label: 'Arus Kas Pendanaan', value: formatCurrency(rep.financing_total) },
      { label: 'Kenaikan (Penurunan) Kas Bersih', value: formatCurrency(rep.net_cash_change), bold: true },
    ],
    signatures: [
      { role: 'Disusun Oleh', name: '-' },
      { role: 'Direktur Keuangan', name: '-' },
    ],
  };
}

export function buildRosettaReportPrintDoc(rep: FinRosettaReport): PrintableDocument {
  const period = rep.month > 0 ? `${rep.year}-${String(rep.month).padStart(2, '0')}` : `FY ${rep.year}`;
  return {
    id: `ros-${period}`,
    title: 'LAPORAN KEUANGAN ROSETTA (CUSTOM MAPPER)',
    docNumber: `ROS-${period}`,
    docDate: period,
    statusBadge: 'REPORT',
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `Rosetta-${period}.pdf`,
    meta: [{ label: 'Periode', value: period }],
    columns: [
      { key: 'code', label: 'Kode Grup' },
      { key: 'name', label: 'Nama Pos Laporan' },
      { key: 'type', label: 'Jenis', align: 'center' },
      { key: 'amount', label: 'Nilai', align: 'right' },
    ],
    rows: rep.rows.map((r) => ({
      code: r.group_code,
      name: r.group_name,
      type: r.statement_type,
      amount: formatCurrency(r.amount),
    })),
    totals: [{ label: 'Total Bersih Rosetta', value: formatCurrency(rep.grand_total), bold: true }],
    signatures: [
      { role: 'Akuntan', name: '-' },
      { role: 'Direksi', name: '-' },
    ],
  };
}
