import type { AccFixedAsset, FinFXRevaluation } from '../../../lib/backofficeApi';
import type { PrintableDocument } from '../../../lib/documentPrintStandard';
import { formatCurrency } from '../../../lib/format';
import { formatAppDate, formatAppDateTimeSeconds } from '../../../lib/regional';

export function buildFixedAssetRegisterPrintableDoc(
  assets: AccFixedAsset[],
  ctx?: { entityName?: string; scopeLabel?: string; statusFilter?: string },
): PrintableDocument {
  const activeAssets = assets.filter((a) => a.status !== 'DISPOSED');
  const totCost = activeAssets.reduce((s, a) => s + a.acquisition_cost, 0);
  const totAccum = activeAssets.reduce((s, a) => s + a.accumulated_depreciation, 0);
  const totBook = activeAssets.reduce((s, a) => s + a.book_value, 0);
  const totMonthly = activeAssets.reduce((s, a) => s + a.monthly_depr_estimate, 0);
  const nowStr = formatAppDateTimeSeconds(new Date());

  return {
    id: `fin-fa-register-${Date.now()}`,
    title: 'DAFTAR ASET TETAP & NILAI BUKU (PSAK 216)',
    subtitle: `Register Aset Tetap Terintegrasi Buku Besar${ctx?.entityName ? ` · ${ctx.entityName}` : ''}`,
    docNumber: `FAR-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`,
    docDate: formatAppDate(new Date().toISOString().slice(0, 10)),
    statusBadge: `${assets.length} ASET`,
    preferredPaper: 'A4_LANDSCAPE',
    pdfFileName: `Daftar_Aset_Tetap_${new Date().toISOString().slice(0, 10)}`,
    meta: [
      { label: 'Entitas (PT/CV)', value: ctx?.entityName || '-' },
      { label: 'Lingkup Area', value: ctx?.scopeLabel || 'Semua Unit' },
      { label: 'Filter Status', value: ctx?.statusFilter || 'Semua Status' },
      { label: 'Jumlah Aset Tercatat', value: `${assets.length} unit (${activeAssets.length} aktif/penuh)` },
    ],
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '32px' },
      { key: 'kode', label: 'Kode Aset', width: '105px' },
      { key: 'nama', label: 'Nama Aset & Kategori' },
      { key: 'tgl', label: 'Tgl Perolehan', width: '82px' },
      { key: 'metode', label: 'Metode / Umur', width: '95px' },
      { key: 'cost', label: 'Harga Perolehan', align: 'right', width: '108px' },
      { key: 'accum', label: 'Akum. Penyusutan', align: 'right', width: '108px' },
      { key: 'book', label: 'Nilai Buku', align: 'right', width: '108px' },
      { key: 'status', label: 'Status', align: 'center', width: '78px' },
    ],
    rows: assets.map((a, idx) => ({
      no: idx + 1,
      kode: a.asset_code,
      nama: `${a.asset_name} (${a.category})${a.location_note ? ` · ${a.location_note}` : ''}`,
      tgl: formatAppDate(a.acquisition_date),
      metode: `${a.depreciation_method === 'DECLINING_BALANCE' ? 'DDB' : 'SL'} · ${a.useful_life_months} bln`,
      cost: formatCurrency(a.acquisition_cost),
      accum: formatCurrency(a.accumulated_depreciation),
      book: formatCurrency(a.book_value),
      status: a.status,
    })),
    totals: [
      { label: 'Total Harga Perolehan (Non-Disposed)', value: formatCurrency(totCost) },
      { label: 'Total Akumulasi Penyusutan', value: formatCurrency(totAccum) },
      { label: 'TOTAL NILAI BUKU BERSIH (IDR)', value: formatCurrency(totBook), bold: true },
      { label: 'Estimasi Beban Penyusutan / Bulan', value: formatCurrency(totMonthly) },
    ],
    signatures: [
      { role: 'Disiapkan Oleh', subtitle: 'Accounting / Asset Control' },
      { role: 'Diperiksa Oleh', subtitle: 'Finance Manager' },
      { role: 'Disetujui Oleh', subtitle: 'Direktur Keuangan' },
    ],
    footerNote: `Dicetak dari SYSPro POS Finance (PSAK 216) pada ${nowStr}.`,
  };
}

