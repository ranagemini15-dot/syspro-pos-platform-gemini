import type { FinCashRequest, MRPRun } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { PrintableDocument } from '../../../lib/documentPrintStandard';

export function buildMRPRunPrintDoc(run: MRPRun): PrintableDocument {
  const orders = run.planned_orders ?? [];
  return {
    id: `mrp-${run.run_no}`,
    title: 'HASIL PERENCANAAN MATERIAL (MRP NETTING RUN)',
    docNumber: run.run_no,
    docDate: run.run_date,
    statusBadge: run.status,
    preferredPaper: 'A4_LANDSCAPE',
    pdfFileName: `${run.run_no}.pdf`,
    meta: [
      { label: 'Horizon Perencanaan', value: `${run.horizon_days} hari` },
      { label: 'Total SKU Dianalisis', value: `${run.total_skus_analyzed} SKU` },
      { label: 'Saran Beli (PR) / Produksi (WO)', value: `${run.planned_buy_count} PR / ${run.planned_make_count} WO` },
      { label: 'Dibuat Oleh', value: run.created_by || '-' },
    ],
    columns: [
      { key: 'sku', label: 'SKU' },
      { key: 'name', label: 'Nama Produk' },
      { key: 'lvl', label: 'Lvl', align: 'center', width: '40px' },
      { key: 'type', label: 'Jenis', align: 'center' },
      { key: 'gross', label: 'Gross', align: 'right' },
      { key: 'onhand', label: 'Stok', align: 'right' },
      { key: 'supply', label: 'Supply', align: 'right' },
      { key: 'net', label: 'Net Req', align: 'right' },
      { key: 'plan', label: 'Plan Qty', align: 'right' },
      { key: 'rel', label: 'Tgl Rilis', align: 'center' },
      { key: 'status', label: 'Status', align: 'center' },
    ],
    rows: orders.map((o) => ({
      sku: o.kode_produk,
      name: o.nama_produk,
      lvl: String(o.bom_level),
      type: o.order_type,
      gross: String(o.gross_req),
      onhand: String(o.on_hand_nettable),
      supply: String(o.open_supply),
      net: String(o.net_req),
      plan: String(o.planned_qty),
      rel: o.release_date,
      status: o.released_doc_no ? `${o.status} (${o.released_doc_no})` : o.status,
    })),
    totals: [
      { label: 'Total Planned Order Beli (BUY / PR)', value: `${run.planned_buy_count} item` },
      { label: 'Total Planned Order Produksi (MAKE / WO)', value: `${run.planned_make_count} item` },
      { label: 'Total Baris Rencana', value: `${orders.length} item`, bold: true },
    ],
    signatures: [
      { role: 'PPIC Planner', name: run.created_by || '-' },
      { role: 'Manajer Operasional', name: '-' },
      { role: 'Pengadaan / Purchasing', name: '-' },
    ],
    footerNote: run.notes || undefined,
  };
}

export function buildCashRequestPrintDoc(crq: FinCashRequest): PrintableDocument {
  return {
    id: `crq-${crq.crq_no}`,
    title: 'VOUCHER PENGAJUAN KAS (CASH REQUEST)',
    docNumber: crq.crq_no,
    docDate: crq.request_date,
    statusBadge: crq.status,
    preferredPaper: 'A5_LANDSCAPE',
    pdfFileName: `${crq.crq_no}.pdf`,
    meta: [
      { label: 'Pemohon', value: crq.requester_name },
      { label: 'Departemen / Cost Center', value: `${crq.department || '-'} / ${crq.cost_center || '-'}` },
      { label: 'Akun GL', value: crq.account_code || '-' },
      { label: 'Cek Anggaran', value: `${crq.budget_check_status} (Sisa: ${formatCurrency(crq.budget_remaining_snapshot)})` },
    ],
    columns: [
      { key: 'desc', label: 'Keperluan Pengajuan Kas' },
      { key: 'amount', label: 'Nominal', align: 'right' },
    ],
    rows: [
      { desc: crq.purpose, amount: formatCurrency(crq.amount) },
    ],
    totals: [
      { label: 'Total Pengajuan Kas', value: formatCurrency(crq.amount), bold: true },
    ],
    signatures: [
      { role: 'Pemohon', name: crq.requester_name || '-' },
      { role: 'Disetujui Oleh', name: crq.approved_by || '-' },
      { role: 'Kasir / Finance', name: crq.disbursed_by || '-' },
    ],
    footerNote: crq.notes || undefined,
  };
}
