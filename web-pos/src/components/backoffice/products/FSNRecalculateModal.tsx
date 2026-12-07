import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Eye,
  Lock,
  Play,
  RotateCcw,
  Save,
  Sliders,
  X,
} from 'lucide-react';
import {
  backofficeApi,
  type FSNConfig,
  type FSNRecalculateResult,
} from '../../../lib/backofficeApi';
import { APIError } from '../../../lib/api';
import { formatCurrency } from '../../../lib/format';
import { getStockClassificationMeta } from '../../../lib/stockClassification';

const DEFAULT_FSN_CONFIG: FSNConfig = {
  short_window_days: 180,
  long_window_days: 365,
  new_arrival_days: 90,
  fast_min_qty_short: 25,
  fast_min_qty_freq: 15,
  fast_min_tx_short: 8,
  fast_min_qty_long: 40,
  fast_min_active_months: 5,
  fast_min_qty_recent: 5,
  regular_min_qty_short: 4,
  regular_min_tx_short: 3,
  regular_min_qty_long: 8,
  regular_min_active_months: 4,
  limited_keywords:
    'limited,edisi terbatas,eksklusif,exclusive,exlusive,special edition,signature,ramadhan,ramadan',
  new_arrival_code_prefixes: 'PT3026',
  respect_manual_lock: true,
};

interface FSNRecalculateModalProps {
  open: boolean;
  onClose: () => void;
  onApplied: (msg: string) => void;
}