export function buildFXRevaluationPrintableDoc(
  doc: FinFXRevaluation,
  ctx?: { entityName?: string },
): PrintableDocument {
  const lines = doc.lines ?? [];
  const meta: { label: string; value: string }[] = [
    { label: 'No. Revaluasi', value: doc.reval_no },
    { label: 'Tanggal Revaluasi', value: formatAppDate(doc.reval_date) },
    { label: 'Status / Jurnal GL', value: `${doc.status}${doc.journal_no ? ` · ${doc.journal_no}` : ''}` },
    {
      label: 'Auto-Reversing H+1',
      value: doc.auto_reverse_date
        ? `${formatAppDate(doc.auto_reverse_date)}${doc.auto_rev_journal_no ? ` (${doc.auto_rev_journal_no})` : ''}`
        : 'Tidak Diaktifkan',
    },
  ];

  return {
    id: `fin-fxr-${doc.reval_id}`,
    title: 'BERITA ACARA REVALUASI KURS AKHIR PERIODE (PSAK 221)',
    subtitle: `Penilaian Ulang Saldo Moneter Valuta Asing${ctx?.entityName ? ` · ${ctx.entityName}` : ''}`,
    docNumber: doc.reval_no,
    docDate: formatAppDate(doc.reval_date),
    statusBadge: doc.status,
    preferredPaper: 'A4_PORTRAIT',
    pdfFileName: `${doc.reval_no}_FX_Revaluation`,
    qrCode: { value: doc.reval_no, label: doc.reval_no, caption: doc.journal_no || 'FX PSAK 221' },
    meta,
    columns: [
      { key: 'no', label: 'No', align: 'center', width: '32px' },
      { key: 'ref', label: 'Akun / Dokumen Moneter' },
      { key: 'valas', label: 'Saldo Valas', align: 'right', width: '95px' },
      { key: 'kurs', label: 'Kurs Tutup', align: 'right', width: '88px' },
      { key: 'buku', label: 'Nilai Buku (IDR)', align: 'right', width: '105px' },
      { key: 'diff', label: 'Laba / (Rugi) Kurs', align: 'right', width: '105px' },
    ],
    rows: lines.map((l, idx) => ({
      no: idx + 1,
      ref: `${l.account_code} — ${l.reference_label}`,
      valas: `${l.currency_code} ${l.foreign_balance.toLocaleString('id-ID', { minimumFractionDigits: 2 })}`,
      kurs: `Rp ${l.closing_rate.toLocaleString('id-ID')}`,
      buku: formatCurrency(l.carrying_base),
      diff: formatCurrency(l.diff_base),
    })),
    totals: [
      { label: 'Total Laba Kurs Belum Terealisasi (7202.02)', value: formatCurrency(doc.total_gain_base) },
      { label: 'Total Rugi Kurs Belum Terealisasi (7103.02)', value: formatCurrency(doc.total_loss_base) },
      { label: 'SELISIH KURS NETO (IDR)', value: formatCurrency(doc.net_gain_loss_base), bold: true },
    ],
    signatures: [
      { role: 'Disiapkan Oleh', subtitle: 'Finance Treasury', name: doc.created_by },
      { role: 'Diperiksa Oleh', subtitle: 'Accounting Manager' },
      { role: 'Disetujui Oleh', subtitle: 'Direktur Keuangan' },
    ],
    footerNote: `Keterangan: ${doc.description} · Dicetak pada ${formatAppDateTimeSeconds(new Date())}.`,
  };
}