import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Eye,
  Lock,
  Printer,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { APIError } from '../../lib/api';
import { backofficeApi, type ShiftMonitorRow } from '../../lib/backofficeApi';
import { formatCurrency, formatDateTime } from '../../lib/format';
import { printClosingReceipt } from '../../lib/printBridge';
import { resolveDocumentLetterhead, type PrintableDocument } from '../../lib/documentPrintStandard';
import { PrintDocumentViewer } from '../../components/common/PrintDocumentViewer';
import { useAuthStore } from '../../store/authStore';
import { useBrandingStore } from '../../store/brandingStore';

const todayWIB = () => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    const now = new Date(Date.now() + 7 * 3600 * 1000);
    return now.toISOString().slice(0, 10);
  }
};

function payLabel(m: string): string {
  switch (m.toLowerCase()) {
    case 'cash':
      return 'Tunai';
    case 'qris':
      return 'QRIS';
    case 'debit_card':
      return 'Debit / EDC';
    case 'credit_card':
      return 'Kredit / EDC';
    case 'transfer':
      return 'Transfer Bank';
    case 'deduksi':
      return 'Deduksi (HRD)';
    default:
      return m.toUpperCase();
  }
}

export function ShiftMonitorEODPage() {
  const user = useAuthStore((s) => s.user);
  const isSuperAdmin = useAuthStore((s) => s.isSuperAdmin);
  const branding = useBrandingStore((s) => s.branding);
  const isAdminOrDev = Boolean(isSuperAdmin || user?.role_id === 1 || user?.role_id === 99);
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);

  const [tab, setTab] = useState<'monitor' | 'eod'>('monitor');
  const [tglAwal, setTglAwal] = useState(todayWIB());
  const [tglAkhir, setTglAkhir] = useState(todayWIB());
  const [kodeCabang, setKodeCabang] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // EOD state
  const [eodCabang, setEodCabang] = useState('');
  const [eodDate, setEodDate] = useState(todayWIB());
  const [eodNotes, setEodNotes] = useState('');
  const [eodSubmitting, setEodSubmitting] = useState(false);

  // Modals & feedback
  const [detailRow, setDetailRow] = useState<ShiftMonitorRow | null>(null);
  const [forceRow, setForceRow] = useState<ShiftMonitorRow | null>(null);
  const [fcPhysical, setFcPhysical] = useState('0');
  const [fcRetained, setFcRetained] = useState('0');
  const [fcReason, setFcReason] = useState('');
  const [fcSubmitting, setFcSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const orgQ = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: () => backofficeApi.orgHierarchy(),
    staleTime: 120_000,
    enabled: isAdminOrDev,
  });

  const outletsQ = useQuery({
    queryKey: ['bo-shift-outlets'],
    queryFn: () => backofficeApi.listOutlets(),
    staleTime: 60_000,
  });

  const pameranQ = useQuery({
    queryKey: ['bo-shift-pameran'],
    queryFn: () => backofficeApi.listPameran(),
    staleTime: 60_000,
  });

  const locationOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of outletsQ.data?.items ?? []) {
      map.set(o.outlet_code, `${o.outlet_code} — ${o.outlet_name}`);
    }
    for (const p of pameranQ.data?.items ?? []) {
      if (!map.has(p.kode_pameran)) {
        map.set(p.kode_pameran, `${p.kode_pameran} — ${p.nama_pameran}`);
      }
    }
    return Array.from(map.entries()).map(([code, label]) => ({ code, label }));
  }, [outletsQ.data?.items, pameranQ.data?.items]);

  const effectiveEodCabang = eodCabang || locationOptions[0]?.code || '';

  const monitorQ = useQuery({
    queryKey: ['bo-shift-monitor', tglAwal, tglAkhir, kodeCabang, statusFilter],
    queryFn: () =>
      backofficeApi.listShiftMonitor({
        tgl_awal: tglAwal,
        tgl_akhir: tglAkhir,
        kode_cabang: kodeCabang || undefined,
        status: statusFilter,
      }),
    refetchInterval: 30_000,
  });

  const eodPreviewQ = useQuery({
    queryKey: ['bo-eod-preview', effectiveEodCabang, eodDate],
    queryFn: () => backofficeApi.getStoreEODPreview(effectiveEodCabang, eodDate),
    enabled: Boolean(tab === 'eod' && effectiveEodCabang && eodDate),
  });

  const eodHistoryQ = useQuery({
    queryKey: ['bo-eod-history', effectiveEodCabang],
    queryFn: () => backofficeApi.listStoreEODHistory({ kode_cabang: effectiveEodCabang || undefined }),
    enabled: tab === 'eod',
  });

  const handleForceClose = async () => {
    if (!forceRow) return;
    if (!fcReason.trim()) {
      setFeedback({ type: 'err', text: 'Alasan Force Close wajib diisi.' });
      return;
    }
    setFcSubmitting(true);
    setFeedback(null);
    try {
      await backofficeApi.forceCloseShift(forceRow.id_sesi, {
        total_uang_fisik: Math.max(0, Number(fcPhysical) || 0),
        retained_float: Math.max(0, Number(fcRetained) || 0),
        reason: fcReason.trim(),
      });
      setFeedback({ type: 'ok', text: `Shift #${forceRow.id_sesi} berhasil di-Force Close.` });
      setForceRow(null);
      setFcReason('');
      void monitorQ.refetch();
      void eodPreviewQ.refetch();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal menjalankan Force Close shift.',
      });
    } finally {
      setFcSubmitting(false);
    }
  };

  const handleFinalizeEOD = async () => {
    if (!effectiveEodCabang || !eodDate) return;
    setEodSubmitting(true);
    setFeedback(null);
    try {
      const saved = await backofficeApi.finalizeStoreEOD({
        kode_cabang: effectiveEodCabang,
        business_date: eodDate,
        notes: eodNotes.trim() || undefined,
      });
      setFeedback({
        type: 'ok',
        text: `EOD Outlet ${saved.kode_cabang} tanggal ${saved.business_date} berhasil dikunci (EOD #${saved.eod_id}).`,
      });
      setEodNotes('');
      void eodPreviewQ.refetch();
      void eodHistoryQ.refetch();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal mengunci EOD harian outlet.',
      });
    } finally {
      setEodSubmitting(false);
    }
  };

  const handleReprintZReport = async (row: ShiftMonitorRow) => {
    const res = await printClosingReceipt(
      {
        id_sesi: row.id_sesi,
        kode_cabang: row.kode_cabang,
        cashier_user_id: row.user_id,
        cashier_user_name: row.cashier_name,
        waktu_buka: row.waktu_buka,
        waktu_tutup: row.waktu_tutup ?? new Date().toISOString(),
        modal_awal: row.modal_awal,
        total_penjualan_sistem: row.total_penjualan_sistem,
        cash_sales_total: row.cash_sales_total,
        non_cash_total: row.non_cash_total,
        cash_in_total: row.cash_in_total,
        cash_out_total: row.cash_out_total,
        safe_drop_total: row.safe_drop_total,
        expected_cash: row.expected_cash,
        total_uang_fisik: row.total_uang_fisik,
        selisih: row.selisih,
        variance_status: row.selisih === 0 ? 'BALANCED' : row.selisih > 0 ? 'OVER' : 'SHORT',
        variance_reason: row.variance_reason,
        verified_by: row.verified_by,
        retained_float: row.retained_float,
        cash_to_deposit: row.cash_to_deposit,
        blind_closing_used: row.blind_closing_used,
        closing_denominations: row.closing_denominations,
        non_cash_reconciliation: row.non_cash_reconciliation,
        non_cash_variance_total: row.non_cash_variance_total,
        payment_breakdown: row.payment_breakdown,
      },
      'bridge',
    );
    setFeedback({ type: 'ok', text: res.message });
  };

  const mon = monitorQ.data;
  const eod = eodPreviewQ.data;

  const handlePrintEODDocument = () => {
    if (!eod) return;
    const letterhead = resolveDocumentLetterhead(orgQ.data, branding, {
      outletCode: eod.kode_cabang,
    });
    const doc: PrintableDocument = {
      id: `eod-${eod.kode_cabang}-${eod.business_date}`,
      title: 'BERITA ACARA KONSOLIDASI SHIFT & EOD OUTLET',
      subtitle: `Rekapitulasi Shift Kasir, Safe Drop, Rekonsiliasi Non-Tunai & Setoran Brankas`,
      docNumber: eod.existing_eod ? `EOD-${eod.existing_eod.eod_id}/${eod.kode_cabang}` : `DRAFT-EOD/${eod.kode_cabang}`,
      docDate: eod.business_date,
      statusBadge: eod.is_locked ? 'TERKUNCI (LOCKED)' : 'PREVIEW / BELUM DIKUNCI',
      letterhead,
      meta: [
        { label: 'Outlet / Lokasi', value: eod.kode_cabang },
        { label: 'Tanggal Bisnis (WIB)', value: eod.business_date },
        { label: 'Jumlah Shift', value: `${eod.closed_shift_count} Tutup / ${eod.open_shift_count} Aktif` },
        { label: 'Dikunci Oleh', value: eod.existing_eod?.closed_by || user?.user_name || '-' },
      ],
      columns: [
        { key: 'sesi', label: 'Sesi', width: '9%' },
        { key: 'kasir', label: 'Kasir & Jam Shift', width: '23%' },
        { key: 'modal', label: 'Modal Awal', align: 'right', width: '11%' },
        { key: 'tunai', label: 'Tunai', align: 'right', width: '11%' },
        { key: 'nontunai', label: 'Non-Tunai', align: 'right', width: '11%' },
        { key: 'safedrop', label: 'Safe Drop', align: 'right', width: '11%' },
        { key: 'setor', label: 'Setor Brankas', align: 'right', width: '12%' },
        { key: 'selisih', label: 'Selisih Kas', align: 'right', width: '12%' },
      ],
      rows: eod.shifts.map((s) => ({
        sesi: `#${s.id_sesi} (${s.status_sesi})`,
        kasir: `${s.cashier_name} (${formatDateTime(s.waktu_buka)})`,
        modal: formatCurrency(s.modal_awal),
        tunai: formatCurrency(s.cash_sales_total),
        nontunai: formatCurrency(s.non_cash_total),
        safedrop: formatCurrency(s.safe_drop_total),
        setor: formatCurrency(s.cash_to_deposit),
        selisih: formatCurrency(s.selisih),
      })),
      totals: [
        { label: 'Total Omzet Harian (Tunai + Non-Tunai)', value: formatCurrency(eod.total_gross_sales), bold: true },
        { label: 'Total Penjualan Tunai', value: formatCurrency(eod.total_cash_sales) },
        { label: 'Total Penjualan Non-Tunai (QRIS/EDC/Transfer)', value: formatCurrency(eod.total_non_cash_sales) },
        { label: 'Total Safe Drop + Setoran Brankas', value: formatCurrency(eod.total_safe_drop + eod.total_cash_to_deposit), bold: true },
        { label: 'Modal Tinggalan Laci (Shift Berikutnya)', value: formatCurrency(eod.total_retained_float) },
        { label: 'Total Selisih Kas / Non-Tunai', value: `${formatCurrency(eod.total_cash_variance)} / ${formatCurrency(eod.total_non_cash_variance)}` },
      ],
      signatures: [
        { role: 'Kepala Toko / Supervisor', name: eod.existing_eod?.closed_by || user?.user_name || '' },
        { role: 'Kasir / Penyetor', name: '' },
        { role: 'Finance / Penerima Brankas', name: '' },
      ],
      footerNote: eod.existing_eod?.notes || 'Dokumen resmi konsolidasi End of Day (EOD) SYSPro POS.',
    };
    setPrintDocs([doc]);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-indigo-600" />
            Monitor Shift Kasir &amp; Konsolidasi EOD Outlet
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Audit shift real-time, Safe Drop, rekonsiliasi non-tunai EDC/QRIS, Force Close, dan penguncian End of Day harian.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              setTab('monitor');
              setFeedback(null);
            }}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition ${
              tab === 'monitor'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
            }`}
          >
            1. Monitor &amp; Audit Shift
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('eod');
              setFeedback(null);
            }}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition ${
              tab === 'eod'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
            }`}
          >
            2. Konsolidasi EOD Outlet
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-semibold flex items-center justify-between gap-2 border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {tab === 'monitor' ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-[11px] font-bold text-slate-500">Shift Aktif (OPEN) / Tutup</div>
              <div className="text-xl font-extrabold mt-1 tabular-nums">
                <span className="text-amber-600">{mon?.open_count ?? 0}</span>
                <span className="text-slate-400 text-sm mx-1.5">/</span>
                <span className="text-emerald-600">{mon?.closed_count ?? 0}</span>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-[11px] font-bold text-slate-500">Total Setoran Brankas</div>
              <div className="text-xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                {formatCurrency(mon?.total_cash_to_deposit ?? 0)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-[11px] font-bold text-slate-500">Total Safe Drop (Tengah Shift)</div>
              <div className="text-xl font-extrabold text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
                {formatCurrency(mon?.total_safe_drop ?? 0)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-[11px] font-bold text-slate-500">Akumulasi Selisih Kas / Non-Tunai</div>
              <div
                className={`text-lg font-extrabold mt-1 tabular-nums ${
                  (mon?.total_cash_variance ?? 0) === 0 ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {formatCurrency(mon?.total_cash_variance ?? 0)}
                {(mon?.total_non_cash_variance ?? 0) !== 0 && (
                  <span className="block text-[11px] text-indigo-600 dark:text-indigo-400">
                    Non-Tunai: {formatCurrency(mon?.total_non_cash_variance ?? 0)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-end gap-3 text-xs">
            <div>
              <label className="block font-bold text-slate-500 mb-1">Tanggal Awal</label>
              <input
                type="date"
                value={tglAwal}
                onChange={(e) => setTglAwal(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-500 mb-1">Tanggal Akhir</label>
              <input
                type="date"
                value={tglAkhir}
                onChange={(e) => setTglAkhir(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-500 mb-1">Outlet / Pameran</label>
              <select
                value={kodeCabang}
                onChange={(e) => setKodeCabang(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 min-w-[200px]"
              >
                <option value="">Semua Outlet / Pameran</option>
                {locationOptions.map((loc) => (
                  <option key={loc.code} value={loc.code}>
                    {loc.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-500 mb-1">Status Shift</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              >
                <option value="ALL">Semua</option>
                <option value="OPEN">OPEN (Aktif)</option>
                <option value="CLOSED">CLOSED (Tertutup)</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => void monitorQ.refetch()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white px-3.5 py-2 font-bold"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${monitorQ.isFetching ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-3.5 py-3">Sesi / Outlet</th>
                  <th className="px-3.5 py-3">Kasir &amp; Waktu</th>
                  <th className="px-3.5 py-3">Status</th>
                  <th className="px-3.5 py-3 text-right">Tunai / Non-Tunai</th>
                  <th className="px-3.5 py-3 text-right">Safe Drop</th>
                  <th className="px-3.5 py-3 text-right">Setoran Brankas</th>
                  <th className="px-3.5 py-3 text-right">Selisih Kas</th>
                  <th className="px-3.5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                {(mon?.items ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                      Tidak ada sesi kasir pada rentang filter ini.
                    </td>
                  </tr>
                ) : (
                  (mon?.items ?? []).map((r) => (
                    <tr key={r.id_sesi} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-3.5 py-3">
                        <div className="font-bold text-slate-900 dark:text-white">#{r.id_sesi} • {r.kode_cabang}</div>
                        <div className="text-[10px] text-slate-400">
                          {r.blind_closing_used ? 'Blind Closing' : 'Standard'}
                          {r.is_force_closed ? ' • Force Close' : ''}
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="font-semibold">{r.cashier_name}</div>
                        <div className="text-[10px] text-slate-500">
                          {formatDateTime(r.waktu_buka)}
                          {r.waktu_tutup ? ` → ${formatDateTime(r.waktu_tutup)}` : ''}
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            r.status_sesi.toUpperCase() === 'OPEN'
                              ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                              : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {r.status_sesi.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 text-right">
                        <div className="font-semibold">{formatCurrency(r.cash_sales_total)}</div>
                        <div className="text-[10px] text-indigo-600 dark:text-indigo-400">
                          Non-Tunai: {formatCurrency(r.non_cash_total)}
                        </div>
                      </td>
                      <td className="px-3.5 py-3 text-right font-semibold text-amber-700 dark:text-amber-400">
                        {formatCurrency(r.safe_drop_total)}
                      </td>
                      <td className="px-3.5 py-3 text-right font-bold text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(r.cash_to_deposit)}
                      </td>
                      <td className="px-3.5 py-3 text-right">
                        <div
                          className={`font-bold ${
                            r.selisih === 0 ? 'text-emerald-600' : r.selisih > 0 ? 'text-indigo-600' : 'text-rose-600'
                          }`}
                        >
                          {formatCurrency(r.selisih)}
                        </div>
                        {r.non_cash_variance_total !== 0 && (
                          <div className="text-[10px] text-rose-500">
                            NC Δ {formatCurrency(r.non_cash_variance_total)}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailRow(r)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Eye className="h-3 w-3" /> Audit
                          </button>
                          {isAdminOrDev && r.status_sesi.toUpperCase() === 'OPEN' && (
                            <button
                              type="button"
                              onClick={() => {
                                setForceRow(r);
                                setFcPhysical(String(Math.round(r.expected_cash)));
                                setFcRetained(String(Math.round(r.modal_awal)));
                                setFcReason('');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 text-[11px] font-bold"
                            >
                              <Lock className="h-3 w-3" /> Force Close
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        /* TAB 2: KONSOLIDASI END OF DAY (EOD) OUTLET */
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-end gap-3 text-xs">
            <div>
              <label className="block font-bold text-slate-500 mb-1 flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5" /> Outlet / Pameran
              </label>
              <select
                value={effectiveEodCabang}
                onChange={(e) => setEodCabang(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 min-w-[220px]"
              >
                {locationOptions.map((loc) => (
                  <option key={loc.code} value={loc.code}>
                    {loc.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-500 mb-1 flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" /> Tanggal Bisnis (WIB)
              </label>
              <input
                type="date"
                value={eodDate}
                onChange={(e) => setEodDate(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>
            <button
              type="button"
              onClick={() => void eodPreviewQ.refetch()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white px-3.5 py-2 font-bold"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${eodPreviewQ.isFetching ? 'animate-spin' : ''}`} />
              Hitung Ulang EOD
            </button>
            {eod && (
              <button
                type="button"
                onClick={handlePrintEODDocument}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-3.5 py-2 font-bold"
              >
                <Printer className="h-3.5 w-3.5 text-emerald-600" />
                Cetak Berita Acara EOD (A4)
              </button>
            )}
          </div>

          {eod && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <h2 className="font-extrabold text-base text-slate-900 dark:text-white">
                    Ringkasan Konsolidasi EOD — {eod.kode_cabang} ({eod.business_date})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Shift Tertutup: <strong>{eod.closed_shift_count}</strong> • Shift Masih OPEN:{' '}
                    <strong className={eod.open_shift_count > 0 ? 'text-rose-600' : 'text-emerald-600'}>
                      {eod.open_shift_count}
                    </strong>
                  </p>
                </div>
                {eod.is_locked ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 px-3 py-1 text-xs font-extrabold">
                    <CheckCircle2 className="h-4 w-4" /> EOD TERKUNCI ({eod.existing_eod?.closed_by})
                  </span>
                ) : eod.open_shift_count > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 px-3 py-1 text-xs font-extrabold">
                    <AlertTriangle className="h-4 w-4" /> {eod.open_shift_count} Shift Masih OPEN
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 px-3 py-1 text-xs font-extrabold">
                    <Wallet className="h-4 w-4" /> Siap Dikunci EOD
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs tabular-nums">
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3">
                  <div className="text-slate-500">Total Omzet Harian</div>
                  <div className="text-base font-extrabold mt-0.5">{formatCurrency(eod.total_gross_sales)}</div>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3">
                  <div className="text-slate-500">Total Safe Drop + Setoran</div>
                  <div className="text-base font-extrabold text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {formatCurrency(eod.total_safe_drop + eod.total_cash_to_deposit)}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3">
                  <div className="text-slate-500">Modal Tinggalan Laci</div>
                  <div className="text-base font-extrabold mt-0.5">{formatCurrency(eod.total_retained_float)}</div>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3">
                  <div className="text-slate-500">Total Selisih Kas / Non-Tunai</div>
                  <div
                    className={`text-base font-extrabold mt-0.5 ${
                      eod.total_cash_variance === 0 ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {formatCurrency(eod.total_cash_variance)} / {formatCurrency(eod.total_non_cash_variance)}
                  </div>
                </div>
              </div>

              {eod.payment_summary.length > 0 && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-1.5 tabular-nums">
                  <div className="font-bold text-slate-500 uppercase text-[10px]">Konsolidasi Metode Pembayaran</div>
                  {eod.payment_summary.map((pb) => (
                    <div key={pb.payment_method} className="flex justify-between">
                      <span>{payLabel(pb.payment_method)} ({pb.tx_count} trx)</span>
                      <span className="font-bold">{formatCurrency(pb.total_amount)}</span>
                    </div>
                  ))}
                </div>
              )}

              {!eod.is_locked && isAdminOrDev && (
                <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex-1">
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                      Catatan Penutupan Harian / No. Bukti Setor Bank (Opsional)
                    </label>
                    <input
                      type="text"
                      value={eodNotes}
                      onChange={(e) => setEodNotes(e.target.value)}
                      placeholder="Contoh: Setoran tunai sudah diterima bagian Finance (Ref #BRK-1205)"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={eodSubmitting || eod.open_shift_count > 0 || eod.closed_shift_count === 0}
                    onClick={() => void handleFinalizeEOD()}
                    className="rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-5 py-2.5 text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                  >
                    <Lock className="h-4 w-4" />
                    {eodSubmitting ? 'Mengunci EOD...' : 'Kunci & Finalisasi EOD Outlet'}
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-bold text-xs text-slate-700 dark:text-slate-200">
              Riwayat EOD Outlet Terkunci
            </div>
            <table className="w-full text-xs text-left tabular-nums">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-3.5 py-2.5">Tanggal / Outlet</th>
                  <th className="px-3.5 py-2.5 text-right">Shift</th>
                  <th className="px-3.5 py-2.5 text-right">Omzet Harian</th>
                  <th className="px-3.5 py-2.5 text-right">Safe Drop</th>
                  <th className="px-3.5 py-2.5 text-right">Setoran Brankas</th>
                  <th className="px-3.5 py-2.5 text-right">Selisih Kas</th>
                  <th className="px-3.5 py-2.5">Dikunci Oleh</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(eodHistoryQ.data?.items ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-slate-400">
                      Belum ada riwayat EOD outlet yang dikunci.
                    </td>
                  </tr>
                ) : (
                  (eodHistoryQ.data?.items ?? []).map((h) => (
                    <tr key={h.eod_id}>
                      <td className="px-3.5 py-2.5 font-bold">
                        {h.business_date} • {h.kode_cabang}
                        {h.notes && <div className="text-[10px] font-normal text-slate-400">{h.notes}</div>}
                      </td>
                      <td className="px-3.5 py-2.5 text-right">{h.total_shifts}</td>
                      <td className="px-3.5 py-2.5 text-right font-semibold">{formatCurrency(h.total_gross_sales)}</td>
                      <td className="px-3.5 py-2.5 text-right text-amber-700 dark:text-amber-400">
                        {formatCurrency(h.total_safe_drop)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-bold text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(h.total_cash_to_deposit)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-bold">{formatCurrency(h.total_cash_variance)}</td>
                      <td className="px-3.5 py-2.5 text-[11px]">
                        {h.closed_by}
                        <div className="text-[10px] text-slate-400">{formatDateTime(h.closed_at)}</div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Detail Audit Shift */}
      {detailRow && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <div className="font-bold text-sm">
                  Audit Detail Shift #{detailRow.id_sesi} — {detailRow.kode_cabang}
                </div>
                <div className="text-[11px] text-slate-400">Kasir: {detailRow.cashier_name}</div>
              </div>
              <button type="button" onClick={() => setDetailRow(null)} className="p-1 hover:bg-slate-800 rounded">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 text-xs tabular-nums">
              <div className="grid grid-cols-2 gap-2">
                <div>Modal Awal: <strong>{formatCurrency(detailRow.modal_awal)}</strong></div>
                <div>Ekspektasi Laci: <strong>{formatCurrency(detailRow.expected_cash)}</strong></div>
                <div>Uang Fisik: <strong>{formatCurrency(detailRow.total_uang_fisik)}</strong></div>
                <div>Selisih Kas: <strong className={detailRow.selisih === 0 ? 'text-emerald-600' : 'text-rose-600'}>{formatCurrency(detailRow.selisih)}</strong></div>
                <div>Safe Drop: <strong>{formatCurrency(detailRow.safe_drop_total)}</strong></div>
                <div>Setoran Brankas: <strong className="text-emerald-600">{formatCurrency(detailRow.cash_to_deposit)}</strong></div>
              </div>

              {(detailRow.non_cash_reconciliation?.length ?? 0) > 0 && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-1">
                  <div className="font-bold text-[10px] uppercase text-slate-400">Rekonsiliasi Non-Tunai</div>
                  {detailRow.non_cash_reconciliation?.map((nc) => (
                    <div key={nc.payment_method} className="flex justify-between">
                      <span>{payLabel(nc.payment_method)} {nc.ref_note ? `(${nc.ref_note})` : ''}</span>
                      <span>
                        Akt {formatCurrency(nc.actual_amount)} / Sys {formatCurrency(nc.system_amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {(detailRow.opening_denominations?.length ?? 0) > 0 && (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-3 space-y-1">
                  <div className="font-bold text-[10px] uppercase text-emerald-700 dark:text-emerald-400">
                    Rincian Pecahan Modal Awal (Buka Shift)
                  </div>
                  {detailRow.opening_denominations?.map((d) => (
                    <div key={d.denom} className="flex justify-between">
                      <span>{formatCurrency(d.denom)} × {d.qty}</span>
                      <span className="font-semibold">{formatCurrency(d.subtotal)}</span>
                    </div>
                  ))}
                </div>
              )}

              {(detailRow.closing_denominations?.length ?? 0) > 0 && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-1">
                  <div className="font-bold text-[10px] uppercase text-slate-400">Rincian Pecahan Fisik (Tutup Shift)</div>
                  {detailRow.closing_denominations?.map((d) => (
                    <div key={d.denom} className="flex justify-between">
                      <span>{formatCurrency(d.denom)} × {d.qty}</span>
                      <span className="font-semibold">{formatCurrency(d.subtotal)}</span>
                    </div>
                  ))}
                </div>
              )}

              {(detailRow.variance_reason || detailRow.verified_by || detailRow.force_close_reason) && (
                <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3 space-y-1">
                  {detailRow.variance_reason && <div><strong>Alasan Selisih:</strong> {detailRow.variance_reason}</div>}
                  {detailRow.verified_by && <div><strong>Otorisasi SPV:</strong> {detailRow.verified_by}</div>}
                  {detailRow.force_close_reason && (
                    <div><strong>Force Close ({detailRow.force_closed_by}):</strong> {detailRow.force_close_reason}</div>
                  )}
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              {detailRow.status_sesi.toUpperCase() === 'CLOSED' && (
                <button
                  type="button"
                  onClick={() => void handleReprintZReport(detailRow)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Printer className="h-3.5 w-3.5 text-emerald-600" /> Cetak Ulang Z-Report
                </button>
              )}
              <button
                type="button"
                onClick={() => setDetailRow(null)}
                className="rounded-lg bg-slate-900 text-white px-4 py-2 text-xs font-bold"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Force Close Shift OPEN */}
      {forceRow && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-rose-300 dark:border-rose-800 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-rose-600 text-white flex items-center justify-between">
              <div className="font-bold text-sm flex items-center gap-2">
                <ShieldAlert className="h-4 w-4" /> Force Close Shift #{forceRow.id_sesi}
              </div>
              <button type="button" onClick={() => setForceRow(null)} className="p-1 hover:bg-rose-700 rounded">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3 space-y-1 tabular-nums">
                <div>Kasir: <strong>{forceRow.cashier_name}</strong> ({forceRow.kode_cabang})</div>
                <div>Ekspektasi Kas Laci: <strong>{formatCurrency(forceRow.expected_cash)}</strong></div>
              </div>
              <div>
                <label className="block font-bold mb-1">Uang Fisik Dihitung Admin/SPV (Rp)</label>
                <input
                  type="number"
                  min="0"
                  value={fcPhysical}
                  onChange={(e) => setFcPhysical(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono font-bold text-right"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Modal Tinggalan di Laci (Rp)</label>
                <input
                  type="number"
                  min="0"
                  value={fcRetained}
                  onChange={(e) => setFcRetained(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono font-bold text-right"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Alasan Force Close *</label>
                <textarea
                  rows={2}
                  value={fcReason}
                  onChange={(e) => setFcReason(e.target.value)}
                  placeholder="Contoh: PC kasir mati total / kasir pulang tanpa closing"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setForceRow(null)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={fcSubmitting}
                  onClick={() => void handleForceClose()}
                  className="rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white px-4 py-2 font-bold"
                >
                  {fcSubmitting ? 'Memproses...' : 'Eksekusi Force Close'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {printDocs && (
        <PrintDocumentViewer
          open={Boolean(printDocs)}
          documents={printDocs}
          defaultPaper="A4_LANDSCAPE"
          onClose={() => setPrintDocs(null)}
        />
      )}
    </div>
  );
}