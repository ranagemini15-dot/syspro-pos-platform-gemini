import type { FinAPBill, FinARInvoice, FinPaymentAllocation } from '../../../lib/backofficeApi';
import type { PrintableDocument } from '../../../lib/documentPrintStandard';
import { formatCurrency } from '../../../lib/format';
import { formatAppDate, formatAppDateTimeSeconds } from '../../../lib/regional';

function fmtCur(code: string, amount: number): string {
  if (!code || code === 'IDR') return formatCurrency(amount);
  return `${code} ${amount.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function buildARInvoicePrintableDoc(
  doc: FinARInvoice,
  ctx?: { entityName?: string },
): PrintableDocument {
  const isForeign = Boolean(doc.currency_code && doc.currency_code !== 'IDR');
  const lines = doc.lines ?? [];

  const meta: { label: string; value: string }[] = [
    { label: 'No. Faktur (AR)', value: doc.invoice_no },
    { label: 'Tanggal Faktur', value: formatAppDate(doc.invoice_date) },
    { label: 'Jatuh Tempo', value: `${formatAppDate(doc.due_date)} (NET ${doc.payment_term_days} hari)` },
    { label: 'Pelanggan / Institusi', value: `${doc.customer_code} — ${doc.customer_name}` },
    { label: 'Status / Jurnal GL', value: `${doc.status}${doc.journal_no ? ` · ${doc.journal_no}` : ''}` },
  ];
  if (doc.reference_no) meta.push({ label: 'No. PO / Referensi', value: doc.reference_no });
  if (doc.event_code || doc.booking_code) meta.push({ label: 'Event / Booking', value: [doc.event_code, doc.booking_code].filter(Boolean).join(' · ') });
  if (isForeign) {
    meta.push({
      label: 'Valas & Kurs',
      value: `${doc.currency_code} · Rp ${doc.exchange_rate.toLocaleString('id-ID')}`,
    });
  }

  const totals: { label: string; value: string; bold?: boolean }[] = [
    { label: 'Subtotal (DPP)', value: formatCurrency(doc.subtotal_base) },
  ];
  if (doc.tax_base > 0) {
    totals.push({ label: `PPN Keluaran (${doc.tax_code} ${doc.tax_rate}%)`, value: formatCurrency(doc.tax_base) });
  }
  totals.push({ label: 'TOTAL TAGIHAN BRUTO (IDR)', value: formatCurrency(doc.total_base), bold: true });
  if (doc.dp_applied_base > 0) {
    totals.push({ label: 'Potongan Uang Muka / DP Event (2202.01)', value: `-${formatCurrency(doc.dp_applied_base)}` });
    totals.push({ label: 'SISA TAGIHAN AR BERSIH (1201.02)', value: formatCurrency(doc.net_ar_base), bold: true });
  }
  if (isForeign) {
    totals.push({ label: `Total Valas (${doc.currency_code})`, value: fmtCur(doc.currency_code, doc.total_foreign) });
  }
  if (doc.paid_base_amount > 0) {
    totals.push({ label: 'Sudah Dibayar', value: formatCurrency(doc.paid_base_amount) });
    totals.push({ label: 'Sisa Tagihan', value: formatCurrency(doc.remaining_base), bold: true });
  }

  return {
    id: `fin-ar-${doc.invoice_id}`,
    title: 'FAKTUR TAGIHAN PIUTANG (AR INVOICE B2B)',
    subtitle: `Tagihan Resmi Penjualan Kredit / Institusi${ctx?.entityName ? ` · ${ctx.entityName}` : ''}`,
    docNumber: doc.invoice_no,
    docDate: formatAppDate(doc.invoice_date),
    statusBadge: doc.status,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `${doc.invoice_no}_AR_Invoice`,
    qrCode: { value: doc.invoice_no, label: doc.invoice_no, caption: doc.journal_no || 'AR SYSPro' },
    callout:
      doc.status === 'VOIDED'
        ? {
            tone: 'danger',
            title: 'FAKTUR DIBATALKAN (VOIDED)',
            message: `Alasan: ${doc.void_reason || '-'}. Jurnal pembalik otomatis tercatat di Buku Besar.`,
          }
        : undefined,
    meta,
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '36px' },
      { key: 'akun', label: 'Akun Pendapatan', width: '130px' },
      { key: 'uraian', label: 'Uraian Barang / Jasa' },
      { key: 'qty', label: 'Qty', align: 'right', width: '56px' },
      { key: 'harga', label: `Harga (${doc.currency_code})`, align: 'right', width: '105px' },
      { key: 'total', label: 'Jumlah (IDR)', align: 'right', width: '115px' },
    ],
    rows: lines.map((l, idx) => ({
      no: idx + 1,
      akun: `${l.account_code} ${l.account_name}`,
      uraian: l.item_desc,
      qty: l.qty,
      harga: fmtCur(doc.currency_code, l.unit_price),
      total: formatCurrency(l.base_amount),
    })),
    totals,
    signatures: [
      { role: 'Disiapkan Oleh', subtitle: 'AR / Finance Billing', name: doc.created_by },
      { role: 'Disetujui Oleh', subtitle: 'Finance Manager', name: doc.posted_by || undefined },
      { role: 'Diterima Oleh', subtitle: doc.customer_name },
    ],
    footerNote: `Keterangan: ${doc.description} · Dicetak melalui SYSPro POS Finance pada ${formatAppDateTimeSeconds(new Date())}.`,
  };
}

export function buildAPBillPrintableDoc(
  doc: FinAPBill,
  ctx?: { entityName?: string },
): PrintableDocument {
  const lines = doc.lines ?? [];
  const meta: { label: string; value: string }[] = [
    { label: 'No. AP Bill', value: doc.bill_no },
    { label: 'Kategori / 3-Way Match', value: `${doc.bill_category} · ${doc.match_status}` },
    { label: 'Tanggal / Jatuh Tempo', value: `${formatAppDate(doc.bill_date)} s/d ${formatAppDate(doc.due_date)}` },
    { label: 'Vendor / Supplier', value: `${doc.vendor_code} — ${doc.vendor_name}` },
    { label: 'Status / Jurnal GL', value: `${doc.status}${doc.journal_no ? ` · ${doc.journal_no}` : ''}` },
  ];
  if (doc.vendor_invoice_no) meta.push({ label: 'No. Faktur Vendor', value: doc.vendor_invoice_no });
  if (doc.po_no || doc.grn_no) {
    meta.push({
      label: 'Ref. PO / GRN',
      value: [doc.po_no ? `PO: ${doc.po_no}` : '', doc.grn_no ? `GRN: ${doc.grn_no}` : ''].filter(Boolean).join(' · '),
    });
  }

  const totals: { label: string; value: string; bold?: boolean }[] = [
    { label: 'Subtotal (DPP)', value: formatCurrency(doc.subtotal_base) },
  ];
  if (doc.tax_base > 0) {
    totals.push({ label: `PPN Masukan (${doc.tax_code} ${doc.tax_rate}%)`, value: formatCurrency(doc.tax_base) });
  }
  if (doc.wht_base > 0) {
    totals.push({ label: `Potongan ${doc.wht_code} (${doc.wht_rate}%)`, value: `-${formatCurrency(doc.wht_base)}` });
  }
  totals.push({ label: 'TOTAL UTANG BERSIH (IDR)', value: formatCurrency(doc.total_base), bold: true });
  if (doc.paid_base_amount > 0) {
    totals.push({ label: 'Sudah Dibayar', value: formatCurrency(doc.paid_base_amount) });
    totals.push({ label: 'Sisa Utang', value: formatCurrency(doc.remaining_base), bold: true });
  }

  return {
    id: `fin-ap-${doc.bill_id}`,
    title: 'BUKTI TAGIHAN VENDOR (AP VENDOR BILL)',
    subtitle: `Verifikasi Utang Usaha & 3-Way Match${ctx?.entityName ? ` · ${ctx.entityName}` : ''}`,
    docNumber: doc.bill_no,
    docDate: formatAppDate(doc.bill_date),
    statusBadge: doc.status,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `${doc.bill_no}_AP_Bill`,
    qrCode: { value: doc.bill_no, label: doc.bill_no, caption: doc.match_status },
    callout:
      doc.grn_already_accrued
        ? {
            tone: 'info',
            title: 'GRN SUDAH TER-ACCRUE DI BUKU BESAR',
            message: 'Persediaan & AP pokok sudah tercatat pada saat Auto-Post GRN; AP Bill hanya mencatat penyesuaian PPN/PPh agar tidak terjadi pencatatan ganda.',
          }
        : undefined,
    meta,
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '36px' },
      { key: 'akun', label: 'Akun Beban / Aset', width: '140px' },
      { key: 'uraian', label: 'Uraian Tagihan' },
      { key: 'qty', label: 'Qty', align: 'right', width: '56px' },
      { key: 'harga', label: `Harga (${doc.currency_code})`, align: 'right', width: '105px' },
      { key: 'total', label: 'Jumlah (IDR)', align: 'right', width: '115px' },
    ],
    rows: lines.map((l, idx) => ({
      no: idx + 1,
      akun: `${l.account_code} ${l.account_name}`,
      uraian: l.item_desc,
      qty: l.qty,
      harga: fmtCur(doc.currency_code, l.unit_price),
      total: formatCurrency(l.base_amount),
    })),
    totals,
    signatures: [
      { role: 'Diverifikasi Oleh', subtitle: 'AP / Purchasing', name: doc.created_by },
      { role: 'Disetujui Oleh', subtitle: 'Finance Manager', name: doc.posted_by || undefined },
      { role: 'Penagih / Vendor', subtitle: doc.vendor_name },
    ],
    footerNote: `Uraian: ${doc.description} · Dicetak pada ${formatAppDateTimeSeconds(new Date())}.`,
  };
}

export function buildPaymentAllocationPrintableDoc(
  doc: FinPaymentAllocation,
  ctx?: { entityName?: string },
): PrintableDocument {
  const titleMap: Record<string, string> = {
    AR_RECEIPT: 'BUKTI PENERIMAAN PELUNASAN PIUTANG (AR RECEIPT)',
    AP_PAYMENT: 'BUKTI PEMBAYARAN UTANG VENDOR (AP PAYMENT)',
    HRIS_SETTLEMENT: 'BUKTI PELUNASAN POTONG GAJI HRIS (1202.01)',
  };
  const lines = doc.lines ?? [];

  const meta: { label: string; value: string }[] = [
    { label: 'No. Alokasi', value: doc.allocation_no },
    { label: 'Tanggal Bayar', value: formatAppDate(doc.payment_date) },
    { label: 'Rekening Kas / Bank', value: `${doc.cash_account_code} — ${doc.cash_account_name}` },
    { label: 'Status / Jurnal GL', value: `${doc.status}${doc.journal_no ? ` · ${doc.journal_no}` : ''}` },
  ];
  if (doc.partner_name || doc.partner_id) {
    meta.push({ label: 'Pihak / Partner', value: [doc.partner_name, doc.partner_id].filter(Boolean).join(' ') });
  }
  if (doc.hris_batch_no) meta.push({ label: 'Batch HRIS', value: doc.hris_batch_no });
  if (doc.reference_no) meta.push({ label: 'Ref. Transfer / Bank', value: doc.reference_no });

  const totals: { label: string; value: string; bold?: boolean }[] = [
    { label: 'Total Pokok Dialokasikan (IDR)', value: formatCurrency(doc.total_allocated_base) },
  ];
  if (doc.total_wht_base > 0) {
    totals.push({ label: 'Total Potongan PPh', value: formatCurrency(doc.total_wht_base) });
  }
  if (Math.abs(doc.total_fx_gain_loss) > 0.005) {
    totals.push({
      label: doc.total_fx_gain_loss > 0 ? 'Laba Selisih Kurs (PSAK 221)' : 'Rugi Selisih Kurs (PSAK 221)',
      value: formatCurrency(doc.total_fx_gain_loss),
    });
  }
  if (doc.bank_admin_fee_base > 0) {
    totals.push({ label: 'Biaya Admin Bank', value: formatCurrency(doc.bank_admin_fee_base) });
  }
  totals.push({ label: 'KAS / BANK NETO (IDR)', value: formatCurrency(doc.net_cash_base), bold: true });

  return {
    id: `fin-alloc-${doc.allocation_id}`,
    title: titleMap[doc.allocation_type] || 'BUKTI ALOKASI PEMBAYARAN',
    subtitle: `Pelunasan Sub-Ledger Terintegrasi GL${ctx?.entityName ? ` · ${ctx.entityName}` : ''}`,
    docNumber: doc.allocation_no,
    docDate: formatAppDate(doc.payment_date),
    statusBadge: doc.status,
    preferredPaper: 'A5_LANDSCAPE',
    pdfFileName: `${doc.allocation_no}_${doc.allocation_type}`,
    qrCode: { value: doc.allocation_no, label: doc.allocation_no, caption: doc.journal_no || 'Allocation' },
    meta,
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '34px' },
      { key: 'dok', label: 'No. Dokumen Asal', width: '130px' },
      { key: 'memo', label: 'Keterangan' },
      { key: 'pph', label: 'PPh (IDR)', align: 'right', width: '95px' },
      { key: 'fx', label: 'Selisih Kurs', align: 'right', width: '95px' },
      { key: 'alloc', label: 'Dialokasikan (IDR)', align: 'right', width: '115px' },
    ],
    rows: lines.map((l, idx) => ({
      no: idx + 1,
      dok: `${l.source_doc_no} (${l.source_module})`,
      memo: l.memo || '-',
      pph: l.wht_base_amount > 0 ? formatCurrency(l.wht_base_amount) : '-',
      fx: Math.abs(l.fx_gain_loss_base) > 0.005 ? formatCurrency(l.fx_gain_loss_base) : '-',
      alloc: formatCurrency(l.allocated_orig_base),
    })),
    totals,
    signatures: [
      { role: 'Dibuat Oleh', subtitle: 'Finance Treasury', name: doc.created_by },
      { role: 'Diperiksa Oleh', subtitle: 'Finance Manager' },
      { role: 'Pihak Terkait', subtitle: doc.partner_name || '-' },
    ],
    footerNote: `Uraian: ${doc.description} · Dicetak pada ${formatAppDateTimeSeconds(new Date())}.`,
  };
}