import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Eye,
  FileCheck2,
  Lock,
  Printer,
  ShieldCheck,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import {
  backofficeApi,
  resolvePublicMediaUrl,
  type SettlementCalcBasis,
  type SupplierSettlement,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { useBrandingStore } from '../../../store/brandingStore';
import { useDocumentPrintStudio } from '../../../hooks/useDocumentPrintStudio';
import { buildSupplierSettlementPrintableDoc } from './scmPrintDocs';

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function monthBounds(ym: string): { start: string; end: string } {
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || new Date().getMonth() + 1;
  const first = new Date(y, m - 1, 1);
  const last = new Date(y, m, 0);
  const fmt = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  return { start: fmt(first), end: fmt(last) };
}

function currentYearMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function currentMonthToDate(): { start: string; end: string } {
  const now = new Date();
  const fmt = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  return { start: fmt(new Date(now.getFullYear(), now.getMonth(), 1)), end: fmt(now) };
}

function prevMonthRange(): { start: string; end: string } {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const last = new Date(now.getFullYear(), now.getMonth(), 0);
  const fmt = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  return { start: fmt(first), end: fmt(last) };
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  CLOSED: { label: 'CLOSED (Menunggu Konfirmasi/Bayar)', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
  SUPPLIER_CONFIRMED: { label: 'DISETUJUI SUPPLIER', cls: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300' },
  PAID: { label: 'LUNAS (PAID)', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' },
  VOIDED: { label: 'VOID (Dibatalkan)', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300' },
};

export function SCMSupplierSettlementTab() {
  const qc = useQueryClient();
  const branding = useBrandingStore((s) => s.branding);
  const [kodeSuplier, setKodeSuplier] = useState('');
  const [periodMode, setPeriodMode] = useState<'range' | 'month'>('range');
  const [selectedMonth, setSelectedMonth] = useState(() => currentYearMonth());
  const [periodStart, setPeriodStart] = useState(() => currentMonthToDate().start);
  const [periodEnd, setPeriodEnd] = useState(() => isoDaysAgo(0));
  const [calcBasis, setCalcBasis] = useState<SettlementCalcBasis>('HPP');
  const [marginPct, setMarginPct] = useState<number>(0);
  const [deductionAmount, setDeductionAmount] = useState(0);
  const [deductionNote, setDeductionNote] = useState('');
  const [notes, setNotes] = useState('');

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [detailSt, setDetailSt] = useState<SupplierSettlement | null>(null);
  const [payModalSt, setPayModalSt] = useState<SupplierSettlement | null>(null);
  const [payMethod, setPayMethod] = useState('TRANSFER_BANK');
  const [payRef, setPayRef] = useState('');
  const [payProofUrl, setPayProofUrl] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);
  const { openPrintStudio, PrintStudioPortal } = useDocumentPrintStudio();

  const { data: org } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    staleTime: 60_000,
  });
  const { data: suppliersRes } = useQuery({
    queryKey: ['bo-suppliers-scm-stl'],
    queryFn: () => backofficeApi.listSuppliers(),
    staleTime: 60_000,
  });
  const suppliers = suppliersRes?.items ?? [];

  const previewQ = useQuery({
    queryKey: ['bo-scm-stl-preview', kodeSuplier, periodStart, periodEnd, calcBasis, marginPct],
    queryFn: () =>
      backofficeApi.previewSupplierSettlement({
        kode_suplier: kodeSuplier,
        period_start: periodStart,
        period_end: periodEnd,
        calc_basis: calcBasis,
        margin_pct: marginPct,
      }),
    enabled: Boolean(kodeSuplier && periodStart && periodEnd),
  });

  const listQ = useQuery({
    queryKey: ['bo-scm-stl-list', statusFilter, search],
    queryFn: () =>
      backofficeApi.listBackofficeSupplierSettlements({
        status: statusFilter,
        q: search,
      }),
  });

  const createMut = useMutation({
    mutationFn: backofficeApi.createSupplierSettlement,
    onSuccess: (created) => {
      setDeductionAmount(0);
      setDeductionNote('');
      setNotes('');
      setFeedback({
        type: 'ok',
        text: `Closing ${created.settlement_no} berhasil! ${created.total_qty_sold} pcs (${created.total_transactions} transaksi) telah dikunci permanen (anti-double reporting).`,
      });
      setDetailSt(created);
      void qc.invalidateQueries({ queryKey: ['bo-scm-stl-list'] });
      void qc.invalidateQueries({ queryKey: ['bo-scm-stl-preview'] });
    },
    onError: (e: Error) => setFeedback({ type: 'err', text: e.message || 'Gagal melakukan closing penjualan supplier' }),
  });

  const payMut = useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: { payment_method: string; payment_ref: string; payment_proof_url?: string; notes?: string } }) =>
      backofficeApi.markSupplierSettlementPaid(id, payload),
    onSuccess: (updated) => {
      setPayModalSt(null);
      setPayRef('');
      setPayProofUrl('');
      setPayNotes('');
      setFeedback({
        type: 'ok',
        text: `Berita Acara ${updated.settlement_no} ditandai LUNAS (PAID) & bukti transfer tampil di Portal Supplier.`,
      });
      void qc.invalidateQueries({ queryKey: ['bo-scm-stl-list'] });
    },
    onError: (e: Error) => setFeedback({ type: 'err', text: e.message || 'Gagal menyimpan pembayaran' }),
  });

  const voidMut = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) =>
      backofficeApi.voidSupplierSettlement(id, reason),
    onSuccess: (updated) => {
      setFeedback({
        type: 'ok',
        text: `Closing ${updated.settlement_no} di-VOID. Seluruh baris penjualannya telah dibuka kembali untuk di-closing ulang.`,
      });
      void qc.invalidateQueries({ queryKey: ['bo-scm-stl-list'] });
      void qc.invalidateQueries({ queryKey: ['bo-scm-stl-preview'] });
    },
    onError: (e: Error) => setFeedback({ type: 'err', text: e.message || 'Gagal membatalkan closing' }),
  });

  const handleOpenDetail = async (id: number, autoPrint: boolean) => {
    try {
      const full = await backofficeApi.getBackofficeSupplierSettlement(id);
      if (autoPrint) {
        openPrintStudio(buildSupplierSettlementPrintableDoc(full, { org, branding }));
      } else {
        setDetailSt(full);
      }
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Gagal memuat detail Berita Acara' });
    }
  };

  const handleUploadProof = async (file: File) => {
    setUploadingProof(true);
    try {
      const res = await backofficeApi.uploadSettlementPaymentProof(file);
      setPayProofUrl(res.proof_url);
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Gagal mengunggah bukti transfer' });
    } finally {
      setUploadingProof(false);
    }
  };

  const preview = previewQ.data;
  const rows = listQ.data?.items ?? [];
  const grossPayable = preview?.gross_payable_amount ?? preview?.unsettled_hpp ?? 0;
  const netAfterDed = Math.max(0, grossPayable - deductionAmount);
  const showZeroHppWarning =
    calcBasis === 'HPP' &&
    Boolean(preview) &&
    (preview?.unsettled_hpp ?? 0) === 0 &&
    (preview?.unsettled_retail_net ?? 0) > 0;

  return (
    <div className="space-y-5 text-xs">
      {feedback && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 font-semibold ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* PANEL 1: TUTUP BUKU / CLOSING ANTI-DOUBLE REPORTING */}
      <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Lock className="h-4 w-4 text-indigo-600" />
              Closing Penjualan &amp; Kunci Periode Supplier (Anti-Double Reporting 100%)
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Setiap transaksi penjualan yang sudah di-closing dikunci permanen di database (`t_penjualan_detail.supplier_settlement_id`)
              sehingga tidak akan pernah terlaporkan atau terbayarkan dua kali di periode berikutnya.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 mr-1">
              <button
                type="button"
                onClick={() => setPeriodMode('range')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-bold ${
                  periodMode === 'range'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-2xs'
                    : 'text-slate-500'
                }`}
              >
                Rentang Tanggal (Ad-Hoc)
              </button>
              <button
                type="button"
                onClick={() => {
                  setPeriodMode('month');
                  const b = monthBounds(selectedMonth);
                  setPeriodStart(b.start);
                  setPeriodEnd(b.end);
                }}
                className={`rounded-md px-2.5 py-1 text-[11px] font-bold ${
                  periodMode === 'month'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 shadow-2xs'
                    : 'text-slate-500'
                }`}
              >
                Per Bulan
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setPeriodMode('range');
                setPeriodStart('2020-01-01');
                setPeriodEnd(isoDaysAgo(0));
              }}
              title="Tarik seluruh penjualan yang belum pernah di-closing sampai hari ini"
              className="rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 px-2.5 py-1 text-[11px] font-bold hover:bg-emerald-100"
            >
              Semua Belum Closing s/d Hari Ini
            </button>
            <button
              type="button"
              onClick={() => {
                setPeriodMode('range');
                const mtd = currentMonthToDate();
                setPeriodStart(mtd.start);
                setPeriodEnd(mtd.end);
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Bulan Ini s/d Hari Ini
            </button>
            <button
              type="button"
              onClick={() => {
                setPeriodMode('range');
                setPeriodStart(isoDaysAgo(29));
                setPeriodEnd(isoDaysAgo(0));
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              30 Hari
            </button>
            <button
              type="button"
              onClick={() => {
                setPeriodMode('range');
                const r = prevMonthRange();
                setPeriodStart(r.start);
                setPeriodEnd(r.end);
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Bulan Lalu
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold mb-1">Pilih Supplier *</label>
            <select
              value={kodeSuplier}
              onChange={(e) => {
                const code = e.target.value;
                setKodeSuplier(code);
                const matched = suppliers.find((x) => x.kode_suplier === code);
                if (matched) {
                  setCalcBasis(matched.settlement_calc_basis === 'OMZET_MARGIN' ? 'OMZET_MARGIN' : 'HPP');
                  setMarginPct(matched.consignment_margin_pct ?? 0);
                }
              }}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-semibold"
            >
              <option value="">-- Pilih Supplier untuk Preview &amp; Closing --</option>
              {suppliers.map((s) => (
                <option key={s.kode_suplier} value={s.kode_suplier}>
                  {s.kode_suplier} — {s.nama_suplier} ({s.business_model || 'OUTRIGHT'})
                </option>
              ))}
            </select>
          </div>
          {periodMode === 'month' ? (
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold mb-1">
                Pilih Bulan Kalender ({periodStart} s/d {periodEnd})
              </label>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedMonth(val);
                  if (val) {
                    const b = monthBounds(val);
                    setPeriodStart(b.start);
                    setPeriodEnd(b.end);
                  }
                }}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-semibold"
              />
            </div>
          ) : (
            <>
              <div>
                <label className="block text-[11px] font-bold mb-1">Tanggal Mulai (Cut-Off Awal)</label>
                <input
                  type="date"
                  value={periodStart}
                  onChange={(e) => setPeriodStart(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">Tanggal Selesai (Cut-Off Akhir)</label>
                <input
                  type="date"
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
            </>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-1">
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold mb-1">Dasar Perhitungan Hak Supplier</label>
            <select
              value={calcBasis}
              onChange={(e) => setCalcBasis(e.target.value as SettlementCalcBasis)}
              className="w-full rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50/40 dark:bg-indigo-950/30 px-3 py-2 font-bold text-indigo-900 dark:text-indigo-200"
            >
              <option value="HPP">Berdasarkan HPP / Harga Beli Produk (Qty × HPP)</option>
              <option value="OMZET_MARGIN">Berdasarkan Omzet Retail Bersih − Margin/Komisi Toko (%)</option>
            </select>
          </div>
          {calcBasis === 'OMZET_MARGIN' ? (
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold mb-1">
                Margin / Komisi Toko (%) — Supplier terima <b>{Math.max(0, 100 - marginPct)}%</b> dari Omzet Bersih
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={marginPct}
                  onChange={(e) => setMarginPct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                  className="w-28 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-950 px-3 py-2 text-right font-extrabold"
                />
                <div className="flex flex-wrap gap-1">
                  {[0, 10, 15, 20, 25, 30].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setMarginPct(pct)}
                      className={`rounded-lg px-2 py-1 text-[10px] font-bold border ${
                        marginPct === pct
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="md:col-span-2 flex items-end">
              <div className="text-[11px] text-slate-500 pb-2">
                Menggunakan HPP per produk di Master Produk. Untuk konsinyasi/supplier internal tanpa HPP, pilih{' '}
                <b>Omzet Retail Bersih − Margin Toko (%)</b>.
              </div>
            </div>
          )}
        </div>

        {showZeroHppWarning && preview && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-amber-900 dark:text-amber-200">
            <span className="inline-flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              Produk terjual memiliki <b>HPP = Rp 0</b>, sedangkan Omzet Retail Bersih mencapai{' '}
              <b>{formatCurrency(preview.unsettled_retail_net)}</b>. Beralih ke dasar <b>Omzet Bersih − Margin Toko (%)</b>?
            </span>
            <button
              type="button"
              onClick={() => setCalcBasis('OMZET_MARGIN')}
              className="rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 font-bold whitespace-nowrap"
            >
              Gunakan Omzet Bersih ({marginPct}% Margin)
            </button>
          </div>
        )}

        {kodeSuplier && preview && (
          <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            {preview.last_settlement_no && (
              <div className="rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-sky-900 dark:text-sky-200">
                <span>
                  Closing terakhir supplier ini: <b className="font-mono">{preview.last_settlement_no}</b> (s/d{' '}
                  <b>{preview.last_settlement_period_end}</b> • Status: <b>{preview.last_settlement_status}</b>).
                </span>
                {preview.next_suggested_start_date && (
                  <button
                    type="button"
                    onClick={() => {
                      setPeriodMode('range');
                      setPeriodStart(preview.next_suggested_start_date!);
                      setPeriodEnd(isoDaysAgo(0));
                    }}
                    className="rounded-lg bg-sky-600 hover:bg-sky-700 text-white px-2.5 py-1 font-bold"
                  >
                    Lanjutkan dari {preview.next_suggested_start_date} s/d Hari Ini
                  </button>
                )}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 p-3">
                <div className="text-[11px] text-indigo-700 dark:text-indigo-300 font-semibold">
                  Belum Di-Closing (Akan Dikunci)
                </div>
                <div className="text-lg font-black text-indigo-900 dark:text-white tabular-nums mt-0.5">
                  {preview.unsettled_qty.toLocaleString('id-ID')} pcs
                </div>
                <div className="text-[10px] text-indigo-600 dark:text-indigo-400">
                  {preview.unsettled_tx_count} faktur • {preview.unsettled_sku_count} SKU
                </div>
              </div>

              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-3">
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                  {calcBasis === 'OMZET_MARGIN'
                    ? `Hak Kotor Supplier (${100 - marginPct}% Omzet)`
                    : 'Hak Kotor Supplier (HPP)'}
                </div>
                <div className="text-lg font-black text-emerald-800 dark:text-emerald-300 tabular-nums mt-0.5">
                  {formatCurrency(grossPayable)}
                </div>
                <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                  Omzet Retail: {formatCurrency(preview.unsettled_retail_net)}
                  {calcBasis === 'OMZET_MARGIN' && marginPct > 0
                    ? ` · Margin Toko: -${formatCurrency(preview.store_margin_amount)}`
                    : ''}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3">
                <div className="text-[11px] text-slate-500 font-semibold flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  Sudah Di-Closing Sebelumnya
                </div>
                <div className="text-lg font-black text-slate-700 dark:text-slate-200 tabular-nums mt-0.5">
                  {preview.already_settled_qty.toLocaleString('id-ID')} pcs
                </div>
                <div className="text-[10px] text-slate-400">
                  Otomatis dilewati ({formatCurrency(preview.already_settled_hpp)})
                </div>
              </div>

              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3">
                <div className="text-[11px] text-amber-800 dark:text-amber-300 font-semibold">
                  Net Dibayarkan Setelah Potongan
                </div>
                <div className="text-lg font-black text-amber-900 dark:text-amber-200 tabular-nums mt-0.5">
                  {formatCurrency(netAfterDed)}
                </div>
                <div className="text-[10px] text-amber-700 dark:text-amber-400">
                  Potongan: {formatCurrency(deductionAmount)}
                </div>
              </div>
            </div>

            {preview.skus.length === 0 ? (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 p-4 text-center text-slate-500 font-semibold">
                Semua transaksi penjualan <b>{preview.supplier_name}</b> pada periode {periodStart} s/d {periodEnd} sudah di-closing atau belum ada penjualan baru. (0% risiko double reporting)
              </div>
            ) : (
              <>
                <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/70 text-[10px] uppercase text-slate-500">
                        <th className="py-2 px-3">SKU / Produk</th>
                        <th className="py-2 px-3 text-right">Qty Terjual</th>
                        <th className="py-2 px-3 text-right">Omzet Retail</th>
                        <th className="py-2 px-3 text-right">Total HPP</th>
                        <th className="py-2 px-3 text-right">Hak Supplier</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {preview.skus.map((s) => (
                        <tr key={s.kode_produk}>
                          <td className="py-1.5 px-3">
                            <span className="font-mono text-[10px] text-slate-400 mr-1.5">{s.kode_produk}</span>
                            <span className="font-semibold">{s.nama_produk}</span>
                          </td>
                          <td className="py-1.5 px-3 text-right font-bold tabular-nums">{s.qty_sold}</td>
                          <td className="py-1.5 px-3 text-right tabular-nums">{formatCurrency(s.retail_net ?? 0)}</td>
                          <td className="py-1.5 px-3 text-right tabular-nums text-slate-500">{formatCurrency(s.total_hpp)}</td>
                          <td className="py-1.5 px-3 text-right font-bold text-indigo-600 tabular-nums">
                            {formatCurrency(s.line_payable ?? s.total_hpp)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold mb-1">Potongan / Retur (Rp, opsional)</label>
                    <input
                      type="number"
                      min={0}
                      value={deductionAmount}
                      onChange={(e) => setDeductionAmount(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-right font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold mb-1">Keterangan Potongan</label>
                    <input
                      type="text"
                      value={deductionNote}
                      onChange={(e) => setDeductionNote(e.target.value)}
                      placeholder="Mis. Retur 2 buku rusak / share promo"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold mb-1">Catatan Berita Acara</label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Mis. Closing penjualan 30 hari periode Des 2026"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={createMut.isPending}
                    onClick={() => {
                      if (
                        window.confirm(
                          `Kunci & Closing ${preview.unsettled_qty} pcs (${formatCurrency(netAfterDed)}) untuk ${preview.supplier_name} periode ${periodStart} s/d ${periodEnd}? Transaksi yang dikunci tidak akan terlaporkan lagi di periode berikutnya.`,
                        )
                      ) {
                        createMut.mutate({
                          kode_suplier: kodeSuplier,
                          period_start: periodStart,
                          period_end: periodEnd,
                          calc_basis: calcBasis,
                          margin_pct: calcBasis === 'OMZET_MARGIN' ? marginPct : 0,
                          deduction_amount: deductionAmount,
                          deduction_note: deductionNote.trim() || undefined,
                          notes: notes.trim() || undefined,
                        });
                      }
                    }}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-5 py-2.5 font-extrabold shadow-sm"
                  >
                    <Lock className="h-4 w-4" />
                    {createMut.isPending ? 'Mengunci & Membuat Berita Acara...' : 'Tutup Buku & Terbitkan Berita Acara (Closing)'}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* PANEL 2: RIWAYAT BERITA ACARA CLOSING & PEMBAYARAN */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold flex items-center gap-2">
            <FileCheck2 className="h-4 w-4 text-emerald-600" />
            Riwayat Berita Acara Closing &amp; Pembayaran Supplier ({rows.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari No. STL / Supplier / Ref Bayar..."
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 w-60"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
            >
              <option value="ALL">Semua Status</option>
              <option value="CLOSED">Closed (Belum Bayar)</option>
              <option value="SUPPLIER_CONFIRMED">Disetujui Supplier</option>
              <option value="PAID">Lunas (PAID)</option>
              <option value="VOIDED">Void</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase text-slate-500">
                <th className="py-2.5 px-2">No. Closing</th>
                <th className="py-2.5 px-2">Supplier</th>
                <th className="py-2.5 px-2">Periode</th>
                <th className="py-2.5 px-2 text-right">Qty Terkunci</th>
                <th className="py-2.5 px-2 text-right">Net Dibayarkan</th>
                <th className="py-2.5 px-2 text-center">Status</th>
                <th className="py-2.5 px-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Belum ada Berita Acara Closing penjualan supplier.
                  </td>
                </tr>
              ) : (
                rows.map((st) => {
                  const badge = STATUS_BADGE[st.status] ?? { label: st.status, cls: 'bg-slate-100 text-slate-700' };
                  return (
                    <tr key={st.settlement_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-2">
                        <div className="font-mono font-bold text-slate-900 dark:text-white">{st.settlement_no}</div>
                        <div className="text-[10px] text-slate-400">Oleh: {st.closed_by || 'Admin'}</div>
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="font-bold">{st.supplier_name}</div>
                        <div className="font-mono text-[10px] text-slate-400">{st.kode_suplier}</div>
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[11px] whitespace-nowrap">
                        {st.period_start} s/d {st.period_end}
                      </td>
                      <td className="py-2.5 px-2 text-right font-bold tabular-nums">
                        {st.total_qty_sold.toLocaleString('id-ID')} pcs
                        <div className="text-[10px] font-normal text-slate-400">{st.total_transactions} faktur</div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-extrabold text-indigo-700 dark:text-indigo-400 tabular-nums">
                        {formatCurrency(st.net_payable_amount)}
                        {st.payment_ref && (
                          <div className="text-[10px] font-mono text-emerald-600">Ref: {st.payment_ref}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleOpenDetail(st.settlement_id, false)}
                            title="Detail SKU & Faktur Terkunci"
                            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleOpenDetail(st.settlement_id, true)}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 px-2 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
                          >
                            <Printer className="h-3 w-3" /> PDF
                          </button>
                          {(st.status === 'CLOSED' || st.status === 'SUPPLIER_CONFIRMED') && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setPayModalSt(st);
                                  setPayMethod('TRANSFER_BANK');
                                  setPayRef('');
                                  setPayProofUrl('');
                                  setPayNotes('');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white"
                              >
                                <Wallet className="h-3 w-3" /> Bayar
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const reason = window.prompt(
                                    `Alasan membatalkan (VOID) closing ${st.settlement_no}? Transaksi di dalamnya akan dibuka kembali:`,
                                  );
                                  if (reason && reason.trim()) {
                                    voidMut.mutate({ id: st.settlement_id, reason: reason.trim() });
                                  }
                                }}
                                title="Void Closing (Buka Kunci Transaksi)"
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              >
                                <Ban className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL BAYAR / PAID + UPLOAD BUKTI TRANSFER */}
      {payModalSt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-extrabold">Catat Pembayaran — {payModalSt.settlement_no}</h3>
                <p className="text-[11px] text-slate-500">
                  {payModalSt.supplier_name} • Net: <b>{formatCurrency(payModalSt.net_payable_amount)}</b>
                </p>
              </div>
              <button type="button" onClick={() => setPayModalSt(null)} className="p-1 text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold mb-1">Metode Pembayaran</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                >
                  <option value="TRANSFER_BANK">Transfer Bank</option>
                  <option value="GIRO">Bilyet Giro / Cek</option>
                  <option value="TUNAI">Tunai</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">No. Referensi Transfer / Bukti Bank *</label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Mis. TRF-BSI-20261206-0091"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">Upload Bukti Transfer (JPG/PNG/PDF, opsional)</label>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 px-3 py-2 font-bold">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingProof ? 'Mengunggah...' : payProofUrl ? 'Ganti File Bukti' : 'Pilih File Bukti'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="hidden"
                      disabled={uploadingProof}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadProof(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {payProofUrl && (
                    <a
                      href={resolvePublicMediaUrl(payProofUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="font-bold text-emerald-600 hover:underline"
                    >
                      Lihat Bukti Terunggah
                    </a>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">Catatan Pembayaran</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Opsional"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayModalSt(null)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={payMut.isPending || !payRef.trim()}
                onClick={() =>
                  payMut.mutate({
                    id: payModalSt.settlement_id,
                    payload: {
                      payment_method: payMethod,
                      payment_ref: payRef.trim(),
                      payment_proof_url: payProofUrl || undefined,
                      notes: payNotes.trim() || undefined,
                    },
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-4 py-2 font-bold"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {payMut.isPending ? 'Menyimpan...' : 'Konfirmasi Lunas (PAID)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DETAIL MODAL */}
      {detailSt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-extrabold">
                  Berita Acara Closing — {detailSt.settlement_no} ({detailSt.supplier_name})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Periode: {detailSt.period_start} s/d {detailSt.period_end} • {detailSt.total_transactions} faktur •{' '}
                  {detailSt.total_qty_sold} pcs • Net: <b>{formatCurrency(detailSt.net_payable_amount)}</b>
                </p>
              </div>
              <button type="button" onClick={() => setDetailSt(null)} className="p-1 text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>

            {detailSt.payment_proof_url && (
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2.5 flex items-center justify-between">
                <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                  Lunas via {detailSt.payment_method} • Ref: <span className="font-mono">{detailSt.payment_ref}</span>
                </span>
                <a
                  href={resolvePublicMediaUrl(detailSt.payment_proof_url)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-bold text-emerald-700 underline"
                >
                  Buka Bukti Transfer
                </a>
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 text-[10px] uppercase text-slate-500">
                    <th className="py-2 px-3">SKU / Produk</th>
                    <th className="py-2 px-3 text-right">Qty Terkunci</th>
                    <th className="py-2 px-3 text-right">HPP / Unit</th>
                    <th className="py-2 px-3 text-right">Total Hak Supplier</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(detailSt.sku_summary ?? []).map((s) => (
                    <tr key={s.kode_produk}>
                      <td className="py-2 px-3">
                        <div className="font-bold">{s.nama_produk}</div>
                        <div className="font-mono text-[10px] text-slate-400">{s.kode_produk}</div>
                      </td>
                      <td className="py-2 px-3 text-right font-bold tabular-nums">{s.qty_sold}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{formatCurrency(s.unit_hpp)}</td>
                      <td className="py-2 px-3 text-right font-bold text-indigo-600 tabular-nums">
                        {formatCurrency(s.line_payable ?? s.total_hpp)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDetailSt(null)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => openPrintStudio(buildSupplierSettlementPrintableDoc(detailSt, { org, branding }))}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 font-bold"
              >
                <Printer className="h-3.5 w-3.5" /> Cetak PDF Berita Acara
              </button>
            </div>
          </div>
        </div>
      )}

      {PrintStudioPortal}
    </div>
  );
}
