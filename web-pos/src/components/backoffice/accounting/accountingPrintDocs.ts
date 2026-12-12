import { formatAppDate } from '../../../lib/regional';
import {
  type AccBalanceSheetReport,
  type AccCashFlowRow,
  type AccCOA,
  type AccGeneralLedgerRow,
  type AccOpenItem,
  type AccProfitLossReport,
  type AccTaxSummaryRow,
  type AccTrialBalanceRow,
  type OrgHierarchyResult,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import {
  resolveDocumentLetterhead,
  type DocumentSignatureBlock,
  type PrintableDocument,
} from '../../../lib/documentPrintStandard';

export type AccountingReportTabId = 'tb' | 'gl' | 'pl' | 'bs' | 'cf' | 'tax' | 'aging';

export interface AccountingPrintInput {
  subTab: AccountingReportTabId;
  entityId: number;
  startDate: string;
  endDate: string;
  outletId?: number | null;
  outletLabel?: string;
  eventCode?: string;
  selectedAccount?: AccCOA | null;
  org?: Partial<OrgHierarchyResult> | null;
  tbItems?: AccTrialBalanceRow[];
  glOpening?: number;
  glItems?: AccGeneralLedgerRow[];
  plReport?: AccProfitLossReport | null;
  bsReport?: AccBalanceSheetReport | null;
  cfItems?: AccCashFlowRow[];
  taxItems?: AccTaxSummaryRow[];
  agingItems?: AccOpenItem[];
}

const AUDIT_SIGNATURES: DocumentSignatureBlock[] = [
  { role: 'Disiapkan Oleh', subtitle: 'Staff Akuntansi / Keuangan' },
  { role: 'Diperiksa Oleh', subtitle: 'Finance & Accounting Manager' },
  { role: 'Disetujui Oleh', subtitle: 'Direktur / Pimpinan Entitas' },
];

export function readCashFlowField(row: AccCashFlowRow, keys: string[]): number {
  const rec = row as unknown as Record<string, unknown>;
  for (const k of keys) {
    const v = rec[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return 0;
}

export function readCashFlowStr(row: AccCashFlowRow, keys: string[], fallback = '-'): string {
  const rec = row as unknown as Record<string, unknown>;
  for (const k of keys) {
    const v = rec[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return fallback;
}

export function buildAccountingReportPrintableDoc(input: AccountingPrintInput): PrintableDocument {
  const letterhead = input.org
    ? resolveDocumentLetterhead(input.org, undefined, {
        entityId: input.entityId || undefined,
        outletId: input.outletId ?? undefined,
      })
    : undefined;

  const periodRange = `${input.startDate} s/d ${input.endDate}`;
  const scopeMeta = [
    { label: 'Periode Laporan', value: input.subTab === 'bs' || input.subTab === 'aging' ? `Per Tanggal ${input.endDate}` : periodRange },
    ...(input.outletLabel ? [{ label: 'Filter Outlet', value: input.outletLabel }] : []),
    ...(input.eventCode ? [{ label: 'Filter Event', value: input.eventCode }] : []),
  ];

  if (input.subTab === 'tb') {
    const items = input.tbItems ?? [];
    const totals = items.reduce(
      (a, r) => ({
        pd: a.pd + r.period_debit,
        pc: a.pc + r.period_credit,
        ed: a.ed + r.ending_debit,
        ec: a.ec + r.ending_credit,
      }),
      { pd: 0, pc: 0, ed: 0, ec: 0 },
    );
    return {
      id: `acc-tb-${input.entityId}-${input.endDate}`,
      title: 'NERACA SALDO (TRIAL BALANCE)',
      subtitle: `Periode ${periodRange}`,
      docDate: input.endDate,
      statusBadge: Math.abs(totals.ed - totals.ec) <= 0.05 ? 'BALANCED' : 'UNBALANCED',
      preferredPaper: 'A4_LANDSCAPE',
      pdfFileName: `NeracaSaldo_${input.startDate}_${input.endDate}`,
      letterhead,
      meta: scopeMeta,
      columns: [
        { key: 'code', label: 'Kode Akun', width: '95px' },
        { key: 'name', label: 'Nama Akun' },
        { key: 'opening', label: 'Saldo Awal', align: 'right', width: '115px' },
        { key: 'pd', label: 'Mutasi Debit', align: 'right', width: '115px' },
        { key: 'pc', label: 'Mutasi Kredit', align: 'right', width: '115px' },
        { key: 'ed', label: 'Akhir Debit', align: 'right', width: '115px' },
        { key: 'ec', label: 'Akhir Kredit', align: 'right', width: '115px' },
      ],
      rows: items.map((r) => ({
        code: r.account_code,
        name: r.account_name,
        opening: formatCurrency(r.opening_balance),
        pd: formatCurrency(r.period_debit),
        pc: formatCurrency(r.period_credit),
        ed: formatCurrency(r.ending_debit),
        ec: formatCurrency(r.ending_credit),
      })),
      totals: [
        { label: 'Total Mutasi Debit / Kredit', value: `${formatCurrency(totals.pd)} / ${formatCurrency(totals.pc)}` },
        { label: 'Total Saldo Akhir Debit', value: formatCurrency(totals.ed), bold: true },
        { label: 'Total Saldo Akhir Kredit', value: formatCurrency(totals.ec), bold: true },
      ],
      signatures: AUDIT_SIGNATURES,
      footerNote: 'Dihasilkan dari Buku Besar (General Ledger) SYSPro POS Enterprise.',
    };
  }

  if (input.subTab === 'gl') {
    const items = input.glItems ?? [];
    const accLabel = input.selectedAccount
      ? `${input.selectedAccount.account_code} - ${input.selectedAccount.account_name}`
      : 'Akun Terpilih';
    const sumD = items.reduce((s, r) => s + r.debit, 0);
    const sumC = items.reduce((s, r) => s + r.credit, 0);
    const ending = items.length > 0 ? items[items.length - 1].running_balance : (input.glOpening ?? 0);
    return {
      id: `acc-gl-${input.entityId}-${input.endDate}`,
      title: 'BUKU BESAR DETAIL (GENERAL LEDGER)',
      subtitle: `${accLabel} · Periode ${periodRange}`,
      docDate: input.endDate,
      preferredPaper: 'A4_LANDSCAPE',
      pdfFileName: `BukuBesar_${input.selectedAccount?.account_code ?? 'GL'}_${input.startDate}_${input.endDate}`,
      letterhead,
      meta: [
        ...scopeMeta,
        { label: 'Akun COA', value: accLabel },
        { label: 'Saldo Awal Periode', value: formatCurrency(input.glOpening ?? 0) },
      ],
      columns: [
        { key: 'date', label: 'Tanggal', width: '85px' },
        { key: 'jno', label: 'No. Jurnal', width: '115px' },
        { key: 'doc', label: 'Dok. Asal', width: '110px' },
        { key: 'desc', label: 'Keterangan' },
        { key: 'debit', label: 'Debit', align: 'right', width: '105px' },
        { key: 'credit', label: 'Kredit', align: 'right', width: '105px' },
        { key: 'bal', label: 'Saldo Berjalan', align: 'right', width: '115px' },
      ],
      rows: items.map((r) => ({
        date: formatAppDate(r.journal_date),
        jno: r.journal_no,
        doc: r.source_doc_no || '-',
        desc: r.memo ? `${r.description} (${r.memo})` : r.description,
        debit: r.debit ? formatCurrency(r.debit) : '-',
        credit: r.credit ? formatCurrency(r.credit) : '-',
        bal: formatCurrency(r.running_balance),
      })),
      totals: [
        { label: 'Saldo Awal', value: formatCurrency(input.glOpening ?? 0) },
        { label: 'Total Mutasi Debit / Kredit', value: `${formatCurrency(sumD)} / ${formatCurrency(sumC)}` },
        { label: 'Saldo Akhir Akun', value: formatCurrency(ending), bold: true },
      ],
      signatures: AUDIT_SIGNATURES,
      footerNote: 'Mutasi hanya mencakup jurnal berstatus POSTED & jejak pembalik REVERSED.',
    };
  }

  if (input.subTab === 'pl') {
    const pl = input.plReport;
    const rows: Record<string, string | number>[] = [];
    const pushSection = (section: string, list: Array<{ account_code: string; account_name: string; amount: number }>) => {
      for (const it of list) {
        rows.push({
          group: section,
          code: it.account_code,
          name: it.account_name,
          amount: formatCurrency(it.amount),
        });
      }
    };
    if (pl) {
      pushSection('PENDAPATAN', pl.revenues ?? []);
      pushSection('HPP / COGS', pl.cogs ?? []);
      pushSection('BEBAN OPERASIONAL', pl.expenses ?? []);
      pushSection('PENDAPATAN / BEBAN LAIN', pl.others ?? []);
    }
    return {
      id: `acc-pl-${input.entityId}-${input.endDate}`,
      title: 'LAPORAN LABA RUGI (PROFIT & LOSS)',
      subtitle: `Periode ${periodRange}`,
      docDate: input.endDate,
      preferredPaper: 'A4_PORTRAIT',
      pdfFileName: `LabaRugi_${input.startDate}_${input.endDate}`,
      letterhead,
      meta: scopeMeta,
      columns: [
        { key: 'group', label: 'Kelompok', width: '130px' },
        { key: 'code', label: 'Kode', width: '85px' },
        { key: 'name', label: 'Nama Akun' },
        { key: 'amount', label: 'Nominal', align: 'right', width: '130px' },
      ],
      rows,
      totals: pl
        ? [
            { label: 'Total Pendapatan Usaha', value: formatCurrency(pl.total_revenue) },
            { label: 'Total Beban Pokok Penjualan (HPP)', value: formatCurrency(pl.total_cogs) },
            { label: 'Laba Kotor (Gross Profit)', value: formatCurrency(pl.gross_profit), bold: true },
            { label: 'Total Beban Operasional', value: formatCurrency(pl.total_expense) },
            { label: 'Pendapatan / (Beban) Lain-Lain Bersih', value: formatCurrency(pl.total_other_net) },
            { label: 'LABA / (RUGI) BERSIH PERIODE', value: formatCurrency(pl.net_profit), bold: true },
          ]
        : [],
      signatures: AUDIT_SIGNATURES,
      footerNote: 'Jurnal penutup akhir periode (CLOSING) dikecualikan agar kinerja periode tetap utuh.',
    };
  }

  if (input.subTab === 'bs') {
    const bs = input.bsReport;
    const rows: Record<string, string | number>[] = [];
    if (bs) {
      for (const it of bs.assets ?? []) {
        rows.push({ group: 'ASET', code: it.account_code, name: it.account_name, amount: formatCurrency(it.amount) });
      }
      for (const it of bs.liabilities ?? []) {
        rows.push({ group: 'KEWAJIBAN', code: it.account_code, name: it.account_name, amount: formatCurrency(it.amount) });
      }
      for (const it of bs.equities ?? []) {
        rows.push({ group: 'EKUITAS', code: it.account_code, name: it.account_name, amount: formatCurrency(it.amount) });
      }
      if (Math.abs(bs.current_period_profit) >= 0.01) {
        rows.push({
          group: 'EKUITAS',
          code: '3299.00',
          name: 'Laba / (Rugi) Tahun Berjalan (Belum Ditutup)',
          amount: formatCurrency(bs.current_period_profit),
        });
      }
    }
    return {
      id: `acc-bs-${input.entityId}-${input.endDate}`,
      title: 'LAPORAN POSISI KEUANGAN (NERACA)',
      subtitle: `Per Tanggal ${input.endDate}`,
      docDate: input.endDate,
      statusBadge: bs?.is_balanced ? 'BALANCED' : 'UNBALANCED',
      preferredPaper: 'A4_PORTRAIT',
      pdfFileName: `Neraca_${input.endDate}`,
      letterhead,
      meta: scopeMeta,
      columns: [
        { key: 'group', label: 'Klasifikasi', width: '105px' },
        { key: 'code', label: 'Kode', width: '85px' },
        { key: 'name', label: 'Nama Akun' },
        { key: 'amount', label: 'Saldo', align: 'right', width: '130px' },
      ],
      rows,
      totals: bs
        ? [
            { label: 'TOTAL ASET', value: formatCurrency(bs.total_assets), bold: true },
            { label: 'Total Kewajiban', value: formatCurrency(bs.total_liabilities) },
            { label: 'Total Ekuitas (+ Laba Berjalan)', value: formatCurrency(bs.total_equity + bs.current_period_profit) },
            { label: 'TOTAL KEWAJIBAN & EKUITAS', value: formatCurrency(bs.total_liab_and_equity), bold: true },
          ]
        : [],
      signatures: AUDIT_SIGNATURES,
      footerNote: 'Posisi neraca kumulatif hingga tanggal cut-off laporan.',
    };
  }

  if (input.subTab === 'cf') {
    const items = input.cfItems ?? [];
    const totalIn = items.reduce((s, r) => s + readCashFlowField(r, ['cash_in', 'inflow', 'total_inflow', 'debit']), 0);
    const totalOut = items.reduce((s, r) => s + readCashFlowField(r, ['cash_out', 'outflow', 'total_outflow', 'credit']), 0);
    const totalNet = items.reduce((s, r) => s + readCashFlowField(r, ['net_cash', 'net_flow', 'net_amount']), 0);
    return {
      id: `acc-cf-${input.entityId}-${input.endDate}`,
      title: 'RINGKASAN ARUS KAS (CASH FLOW STATEMENT)',
      subtitle: `Periode ${periodRange}`,
      docDate: input.endDate,
      preferredPaper: 'A4_PORTRAIT',
      pdfFileName: `ArusKas_${input.startDate}_${input.endDate}`,
      letterhead,
      meta: scopeMeta,
      columns: [
        { key: 'cat', label: 'Aktivitas', width: '105px' },
        { key: 'code', label: 'Kode', width: '85px' },
        { key: 'name', label: 'Akun Kas / Bank' },
        { key: 'inflow', label: 'Kas Masuk', align: 'right', width: '110px' },
        { key: 'outflow', label: 'Kas Keluar', align: 'right', width: '110px' },
        { key: 'net', label: 'Arus Bersih', align: 'right', width: '115px' },
      ],
      rows: items.map((r) => ({
        cat: readCashFlowStr(r, ['cashflow_category', 'category'], 'OPERATING'),
        code: readCashFlowStr(r, ['account_code']),
        name: readCashFlowStr(r, ['account_name']),
        inflow: formatCurrency(readCashFlowField(r, ['cash_in', 'inflow', 'total_inflow', 'debit'])),
        outflow: formatCurrency(readCashFlowField(r, ['cash_out', 'outflow', 'total_outflow', 'credit'])),
        net: formatCurrency(readCashFlowField(r, ['net_cash', 'net_flow', 'net_amount'])),
      })),
      totals: [
        { label: 'Total Kas Masuk', value: formatCurrency(totalIn) },
        { label: 'Total Kas Keluar', value: formatCurrency(totalOut) },
        { label: 'Perubahan Kas Bersih', value: formatCurrency(totalNet || totalIn - totalOut), bold: true },
      ],
      signatures: AUDIT_SIGNATURES,
    };
  }

  if (input.subTab === 'tax') {
    const items = input.taxItems ?? [];
    const totalDPP = items.reduce((s, r) => s + r.tax_base_amount, 0);
    const totalTax = items.reduce((s, r) => s + r.tax_amount, 0);
    return {
      id: `acc-tax-${input.entityId}-${input.endDate}`,
      title: 'REKAPITULASI PPN & PAJAK KELUARAN',
      subtitle: `Periode ${periodRange}`,
      docDate: input.endDate,
      preferredPaper: 'A4_PORTRAIT',
      pdfFileName: `RekapPajak_${input.startDate}_${input.endDate}`,
      letterhead,
      meta: scopeMeta,
      columns: [
        { key: 'code', label: 'Kode Pajak', width: '110px' },
        { key: 'rate', label: 'Tarif', align: 'right', width: '70px' },
        { key: 'cnt', label: 'Jml Baris', align: 'right', width: '80px' },
        { key: 'dpp', label: 'Dasar Pengenaan Pajak (DPP)', align: 'right', width: '150px' },
        { key: 'tax', label: 'Nominal Pajak', align: 'right', width: '130px' },
      ],
      rows: items.map((r) => ({
        code: r.tax_code,
        rate: `${r.tax_rate}%`,
        cnt: r.tx_count,
        dpp: formatCurrency(r.tax_base_amount),
        tax: formatCurrency(r.tax_amount),
      })),
      totals: [
        { label: 'Total Dasar Pengenaan Pajak (DPP)', value: formatCurrency(totalDPP) },
        { label: 'Total PPN / Pajak Terutang', value: formatCurrency(totalTax), bold: true },
      ],
      signatures: AUDIT_SIGNATURES,
    };
  }

  const aging = input.agingItems ?? [];
  const totalOrig = aging.reduce((s, it) => s + it.original_amount, 0);
  const totalRem = aging.reduce((s, it) => s + it.remaining_amount, 0);
  return {
    id: `acc-aging-${input.entityId}-${input.endDate}`,
    title: 'LAPORAN AP / AR & DP AGING (OPEN ITEMS)',
    subtitle: `Per Tanggal ${input.endDate}`,
    docDate: input.endDate,
    preferredPaper: 'A4_LANDSCAPE',
    pdfFileName: `AgingOpenItems_${input.endDate}`,
    letterhead,
    meta: scopeMeta,
    columns: [
      { key: 'cat', label: 'Kategori', width: '130px' },
      { key: 'partner', label: 'Pihak / Partner' },
      { key: 'doc', label: 'No. Dokumen', width: '125px' },
      { key: 'due', label: 'Jatuh Tempo', width: '90px' },
      { key: 'orig', label: 'Nilai Awal', align: 'right', width: '115px' },
      { key: 'rem', label: 'Sisa Terbuka', align: 'right', width: '115px' },
      { key: 'bucket', label: 'Bucket Aging', align: 'center', width: '95px' },
    ],
    rows: aging.map((it) => ({
      cat: it.item_category,
      partner: it.partner_name || it.partner_id,
      doc: it.source_doc_no,
      due: formatAppDate(it.due_date),
      orig: formatCurrency(it.original_amount),
      rem: formatCurrency(it.remaining_amount),
      bucket: it.aging_bucket,
    })),
    totals: [
      { label: 'Total Nilai Dokumen Awal', value: formatCurrency(totalOrig) },
      { label: 'Total Saldo Terbuka (Outstanding)', value: formatCurrency(totalRem), bold: true },
    ],
    signatures: AUDIT_SIGNATURES,
  };
}