import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  MessageCircle,
  PackageCheck,
  PauseCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import { APIError } from '../../lib/api';
import {
  backofficeApi,
  type EventPaymentConfirmation,
  type FinanceVerifyPaymentResult,
} from '../../lib/backofficeApi';
import { resolvePublicMediaUrl } from '../../lib/backoffice/eventCalendarApi';
import { formatCurrency } from '../../lib/format';
import { useAuthStore } from '../../store/authStore';

interface EventFinancePaymentQueueTabProps {
  onUpdated: () => void;
  onFeedback: (err: string | null, ok: string | null) => void;
}

function formatWIB(iso?: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return (
    new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d) + ' WIB'
  );
}

export function EventFinancePaymentQueueTab({ onUpdated, onFeedback }: EventFinancePaymentQueueTabProps) {
  const user = useAuthStore((s) => s.user);
  const canVerifyFinance = user?.role_id === 1 || user?.role_id === 6 || user?.role_id === 99;

  const [statusFilter, setStatusFilter] = useState<'PENDING_FINANCE' | 'VERIFIED' | 'REJECTED' | 'ALL'>(
    'PENDING_FINANCE',
  );
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [mutationRef, setMutationRef] = useState('');
  const [financeNotes, setFinanceNotes] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [sendWA, setSendWA] = useState(true);
  const [busy, setBusy] = useState(false);
  const [expiring, setExpiring] = useState(false);
  const [lastResult, setLastResult] = useState<FinanceVerifyPaymentResult | null>(null);

  const paymentsQ = useQuery({
    queryKey: ['bo-event-payments', statusFilter],
    queryFn: () => backofficeApi.listEventPayments({ status: statusFilter }),
    refetchInterval: 30_000,
  });

  const allItems = paymentsQ.data?.items ?? [];

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter(
      (it) =>
        it.booking_code.toLowerCase().includes(q) ||
        (it.visitor_org_name ?? '').toLowerCase().includes(q) ||
        it.sender_name.toLowerCase().includes(q) ||
        (it.reference_no ?? '').toLowerCase().includes(q),
    );
  }, [allItems, search]);

  const selected: EventPaymentConfirmation | null = useMemo(() => {
    if (selectedId != null) {
      const hit = filteredItems.find((i) => i.confirmation_id === selectedId);
      if (hit) return hit;
    }
    return filteredItems[0] ?? null;
  }, [filteredItems, selectedId]);

  const stockResQ = useQuery({
    queryKey: ['bo-event-stock-res', selected?.event_id ?? 0],
    queryFn: () => backofficeApi.listEventStockReservations(selected!.event_id),
    enabled: Boolean(selected?.event_id),
  });

  const pendingCount = allItems.filter((i) => i.verification_status === 'PENDING_FINANCE').length;
  const verifiedTotal = allItems
    .filter((i) => i.verification_status === 'VERIFIED')
    .reduce((acc, i) => acc + (i.amount || 0), 0);

  const handleVerify = async (action: 'APPROVE' | 'REJECT') => {
    if (!selected) return;
    if (action === 'REJECT' && !rejectReason.trim()) {
      onFeedback('Alasan penolakan wajib diisi agar pemesan tahu apa yang harus diperbaiki.', null);
      return;
    }
    setBusy(true);
    setLastResult(null);
    onFeedback(null, null);
    try {
      const res = await backofficeApi.verifyEventPayment(selected.confirmation_id, {
        action,
        bank_mutation_ref: mutationRef.trim(),
        finance_notes: financeNotes.trim(),
        rejection_reason: rejectReason.trim(),
        send_whatsapp: sendWA,
      });
      setLastResult(res);
      setMutationRef('');
      setFinanceNotes('');
      setRejectReason('');
      onFeedback(
        null,
        action === 'APPROVE'
          ? `Pembayaran ${selected.booking_code} berhasil DIVERIFIKASI Keuangan. Jadwal & stok paket resmi terkunci!`
          : `Bukti bayar ${selected.booking_code} ditolak. Batas waktu bayar di-reset 24 jam sejak sekarang.`,
      );
      void paymentsQ.refetch();
      void stockResQ.refetch();
      onUpdated();
    } catch (err) {
      onFeedback(err instanceof APIError ? err.message : 'Gagal memproses verifikasi keuangan.', null);
    } finally {
      setBusy(false);
    }
  };

  const handleRunExpireCheck = async () => {
    setExpiring(true);
    onFeedback(null, null);
    try {
      const res = await backofficeApi.expireOverdueEvents();
      onFeedback(
        null,
        res.expired_count > 0
          ? `${res.expired_count} reservasi lewat 24 jam otomatis dibatalkan & stok booking dilepas.`
          : 'Tidak ada reservasi yang melewati batas 24 jam saat ini.',
      );
      void paymentsQ.refetch();
      onUpdated();
    } catch (err) {
      onFeedback(err instanceof APIError ? err.message : 'Gagal menjalankan cek kedaluwarsa 24 jam.', null);
    } finally {
      setExpiring(false);
    }
  };

  const isProofPdf = Boolean(selected?.proof_file_url?.toLowerCase().endsWith('.pdf'));

  return (
    <div className="space-y-4 text-xs">
      {/* Header KPI & Action Bar */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3.5">
          <div className="text-[11px] font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
            <PauseCircle className="h-4 w-4" /> Antrean Cek Keuangan
          </div>
          <div className="text-2xl font-black text-amber-950 dark:text-amber-200 mt-1">{pendingCount}</div>
          <div className="text-[10px] text-amber-700 dark:text-amber-400">Timer 24 jam dijeda saat antre</div>
        </div>
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5">
          <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4" /> Terverifikasi (Filter Aktif)
          </div>
          <div className="text-xl font-black text-emerald-900 dark:text-emerald-200 mt-1">
            {formatCurrency(verifiedTotal)}
          </div>
          <div className="text-[10px] text-emerald-700 dark:text-emerald-400">Tercatat di sub-ledger reservasi</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex flex-col justify-between">
          <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-indigo-500" /> Hak Verifikasi Anda
          </div>
          <div className="mt-1">
            {canVerifyFinance ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 font-extrabold text-[11px]">
                Finance / Admin (Penuh)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 font-bold text-[11px]">
                Mode Monitor (Read-Only)
              </span>
            )}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex flex-col justify-between gap-2">
          <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
            <Clock className="h-4 w-4 text-rose-500" /> Pembersih Auto-Batal 24 Jam
          </div>
          <button
            type="button"
            disabled={expiring}
            onClick={() => void handleRunExpireCheck()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 px-3 py-1.5 font-bold transition disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${expiring ? 'animate-spin' : ''}`} />
            {expiring ? 'Memeriksa...' : 'Cek & Lepas Stok > 24 Jam'}
          </button>
        </div>
      </div>

      {/* Filter & Search */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['PENDING_FINANCE', 'Menunggu Keuangan'],
              ['VERIFIED', 'Terverifikasi'],
              ['REJECTED', 'Ditolak'],
              ['ALL', 'Semua'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setStatusFilter(val)}
              className={`px-3 py-1.5 rounded-lg font-bold border transition ${
                statusFilter === val
                  ? 'bg-indigo-600 text-white border-indigo-700'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode booking / instansi / pengirim..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white w-64"
            />
          </div>
          <button
            type="button"
            onClick={() => void paymentsQ.refetch()}
            className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Segarkan antrean"
          >
            <RefreshCw className={`h-4 w-4 ${paymentsQ.isFetching ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Split View Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Queue List */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 font-extrabold text-slate-800 dark:text-slate-100 flex items-center justify-between">
            <span>Daftar Konfirmasi Transfer ({filteredItems.length})</span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[620px] overflow-y-auto">
            {paymentsQ.isLoading ? (
              <div className="p-8 text-center text-slate-400">Memuat antrean konfirmasi pembayaran...</div>
            ) : filteredItems.length === 0 ? (
              <div className="p-8 text-center text-slate-400">
                Belum ada konfirmasi pembayaran pada filter ini.
              </div>
            ) : (
              filteredItems.map((it) => {
                const isSel = selected?.confirmation_id === it.confirmation_id;
                return (
                  <button
                    key={it.confirmation_id}
                    type="button"
                    onClick={() => {
                      setSelectedId(it.confirmation_id);
                      setLastResult(null);
                    }}
                    className={`w-full text-left px-4 py-3 transition ${
                      isSel
                        ? 'bg-indigo-50/90 dark:bg-indigo-950/40 border-l-4 border-l-indigo-600'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono font-black text-indigo-700 dark:text-indigo-300">
                          {it.booking_code}
                        </div>
                        <div className="font-bold text-slate-900 dark:text-white truncate">
                          {it.visitor_org_name || it.nama_event}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Pengirim: <strong>{it.sender_name}</strong> {it.sender_bank ? `(${it.sender_bank})` : ''}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-black text-slate-900 dark:text-white">{formatCurrency(it.amount)}</div>
                        <span
                          className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            it.verification_status === 'VERIFIED'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                              : it.verification_status === 'REJECTED'
                                ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                          }`}
                        >
                          {it.verification_status === 'VERIFIED'
                            ? 'Terverifikasi'
                            : it.verification_status === 'REJECTED'
                              ? 'Ditolak'
                              : 'Cek Keuangan'}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-2 text-[10px]">
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-300">
                        {it.payment_type === 'DP'
                          ? 'Down Payment'
                          : it.payment_type === 'SETTLEMENT'
                            ? 'Pelunasan'
                            : 'Bayar Penuh'}
                      </span>
                      <span className="text-slate-500">{it.visit_date}</span>
                      {it.payment_timer_paused && (
                        <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200 font-bold">
                          Timer Di-Pause
                        </span>
                      )}
                      {it.stock_reservation_status && it.stock_reservation_status !== 'NONE' && (
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 font-bold">
                          Stok: {it.stock_reservation_status}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Detail & Verification Workbench */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          {!selected ? (
            <div className="py-16 text-center text-slate-400">
              <Wallet className="h-10 w-10 mx-auto mb-2 opacity-40" />
              Pilih salah satu konfirmasi pembayaran di sebelah kiri untuk memeriksa bukti transfer &amp; memverifikasi.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-black text-indigo-700 dark:text-indigo-300">
                      {selected.booking_code}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-200">
                      {selected.payment_type === 'DP'
                        ? 'DOWN PAYMENT'
                        : selected.payment_type === 'SETTLEMENT'
                          ? 'PELUNASAN'
                          : 'BAYAR PENUH'}
                    </span>
                  </div>
                  <h3 className="font-extrabold text-base text-slate-900 dark:text-white mt-0.5">
                    {selected.visitor_org_name || selected.nama_event}
                  </h3>
                  <div className="text-[11px] text-slate-500">
                    Kunjungan: <strong>{selected.visit_date}</strong> ({selected.slot_code || '-'}) •{' '}
                    {selected.visitor_count} pax • Paket: <strong>{selected.package_name || '-'}</strong>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-slate-500">Nominal Konfirmasi</div>
                  <div className="text-xl font-black text-emerald-700 dark:text-emerald-400">
                    {formatCurrency(selected.amount)}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    Tagihan: {formatCurrency(selected.estimated_package_total || 0)} | Sudah Verif:{' '}
                    {formatCurrency(selected.event_paid_amount || 0)}
                  </div>
                </div>
              </div>

              {/* Detail Transfer */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl p-3.5 border border-slate-200/80 dark:border-slate-800">
                <div>
                  <div className="text-[10px] text-slate-500">Pengirim &amp; Bank</div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    {selected.sender_name} {selected.sender_bank ? `(${selected.sender_bank})` : ''}
                  </div>
                  <div className="text-[11px] text-slate-500">Tgl Transfer: {selected.transfer_date}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Rekening Tujuan</div>
                  <div className="font-bold text-slate-900 dark:text-white">{selected.destination_bank || '-'}</div>
                  <div className="font-mono text-[11px] text-indigo-700 dark:text-indigo-300">
                    {selected.destination_account || '-'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">No. Referensi / Dikirim Pada</div>
                  <div className="font-mono font-bold text-slate-800 dark:text-slate-200">
                    {selected.reference_no || '-'}
                  </div>
                  <div className="text-[10px] text-slate-500">{formatWIB(selected.submitted_at)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Catatan Pemesan</div>
                  <div className="text-slate-800 dark:text-slate-200">{selected.payer_notes || '-'}</div>
                </div>
              </div>

              {/* Preview Bukti Transfer */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <FileText className="h-4 w-4 text-indigo-500" /> Bukti Transfer Pelanggan
                  </span>
                  {selected.proof_file_url && (
                    <a
                      href={resolvePublicMediaUrl(selected.proof_file_url)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-indigo-600 hover:underline"
                    >
                      Buka Tab Baru <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
                {!selected.proof_file_url ? (
                  <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-3 py-2 text-amber-800 dark:text-amber-300 flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    Pemesan tidak melampirkan file bukti transfer. Cocokkan langsung dengan mutasi rekening bank.
                  </div>
                ) : isProofPdf ? (
                  <a
                    href={resolvePublicMediaUrl(selected.proof_file_url)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 px-3.5 py-2 font-bold text-indigo-700 dark:text-indigo-300"
                  >
                    <FileText className="h-4 w-4" /> Buka Dokumen PDF Bukti Transfer
                  </a>
                ) : (
                  <img
                    src={resolvePublicMediaUrl(selected.proof_file_url)}
                    alt="Bukti Transfer"
                    className="max-h-72 rounded-xl border border-slate-200 dark:border-slate-700 object-contain bg-slate-100 dark:bg-slate-950 mx-auto"
                  />
                )}
              </div>

              {/* Alokasi Stok Paket Reservasi */}
              <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 p-3 space-y-1.5">
                <div className="font-extrabold text-emerald-900 dark:text-emerald-300 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <PackageCheck className="h-4 w-4" /> Alokasi Booking Stok Paket ({selected.stock_reservation_status || 'NONE'})
                  </span>
                </div>
                {(stockResQ.data?.items?.length ?? 0) === 0 ? (
                  <div className="text-[11px] text-slate-500">
                    Belum ada pemetaan SKU produk pada paket ini (atur di tab Slot &amp; Master Paket agar stok otomatis
                    masuk <code>qty_booked</code>).
                  </div>
                ) : (
                  <div className="divide-y divide-emerald-200/60 dark:divide-emerald-900/50">
                    {(stockResQ.data?.items ?? []).map((sr) => (
                      <div key={sr.reservation_id} className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                        <div>
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{sr.kode_produk}</span>{' '}
                          — {sr.nama_produk} <span className="text-slate-500">({sr.kode_cabang})</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-black text-emerald-800 dark:text-emerald-300">
                            {sr.qty_reserved} unit
                          </span>
                          <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-emerald-300 text-[10px] font-bold">
                            {sr.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Aksi Verifikasi Finance */}
              {selected.verification_status === 'PENDING_FINANCE' ? (
                canVerifyFinance ? (
                  <div className="rounded-xl border-2 border-indigo-200 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-3">
                    <div className="font-extrabold text-indigo-950 dark:text-indigo-200">
                      Keputusan Verifikasi Keuangan
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="font-bold text-slate-700 dark:text-slate-300">No. Referensi Mutasi Bank</span>
                        <input
                          type="text"
                          value={mutationRef}
                          onChange={(e) => setMutationRef(e.target.value)}
                          placeholder="Mis. MUT-BSI-20261207-01"
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="font-bold text-slate-700 dark:text-slate-300">Catatan Keuangan (Opsional)</span>
                        <input
                          type="text"
                          value={financeNotes}
                          onChange={(e) => setFinanceNotes(e.target.value)}
                          placeholder="Mis. Mutasi sesuai rekening BSI"
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5"
                        />
                      </label>
                      <label className="block space-y-1 sm:col-span-2">
                        <span className="font-bold text-rose-700 dark:text-rose-300">
                          Alasan Penolakan (wajib diisi jika menolak)
                        </span>
                        <input
                          type="text"
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="Mis. Mutasi belum masuk / nominal tidak sesuai"
                          className="w-full rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 px-3 py-1.5"
                        />
                      </label>
                    </div>

                    <label className="inline-flex items-center gap-2 font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sendWA}
                        onChange={(e) => setSendWA(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      Kirim notifikasi WhatsApp otomatis ke pemesan setelah verifikasi
                    </label>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleVerify('APPROVE')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-4 py-2 font-extrabold shadow-xs"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {busy ? 'Memproses...' : 'Verifikasi Pembayaran (Kunci Jadwal & Stok)'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleVerify('REJECT')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white px-4 py-2 font-extrabold shadow-xs"
                      >
                        <XCircle className="h-4 w-4" />
                        Tolak Bukti (Reset 24 Jam)
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-slate-100 dark:bg-slate-800 px-4 py-3 text-slate-600 dark:text-slate-300 font-semibold">
                    Hanya peran <strong>Finance</strong> atau <strong>Administrator</strong> yang dapat memverifikasi /
                    menolak bukti transfer ini.
                  </div>
                )
              ) : (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3.5 space-y-1">
                  <div className="font-extrabold text-slate-800 dark:text-slate-200">
                    Hasil Verifikasi: {selected.verification_status}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    Oleh: <strong>{selected.verified_by || '-'}</strong> pada {formatWIB(selected.verified_at)}
                  </div>
                  {selected.bank_mutation_ref && (
                    <div className="text-[11px] font-mono text-indigo-700 dark:text-indigo-300">
                      Ref Mutasi: {selected.bank_mutation_ref}
                    </div>
                  )}
                  {selected.finance_notes && <div className="text-[11px]">Catatan: {selected.finance_notes}</div>}
                  {selected.rejection_reason && (
                    <div className="text-[11px] text-rose-700 dark:text-rose-300 font-bold">
                      Alasan Penolakan: {selected.rejection_reason}
                    </div>
                  )}
                </div>
              )}

              {lastResult?.wa_url && (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 p-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-emerald-900 dark:text-emerald-200 font-semibold">{lastResult.wa_detail}</span>
                  <a
                    href={lastResult.wa_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 font-bold"
                  >
                    <MessageCircle className="h-4 w-4" /> Kirim WA Sekarang
                  </a>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
