import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Banknote,
  Bluetooth,
  Calculator,
  CheckCircle2,
  CreditCard,
  EyeOff,
  KeyRound,
  Lock,
  Printer,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { APIError, posApi } from '../lib/api';
import { formatCurrency, formatDateTime } from '../lib/format';
import { getOfflineQueue, syncOfflineQueue } from '../lib/offlineQueue';
import { printClosingReceipt } from '../lib/printBridge';
import { useAuthStore } from '../store/authStore';
import type {
  CashierSession,
  CloseSessionResult,
  LastClosedShiftInfo,
  NonCashReconciliationItem,
  ShiftDenomination,
} from '../types/pos';

const DENOMINATIONS = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100];
const DEFAULT_NON_CASH_METHODS = ['qris', 'debit_card', 'credit_card', 'transfer', 'deduksi'];

interface ShiftGuardDetails {
  code?: string;
  message?: string;
  held_tx_count?: number;
  expected_cash?: number;
  physical_cash?: number;
  selisih?: number;
  tolerance?: number;
  needs_reason?: boolean;
  needs_supervisor_pin?: boolean;
}

function payMethodLabel(m: string): string {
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
      return 'Deduksi (Potong Gaji)';
    case 'ewallet':
      return 'E-Wallet';
    default:
      return m.toUpperCase();
  }
}

function extractGuardDetails(err: unknown): ShiftGuardDetails | null {
  if (!(err instanceof APIError)) return null;
  const raw = err as APIError & {
    details?: unknown;
    data?: unknown;
    payload?: unknown;
  };
  const candidate = (raw.details ?? raw.data ?? raw.payload) as Record<string, unknown> | undefined;
  if (!candidate || typeof candidate !== 'object') return null;
  const nested =
    candidate.details && typeof candidate.details === 'object'
      ? (candidate.details as ShiftGuardDetails)
      : (candidate as ShiftGuardDetails);
  return nested;
}

function formatShiftDuration(waktuBuka?: string | null): string {
  if (!waktuBuka) return '';
  const openedMs = new Date(waktuBuka).getTime();
  if (!Number.isFinite(openedMs)) return '';
  const diffMin = Math.max(0, Math.floor((Date.now() - openedMs) / 60000));
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hrs <= 0) return `${mins}m`;
  return `${hrs}j ${mins}m`;
}

interface SessionModalProps {
  mode: 'open' | 'close' | 'cashflow';
  kodeCabang: string;
  activeSession: CashierSession | null;
  suggestedOpeningFloat?: number;
  lastClosedShift?: LastClosedShiftInfo | null;
  todayEODLocked?: boolean;
  required?: boolean;
  onSuccess: () => void;
  onClose: () => void;
}