export function FSNRecalculateModal({ open, onClose, onApplied }: FSNRecalculateModalProps) {
  const [cfg, setCfg] = useState<FSNConfig>(DEFAULT_FSN_CONFIG);
  const [overrideLocked, setOverrideLocked] = useState(false);
  const [preview, setPreview] = useState<FSNRecalculateResult | null>(null);
  const [busy, setBusy] = useState<'save' | 'preview' | 'apply' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const configQ = useQuery({
    queryKey: ['bo-fsn-config'],
    queryFn: backofficeApi.getFSNConfig,
    enabled: open,
    staleTime: 0,
  });

  useEffect(() => {
    if (configQ.data?.config) {
      setCfg(configQ.data.config);
      setPreview(null);
      setFeedback(null);
      setOverrideLocked(false);
    }
  }, [configQ.data]);

  if (!open) return null;

  const setNum = (key: keyof FSNConfig, raw: string) => {
    const val = Number(raw);
    setCfg((prev) => ({ ...prev, [key]: Number.isFinite(val) ? val : 0 }));
  };

  const handleSaveConfig = async () => {
    setBusy('save');
    setFeedback(null);
    try {
      const saved = await backofficeApi.saveFSNConfig(cfg);
      setCfg(saved);
      setFeedback({ type: 'ok', text: 'Parameter FSN dinamis berhasil disimpan untuk tenant ini.' });
      void configQ.refetch();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal menyimpan parameter FSN.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleSimulate = async () => {
    setBusy('preview');
    setFeedback(null);
    try {
      const res = await backofficeApi.recalculateFSN({
        dry_run: true,
        override_locked: overrideLocked,
        config: cfg,
      });
      setPreview(res);
      setFeedback({
        type: 'ok',
        text: `Simulasi selesai (acuan transaksi s/d ${res.reference_date}): ${res.changed_count} dari ${res.total_skus} SKU akan berubah klasifikasi (${res.skipped_locked} SKU terkunci manual dipertahankan).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal menjalankan simulasi FSN.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleApply = async () => {
    setBusy('apply');
    setFeedback(null);
    try {
      const res = await backofficeApi.recalculateFSN({
        dry_run: false,
        override_locked: overrideLocked,
        save_config: true,
        config: cfg,
      });
      setPreview(res);
      void configQ.refetch();
      onApplied(
        `Rekalibrasi FSN diterapkan (acuan s/d ${res.reference_date}): ${res.changed_count} SKU diperbarui, ${res.skipped_locked} SKU terkunci manual dipertahankan.`,
      );
      onClose();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal menerapkan klasifikasi FSN.',
      });
    } finally {
      setBusy(null);
    }
  };

  const summaryBefore = preview?.before_summary ?? configQ.data?.current_summary ?? [];
  const summaryAfter = preview?.after_summary ?? null;
  const totalSKUs = preview?.total_skus ?? configQ.data?.total_skus ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Pengaturan &amp; Rekalibrasi Klasifikasi FSN Dinamis
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Ubah ambang batas pergerakan stok, jalankan simulasi sebelum menerapkan, dan lindungi SKU yang dikunci manual.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-500"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {configQ.isLoading ? (
            <div className="py-10 text-center text-slate-500">Memuat parameter FSN &amp; statistik katalog...</div>
          ) : (
            <>
              {/* Audit Bar */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-300">
                  <span>
                    Total Katalog: <b className="text-slate-900 dark:text-white">{totalSKUs} SKU</b>
                  </span>
                  <span>
                    Terkunci Manual:{' '}
                    <b className="text-amber-700 dark:text-amber-400">
                      {configQ.data?.total_locked_skus ?? 0} SKU
                    </b>
                  </span>
                  {configQ.data?.reference_date && (
                    <span>
                      Acuan Penjualan s/d: <b className="font-mono">{configQ.data.reference_date}</b>
                    </span>
                  )}
                </div>
                {cfg.last_recalibrated_at && (
                  <span className="text-[10.5px] text-slate-400">
                    Rekalibrasi terakhir:{' '}
                    <b>{new Date(cfg.last_recalibrated_at).toLocaleString('id-ID')}</b>
                    {cfg.last_recalibrated_by ? ` (${cfg.last_recalibrated_by})` : ''}
                  </span>
                )}
              </div>

              {feedback && (
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold border ${
                    feedback.type === 'ok'
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              {/* Parameter Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Periode & Atribut */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                      <Sliders className="h-3.5 w-3.5 text-indigo-600" />
                      1. Jendela Analisa &amp; Atribut Khusus
                    </span>
                    <button
                      type="button"
                      onClick={() => setCfg((prev) => ({ ...DEFAULT_FSN_CONFIG, config_id: prev.config_id }))}
                      className="inline-flex items-center gap-1 text-[10.5px] font-bold text-slate-500 hover:text-indigo-600"
                    >
                      <RotateCcw className="h-3 w-3" /> Default
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                        Window Pendek (Hari)
                      </label>
                      <input
                        type="number"
                        min={7}
                        max={730}
                        value={cfg.short_window_days}
                        onChange={(e) => setNum('short_window_days', e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-right font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                        Window Panjang (Hari)
                      </label>
                      <input
                        type="number"
                        min={30}
                        max={1825}
                        value={cfg.long_window_days}
                        onChange={(e) => setNum('long_window_days', e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-right font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                        Usia New Arrival (Hari)
                      </label>
                      <input
                        type="number"
                        min={7}
                        max={365}
                        value={cfg.new_arrival_days}
                        onChange={(e) => setNum('new_arrival_days', e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-right font-bold"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                      Kata Kunci Nama untuk <span className="text-purple-600 dark:text-purple-400">LIMITED_EDITION</span> (pisah koma)
                    </label>
                    <input
                      value={cfg.limited_keywords}
                      onChange={(e) => setCfg({ ...cfg, limited_keywords: e.target.value })}
                      placeholder="limited,eksklusif,signature,ramadhan"
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs"
                    />
                  </div>

                  <div>
                    <label className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                      Prefix Kode Produk untuk <span className="text-sky-600 dark:text-sky-400">NEW_ARRIVAL</span> (pisah koma, opsional)
                    </label>
                    <input
                      value={cfg.new_arrival_code_prefixes}
                      onChange={(e) => setCfg({ ...cfg, new_arrival_code_prefixes: e.target.value.toUpperCase() })}
                      placeholder="PT3026, PT3027"
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono uppercase text-xs"
                    />
                  </div>
                </div>

                {/* Threshold Fast Moving & Regular */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
                  <div className="font-bold text-slate-800 dark:text-slate-100">
                    2. Ambang Batas FAST_MOVING &amp; REGULAR
                  </div>

                  {/* Fast Moving */}
                  <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-900/60 p-2.5 space-y-2">
                    <div className="text-[10.5px] font-extrabold text-emerald-800 dark:text-emerald-300">
                      FAST_MOVING (Cocok salah satu kondisi di bawah)
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-[10px] text-slate-600 dark:text-slate-400">
                          Min Qty {cfg.short_window_days}h
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={cfg.fast_min_qty_short}
                          onChange={(e) => setNum('fast_min_qty_short', e.target.value)}
                          className="mt-0.5 w-full rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 px-2 py-1 text-right font-bold"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-600 dark:text-slate-400">
                          Qty+Freq ({cfg.short_window_days}h)
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={cfg.fast_min_qty_freq}
                          onChange={(e) => setNum('fast_min_qty_freq', e.target.value)}
                          className="mt-0.5 w-full rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 px-2 py-1 text-right font-bold"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-600 dark:text-slate-400">
                          &amp; Min Nota {cfg.short_window_days}h
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={cfg.fast_min_tx_short}
                          onChange={(e) => setNum('fast_min_tx_short', e.target.value)}
                          className="mt-0.5 w-full rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 px-2 py-1 text-right font-bold"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-[10px] text-slate-600 dark:text-slate-400">
                          Min Qty {cfg.long_window_days}h
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={cfg.fast_min_qty_long}
                          onChange={(e) => setNum('fast_min_qty_long', e.target.value)}
                          className="mt-0.5 w-full rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 px-2 py-1 text-right font-bold"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-600 dark:text-slate-400">
                          &amp; Bulan Aktif
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={cfg.fast_min_active_months}
                          onChange={(e) => setNum('fast_min_active_months', e.target.value)}
                          className="mt-0.5 w-full rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 px-2 py-1 text-right font-bold"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-600 dark:text-slate-400">
                          &amp; Qty Terkini
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={cfg.fast_min_qty_recent}
                          onChange={(e) => setNum('fast_min_qty_recent', e.target.value)}
                          className="mt-0.5 w-full rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 px-2 py-1 text-right font-bold"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Regular */}
                  <div className="rounded-lg bg-indigo-50/70 dark:bg-indigo-950/25 border border-indigo-200/80 dark:border-indigo-900/60 p-2.5 space-y-2">
                    <div className="text-[10.5px] font-extrabold text-indigo-800 dark:text-indigo-300">
                      REGULAR — Eligible Diskon Karyawan 40%/30% (Cocok salah satu)
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      <div>
                        <label className="text-[10px] text-slate-600 dark:text-slate-400">
                          Qty {cfg.short_window_days}h
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={cfg.regular_min_qty_short}
                          onChange={(e) => setNum('regular_min_qty_short', e.target.value)}
                          className="mt-0.5 w-full rounded-lg border border-indigo-300 dark:border-indigo-800 bg-white dark:bg-slate-900 px-2 py-1 text-right font-bold"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-600 dark:text-slate-400">
                          Nota {cfg.short_window_days}h
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={cfg.regular_min_tx_short}
                          onChange={(e) => setNum('regular_min_tx_short', e.target.value)}
                          className="mt-0.5 w-full rounded-lg border border-indigo-300 dark:border-indigo-800 bg-white dark:bg-slate-900 px-2 py-1 text-right font-bold"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-600 dark:text-slate-400">
                          Qty {cfg.long_window_days}h
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={cfg.regular_min_qty_long}
                          onChange={(e) => setNum('regular_min_qty_long', e.target.value)}
                          className="mt-0.5 w-full rounded-lg border border-indigo-300 dark:border-indigo-800 bg-white dark:bg-slate-900 px-2 py-1 text-right font-bold"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-600 dark:text-slate-400">
                          Bulan Aktif
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={cfg.regular_min_active_months}
                          onChange={(e) => setNum('regular_min_active_months', e.target.value)}
                          className="mt-0.5 w-full rounded-lg border border-indigo-300 dark:border-indigo-800 bg-white dark:bg-slate-900 px-2 py-1 text-right font-bold"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Lock Policy */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 px-3.5 py-2.5">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfg.respect_manual_lock}
                    onChange={(e) => setCfg({ ...cfg, respect_manual_lock: e.target.checked })}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <Lock className="h-3.5 w-3.5 text-amber-600" />
                  Hormati Kunci Manual (produk yang diubah manual di Master Produk tidak ditimpa)
                </label>
                <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-rose-700 dark:text-rose-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={overrideLocked}
                    onChange={(e) => setOverrideLocked(e.target.checked)}
                    className="rounded border-rose-300 text-rose-600"
                  />
                  Paksa timpa juga SKU terkunci (reset semua ke FSN otomatis)
                </label>
              </div>

              {/* Distribution Summary Table */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <span className="font-bold text-slate-800 dark:text-slate-100">
                    {summaryAfter ? 'Perbandingan Distribusi (Saat Ini vs Hasil Simulasi)' : 'Distribusi Klasifikasi Saat Ini'}
                  </span>
                  {preview && (
                    <span className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                      {preview.changed_count} SKU akan berubah
                    </span>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-[10.5px] uppercase text-slate-500">
                        <th className="py-2 px-3">Klasifikasi</th>
                        <th className="py-2 px-3 text-right">Saat Ini</th>
                        {summaryAfter && <th className="py-2 px-3 text-right">Hasil Simulasi</th>}
                        {summaryAfter && <th className="py-2 px-3 text-right">Selisih</th>}
                        <th className="py-2 px-3 text-right">Qty {cfg.short_window_days}h</th>
                        <th className="py-2 px-3 text-right">Omzet Historis</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 tabular-nums">
                      {summaryBefore.map((b) => {
                        const meta = getStockClassificationMeta(b.classification);
                        const after = summaryAfter?.find((x) => x.classification === b.classification);
                        const delta = after ? after.sku_count - b.sku_count : 0;
                        return (
                          <tr key={b.classification} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                            <td className="py-2 px-3">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-bold ${meta.badgeClass}`}
                              >
                                {meta.shortLabel}
                              </span>
                              {b.locked_count > 0 && (
                                <span className="ml-1.5 text-[10px] text-amber-600 dark:text-amber-400 font-semibold">
                                  ({b.locked_count} terkunci)
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right font-bold">
                              {b.sku_count}{' '}
                              <span className="text-[10px] font-normal text-slate-400">
                                ({totalSKUs > 0 ? ((b.sku_count * 100) / totalSKUs).toFixed(1) : '0.0'}%)
                              </span>
                            </td>
                            {summaryAfter && (
                              <td className="py-2 px-3 text-right font-extrabold text-indigo-700 dark:text-indigo-300">
                                {after?.sku_count ?? 0}{' '}
                                <span className="text-[10px] font-normal text-slate-400">
                                  ({totalSKUs > 0 ? (((after?.sku_count ?? 0) * 100) / totalSKUs).toFixed(1) : '0.0'}%)
                                </span>
                              </td>
                            )}
                            {summaryAfter && (
                              <td className="py-2 px-3 text-right font-bold">
                                <span
                                  className={
                                    delta > 0
                                      ? 'text-emerald-600'
                                      : delta < 0
                                        ? 'text-rose-600'
                                        : 'text-slate-400'
                                  }
                                >
                                  {delta > 0 ? `+${delta}` : delta}
                                </span>
                              </td>
                            )}
                            <td className="py-2 px-3 text-right">
                              {Math.round(after ? after.qty_short_window : b.qty_short_window).toLocaleString('id-ID')}
                            </td>
                            <td className="py-2 px-3 text-right font-semibold">
                              {formatCurrency(after ? after.revenue_all_time : b.revenue_all_time)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Sample Changes */}
              {preview && preview.changes.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 font-bold text-slate-800 dark:text-slate-100">
                    Pratinjau SKU yang Berubah ({preview.changes.length} ditampilkan dari {preview.changed_count})
                  </div>
                  <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
                    {preview.changes.map((ch) => {
                      const oldM = getStockClassificationMeta(ch.old_class);
                      const newM = getStockClassificationMeta(ch.new_class);
                      return (
                        <div
                          key={ch.kode_produk}
                          className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="min-w-0">
                            <span className="font-mono font-bold text-slate-800 dark:text-slate-100 mr-1.5">
                              {ch.kode_produk}
                            </span>
                            <span className="text-slate-600 dark:text-slate-300">{ch.nama_produk}</span>
                            <span className="ml-2 text-[10px] text-slate-400 tabular-nums">
                              ({cfg.short_window_days}h: {ch.qty_short_window} pcs / {ch.tx_short_window} nota • {ch.active_months} bln)
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold ${oldM.badgeClass}`}>
                              {oldM.shortLabel}
                            </span>
                            <ArrowRight className="h-3 w-3 text-slate-400" />
                            <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold ${newM.badgeClass}`}>
                              {newM.shortLabel}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleSaveConfig()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {busy === 'save' ? 'Menyimpan...' : 'Simpan Parameter Saja'}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleSimulate()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 px-3.5 py-2 text-xs font-bold text-indigo-700 dark:text-indigo-300 disabled:opacity-50"
            >
              <Eye className="h-3.5 w-3.5" />
              {busy === 'preview' ? 'Menghitung...' : 'Simulasi (Preview)'}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleApply()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-extrabold shadow-xs disabled:opacity-50"
            >
              {busy === 'apply' ? (
                <Play className="h-3.5 w-3.5 animate-pulse" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {busy === 'apply' ? 'Menerapkan...' : 'Simpan & Terapkan FSN'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
