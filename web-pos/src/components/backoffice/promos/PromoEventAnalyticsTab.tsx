import { AppDateInput } from '../../ui/AppDateInput';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  BellRing,
  Crown,
  DollarSign,
  RefreshCw,
  ShieldCheck,
  Ticket,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import {
  backofficeApi,
  type EventROIRow,
} from '../../../lib/backofficeApi';
import { APIError } from '../../../lib/api';
import { formatCurrency } from '../../../lib/format';

interface PromoEventAnalyticsTabProps {
  onFeedback: (err: string | null, ok: string | null) => void;
}

const PAY_STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  PAID: {
    label: 'LUNAS',
    cls: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300',
  },
  DP_PAID: {
    label: 'DP MASUK',
    cls: 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300',
  },
  UNPAID: {
    label: 'BELUM BAYAR',
    cls: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
  },
};

export function PromoEventAnalyticsTab({ onFeedback }: PromoEventAnalyticsTabProps) {
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [payModalEvent, setPayModalEvent] = useState<EventROIRow | null>(null);
  const [payStatus, setPayStatus] = useState<'UNPAID' | 'DP_PAID' | 'PAID'>('DP_PAID');
  const [dpAmt, setDpAmt] = useState('0');
  const [paidAmt, setPaidAmt] = useState('0');
  const [payNotes, setPayNotes] = useState('');
  const [savingPay, setSavingPay] = useState(false);

  const analyticsQ = useQuery({
    queryKey: ['bo-promo-event-analytics', dateFrom, dateTo],
    queryFn: () =>
      backofficeApi.getPromoEventAnalytics({
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
      }),
    staleTime: 20_000,
  });

  const data = analyticsQ.data;

  const openPaymentModal = (ev: EventROIRow) => {
    setPayModalEvent(ev);
    const st = (ev.payment_status || 'UNPAID').toUpperCase();
    setPayStatus(st === 'PAID' ? 'PAID' : st === 'DP_PAID' ? 'DP_PAID' : 'DP_PAID');
    setDpAmt(String(ev.dp_amount || 0));
    setPaidAmt(String(ev.paid_amount || ev.estimated_package_total || 0));
    setPayNotes(ev.payment_notes || '');
  };

  const handleSavePayment = async () => {
    if (!payModalEvent) return;
    setSavingPay(true);
    try {
      await backofficeApi.updateEventPayment(payModalEvent.event_id, {
        payment_status: payStatus,
        dp_amount: Number(dpAmt) || 0,
        paid_amount: payStatus === 'UNPAID' ? 0 : Number(paidAmt) || 0,
        payment_notes: payNotes.trim(),
      });
      onFeedback(null, `Status pembayaran paket "${payModalEvent.nama_event}" diperbarui ke ${payStatus}.`);
      setPayModalEvent(null);
      void analyticsQ.refetch();
    } catch (err) {
      onFeedback(err instanceof APIError ? err.message : 'Gagal memperbarui status pembayaran event.', null);
    } finally {
      setSavingPay(false);
    }
  };

  const handleSendReminderWA = async (eventId: number, orgName: string) => {
    try {
      const res = await backofficeApi.sendReminderWA(eventId);
      if (res.wa_url) window.open(res.wa_url, '_blank', 'noopener,noreferrer');
      onFeedback(null, `Pengingat WA H-1/H-3 disiapkan untuk ${orgName}.`);
      void analyticsQ.refetch();
    } catch (err) {
      onFeedback(err instanceof APIError ? err.message : 'Gagal menyiapkan pengingat WA.', null);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Filter Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div>
          <h2 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-indigo-600" />
            Analitik ROI Event, Promo, Reguler vs VIP &amp; Pengingat H-1/H-3
          </h2>
          <p className="text-[11px] text-slate-500">
            Periode aktif: <b>{data?.date_from || '12 bulan terakhir'}</b> s/d <b>{data?.date_to || '+3 bulan'}</b>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AppDateInput
            value={dateFrom}
            onChange={(val) => setDateFrom(val)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
          />
          <span className="text-slate-400">s/d</span>
          <AppDateInput
            value={dateTo}
            onChange={(val) => setDateTo(val)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
          />
          <button
            type="button"
            onClick={() => void analyticsQ.refetch()}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 font-bold"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${analyticsQ.isFetching ? 'animate-spin' : ''}`} /> Muat Ulang
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
            <DollarSign className="h-3.5 w-3.5 text-emerald-600" /> Omzet Aktual Event
          </div>
          <div className="text-lg font-black text-emerald-600 mt-1 tabular-nums">
            {formatCurrency(data?.total_event_revenue ?? 0)}
          </div>
          <div className="text-[10.5px] text-slate-400">{data?.total_transactions ?? 0} nota POS terikat event</div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
            <TrendingUp className="h-3.5 w-3.5 text-indigo-600" /> Subsidi Diskon &amp; ROI
          </div>
          <div className="text-lg font-black text-indigo-600 mt-1 tabular-nums">
            {formatCurrency(data?.total_discount_subsidy ?? 0)}
          </div>
          <div className="text-[10.5px] text-slate-400">
            ROI Rasio: <b>{data?.promo_roi_ratio ? `${data.promo_roi_ratio}x` : '—'}</b> omzet / subsidi
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
            <Wallet className="h-3.5 w-3.5 text-amber-600" /> Estimasi vs Bayar Paket
          </div>
          <div className="text-lg font-black text-slate-900 dark:text-white mt-1 tabular-nums">
            {formatCurrency(data?.total_paid_package ?? 0)}
          </div>
          <div className="text-[10.5px] text-slate-400">
            dari est. {formatCurrency(data?.total_estimated_package ?? 0)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
            <Ticket className="h-3.5 w-3.5 text-purple-600" /> Voucher Batch Unik
          </div>
          <div className="text-lg font-black text-purple-600 mt-1 tabular-nums">
            {data?.active_voucher_count ?? 0} <span className="text-xs font-bold text-slate-400">aktif</span>
          </div>
          <div className="text-[10.5px] text-slate-400">{data?.redeemed_voucher_count ?? 0} sudah ditukar di POS</div>
        </div>
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-4">
          <div className="text-[11px] font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1">
            <BellRing className="h-3.5 w-3.5" /> Kunjungan ≤ 14 Hari
          </div>
          <div className="text-lg font-black text-amber-900 dark:text-amber-200 mt-1 tabular-nums">
            {data?.upcoming_reminders.length ?? 0}
          </div>
          <div className="text-[10.5px] text-amber-800/80 dark:text-amber-300/80">
            Siap kirim pengingat WA &amp; konfirmasi GA
          </div>
        </div>
      </div>

      {/* Upcoming H-1 / H-3 Reminders */}
      {(data?.upcoming_reminders.length ?? 0) > 0 && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
          <div className="px-4 py-3 bg-amber-50/80 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900 font-extrabold text-amber-950 dark:text-amber-200 flex items-center gap-2">
            <BellRing className="h-4 w-4 text-amber-600" />
            Radar Kunjungan Mendatang (H-0 s/d H-14) — Koordinasi WA PIC &amp; Parkir GA
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data!.upcoming_reminders.map((rem) => {
              const payBadge = PAY_STATUS_BADGE[rem.payment_status] ?? PAY_STATUS_BADGE.UNPAID;
              const isUrgent = rem.days_until <= 3;
              return (
                <div key={rem.event_id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                          rem.days_until === 0
                            ? 'bg-rose-600 text-white'
                            : isUrgent
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300'
                        }`}
                      >
                        {rem.days_until === 0 ? 'HARI INI' : `H-${rem.days_until}`}
                      </span>
                      {rem.booking_tier === 'VIP' && (
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black">
                          <Crown className="h-2.5 w-2.5" /> VIP
                        </span>
                      )}
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${payBadge.cls}`}>
                        {payBadge.label}
                      </span>
                      <span className="font-extrabold text-slate-900 dark:text-white">
                        {rem.visitor_org_name || rem.nama_event}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      <b>{rem.event_start_date}</b> ({rem.start_time}–{rem.end_time} WIB) ·{' '}
                      {rem.visitor_count} peserta · {rem.vehicle_type || 'Belum isi kendaraan'}
                      {rem.visitor_category_name ? ` · ${rem.visitor_category_name}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {rem.visitor_phone && (
                      <button
                        type="button"
                        onClick={() => void handleSendReminderWA(rem.event_id, rem.visitor_org_name || rem.nama_event)}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 font-bold"
                      >
                        <BellRing className="h-3.5 w-3.5" /> Kirim Pengingat WA
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Reguler vs VIP + Visitor Categories Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
          <h3 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
            <Crown className="h-4 w-4 text-amber-500" /> Perbandingan Layanan Reguler vs VIP
          </h3>
          <div className="space-y-2.5">
            {(data?.tier_summaries ?? []).map((t) => {
              const isVip = t.booking_tier === 'VIP';
              return (
                <div
                  key={t.booking_tier}
                  className={`rounded-xl border p-3.5 space-y-1.5 ${
                    isVip
                      ? 'border-amber-300 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/25'
                      : 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/20'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-black text-sm flex items-center gap-1.5">
                      {isVip && <Crown className="h-4 w-4 text-amber-500" />}
                      Wisata Quran {isVip ? 'VIP' : 'Reguler'}
                    </span>
                    <span className="font-extrabold text-xs px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      {t.event_count} kunjungan · {t.total_pax.toLocaleString('id-ID')} org
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
                    <div>
                      <div className="text-slate-500">Est. Paket</div>
                      <div className="font-extrabold tabular-nums">{formatCurrency(t.estimated_total)}</div>
                    </div>
                    <div>
                      <div className="text-slate-500">Omzet POS Aktual ({t.actual_tx_count} nota)</div>
                      <div className="font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatCurrency(t.actual_revenue)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
          <h3 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
            <Users className="h-4 w-4 text-indigo-600" /> Performa per Kategori Rombongan (13 Master Kategori)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
            {(data?.category_summaries ?? []).map((cat) => (
              <div
                key={cat.category_id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 dark:text-white truncate">{cat.category_name}</div>
                  <div className="text-[10px] text-slate-500">
                    Reg: <b>{cat.regular_count}</b> · VIP: <b className="text-amber-600">{cat.vip_count}</b> ·{' '}
                    {cat.total_pax.toLocaleString('id-ID')} pax
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-black text-indigo-600 dark:text-indigo-400 tabular-nums">
                    {cat.visit_count}x
                  </div>
                  {cat.actual_revenue > 0 && (
                    <div className="text-[10px] font-bold text-emerald-600 tabular-nums">
                      {formatCurrency(cat.actual_revenue)}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Top Events ROI + Status DP/Lunas */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-extrabold text-sm text-slate-900 dark:text-white">
          Konversi Omzet Event (Aktual POS vs Estimasi Paket) &amp; Status DP / Pelunasan
        </div>
        <div className="overflow-x-auto max-h-96">
          <table className="w-full text-left text-[11px]">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 uppercase text-[10px] sticky top-0">
              <tr>
                <th className="px-3.5 py-2.5">Event &amp; Kategori</th>
                <th className="px-3.5 py-2.5">Tanggal</th>
                <th className="px-3.5 py-2.5 text-right">Est. Paket</th>
                <th className="px-3.5 py-2.5 text-right">Omzet POS</th>
                <th className="px-3.5 py-2.5 text-right">Spend/Pax</th>
                <th className="px-3.5 py-2.5 text-center">Status Bayar</th>
                <th className="px-3.5 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(data?.top_events ?? []).map((ev) => {
                const badge = PAY_STATUS_BADGE[ev.payment_status] ?? PAY_STATUS_BADGE.UNPAID;
                return (
                  <tr key={ev.event_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-3.5 py-2.5">
                      <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                        <span>{ev.nama_event}</span>
                        {ev.booking_tier === 'VIP' && (
                          <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black">
                            VIP
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        <span className="font-mono">{ev.kode_event}</span>
                        {ev.visitor_category_name ? ` · ${ev.visitor_category_name}` : ''}
                        {ev.visitor_count > 0 ? ` · ${ev.visitor_count} pax` : ''}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-slate-500">{ev.event_start_date}</td>
                    <td className="px-3.5 py-2.5 text-right tabular-nums">{formatCurrency(ev.estimated_package_total)}</td>
                    <td className="px-3.5 py-2.5 text-right font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {formatCurrency(ev.actual_revenue)}
                      {ev.actual_transactions > 0 && (
                        <div className="text-[9.5px] font-normal text-slate-400">{ev.actual_transactions} nota</div>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-right tabular-nums">
                      {ev.spend_per_pax > 0 ? formatCurrency(ev.spend_per_pax) : '—'}
                    </td>
                    <td className="px-3.5 py-2.5 text-center">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      {ev.paid_amount > 0 && (
                        <div className="text-[9.5px] text-slate-500 tabular-nums mt-0.5">
                          {formatCurrency(ev.paid_amount)}
                        </div>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => openPaymentModal(ev)}
                        className="rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 px-2.5 py-1 text-[10px] font-bold hover:bg-indigo-100"
                      >
                        Update DP/Lunas
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Discount Quota & Budget Utilization */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          Monitoring Kuota, Anggaran Subsidi &amp; Proteksi Margin Diskon
        </div>
        <div className="overflow-x-auto max-h-72">
          <table className="w-full text-left text-[11px]">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 uppercase text-[10px] sticky top-0">
              <tr>
                <th className="px-3.5 py-2">Aturan Diskon</th>
                <th className="px-3.5 py-2 text-right">Kuota Nota</th>
                <th className="px-3.5 py-2 text-right">Subsidi Terpakai / Batas</th>
                <th className="px-3.5 py-2 text-right">Min. Margin HPP</th>
                <th className="px-3.5 py-2 w-40">Utilisasi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(data?.discount_budgets ?? []).map((db) => (
                <tr key={db.discount_id}>
                  <td className="px-3.5 py-2 font-bold text-slate-900 dark:text-white">
                    {db.discount_name}
                    {!db.is_active && <span className="ml-1.5 text-[9.5px] text-slate-400">(Nonaktif)</span>}
                  </td>
                  <td className="px-3.5 py-2 text-right tabular-nums">
                    {db.used_redemptions} / {db.max_total_redemptions ? db.max_total_redemptions : '∞'}
                  </td>
                  <td className="px-3.5 py-2 text-right tabular-nums">
                    {formatCurrency(db.used_budget_amount)} /{' '}
                    {db.max_budget_amount ? formatCurrency(db.max_budget_amount) : '∞'}
                  </td>
                  <td className="px-3.5 py-2 text-right font-bold text-emerald-700 dark:text-emerald-400">
                    {db.min_margin_pct ? `${db.min_margin_pct}%` : '—'}
                  </td>
                  <td className="px-3.5 py-2">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            db.utilization_pct >= 85
                              ? 'bg-rose-600'
                              : db.utilization_pct >= 50
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                          }`}
                          style={{ width: `${Math.min(100, db.utilization_pct)}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-bold tabular-nums w-9 text-right">{db.utilization_pct}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Update DP / Pelunasan Paket Event */}
      {payModalEvent && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPayModalEvent(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
              Status DP / Pelunasan Paket — {payModalEvent.nama_event}
            </h3>
            <div className="text-[11px] text-slate-500">
              Estimasi Total Paket: <b>{formatCurrency(payModalEvent.estimated_package_total)}</b>
            </div>

            <div>
              <label className="font-bold text-slate-600 dark:text-slate-300">Status Pembayaran</label>
              <select
                value={payStatus}
                onChange={(e) => {
                  const next = e.target.value as 'UNPAID' | 'DP_PAID' | 'PAID';
                  setPayStatus(next);
                  if (next === 'PAID' && payModalEvent.estimated_package_total > 0) {
                    setPaidAmt(String(payModalEvent.estimated_package_total));
                  }
                }}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-bold"
              >
                <option value="UNPAID">Belum Bayar (UNPAID)</option>
                <option value="DP_PAID">DP Masuk (DP_PAID)</option>
                <option value="PAID">Lunas (PAID)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-bold text-slate-600 dark:text-slate-300">Nominal DP (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={dpAmt}
                  onChange={(e) => setDpAmt(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right font-bold"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600 dark:text-slate-300">Total Sudah Dibayar (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={paidAmt}
                  onChange={(e) => setPaidAmt(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right font-bold"
                />
              </div>
            </div>

            <div>
              <label className="font-bold text-slate-600 dark:text-slate-300">Catatan / Bukti Transfer</label>
              <input
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="Mis. Transfer BSI tgl 12/12 a.n. Bendahara..."
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayModalEvent(null)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingPay}
                onClick={() => void handleSavePayment()}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2 font-extrabold disabled:opacity-50"
              >
                {savingPay ? 'Menyimpan...' : 'Simpan Pembayaran'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