export function SessionModal({
  mode,
  kodeCabang,
  activeSession,
  suggestedOpeningFloat,
  lastClosedShift,
  todayEODLocked = false,
  required = false,
  onSuccess,
  onClose,
}: SessionModalProps) {
  const isSuperAdmin = useAuthStore((s) => s.isSuperAdmin);
  const user = useAuthStore((s) => s.user);
  const role = useAuthStore((s) => s.role);

  const canSelfApprove = Boolean(
    isSuperAdmin ||
      user?.role_id === 1 ||
      user?.role_id === 99 ||
      role?.can_manage_users ||
      role?.can_edit_transaction,
  );

  const [activeTab, setActiveTab] = useState<'open' | 'close' | 'cashflow'>(mode);
  const initialOpenAmount =
    typeof suggestedOpeningFloat === 'number' && suggestedOpeningFloat > 0
      ? String(Math.round(suggestedOpeningFloat))
      : '500000';
  const [amount, setAmount] = useState(mode === 'open' ? initialOpenAmount : '');
  const [showDenomCalc, setShowDenomCalc] = useState(false);
  const [denomCounts, setDenomCounts] = useState<Record<number, number>>({});

  useEffect(() => {
    setActiveTab(mode);
    setError(null);
    setVarianceApprovalPrompt(null);
    setDenomCounts({});
    if (mode === 'open') {
      const nextFloat =
        typeof suggestedOpeningFloat === 'number' && suggestedOpeningFloat > 0
          ? String(Math.round(suggestedOpeningFloat))
          : '500000';
      setAmount(nextFloat);
    } else if (mode === 'close') {
      setAmount('');
    }
  }, [mode, suggestedOpeningFloat]);

  // Paket 1 + Paket 2 Closing state
  const [retainedFloat, setRetainedFloat] = useState('0');
  const [varianceReason, setVarianceReason] = useState('');
  const [supervisorPin, setSupervisorPin] = useState('');
  const [forceIgnoreHeld, setForceIgnoreHeld] = useState(false);
  const [varianceApprovalPrompt, setVarianceApprovalPrompt] = useState<ShiftGuardDetails | null>(null);
  const [offlineQueueCount, setOfflineQueueCount] = useState<number>(() => getOfflineQueue().length);
  const [syncingOffline, setSyncingOffline] = useState(false);

  // Paket 2: Non-Cash Reconciliation (EDC / QRIS / Transfer / Deduksi)
  const [showNonCashRecon, setShowNonCashRecon] = useState(false);
  const [nonCashInputs, setNonCashInputs] = useState<Record<string, { actual: string; ref: string }>>({});

  // Paket 2: Shift Cash In / Cash Out / Safe Drop (ber-PIN)
  const [cfMode, setCfMode] = useState<'KELUAR' | 'MASUK' | 'SAFE_DROP'>('KELUAR');
  const [cfCategory, setCfCategory] = useState('Petty Cash / Operasional');
  const [cfAmount, setCfAmount] = useState('');
  const [cfNote, setCfNote] = useState('');
  const [cfSupervisorPin, setCfSupervisorPin] = useState('');
  const [cfSavedMsg, setCfSavedMsg] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closeResult, setCloseResult] = useState<CloseSessionResult | null>(null);
  const [printStatus, setPrintStatus] = useState<string | null>(null);

  useEffect(() => {
    const refreshOffline = () => setOfflineQueueCount(getOfflineQueue().length);
    refreshOffline();
    window.addEventListener('syspro:offline-queue-changed', refreshOffline);
    window.addEventListener('online', refreshOffline);
    return () => {
      window.removeEventListener('syspro:offline-queue-changed', refreshOffline);
      window.removeEventListener('online', refreshOffline);
    };
  }, []);

  const { data: shiftSummary, refetch: refetchSummary } = useQuery({
    queryKey: ['pos-shift-summary', kodeCabang, activeSession?.id_sesi],
    queryFn: () => posApi.getShiftSummary(kodeCabang),
    enabled: Boolean(activeSession && (activeTab === 'close' || activeTab === 'cashflow')),
    staleTime: 10_000,
  });

  const nonCashSystemRows = useMemo(
    () =>
      (shiftSummary?.payment_breakdown ?? []).filter(
        (pb) => pb.payment_method.toLowerCase() !== 'cash',
      ),
    [shiftSummary?.payment_breakdown],
  );

  useEffect(() => {
    if (shiftSummary?.expected_cash_hidden) {
      // Pada Blind Closing, tampilkan panel Non-Tunai terbuka agar kasir tetap mengisi total batch EDC/QRIS
      setShowNonCashRecon(true);
      return;
    }
    if (nonCashSystemRows.length > 0) {
      setShowNonCashRecon(true);
      setNonCashInputs((prev) => {
        const next = { ...prev };
        for (const pb of nonCashSystemRows) {
          const k = pb.payment_method.toLowerCase();
          if (!next[k]) {
            next[k] = { actual: String(Math.round(pb.total_amount)), ref: '' };
          }
        }
        return next;
      });
    }
  }, [nonCashSystemRows, shiftSummary?.expected_cash_hidden]);

  const nonCashDisplayMethods = useMemo(() => {
    const set = new Set<string>();
    for (const pb of nonCashSystemRows) set.add(pb.payment_method.toLowerCase());
    if (set.size === 0 || showNonCashRecon) {
      for (const m of DEFAULT_NON_CASH_METHODS) {
        if (nonCashSystemRows.length === 0 || nonCashInputs[m]) set.add(m);
      }
    }
    return Array.from(set);
  }, [nonCashSystemRows, nonCashInputs, showNonCashRecon]);

  const denomItems = useMemo<ShiftDenomination[]>(
    () =>
      DENOMINATIONS.map((d) => ({
        denom: d,
        qty: denomCounts[d] || 0,
        subtotal: d * (denomCounts[d] || 0),
      })).filter((item) => item.qty > 0),
    [denomCounts],
  );

  const denomTotal = useMemo(
    () => denomItems.reduce((sum, item) => sum + item.subtotal, 0),
    [denomItems],
  );

  const applyDenomCount = (denom: number, qty: number) => {
    const cleanQty = Math.max(0, Math.floor(qty) || 0);
    const next = { ...denomCounts, [denom]: cleanQty };
    setDenomCounts(next);
    const total = DENOMINATIONS.reduce((sum, d) => sum + d * (next[d] || 0), 0);
    setAmount(String(total));
  };

  const handleSyncOfflineNow = async () => {
    setSyncingOffline(true);
    setError(null);
    try {
      const res = await syncOfflineQueue();
      setOfflineQueueCount(res.remaining);
      void refetchSummary();
      if (res.remaining > 0) {
        setError(`Masih tersisa ${res.remaining} transaksi offline yang belum tersinkron.`);
      }
    } catch {
      setError('Gagal menyinkronkan antrean transaksi offline. Periksa koneksi internet.');
    } finally {
      setSyncingOffline(false);
    }
  };

  const isBlindHidden = Boolean(shiftSummary?.expected_cash_hidden);
  const heldTxCount = shiftSummary?.held_tx_count ?? 0;
  const blockCloseIfHeld = shiftSummary?.block_close_if_held !== false;
  const varianceTolerance = shiftSummary?.variance_tolerance ?? 5000;
  const cashDrawerLimit = shiftSummary?.cash_drawer_limit ?? 5000000;
  const drawerLimitExceeded = Boolean(shiftSummary?.drawer_limit_exceeded);
  const cashOutPinThreshold = shiftSummary?.cash_out_pin_threshold ?? 500000;

  const expectedCashLive =
    shiftSummary?.expected_cash ??
    (activeSession?.modal_awal ?? 0) + (activeSession?.total_penjualan_sistem ?? 0);

  const numericPhysical = amount.trim() === '' ? NaN : Number(amount);
  const numericRetained = Math.max(
    0,
    Math.min(
      Number.isFinite(numericPhysical) ? numericPhysical : 0,
      Number(retainedFloat) || 0,
    ),
  );
  const cashToDepositPreview = Number.isFinite(numericPhysical)
    ? Math.max(0, numericPhysical - numericRetained)
    : 0;

  const liveVariance =
    activeTab === 'close' && !isBlindHidden && Number.isFinite(numericPhysical)
      ? Math.round((numericPhysical - expectedCashLive) * 100) / 100
      : null;

  const liveNeedsVarianceApproval =
    liveVariance !== null && Math.abs(liveVariance) > varianceTolerance;

  const showVarianceApprovalBox =
    activeTab === 'close' && (liveNeedsVarianceApproval || varianceApprovalPrompt !== null);

  const isBlockedByHeld =
    activeTab === 'close' && blockCloseIfHeld && heldTxCount > 0 && !forceIgnoreHeld;
  const isBlockedByOffline = activeTab === 'close' && offlineQueueCount > 0;

  const cfNumericAmt = Number(cfAmount) || 0;
  const cfNeedsSupervisorPin =
    !canSelfApprove &&
    (cfMode === 'SAFE_DROP' ||
      (cfMode === 'KELUAR' && cashOutPinThreshold > 0 && cfNumericAmt >= cashOutPinThreshold));

  const buildNonCashPayload = (): NonCashReconciliationItem[] | undefined => {
    const list: NonCashReconciliationItem[] = [];
    for (const m of nonCashDisplayMethods) {
      const entry = nonCashInputs[m];
      const sysRow = nonCashSystemRows.find((r) => r.payment_method.toLowerCase() === m);
      const hasInput = entry && (entry.actual.trim() !== '' || entry.ref.trim() !== '');
      if (!sysRow && !hasInput) continue;
      const actualVal = entry && entry.actual.trim() !== '' ? Math.max(0, Number(entry.actual) || 0) : (sysRow?.total_amount ?? 0);
      const sysVal = sysRow?.total_amount ?? 0;
      list.push({
        payment_method: m,
        system_amount: sysVal,
        actual_amount: actualVal,
        variance: Math.round((actualVal - sysVal) * 100) / 100,
        ref_note: entry?.ref?.trim() || undefined,
      });
    }
    return list.length > 0 ? list : undefined;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount);
    if (!Number.isFinite(numeric) || numeric < 0) {
      setError('Nominal kas harus berupa angka >= 0.');
      return;
    }

    if (activeTab === 'close') {
      if (isBlockedByOffline) {
        setError('Sinkronkan seluruh antrean transaksi offline terlebih dahulu sebelum menutup shift.');
        return;
      }
      if (isBlockedByHeld) {
        setError(`Masih ada ${heldTxCount} transaksi Hold yang belum diselesaikan.`);
        return;
      }
      if (showVarianceApprovalBox) {
        if (!varianceReason.trim()) {
          setError('Alasan selisih kas wajib diisi karena melampaui batas toleransi.');
          return;
        }
        if (!canSelfApprove && supervisorPin.trim().length < 4) {
          setError('Masukkan PIN 6-digit Supervisor untuk mengotorisasi selisih kas.');
          return;
        }
      }
    }

    setError(null);
    setLoading(true);
    try {
      const payloadDenoms = denomItems.length > 0 ? denomItems : undefined;
      if (activeTab === 'open') {
        await posApi.openSession(kodeCabang, numeric, payloadDenoms);
        onSuccess();
      } else {
        const res = await posApi.closeSession(activeSession?.id_sesi, kodeCabang, numeric, {
          closing_denominations: payloadDenoms,
          non_cash_reconciliation: buildNonCashPayload(),
          variance_reason: varianceReason.trim() || undefined,
          supervisor_pin: supervisorPin.trim() || undefined,
          retained_float: numericRetained,
          force_ignore_held: forceIgnoreHeld,
        });
        setVarianceApprovalPrompt(null);
        setCloseResult(res);
      }
    } catch (err) {
      if (err instanceof APIError && err.code === 'SHIFT_VARIANCE_APPROVAL_REQUIRED') {
        const details = extractGuardDetails(err) ?? {
          code: err.code,
          message: err.message,
          tolerance: varianceTolerance,
          needs_reason: true,
          needs_supervisor_pin: !canSelfApprove,
        };
        setVarianceApprovalPrompt(details);
        setError(err.message);
      } else if (err instanceof APIError && err.code === 'SHIFT_HELD_TRANSACTIONS_EXIST') {
        void refetchSummary();
        setError(err.message);
      } else {
        setError(err instanceof APIError ? err.message : 'Gagal memproses sesi kasir.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSaveCashFlow = async (e: FormEvent) => {
    e.preventDefault();
    const amt = Number(cfAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Nominal arus kas harus lebih dari 0.');
      return;
    }
    if (cfNeedsSupervisorPin && cfSupervisorPin.trim().length < 4) {
      setError(
        cfMode === 'SAFE_DROP'
          ? 'Safe Drop (Setor Brankas) wajib otorisasi PIN 6-digit Supervisor.'
          : `Kas keluar >= ${formatCurrency(cashOutPinThreshold)} wajib otorisasi PIN 6-digit Supervisor.`,
      );
      return;
    }

    setError(null);
    setCfSavedMsg(null);
    setLoading(true);
    try {
      const isSafeDrop = cfMode === 'SAFE_DROP';
      const saved = await posApi.recordShiftCashFlow({
        id_sesi: activeSession?.id_sesi,
        kode_cabang: kodeCabang,
        jenis_transaksi: cfMode === 'MASUK' ? 'MASUK' : 'KELUAR',
        kategori: cfCategory,
        jumlah: amt,
        keterangan: cfNote.trim(),
        is_safe_drop: isSafeDrop,
        supervisor_pin: cfSupervisorPin.trim() || undefined,
      });
      setCfAmount('');
      setCfNote('');
      setCfSupervisorPin('');
      setCfSavedMsg(
        isSafeDrop
          ? `Safe Drop ${formatCurrency(amt)} berhasil dicatat${saved.verified_by ? ` (Otorisasi: ${saved.verified_by})` : ''}.`
          : `Kas ${cfMode === 'MASUK' ? 'Masuk' : 'Keluar'} ${formatCurrency(amt)} berhasil dicatat ke t_arus_kas.`,
      );
      void refetchSummary();
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal mencatat arus kas shift.');
    } finally {
      setLoading(false);
    }
  };

  const handlePrintClosing = async (channel?: 'bluetooth' | 'bridge') => {
    if (!closeResult) return;
    const res = await printClosingReceipt(closeResult.closing_receipt, channel);
    setPrintStatus(res.message);
  };

  const handlePrintXReport = async () => {
    if (!activeSession || !shiftSummary || isBlindHidden) return;
    const res = await printClosingReceipt(
      {
        id_sesi: activeSession.id_sesi,
        kode_cabang: activeSession.kode_cabang,
        cashier_user_id: activeSession.user_id,
        cashier_user_name: `${user?.user_name || activeSession.user_id} (X-REPORT SEMENTARA)`,
        waktu_buka: activeSession.waktu_buka,
        waktu_tutup: new Date().toISOString(),
        modal_awal: activeSession.modal_awal,
        total_penjualan_sistem: activeSession.total_penjualan_sistem,
        cash_sales_total: shiftSummary.cash_sales_total,
        non_cash_total: shiftSummary.non_cash_total,
        cash_in_total: shiftSummary.cash_in_total,
        cash_out_total: shiftSummary.cash_out_total,
        safe_drop_total: shiftSummary.safe_drop_total,
        expected_cash: shiftSummary.expected_cash,
        total_uang_fisik: 0,
        selisih: 0,
        variance_status: 'BALANCED',
        retained_float: 0,
        cash_to_deposit: 0,
        payment_breakdown: shiftSummary.payment_breakdown,
      },
      'bridge',
    );
    setPrintStatus(res.message);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[95dvh] sm:max-h-[90vh]">
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 dark:bg-slate-950 text-white">
          <div className="flex items-center gap-2.5">
            {activeTab === 'open' ? (
              <Banknote className="h-5 w-5 text-emerald-400" />
            ) : activeTab === 'cashflow' ? (
              <Wallet className="h-5 w-5 text-sky-400" />
            ) : (
              <Lock className="h-5 w-5 text-amber-400" />
            )}
            <div>
              <h2 className="font-bold text-base">
                {activeTab === 'open'
                  ? 'Buka Sesi Kasir'
                  : activeTab === 'cashflow'
                    ? 'Kas Masuk / Keluar & Safe Drop Shift'
                    : 'Tutup Sesi & Rekonsiliasi Z-Report Shift'}
              </h2>
              <p className="text-xs text-slate-400">
                Cabang / Outlet: {kodeCabang}
                {activeSession
                  ? ` • Sesi #${activeSession.id_sesi}${formatShiftDuration(activeSession.waktu_buka) ? ` • Aktif ${formatShiftDuration(activeSession.waktu_buka)}` : ''}`
                  : ''}
              </p>
            </div>
          </div>
          {!required && (
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {activeSession && !closeResult && activeTab !== 'open' && (
          <div className="grid grid-cols-2 gap-1.5 p-2 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setActiveTab('cashflow');
                setError(null);
              }}
              className={`rounded-xl py-2 text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                activeTab === 'cashflow'
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
              }`}
            >
              <Wallet className="h-3.5 w-3.5" /> Kas Masuk / Keluar / Safe Drop
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('close');
                setError(null);
              }}
              className={`rounded-xl py-2 text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                activeTab === 'close'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
              }`}
            >
              <Lock className="h-3.5 w-3.5" /> Z-Report &amp; Tutup Shift
            </button>
          </div>
        )}

        <div className="overflow-y-auto flex-1">
          {closeResult ? (
            <div className="p-6 space-y-4">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl px-4 py-3 text-sm font-medium">
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                Sesi kasir #{closeResult.closing_receipt.id_sesi} berhasil ditutup secara atomik.
              </div>

              <div
                id="thermal-receipt-print"
                className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs tabular-nums"
              >
                <div className="text-center border-b border-dashed border-slate-300 dark:border-slate-700 pb-2">
                  <div className="font-bold text-sm">Z-REPORT CLOSING SHIFT KASIR</div>
                  <div className="text-slate-500">
                    {closeResult.closing_receipt.kode_cabang} • {closeResult.closing_receipt.cashier_user_name}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {formatDateTime(closeResult.closing_receipt.waktu_tutup)}
                    {closeResult.closing_receipt.blind_closing_used ? ' • Blind Closing' : ''}
                  </div>
                </div>

                <div className="flex justify-between">
                  <span className="text-slate-500">Modal Awal</span>
                  <span className="font-semibold">{formatCurrency(closeResult.closing_receipt.modal_awal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Penjualan Tunai (Laci)</span>
                  <span className="font-semibold">
                    {formatCurrency(
                      closeResult.closing_receipt.cash_sales_total ??
                        closeResult.closing_receipt.total_penjualan_sistem,
                    )}
                  </span>
                </div>
                {(closeResult.closing_receipt.non_cash_total ?? 0) > 0 && (
                  <div className="flex justify-between text-indigo-600 dark:text-indigo-400">
                    <span>Penjualan Non-Tunai (QRIS/EDC/Transfer/Deduksi)</span>
                    <span className="font-semibold">
                      {formatCurrency(closeResult.closing_receipt.non_cash_total ?? 0)}
                    </span>
                  </div>
                )}
                {(closeResult.closing_receipt.cash_in_total ?? 0) > 0 && (
                  <div className="flex justify-between text-emerald-600">
                    <span>Kas Masuk Shift</span>
                    <span className="font-semibold">
                      +{formatCurrency(closeResult.closing_receipt.cash_in_total ?? 0)}
                    </span>
                  </div>
                )}
                {(closeResult.closing_receipt.cash_out_total ?? 0) > 0 && (
                  <div className="flex justify-between text-rose-600">
                    <span>Kas Keluar / Cash Drop</span>
                    <span className="font-semibold">
                      -{formatCurrency(closeResult.closing_receipt.cash_out_total ?? 0)}
                    </span>
                  </div>
                )}
                {(closeResult.closing_receipt.safe_drop_total ?? 0) > 0 && (
                  <div className="flex justify-between text-amber-700 dark:text-amber-400 text-[11px]">
                    <span>Termasuk Safe Drop (Setor Brankas Tengah Shift)</span>
                    <span className="font-semibold">
                      {formatCurrency(closeResult.closing_receipt.safe_drop_total ?? 0)}
                    </span>
                  </div>
                )}

                <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-2 font-semibold">
                  <span>Kas Tunai Seharusnya di Laci</span>
                  <span>{formatCurrency(closeResult.closing_receipt.expected_cash)}</span>
                </div>
                <div className="flex justify-between font-semibold">
                  <span>Uang Fisik Dihitung</span>
                  <span>{formatCurrency(closeResult.closing_receipt.total_uang_fisik)}</span>
                </div>
                <div className="flex justify-between border-t border-dashed border-slate-300 dark:border-slate-700 pt-2 font-bold text-sm">
                  <span>Selisih Kas ({closeResult.closing_receipt.variance_status})</span>
                  <span
                    className={
                      closeResult.closing_receipt.selisih === 0
                        ? 'text-emerald-600'
                        : closeResult.closing_receipt.selisih > 0
                          ? 'text-indigo-600'
                          : 'text-rose-600'
                    }
                  >
                    {formatCurrency(closeResult.closing_receipt.selisih)}
                  </span>
                </div>

                {(closeResult.closing_receipt.non_cash_reconciliation?.length ?? 0) > 0 && (
                  <div className="border-t border-dashed border-slate-300 dark:border-slate-700 pt-2 space-y-1">
                    <div className="text-[10px] font-bold uppercase text-slate-400">
                      Rekonsiliasi Non-Tunai (Aktual Batch vs Sistem)
                    </div>
                    {closeResult.closing_receipt.non_cash_reconciliation?.map((nc) => (
                      <div key={nc.payment_method} className="flex justify-between text-[11px] gap-2">
                        <span>
                          {payMethodLabel(nc.payment_method)}
                          {nc.ref_note ? ` (${nc.ref_note})` : ''}
                        </span>
                        <span className="font-semibold">
                          {formatCurrency(nc.actual_amount)}
                          {nc.variance !== 0 && (
                            <span className={nc.variance > 0 ? ' text-indigo-600' : ' text-rose-600'}>
                              {' '}
                              (Δ {nc.variance > 0 ? '+' : ''}
                              {formatCurrency(nc.variance)})
                            </span>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="border-t border-slate-200 dark:border-slate-800 pt-2 space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Modal Tinggalan Laci (Shift Berikutnya)</span>
                    <span className="font-semibold">
                      {formatCurrency(closeResult.closing_receipt.retained_float ?? 0)}
                    </span>
                  </div>
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-bold">
                    <span>Total Setoran Brankas / Bank</span>
                    <span>
                      {formatCurrency(
                        closeResult.closing_receipt.cash_to_deposit ??
                          closeResult.closing_receipt.total_uang_fisik,
                      )}
                    </span>
                  </div>
                </div>

                {(closeResult.closing_receipt.variance_reason || closeResult.closing_receipt.verified_by) && (
                  <div className="border-t border-dashed border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 rounded-lg p-2.5 space-y-1 text-[11px]">
                    {closeResult.closing_receipt.variance_reason && (
                      <div>
                        <span className="font-bold text-amber-800 dark:text-amber-300">Alasan Selisih: </span>
                        <span>{closeResult.closing_receipt.variance_reason}</span>
                      </div>
                    )}
                    {closeResult.closing_receipt.verified_by && (
                      <div>
                        <span className="font-bold text-amber-800 dark:text-amber-300">Otorisasi Supervisor: </span>
                        <span>{closeResult.closing_receipt.verified_by}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {printStatus && <p className="text-xs text-slate-500">{printStatus}</p>}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => void handlePrintClosing('bridge')}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 py-2.5 px-3 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5"
                >
                  <Printer className="h-4 w-4 text-emerald-600" />
                  Print Bridge
                </button>
                <button
                  type="button"
                  onClick={() => void handlePrintClosing('bluetooth')}
                  className="rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 py-2.5 px-3 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5"
                >
                  <Bluetooth className="h-4 w-4 text-sky-500" />
                  Cetak BT
                </button>
                <button
                  type="button"
                  onClick={onSuccess}
                  className="rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 text-white py-2.5 px-3 text-xs sm:text-sm font-semibold"
                >
                  Selesai
                </button>
              </div>
            </div>
          ) : activeTab === 'cashflow' ? (
            <div className="p-6 space-y-5">
              {drawerLimitExceeded && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200">
                    <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                    <div>
                      <div className="font-bold">Batas Aman Kas Laci Tercapai ({formatCurrency(cashDrawerLimit)})</div>
                      <div className="text-[11px]">
                        Segera lakukan <strong>Safe Drop (Setor Brankas)</strong> bersama Supervisor untuk menjaga keamanan kasir.
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCfMode('SAFE_DROP');
                      setCfCategory('Safe Drop (Setor Brankas)');
                    }}
                    className="rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 font-bold text-[11px]"
                  >
                    Pilih Safe Drop
                  </button>
                </div>
              )}

              {error && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 font-semibold">
                  {error}
                </div>
              )}
              {cfSavedMsg && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
                  {cfSavedMsg}
                </div>
              )}

              <form onSubmit={handleSaveCashFlow} className="space-y-3.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCfMode('SAFE_DROP');
                      setCfCategory('Safe Drop (Setor Brankas)');
                    }}
                    className={`rounded-xl border-2 py-2.5 px-3 font-bold flex items-center justify-center gap-1.5 transition ${
                      cfMode === 'SAFE_DROP'
                        ? 'bg-amber-500 text-slate-950 border-amber-500'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <ShieldCheck className="h-4 w-4" /> Safe Drop (Brankas)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCfMode('KELUAR');
                      setCfCategory('Petty Cash / Operasional');
                    }}
                    className={`rounded-xl border-2 py-2.5 px-3 font-bold flex items-center justify-center gap-1.5 transition ${
                      cfMode === 'KELUAR'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <ArrowUpCircle className="h-4 w-4" /> Kas Keluar (Petty)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCfMode('MASUK');
                      setCfCategory('Tambah Uang Pecahan / Modal');
                    }}
                    className={`rounded-xl border-2 py-2.5 px-3 font-bold flex items-center justify-center gap-1.5 transition ${
                      cfMode === 'MASUK'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <ArrowDownCircle className="h-4 w-4" /> Kas Masuk / Pecahan
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Kategori</label>
                    <select
                      value={cfCategory}
                      onChange={(e) => setCfCategory(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                    >
                      {cfMode === 'SAFE_DROP' ? (
                        <>
                          <option value="Safe Drop (Setor Brankas)">Safe Drop (Setor Brankas)</option>
                          <option value="Safe Drop (Setor Bank)">Safe Drop (Setor Bank / Pick-Up)</option>
                        </>
                      ) : cfMode === 'KELUAR' ? (
                        <>
                          <option value="Petty Cash / Operasional">Petty Cash / Operasional</option>
                          <option value="Ongkir / Kurir">Ongkir / Kurir</option>
                          <option value="Perlengkapan Toko">Perlengkapan Toko (Plastik/Kertas)</option>
                        </>
                      ) : (
                        <>
                          <option value="Tambah Uang Pecahan / Modal">Tambah Uang Pecahan / Modal</option>
                          <option value="Titipan Kas">Titipan Kas Lainnya</option>
                        </>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Nominal (Rp) *</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={cfAmount}
                      onChange={(e) => setCfAmount(e.target.value)}
                      placeholder={cfMode === 'SAFE_DROP' ? '1000000' : '50000'}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-bold text-right tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Keterangan</label>
                  <input
                    type="text"
                    value={cfNote}
                    onChange={(e) => setCfNote(e.target.value)}
                    placeholder={
                      cfMode === 'SAFE_DROP'
                        ? 'Contoh: Setor brankas shift siang (amplop #1)'
                        : 'Contoh: Beli kantong belanja / tambahan uang receh'
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  />
                </div>

                {cfNeedsSupervisorPin && (
                  <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3.5 space-y-2">
                    <div className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                      <KeyRound className="h-3.5 w-3.5 text-amber-600" />
                      {cfMode === 'SAFE_DROP'
                        ? 'Otorisasi PIN 6-Digit Supervisor (Wajib untuk Safe Drop)'
                        : `Otorisasi PIN 6-Digit Supervisor (Kas Keluar >= ${formatCurrency(cashOutPinThreshold)})`}
                    </div>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={cfSupervisorPin}
                      onChange={(e) => setCfSupervisorPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="••••••"
                      className="w-full max-w-[200px] rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono font-bold tracking-[0.35em] text-center text-sm"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className={`w-full rounded-xl disabled:opacity-50 py-2.5 font-bold ${
                    cfMode === 'SAFE_DROP'
                      ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                      : 'bg-sky-600 hover:bg-sky-700 text-white'
                  }`}
                >
                  {loading
                    ? 'Menyimpan...'
                    : cfMode === 'SAFE_DROP'
                      ? 'Konfirmasi & Catat Safe Drop'
                      : `Catat Kas ${cfMode === 'MASUK' ? 'Masuk' : 'Keluar'}`}
                </button>
              </form>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap justify-between gap-2 text-[11px] font-bold text-slate-500">
                  <span>Mutasi Arus Kas Shift Ini</span>
                  <span className="tabular-nums">
                    Masuk: {formatCurrency(shiftSummary?.cash_in_total ?? 0)} | Keluar:{' '}
                    {formatCurrency(shiftSummary?.cash_out_total ?? 0)} | Safe Drop:{' '}
                    {formatCurrency(shiftSummary?.safe_drop_total ?? 0)}
                  </span>
                </div>
                <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {(shiftSummary?.cash_flows ?? []).length === 0 ? (
                    <div className="p-4 text-center text-slate-400">Belum ada kas masuk/keluar pada shift ini.</div>
                  ) : (
                    (shiftSummary?.cash_flows ?? []).map((cf) => (
                      <div key={cf.id_arus} className="px-3.5 py-2 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                cf.is_safe_drop
                                  ? 'bg-amber-100 text-amber-800'
                                  : cf.jenis_transaksi === 'MASUK'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {cf.is_safe_drop ? 'SAFE DROP' : cf.jenis_transaksi}
                            </span>
                            <span>{cf.kategori}</span>
                            {cf.verified_by && (
                              <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                                • SPV: {cf.verified_by}
                              </span>
                            )}
                          </div>
                          {cf.keterangan && <div className="text-[11px] text-slate-400">{cf.keterangan}</div>}
                        </div>
                        <div className="font-bold tabular-nums">
                          {cf.jenis_transaksi === 'MASUK' ? '+' : '-'}
                          {formatCurrency(cf.jumlah)}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {error && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              {activeTab === 'open' && todayEODLocked && (
                <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3.5 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
                  <Lock className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                  <div>
                    <div className="font-bold">EOD Harian Outlet {kodeCabang} Sudah Dikunci</div>
                    <div className="text-[11px]">
                      Penutupan harian (End of Day) tanggal bisnis hari ini sudah difinalisasi. Pembukaan shift baru untuk hari ini tidak diizinkan.
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'open' && lastClosedShift && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div className="text-emerald-900 dark:text-emerald-200">
                    <div className="font-bold">
                      Serah Terima Kas Laci (Shift #{lastClosedShift.id_sesi} • {lastClosedShift.cashier_name})
                    </div>
                    <div className="text-[11px] tabular-nums">
                      Modal tinggalan laci terakhir:{' '}
                      <strong>{formatCurrency(lastClosedShift.retained_float)}</strong>
                      {lastClosedShift.waktu_tutup ? ` • Tutup ${formatDateTime(lastClosedShift.waktu_tutup)}` : ''}
                    </div>
                  </div>
                  {lastClosedShift.retained_float > 0 && (
                    <button
                      type="button"
                      onClick={() => setAmount(String(Math.round(lastClosedShift.retained_float)))}
                      className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 text-[11px] font-bold shrink-0"
                    >
                      Gunakan Nominal Ini
                    </button>
                  )}
                </div>
              )}

              {activeTab === 'close' && drawerLimitExceeded && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs flex items-center justify-between gap-2">
                  <span className="text-amber-900 dark:text-amber-200 font-semibold">
                    Kas laci melampaui batas aman ({formatCurrency(cashDrawerLimit)}). Pertimbangkan setor brankas terlebih dahulu.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('cashflow');
                      setCfMode('SAFE_DROP');
                      setCfCategory('Safe Drop (Setor Brankas)');
                    }}
                    className="shrink-0 rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-2.5 py-1 text-[11px] font-bold"
                  >
                    Safe Drop
                  </button>
                </div>
              )}

              {activeTab === 'close' && (offlineQueueCount > 0 || heldTxCount > 0) && (
                <div className="space-y-2">
                  {offlineQueueCount > 0 && (
                    <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-start gap-2 text-rose-800 dark:text-rose-200">
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-bold">{offlineQueueCount} Transaksi Offline Belum Tersinkron</div>
                          <div className="text-[11px]">
                            Sinkronkan antrean offline terlebih dahulu sebelum menutup shift.
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={syncingOffline}
                        onClick={() => void handleSyncOfflineNow()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white px-3 py-1.5 font-bold text-[11px]"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${syncingOffline ? 'animate-spin' : ''}`} />
                        {syncingOffline ? 'Menyinkronkan...' : 'Sync Sekarang'}
                      </button>
                    </div>
                  )}

                  {heldTxCount > 0 && (
                    <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3.5 text-xs space-y-2">
                      <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200">
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                        <div>
                          <div className="font-bold">Terdapat {heldTxCount} Transaksi Hold (Parkir) pada Shift Ini Belum Selesai</div>
                          <div className="text-[11px]">
                            {blockCloseIfHeld
                              ? 'Kebijakan POS memblokir tutup shift selama masih ada nota Hold. Tutup modal ini lalu buka menu Recall/Hold.'
                              : 'Disarankan menyelesaikan nota Hold terlebih dahulu sebelum menutup shift.'}
                          </div>
                        </div>
                      </div>
                      {blockCloseIfHeld && canSelfApprove && (
                        <label className="inline-flex items-center gap-2 text-[11px] font-bold text-amber-900 dark:text-amber-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={forceIgnoreHeld}
                            onChange={(e) => setForceIgnoreHeld(e.target.checked)}
                            className="h-3.5 w-3.5 rounded border-amber-400 text-amber-600"
                          />
                          Override Admin/SPV: Izinkan tutup shift meski masih ada transaksi Hold
                        </label>
                      )}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'close' && activeSession && (
                isBlindHidden ? (
                  <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 p-4 text-xs space-y-2">
                    <div className="flex items-center gap-2 font-bold text-indigo-900 dark:text-indigo-200">
                      <EyeOff className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      Mode Blind Closing Aktif (Anti-Fraud)
                    </div>
                    <p className="text-[11px] text-indigo-800/80 dark:text-indigo-300 leading-relaxed">
                      Ekspektasi kas dan rincian penjualan sistem disembunyikan sementara. Hitung fisik uang laci serta
                      total batch EDC/QRIS secara objektif sebelum submit.
                    </p>
                    <div className="flex flex-wrap justify-between gap-2 pt-1.5 border-t border-indigo-200/70 dark:border-indigo-800/70 text-[11px] tabular-nums">
                      <span>Waktu Buka: <strong className="font-mono">{formatDateTime(activeSession.waktu_buka)}</strong></span>
                      <span>Modal Awal: <strong>{formatCurrency(activeSession.modal_awal)}</strong></span>
                      <span>Toleransi Selisih: <strong>{formatCurrency(varianceTolerance)}</strong></span>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 text-xs space-y-2 tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Waktu Buka Shift</span>
                      <span className="font-mono">{formatDateTime(activeSession.waktu_buka)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Modal Awal</span>
                      <span className="font-semibold">{formatCurrency(activeSession.modal_awal)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Penjualan Tunai (Masuk Laci)</span>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        +{formatCurrency(shiftSummary?.cash_sales_total ?? activeSession.total_penjualan_sistem)}
                      </span>
                    </div>
                    {(shiftSummary?.non_cash_total ?? 0) > 0 && (
                      <div className="flex justify-between">
                        <span className="text-slate-500">Penjualan Non-Tunai (QRIS / EDC / Transfer / Deduksi)</span>
                        <span className="font-semibold text-indigo-700 dark:text-indigo-400">
                          {formatCurrency(shiftSummary?.non_cash_total ?? 0)}
                        </span>
                      </div>
                    )}
                    {(shiftSummary?.cash_in_total ?? 0) > 0 && (
                      <div className="flex justify-between text-emerald-600">
                        <span>Kas Masuk Shift</span>
                        <span className="font-semibold">+{formatCurrency(shiftSummary?.cash_in_total ?? 0)}</span>
                      </div>
                    )}
                    {(shiftSummary?.cash_out_total ?? 0) > 0 && (
                      <div className="flex justify-between text-rose-600">
                        <span>Kas Keluar / Cash Drop</span>
                        <span className="font-semibold">-{formatCurrency(shiftSummary?.cash_out_total ?? 0)}</span>
                      </div>
                    )}
                    {(shiftSummary?.safe_drop_total ?? 0) > 0 && (
                      <div className="flex justify-between text-amber-700 dark:text-amber-400 text-[11px]">
                        <span>Termasuk Safe Drop (Setor Brankas)</span>
                        <span className="font-semibold">{formatCurrency(shiftSummary?.safe_drop_total ?? 0)}</span>
                      </div>
                    )}

                    <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-2 font-bold text-sm">
                      <span>Kas Tunai Diharapkan di Laci</span>
                      <span className="text-indigo-700 dark:text-indigo-400">{formatCurrency(expectedCashLive)}</span>
                    </div>

                    {shiftSummary && (
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-dashed border-slate-200 dark:border-slate-800">
                        <span className="text-[11px] text-slate-400">
                          {printStatus || 'Butuh cek kas sementara sebelum tutup shift?'}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handlePrintXReport()}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:text-slate-200 shrink-0"
                        >
                          <Printer className="h-3 w-3 text-indigo-500" /> Cetak X-Report
                        </button>
                      </div>
                    )}

                    {liveVariance !== null && (
                      <div className="flex justify-between text-xs font-bold pt-1">
                        <span>Estimasi Selisih Kas</span>
                        <span
                          className={
                            liveVariance === 0
                              ? 'text-emerald-600'
                              : Math.abs(liveVariance) <= varianceTolerance
                                ? 'text-amber-600'
                                : 'text-rose-600'
                          }
                        >
                          {liveVariance > 0 ? '+' : ''}
                          {formatCurrency(liveVariance)} (Toleransi: {formatCurrency(varianceTolerance)})
                        </span>
                      </div>
                    )}
                  </div>
                )
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    {activeTab === 'open' ? 'Modal Awal Kasir (Rp)' : 'Total Uang Fisik di Laci (Rp)'}
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowDenomCalc((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    <Calculator className="h-3.5 w-3.5" />
                    {showDenomCalc ? 'Sembunyikan Hitung Pecahan' : 'Kalkulator Pecahan Uang'}
                  </button>
                </div>
                <input
                  type="number"
                  min="0"
                  step="100"
                  autoFocus
                  required
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    if (varianceApprovalPrompt) setVarianceApprovalPrompt(null);
                  }}
                  placeholder="0"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-lg font-bold tabular-nums focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none"
                />
              </div>

              {showDenomCalc && (
                <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/25 p-3 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-bold text-indigo-800 dark:text-indigo-300">
                    <span>Kalkulator Pecahan Uang ({activeTab === 'open' ? 'Modal Awal' : 'Fisik Laci'})</span>
                    <div className="flex items-center gap-2.5">
                      <span>Total: {formatCurrency(denomTotal)}</span>
                      {denomTotal > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setDenomCounts({});
                            setAmount('');
                          }}
                          className="text-[10px] underline text-slate-500 hover:text-rose-600"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                    {DENOMINATIONS.map((d) => (
                      <div
                        key={d}
                        className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-2"
                      >
                        <div className="text-[10px] font-bold text-slate-500">{formatCurrency(d)}</div>
                        <input
                          type="number"
                          min={0}
                          value={denomCounts[d] ?? ''}
                          onChange={(e) => applyDenomCount(d, Number(e.target.value))}
                          placeholder={d >= 1000 ? '0 lbr' : '0 koin'}
                          className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-right font-mono font-bold text-xs"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Paket 2: Panel Rekonsiliasi Non-Tunai (EDC / QRIS / Transfer / Deduksi) */}
              {activeTab === 'close' && activeSession && (
                <div className="rounded-xl border border-sky-200 dark:border-sky-900/70 bg-sky-50/40 dark:bg-sky-950/20 p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <div className="font-bold text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
                      <CreditCard className="h-4 w-4 text-sky-600" />
                      Rekonsiliasi Non-Tunai (Struk Batch EDC / Mutasi QRIS)
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowNonCashRecon((v) => !v)}
                      className="text-[11px] font-bold text-sky-700 dark:text-sky-400 hover:underline"
                    >
                      {showNonCashRecon ? 'Sembunyikan' : 'Input Aktual Non-Tunai'}
                    </button>
                  </div>

                  {showNonCashRecon && (
                    <div className="space-y-2">
                      {nonCashDisplayMethods.map((method) => {
                        const sysRow = nonCashSystemRows.find((r) => r.payment_method.toLowerCase() === method);
                        const entry = nonCashInputs[method] ?? { actual: '', ref: '' };
                        const actualNum = entry.actual.trim() === '' ? null : Number(entry.actual);
                        const ncVar =
                          !isBlindHidden && sysRow && actualNum !== null && Number.isFinite(actualNum)
                            ? Math.round((actualNum - sysRow.total_amount) * 100) / 100
                            : null;
                        return (
                          <div
                            key={method}
                            className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                          >
                            <div className="sm:col-span-4">
                              <div className="font-bold text-slate-800 dark:text-slate-100">
                                {payMethodLabel(method)}
                              </div>
                              {!isBlindHidden && sysRow && (
                                <div className="text-[10px] text-slate-500 tabular-nums">
                                  Sistem: {formatCurrency(sysRow.total_amount)} ({sysRow.tx_count} trx)
                                </div>
                              )}
                            </div>
                            <div className="sm:col-span-4">
                              <input
                                type="number"
                                min="0"
                                step="100"
                                value={entry.actual}
                                onChange={(e) =>
                                  setNonCashInputs((prev) => ({
                                    ...prev,
                                    [method]: { ...(prev[method] ?? { actual: '', ref: '' }), actual: e.target.value },
                                  }))
                                }
                                placeholder="Total aktual (Rp)"
                                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-right font-mono font-bold tabular-nums"
                              />
                            </div>
                            <div className="sm:col-span-4">
                              <input
                                type="text"
                                value={entry.ref}
                                onChange={(e) =>
                                  setNonCashInputs((prev) => ({
                                    ...prev,
                                    [method]: { ...(prev[method] ?? { actual: '', ref: '' }), ref: e.target.value },
                                  }))
                                }
                                placeholder="No. Batch EDC / Catatan"
                                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-[11px]"
                              />
                              {ncVar !== null && ncVar !== 0 && (
                                <div
                                  className={`text-[10px] font-bold mt-0.5 tabular-nums ${
                                    ncVar > 0 ? 'text-indigo-600' : 'text-rose-600'
                                  }`}
                                >
                                  Selisih: {ncVar > 0 ? '+' : ''}
                                  {formatCurrency(ncVar)}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'close' && activeSession && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-3.5 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="font-bold text-slate-700 dark:text-slate-200">
                      Modal Tinggalan di Laci untuk Shift Berikutnya (Rp)
                    </label>
                    {activeSession.modal_awal > 0 && (
                      <button
                        type="button"
                        onClick={() => setRetainedFloat(String(activeSession.modal_awal))}
                        className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        Sama dgn Modal Awal ({formatCurrency(activeSession.modal_awal)})
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                    <input
                      type="number"
                      min="0"
                      step="100"
                      value={retainedFloat}
                      onChange={(e) => setRetainedFloat(e.target.value)}
                      placeholder="0"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono font-bold text-right tabular-nums"
                    />
                    <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-2 flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                        Setoran Brankas:
                      </span>
                      <span className="font-extrabold text-sm text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatCurrency(cashToDepositPreview)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {showVarianceApprovalBox && (
                <div className="rounded-xl border-2 border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-4 space-y-3 text-xs">
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-extrabold text-amber-950 dark:text-amber-200">
                        Otorisasi Selisih Kas Diperlukan (Melebihi Toleransi {formatCurrency(varianceTolerance)})
                      </div>
                      <p className="text-[11px] text-amber-900/80 dark:text-amber-300 mt-0.5">
                        {varianceApprovalPrompt && typeof varianceApprovalPrompt.selisih === 'number' ? (
                          <>
                            Ekspektasi sistem{' '}
                            <strong>{formatCurrency(varianceApprovalPrompt.expected_cash ?? 0)}</strong> vs fisik{' '}
                            <strong>{formatCurrency(varianceApprovalPrompt.physical_cash ?? 0)}</strong> → Selisih{' '}
                            <strong className="text-rose-700 dark:text-rose-400">
                              {formatCurrency(varianceApprovalPrompt.selisih)}
                            </strong>
                            .
                          </>
                        ) : (
                          <>
                            Estimasi selisih{' '}
                            <strong className="text-rose-700 dark:text-rose-400">
                              {formatCurrency(liveVariance ?? 0)}
                            </strong>
                            . Isi alasan selisih{canSelfApprove ? '' : ' dan minta Supervisor memasukkan PIN 6 digit'}.
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-800 dark:text-slate-200 mb-1">
                      Alasan / Catatan Selisih Kas *
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={varianceReason}
                      onChange={(e) => setVarianceReason(e.target.value)}
                      placeholder="Contoh: Salah input metode bayar QRIS terklik Tunai pada faktur terakhir"
                      className="w-full rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                    />
                  </div>

                  {!canSelfApprove && (
                    <div>
                      <label className="block font-bold text-slate-800 dark:text-slate-200 mb-1 inline-flex items-center gap-1.5">
                        <KeyRound className="h-3.5 w-3.5 text-amber-600" />
                        PIN 6-Digit Supervisor / Admin *
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={supervisorPin}
                        onChange={(e) => setSupervisorPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="••••••"
                        className="w-full max-w-[200px] rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono font-bold tracking-[0.35em] text-center text-sm"
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="flex gap-2.5 pt-2">
                {!required && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  disabled={loading || isBlockedByHeld || isBlockedByOffline || (activeTab === 'open' && todayEODLocked)}
                  className={`flex-1 rounded-xl py-2.5 px-3 text-sm font-semibold shadow-sm inline-flex items-center justify-center gap-2 transition ${
                    isBlockedByOffline || isBlockedByHeld
                      ? 'bg-slate-300 dark:bg-slate-800 text-slate-600 dark:text-slate-400 cursor-not-allowed border border-slate-400/50 dark:border-slate-700'
                      : 'bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white'
                  }`}
                >
                  {(isBlockedByOffline || isBlockedByHeld) && <Lock className="h-4 w-4 shrink-0" />}
                  {loading
                    ? 'Menyimpan...'
                    : isBlockedByOffline
                      ? `Terkunci — Sync ${offlineQueueCount} Transaksi Offline Dulu`
                      : isBlockedByHeld
                        ? `Terkunci — Selesaikan ${heldTxCount} Nota Hold Dulu`
                        : activeTab === 'open'
                          ? 'Buka Sesi & Mulai Kasir'
                          : showVarianceApprovalBox
                            ? 'Otorisasi & Tutup Shift'
                            : 'Tutup Sesi & Cetak Z-Report'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}