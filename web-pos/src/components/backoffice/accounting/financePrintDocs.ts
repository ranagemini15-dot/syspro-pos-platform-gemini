import type { FinCashVoucher } from '../../../lib/backofficeApi';
import type { PrintableDocument } from '../../../lib/documentPrintStandard';
import { formatCurrency } from '../../../lib/format';
import { formatAppDate, formatAppDateTimeSeconds } from '../../../lib/regional';

const VOUCHER_TITLES: Record<string, { title: string; subtitle: string; partyRole: string }> = {
  CASH_IN: {
    title: 'BUKTI KAS / BANK MASUK (BKM)',
    subtitle: 'Dokumen Penerimaan Dana Operasional & Non-POS',
    partyRole: 'Disetorkan Oleh',
  },
  CASH_OUT: {
    title: 'BUKTI KAS / BANK KELUAR (BKK)',
    subtitle: 'Dokumen Pengeluaran Dana Operasional & Pembayaran',
    partyRole: 'Diterima Oleh',
  },
  BANK_TRANSFER: {
    title: 'BUKTI TRANSFER ANTAR REKENING (TRF)',
    subtitle: 'Pemindahbukuan Saldo Kas & Bank Internal',
    partyRole: 'Pelaksana Transfer',
  },
  CASH_ADVANCE: {
    title: 'BUKTI PENCAIRAN KASBON / UANG MUKA (KSB)',
    subtitle: 'Pencairan Uang Muka Operasional Karyawan (Wajib Pertanggungjawaban)',
    partyRole: 'Penerima Kasbon',
  },
  ADVANCE_SETTLEMENT: {
    title: 'BUKTI PERTANGGUNGJAWABAN KASBON (PJK)',
    subtitle: 'Realisasi Nota Biaya & Penyelesaian Selisih Kasbon',
    partyRole: 'Pemegang Kasbon',
  },
};

