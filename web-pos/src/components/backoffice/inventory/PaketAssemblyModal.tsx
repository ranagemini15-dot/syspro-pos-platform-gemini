import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Boxes,
  CheckCircle2,
  PackageMinus,
  PackagePlus,
  RefreshCw,
  X,
} from 'lucide-react';
import { APIError } from '../../../lib/api';
import {
  backofficeApi,
  type PaketAssemblyAllocationInput,
  type PaketAssemblyPreviewResult,
  type PaketBomRow,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';

export interface PaketAssemblyModalProps {
  paket: PaketBomRow | null;
  mode: 'GENERATE' | 'DISASSEMBLE';
  defaultBranch: string;
  branchOptions: Array<{ code: string; label: string }>;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function PaketAssemblyModal({
  paket,
  mode,
  defaultBranch,
  branchOptions,
  onClose,
  onSuccess,
}: PaketAssemblyModalProps) {
  const [branch, setBranch] = useState(defaultBranch || branchOptions[0]?.code || 'PMR-007');
  const [qtyPaket, setQtyPaket] = useState<number>(10);
  const [allowAutoSub, setAllowAutoSub] = useState<boolean>(true);
  const [notes, setNotes] = useState('');
  const [manualChoiceByPrimary, setManualChoiceByPrimary] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<PaketAssemblyPreviewResult | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!paket) return;
    setBranch(defaultBranch || branchOptions[0]?.code || 'PMR-007');
    setQtyPaket(mode === 'GENERATE' ? 10 : Math.max(1, Math.min(5, Math.floor(paket.stock_paket || 1))));
    setAllowAutoSub(paket.allow_substitute !== false);
    setNotes('');
    setManualChoiceByPrimary({});
    setPreview(null);
    setError(null);
  }, [paket, mode, defaultBranch, branchOptions]);

  const manualAllocations = useMemo<PaketAssemblyAllocationInput[]>(() => {
    if (!paket || mode !== 'GENERATE') return [];
    const list: PaketAssemblyAllocationInput[] = [];
    for (const item of paket.items) {
      const chosen = manualChoiceByPrimary[item.kode_produk];
      if (chosen && chosen !== '__AUTO__') {
        list.push({
          primary_kode_produk: item.kode_produk,
          actual_kode_produk: chosen,
          total_qty: Math.round(item.jumlah * qtyPaket * 1000) / 1000,
        });
      }
    }
    return list;
  }, [paket, mode, manualChoiceByPrimary, qtyPaket]);

  const runPreview = async () => {
    if (!paket || !branch || qtyPaket <= 0) return;
    setLoadingPreview(true);
    setError(null);
    try {
      const res = await backofficeApi.previewPaketAssembly(paket.kode_paket, {
        assembly_type: mode,
        kode_cabang: branch,
        qty_paket: qtyPaket,
        allow_auto_substitute: allowAutoSub,
        allocations: manualAllocations.length > 0 ? manualAllocations : undefined,
      });
      setPreview(res);
    } catch (err) {
      setPreview(null);
      setError(err instanceof APIError ? err.message : 'Gagal memuat pratinjau stok BOM.');
    } finally {
      setLoadingPreview(false);
    }
  };

  useEffect(() => {
    if (!paket || !branch || qtyPaket <= 0) return;
    const t = window.setTimeout(() => {
      void runPreview();
    }, 220);
    return () => window.clearTimeout(t);
  }, [paket, mode, branch, qtyPaket, allowAutoSub, manualAllocations]);

  if (!paket) return null;

  const isGenerate = mode === 'GENERATE';

  const handleExecute = async () => {
    if (!preview || !preview.can_execute) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await backofficeApi.executePaketAssembly(paket.kode_paket, {
        assembly_type: mode,
        kode_cabang: branch,
        qty_paket: qtyPaket,
        allow_auto_substitute: allowAutoSub,
        notes: notes.trim(),
        allocations: manualAllocations.length > 0 ? manualAllocations : undefined,
      });
      onSuccess(
        isGenerate
          ? `Generate Stok Paket berhasil (${created.assembly_no}): +${created.qty_paket} ${paket.nama_paket} di ${branch} (HPP ${formatCurrency(created.hpp_per_paket)}/paket).`
          : `Bongkar Paket berhasil (${created.assembly_no}): -${created.qty_paket} ${paket.nama_paket} di ${branch}, stok komponen BOM dikembalikan.`,
      );
      onClose();
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal memproses stok paket.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`px-5 py-4 text-white flex items-center justify-between gap-3 ${
            isGenerate
              ? 'bg-gradient-to-r from-emerald-600 to-teal-600'
              : 'bg-gradient-to-r from-amber-600 to-orange-600'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              {isGenerate ? <PackagePlus className="h-5 w-5" /> : <PackageMinus className="h-5 w-5" />}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold leading-tight">
                {isGenerate ? 'Generate Stok Paket (Perakitan BOM)' : 'Bongkar Stok Paket (Disassembly)'}
              </h3>
              <p className="text-[11px] text-white/90 truncate">
                {paket.kode_paket} — {paket.nama_paket} ({formatCurrency(paket.harga_paket)})
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-lg p-1 hover:bg-white/15 transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                Cabang / Lokasi Stok *
              </label>
              <select
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-semibold"
              >
                {branchOptions.map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                {isGenerate ? 'Jumlah Paket Dibuat' : 'Jumlah Paket Dibongkar'}
              </label>
              <input
                type="number"
                min={1}
                step={1}
                value={qtyPaket}
                onChange={(e) => setQtyPaket(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right font-extrabold text-sm tabular-nums"
              />
            </div>

            <div className="flex flex-col justify-end">
              {isGenerate ? (
                <label className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowAutoSub}
                    onChange={(e) => setAllowAutoSub(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Auto-Substitusi jika stok kurang
                  </span>
                </label>
              ) : (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200 font-semibold">
                  Stok paket akan dikurangi &amp; komponen kembali ke rak reguler.
                </div>
              )}
            </div>
          </div>

          {preview && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3">
                <div className="text-[10px] text-slate-500">Stok Paket Saat Ini</div>
                <div className="text-base font-extrabold tabular-nums text-slate-900 dark:text-white">
                  {preview.current_paket_stock} pkt
                </div>
              </div>
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/60 dark:bg-indigo-950/30 p-3">
                <div className="text-[10px] text-indigo-600 dark:text-indigo-300">Proyeksi Stok Paket</div>
                <div className="text-base font-extrabold tabular-nums text-indigo-700 dark:text-indigo-300">
                  {preview.projected_paket_qty} pkt
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30 p-3">
                <div className="text-[10px] text-emerald-700 dark:text-emerald-300">HPP Aktual / Paket</div>
                <div className="text-base font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300">
                  {formatCurrency(preview.estimated_hpp_per_paket)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3">
                <div className="text-[10px] text-slate-500">Total Nilai HPP</div>
                <div className="text-base font-extrabold tabular-nums text-slate-900 dark:text-white">
                  {formatCurrency(preview.estimated_total_hpp)}
                </div>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Boxes className="h-3.5 w-3.5 text-indigo-600" />
                <span>
                  {isGenerate
                    ? 'Simulasi Pemotongan Stok Komponen BOM'
                    : 'Simulasi Pengembalian Stok Komponen BOM'}
                </span>
              </div>
              <button
                type="button"
                disabled={loadingPreview}
                onClick={() => void runPreview()}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:underline"
              >
                <RefreshCw className={`h-3 w-3 ${loadingPreview ? 'animate-spin' : ''}`} /> Cek Ulang Stok
              </button>
            </div>

            {loadingPreview && !preview ? (
              <div className="p-6 text-center text-slate-400">Menghitung stok cabang {branch}...</div>
            ) : !preview || preview.allocations.length === 0 ? (
              <div className="p-6 text-center text-slate-400">Belum ada komponen BOM pada paket ini.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50/70 dark:bg-slate-900 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2 pl-3">Komponen Aktual</th>
                      <th className="py-2 text-right">Stok Cabang</th>
                      <th className="py-2 text-right">{isGenerate ? 'Dipotong' : 'Dikembalikan'}</th>
                      <th className="py-2 text-right">HPP Total</th>
                      <th className="py-2 pr-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {preview.allocations.map((al) => {
                      const optsForPrimary = (preview.substitute_options ?? []).filter(
                        (s) => s.primary_kode_produk === al.primary_kode_produk,
                      );
                      return (
                        <tr key={`${al.seq}-${al.actual_kode_produk}`} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                          <td className="py-2 pl-3">
                            <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 flex-wrap">
                              <span>{al.actual_nama_produk}</span>
                              {al.is_substituted && (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 px-2 py-0.5 text-[9px] font-extrabold">
                                  <ArrowRightLeft className="h-2.5 w-2.5" /> Substitusi dari {al.primary_kode_produk}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">{al.actual_kode_produk}</div>
                            {isGenerate && optsForPrimary.length > 0 && !al.is_substituted && (
                              <div className="mt-1">
                                <select
                                  value={manualChoiceByPrimary[al.primary_kode_produk] ?? '__AUTO__'}
                                  onChange={(e) =>
                                    setManualChoiceByPrimary((prev) => ({
                                      ...prev,
                                      [al.primary_kode_produk]: e.target.value,
                                    }))
                                  }
                                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-0.5 text-[10px]"
                                >
                                  <option value="__AUTO__">Mode: Otomatis (Utama -&gt; Substitusi)</option>
                                  <option value={al.primary_kode_produk}>
                                    Paksa Utama: {al.primary_kode_produk}
                                  </option>
                                  {optsForPrimary.map((opt) => (
                                    <option key={opt.substitute_kode_produk} value={opt.substitute_kode_produk}>
                                      Ganti Semua ke: {opt.substitute_kode_produk} — {opt.substitute_nama_produk} (Stok {opt.available_stock})
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </td>
                          <td className="py-2 text-right tabular-nums font-semibold">{al.available_stock}</td>
                          <td
                            className={`py-2 text-right tabular-nums font-extrabold ${
                              isGenerate ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {isGenerate ? `-${al.allocated_qty}` : `+${al.allocated_qty}`}
                          </td>
                          <td className="py-2 text-right tabular-nums">{formatCurrency(al.hpp_total)}</td>
                          <td className="py-2 pr-3 text-right">
                            {al.shortage_qty > 0 ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 px-2 py-0.5 text-[10px] font-bold">
                                <AlertTriangle className="h-3 w-3" /> Kurang {al.shortage_qty}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-bold">
                                <CheckCircle2 className="h-3 w-3" /> Siap
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {preview?.warnings && preview.warnings.length > 0 && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-[11px] space-y-1 ${
                preview.can_execute
                  ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                  : 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
              }`}
            >
              {preview.warnings.map((w, i) => (
                <div key={i} className="font-semibold">
                  • {w}
                </div>
              ))}
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
              Catatan Dokumen Perakitan (Opsional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={isGenerate ? 'Mis. Persiapan stok bundling pameran weekend' : 'Mis. Bongkar sisa paket pasca event'}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="text-[11px] text-slate-500">
            Mutasi stok dicatat atomik di <code className="font-mono">t_stok_lokasi</code> &amp;{' '}
            <code className="font-mono">t_stok_histori</code>.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={submitting || loadingPreview || !preview?.can_execute}
              onClick={() => void handleExecute()}
              className={`rounded-xl px-5 py-2 text-xs font-extrabold text-white disabled:opacity-45 shadow-xs transition ${
                isGenerate ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              {submitting
                ? 'Memproses...'
                : isGenerate
                  ? `Generate +${qtyPaket} Stok Paket`
                  : `Bongkar -${qtyPaket} Stok Paket`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}