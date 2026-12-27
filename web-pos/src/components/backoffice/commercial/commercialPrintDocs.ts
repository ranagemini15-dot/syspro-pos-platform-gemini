import type { FinGiroCheque, FinTaxInvoice, MktSettlementBatch } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { PrintableDocument } from '../../../lib/documentPrintStandard';

export function buildMktBatchPrintDoc(b: MktSettlementBatch): PrintableDocument {
  return {
    id: `mks-${b.batch_no}`,
    title: `REKONSILIASI SETTLEMENT MARKETPLACE (${b.platform})`,
    docNumber: b.batch_no,
    docDate: b.period_end,
    statusBadge: b.status,
    preferredPaper: 'A4_LANDSCAPE',
    pdfFileName: `${b.batch_no}.pdf`,
    meta: [
      { label: 'Platform / Toko', value: `${b.platform} — ${b.store_name}` },
      { label: 'Periode', value: `${b.period_start} s/d ${b.period_end}` },
      { label: 'Jumlah Pesanan', value: `${b.total_orders} order` },
      { label: 'Jurnal GL', value: b.journal_id ? `#${b.journal_id}` : 'Belum Diposting' },
    ],
    columns: [
      { key: 'no', label: 'No. Pesanan' },
      { key: 'date', label: 'Tanggal' },
      { key: 'buyer', label: 'Pembeli' },
      { key: 'gross', label: 'Bruto', align: 'right' },
      { key: 'fees', label: 'Potongan Fee', align: 'right' },
      { key: 'pph', label: 'PPh 22', align: 'right' },
      { key: 'net', label: 'Dana Cair', align: 'right' },
    ],
    rows: (b.orders ?? []).map((o) => ({
      no: o.marketplace_order_no,
      date: o.order_date,
      buyer: o.buyer_name || '-',
      gross: formatCurrency(o.gross_amount),
      fees: formatCurrency(o.voucher_seller + o.shipping_subsidy + o.admin_fee + o.service_fee),
      pph: formatCurrency(o.pph22_amount),
      net: formatCurrency(o.net_amount),
    })),
    totals: [
      { label: 'Total Gross Sales', value: formatCurrency(b.gross_sales) },
      { label: 'Total Biaya Platform', value: formatCurrency(b.total_platform_fees) },
      { label: 'Total PPh 22', value: formatCurrency(b.total_pph22) },
      { label: 'Net Payout Diterima', value: formatCurrency(b.net_payout), bold: true },
    ],
    signatures: [
      { role: 'Admin Omnichannel', name: b.created_by || '-' },
      { role: 'Finance / Akuntansi', name: b.posted_by || '-' },
    ],
  };
}

export function buildGiroPrintDoc(g: FinGiroCheque): PrintableDocument {
  return {
    id: `gir-${g.giro_no}`,
    title: g.direction === 'INCOMING_AR' ? 'TANDA TERIMA GIRO / CEK MASUK (AR)' : 'BUKTI PENYERAHAN GIRO / CEK KELUAR (AP)',
    docNumber: g.giro_no,
    docDate: g.issue_date,
    statusBadge: g.status,
    preferredPaper: 'A5_LANDSCAPE',
    pdfFileName: `${g.giro_no}.pdf`,
    meta: [
      { label: 'No. Warkat', value: `${g.instrument_type} — ${g.instrument_no}` },
      { label: 'Bank', value: g.bank_name },
      { label: 'Mitra', value: `${g.partner_code} — ${g.partner_name}` },
      { label: 'Jatuh Tempo', value: g.maturity_date },
    ],
    columns: [
      { key: 'ref', label: 'Referensi Dokumen' },
      { key: 'nominal', label: 'Nominal Warkat', align: 'right' },
      { key: 'disc', label: 'Potongan', align: 'right' },
      { key: 'fee', label: 'Biaya Bank', align: 'right' },
      { key: 'net', label: 'Nilai Bersih Cair', align: 'right' },
    ],
    rows: [
      {
        ref: `${g.ref_doc_type} ${g.ref_doc_no || '-'}`,
        nominal: formatCurrency(g.amount),
        disc: formatCurrency(g.discount_amount),
        fee: formatCurrency(g.bank_admin_fee),
        net: formatCurrency(g.net_clearing_amount),
      },
    ],
    totals: [
      { label: 'Nilai Bersih Kliring', value: formatCurrency(g.net_clearing_amount), bold: true },
    ],
    signatures: [
      { role: 'Diserahkan / Dibuat', name: g.created_by || '-' },
      { role: 'Divalidasi Keuangan', name: g.cleared_by || '-' },
    ],
    footerNote: g.bounce_reason ? `Alasan Tolak: ${g.bounce_reason}` : g.notes,
  };
}

export function buildTaxInvoicePrintDoc(ti: FinTaxInvoice): PrintableDocument {
  return {
    id: `ti-${ti.tax_invoice_no}`,
    title: `RINGKASAN FAKTUR PAJAK (${ti.tx_code}${ti.replacement_seq})`,
    docNumber: ti.tax_invoice_no,
    docDate: ti.invoice_date,
    statusBadge: ti.status,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `FP-${ti.tax_invoice_no}.pdf`,
    meta: [
      { label: 'Pembeli / PKP', value: ti.buyer_name },
      { label: 'NPWP / NIK', value: ti.buyer_npwp || ti.buyer_nik || '-' },
      { label: 'Ref. Invoice AR', value: ti.ar_invoice_no || '-' },
      { label: 'Alamat Pembeli', value: ti.buyer_address || '-' },
    ],
    columns: [
      { key: 'desc', label: 'Komponen Perpajakan' },
      { key: 'rate', label: 'Tarif', align: 'center' },
      { key: 'amount', label: 'Nominal (IDR)', align: 'right' },
    ],
    rows: [
      { desc: 'Dasar Pengenaan Pajak (DPP)', rate: '-', amount: formatCurrency(ti.dpp_amount) },
      { desc: 'Pajak Pertambahan Nilai (PPN)', rate: `${ti.ppn_rate}%`, amount: formatCurrency(ti.ppn_amount) },
      { desc: 'PPnBM', rate: '-', amount: formatCurrency(ti.ppnbm_amount) },
    ],
    totals: [
      { label: 'Total Tagihan Termasuk PPN', value: formatCurrency(ti.dpp_amount + ti.ppn_amount + ti.ppnbm_amount), bold: true },
    ],
    signatures: [
      { role: 'Diterbitkan Oleh', name: ti.created_by || '-' },
      { role: 'Pejabat Pajak', name: '-' },
    ],
    footerNote: ti.notes,
  };
}
