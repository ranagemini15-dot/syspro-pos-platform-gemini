import type {
  ConsolidationReport,
  FinBudgetVarianceReport,
  TaxCenterSummary,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { PrintableDocument } from '../../../lib/documentPrintStandard';

export function buildBudgetVariancePrintDoc(rep: FinBudgetVarianceReport): PrintableDocument {
  return {
    id: `bud-var-${rep.budget_no}`,
    title: 'LAPORAN REALISASI ANGGARAN & VARIANCE',
    subtitle: rep.budget_name,
    docNumber: rep.budget_no,
    docDate: new Date().toISOString().slice(0, 10),
    statusBadge: `TAHUN ${rep.fiscal_year}`,
    preferredPaper: 'A4_LANDSCAPE',
    pdfFileName: `BUD-VARIANCE-${rep.budget_no}.pdf`,
    meta: [{ label: 'Entitas (PT)', value: rep.entity_name || `#${rep.entity_id}` }],
    columns: [
      { key: 'code', label: 'Kode Akun' },
      { key: 'name', label: 'Nama Akun' },
      { key: 'budget', label: 'Anggaran', align: 'right' },
      { key: 'actual', label: 'Realisasi GL', align: 'right' },
      { key: 'variance', label: 'Sisa / Selisih', align: 'right' },
      { key: 'pct', label: 'Utilisasi %', align: 'right' },
    ],
    rows: rep.rows.map((r) => ({
      code: r.account_code,
      name: r.account_name,
      budget: formatCurrency(r.budget_total),
      actual: formatCurrency(r.actual_total),
      variance: formatCurrency(r.variance),
      pct: `${r.util_pct.toFixed(1)}%${r.over_budget ? ' (OVER)' : ''}`,
    })),
    totals: [
      { label: 'Total Anggaran', value: formatCurrency(rep.total_budget) },
      { label: 'Total Realisasi', value: formatCurrency(rep.total_actual) },
      { label: 'TOTAL SISA / VARIANCE', value: formatCurrency(rep.total_variance), bold: true },
    ],
    signatures: [
      { role: 'Finance Controller', name: '-' },
      { role: 'Direktur Keuangan', name: '-' },
    ],
  };
}

export function buildConsolidationPrintDoc(rep: ConsolidationReport): PrintableDocument {
  return {
    id: `consol-${rep.fiscal_year}-${rep.period_month}`,
    title: 'LAPORAN KONSOLIDASI HOLDING & ELIMINASI INTER-COMPANY',
    docNumber: `CONSOL-${rep.fiscal_year}${rep.period_month ? `-${String(rep.period_month).padStart(2, '0')}` : ''}`,
    docDate: new Date().toISOString().slice(0, 10),
    statusBadge: rep.period_month ? `YTD BLN ${rep.period_month}/${rep.fiscal_year}` : `FY ${rep.fiscal_year}`,
    preferredPaper: 'A4_LANDSCAPE',
    pdfFileName: `CONSOLIDATION-${rep.fiscal_year}.pdf`,
    columns: [
      { key: 'entity', label: 'Entitas (PT)' },
      { key: 'rev', label: 'Pendapatan', align: 'right' },
      { key: 'cogs', label: 'HPP', align: 'right' },
      { key: 'exp', label: 'Beban', align: 'right' },
      { key: 'np', label: 'Laba Bersih', align: 'right' },
      { key: 'asset', label: 'Aset', align: 'right' },
      { key: 'liab', label: 'Liabilitas', align: 'right' },
      { key: 'eq', label: 'Ekuitas', align: 'right' },
    ],
    rows: [
      ...rep.entities.map((e) => ({
        entity: e.entity_name,
        rev: formatCurrency(e.revenue),
        cogs: formatCurrency(e.cogs),
        exp: formatCurrency(e.expense),
        np: formatCurrency(e.net_profit),
        asset: formatCurrency(e.assets),
        liab: formatCurrency(e.liabilities),
        eq: formatCurrency(e.equity),
      })),
      {
        entity: 'Eliminasi Inter-Company',
        rev: `-${formatCurrency(rep.ic_revenue_elimination)}`,
        cogs: `-${formatCurrency(rep.ic_revenue_elimination)}`,
        exp: formatCurrency(0),
        np: formatCurrency(0),
        asset: `-${formatCurrency(rep.ic_open_elimination)}`,
        liab: `-${formatCurrency(rep.ic_open_elimination)}`,
        eq: formatCurrency(0),
      },
    ],
    totals: [
      { label: 'Net Revenue Holding', value: formatCurrency(rep.net_revenue) },
      { label: 'Net Profit Holding', value: formatCurrency(rep.net_profit), bold: true },
      { label: 'Net Assets Holding', value: formatCurrency(rep.net_assets) },
    ],
    signatures: [
      { role: 'Group Controller', name: '-' },
      { role: 'Direktur Utama Holding', name: '-' },
    ],
  };
}

export function buildTaxCenterPrintDoc(rep: TaxCenterSummary): PrintableDocument {
  return {
    id: `tax-${rep.year}-${rep.month}`,
    title: 'RINGKASAN TAX CENTER (PPN & PPH)',
    docNumber: `TAX-${rep.year}${rep.month ? `-${String(rep.month).padStart(2, '0')}` : ''}`,
    docDate: new Date().toISOString().slice(0, 10),
    statusBadge: rep.ppn_net_payable >= 0 ? 'PPN KURANG BAYAR' : 'PPN LEBIH BAYAR',
    preferredPaper: 'A4_LANDSCAPE',
    pdfFileName: `TAX-CENTER-${rep.year}-${rep.month}.pdf`,
    meta: [
      { label: 'Periode', value: rep.month ? `${rep.month}/${rep.year}` : `Tahun ${rep.year}` },
      { label: 'Ref. Omzet POS Ritel', value: `${rep.pos_sales_count} trx (${formatCurrency(rep.pos_sales_gross)})` },
    ],
    columns: [
      { key: 'type', label: 'Jenis Pajak' },
      { key: 'doc', label: 'No. Dokumen' },
      { key: 'date', label: 'Tanggal' },
      { key: 'partner', label: 'Lawan Transaksi' },
      { key: 'dpp', label: 'DPP', align: 'right' },
      { key: 'tax', label: 'Nilai Pajak', align: 'right' },
    ],
    rows: rep.lines.map((l) => ({
      type: l.tax_type,
      doc: l.doc_no,
      date: l.doc_date,
      partner: l.partner,
      dpp: formatCurrency(l.dpp_base),
      tax: formatCurrency(l.tax_amount),
    })),
    totals: [
      { label: 'PPN Keluaran', value: formatCurrency(rep.ppn_out_total) },
      { label: 'PPN Masukan', value: formatCurrency(rep.ppn_in_total) },
      { label: 'PPN Netto', value: formatCurrency(rep.ppn_net_payable), bold: true },
      { label: 'Total PPh (21/23/4(2))', value: formatCurrency(rep.total_pph) },
    ],
    signatures: [
      { role: 'Tax Specialist', name: '-' },
      { role: 'Finance Manager', name: '-' },
    ],
  };
}