function fmtForeign(code: string, amount: number): string {
  if (!code || code === 'IDR') return formatCurrency(amount);
  return `${code} ${amount.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function buildCashVoucherPrintableDoc(
  doc: FinCashVoucher,
  ctx?: { entityName?: string },
): PrintableDocument {
  const metaSpec = VOUCHER_TITLES[doc.voucher_type] ?? {
    title: 'VOUCHER KAS & BANK',
    subtitle: 'Dokumen Transaksi Treasury',
    partyRole: 'Pihak Terkait',
  };
  const isForeign = Boolean(doc.currency_code && doc.currency_code !== 'IDR');
  const lines = doc.lines ?? [];

  const rows: Record<string, string | number>[] =
    lines.length > 0
      ? lines.map((l, idx) => ({
          no: idx + 1,
          kode: l.account_code,
          akun: l.account_name,
          keterangan: [l.memo || doc.description, l.event_code ? `Event: ${l.event_code}` : '']
            .filter(Boolean)
            .join(' · '),
          valas: isForeign ? fmtForeign(doc.currency_code, l.foreign_amount) : '-',
          nominal: formatCurrency(l.base_amount),
        }))
      : [
          {
            no: 1,
            kode: doc.target_cash_account_code || doc.cash_account_code,
            akun:
              doc.voucher_type === 'BANK_TRANSFER'
                ? `Tujuan: ${doc.target_cash_account_name || '-'}`
                : doc.voucher_type === 'CASH_ADVANCE'
                  ? '1103.01 — Uang Muka Operasional / Kasbon'
                  : doc.cash_account_name,
            keterangan: doc.description,
            valas: isForeign ? fmtForeign(doc.currency_code, doc.foreign_total_amount) : '-',
            nominal: formatCurrency(doc.base_total_amount),
          },
        ];

  const meta: { label: string; value: string }[] = [
    { label: 'No. Voucher', value: doc.voucher_no },
    { label: 'Tanggal Dokumen', value: formatAppDate(doc.voucher_date) },
    { label: 'Rekening Kas / Bank', value: `${doc.cash_account_code} — ${doc.cash_account_name}` },
    { label: 'Status / Jurnal GL', value: `${doc.status}${doc.journal_no ? ` · ${doc.journal_no}` : ''}` },
  ];
  if (doc.target_cash_account_code) {
    meta.push({
      label: 'Rekening Tujuan',
      value: `${doc.target_cash_account_code} — ${doc.target_cash_account_name || ''}`,
    });
  }
  if (doc.advance_voucher_no) {
    meta.push({ label: 'Ref. Kasbon Asal', value: doc.advance_voucher_no });
  }
  if (doc.partner_name || doc.partner_id) {
    meta.push({
      label: 'Pihak / Partner',
      value: [doc.partner_name, doc.partner_id ? `(${doc.partner_id})` : ''].filter(Boolean).join(' '),
    });
  }
  if (doc.reference_no) {
    meta.push({ label: 'No. Referensi / Bank', value: doc.reference_no });
  }
  if (isForeign) {
    meta.push({
      label: 'Mata Uang & Kurs',
      value: `${doc.currency_code} · Kurs Rp ${doc.exchange_rate.toLocaleString('id-ID')}`,
    });
  }
  if (doc.posted_at) {
    meta.push({ label: 'Waktu Posting GL', value: formatAppDateTimeSeconds(doc.posted_at) });
  }

  const totals: { label: string; value: string; bold?: boolean }[] = [];
  if (isForeign) {
    totals.push({
      label: `Total Valas (${doc.currency_code})`,
      value: fmtForeign(doc.currency_code, doc.foreign_total_amount),
    });
  }
  if (doc.admin_fee_amount > 0) {
    totals.push({
      label: 'Biaya Admin Bank',
      value: formatCurrency(doc.admin_fee_amount * (doc.exchange_rate || 1)),
    });
  }
  totals.push({
    label: 'TOTAL NILAI (IDR)',
    value: formatCurrency(doc.base_total_amount),
    bold: true,
  });

  return {
    id: `fin-vch-${doc.voucher_id}`,
    title: metaSpec.title,
    subtitle: `${metaSpec.subtitle}${ctx?.entityName ? ` · ${ctx.entityName}` : ''}`,
    docNumber: doc.voucher_no,
    docDate: formatAppDate(doc.voucher_date),
    statusBadge: doc.status,
    preferredPaper: 'A5_LANDSCAPE',
    pdfFileName: `${doc.voucher_no}_${doc.voucher_type}`,
    qrCode: {
      value: doc.voucher_no,
      label: doc.voucher_no,
      caption: doc.journal_no || 'Ref. Treasury SYSPro',
    },
    callout:
      doc.status === 'VOIDED'
        ? {
            tone: 'danger',
            title: 'VOUCHER DIBATALKAN (VOIDED)',
            message: `Alasan: ${doc.void_reason || '-'} (oleh ${doc.voided_by || 'Admin'}${doc.voided_at ? ` pada ${formatAppDateTimeSeconds(doc.voided_at)}` : ''}). Jurnal pembalik otomatis tercatat di Buku Besar.`,
          }
        : undefined,
    meta,
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '36px' },
      { key: 'kode', label: 'Kode COA', width: '90px' },
      { key: 'akun', label: 'Nama Akun' },
      { key: 'keterangan', label: 'Uraian / Memo' },
      ...(isForeign ? [{ key: 'valas', label: `Valas (${doc.currency_code})`, align: 'right' as const, width: '110px' }] : []),
      { key: 'nominal', label: 'Nominal (IDR)', align: 'right', width: '120px' },
    ],
    rows,
    totals,
    signatures: [
      { role: 'Dibuat Oleh', subtitle: 'Finance / Kasir Kantor', name: doc.created_by },
      { role: 'Diperiksa & Disetujui', subtitle: 'Finance Manager / SPV', name: doc.posted_by || undefined },
      { role: metaSpec.partyRole, subtitle: doc.partner_type || 'Pihak Terkait', name: doc.partner_name || undefined },
    ],
    footerNote: `Uraian: ${doc.description} · Dicetak melalui SYSPro POS Treasury pada ${formatAppDateTimeSeconds(new Date())}.`,
  };
}