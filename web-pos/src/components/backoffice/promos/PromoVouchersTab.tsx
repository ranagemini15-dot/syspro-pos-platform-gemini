import { AppDateInput } from '../../ui/AppDateInput';
import { useMemo, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Ban,
  CheckCircle2,
  Copy,
  Download,
  RefreshCw,
  Ticket,
} from 'lucide-react';
import {
  backofficeApi,
  type EventItem,
  type PromoVoucherItem,
} from '../../../lib/backofficeApi';
import { APIError } from '../../../lib/api';
import { formatCurrency } from '../../../lib/format';

interface PromoVouchersTabProps {
  events: EventItem[];
  onFeedback: (err: string | null, ok: string | null) => void;
}

export function PromoVouchersTab({ events, onFeedback }: PromoVouchersTabProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'REDEEMED' | 'REVOKED' | 'EXPIRED'>('ALL');
  const [batchFilter, setBatchFilter] = useState('');
  const [form, setForm] = useState({
    batch_name: '',
    prefix: 'WQ-VIP',
    quantity: '20',
    event_id: '',
    discount_type: 'percentage' as 'percentage' | 'fixed',
    discount_value: '15',
    max_discount_amount: '50000',
    min_purchase_amount: '100000',
    max_uses: '1',
    expires_at: '',
    recipient_name: '',
  });
  const [generating, setGenerating] = useState(false);

  const vouchersQ = useQuery({
    queryKey: ['bo-promo-vouchers', statusFilter, batchFilter],
    queryFn: () =>
      backofficeApi.listPromoVouchers({
        status: statusFilter,
        batch_code: batchFilter || undefined,
      }),
    staleTime: 15_000,
  });

  const vouchers = vouchersQ.data?.items ?? [];

  const uniqueBatches = useMemo(() => {
    const m = new Map<string, string>();
    for (const v of vouchers) {
      if (!m.has(v.batch_code)) m.set(v.batch_code, v.batch_name || v.batch_code);
    }
    return Array.from(m.entries());
  }, [vouchers]);

  const counts = useMemo(() => {
    let active = 0;
    let redeemed = 0;
    for (const v of vouchers) {
      if (v.status === 'ACTIVE') active++;
      else if (v.status === 'REDEEMED') redeemed++;
    }
    return { total: vouchers.length, active, redeemed };
  }, [vouchers]);

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    onFeedback(null, null);
    setGenerating(true);
    try {
      const res = await backofficeApi.generatePromoVoucherBatch({
        batch_name: form.batch_name.trim(),
        prefix: form.prefix.trim().toUpperCase(),
        quantity: Math.max(1, Math.min(500, Math.floor(Number(form.quantity) || 1))),
        event_id: Number(form.event_id) > 0 ? Number(form.event_id) : null,
        discount_type: form.discount_type,
        discount_value: Number(form.discount_value) || 0,
        max_discount_amount: Number(form.max_discount_amount) || 0,
        min_purchase_amount: Number(form.min_purchase_amount) || 0,
        max_uses: Math.max(1, Math.floor(Number(form.max_uses) || 1)),
        expires_at: form.expires_at || undefined,
        recipient_name: form.recipient_name.trim() || undefined,
      });
      onFeedback(
        null,
        `Berhasil generate ${res.count} kode voucher unik (Batch ${res.batch_code})! Siap dibagikan & ditukar di Kasir POS.`,
      );
      setForm((p) => ({ ...p, batch_name: '', recipient_name: '' }));
      void vouchersQ.refetch();
    } catch (err) {
      onFeedback(err instanceof APIError ? err.message : 'Gagal generate batch voucher.', null);
    } finally {
      setGenerating(false);
    }
  };

  const handleRevoke = async (v: PromoVoucherItem) => {
    if (!window.confirm(`Cabut voucher ${v.voucher_code} agar tidak dapat dipakai lagi?`)) return;
    try {
      await backofficeApi.revokePromoVoucher(v.voucher_id);
      onFeedback(null, `Voucher ${v.voucher_code} berhasil dicabut (REVOKED).`);
      void vouchersQ.refetch();
    } catch (err) {
      onFeedback(err instanceof APIError ? err.message : 'Gagal mencabut voucher.', null);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      onFeedback(null, `Kode voucher ${code} disalin ke clipboard.`);
    } catch {
      onFeedback(null, `Kode voucher: ${code}`);
    }
  };

  const handleExportCSV = () => {
    if (vouchers.length === 0) return;
    const header = ['Kode Voucher', 'Batch', 'Nama Batch', 'Benefit', 'Min Belanja', 'Status', 'Kedaluwarsa', 'Event', 'Penerima', 'Dipakai Nota'];
    const lines = [
      header.join(','),
      ...vouchers.map((v) =>
        [
          v.voucher_code,
          v.batch_code,
          `"${(v.batch_name || '').replace(/"/g, '""')}"`,
          v.discount_type === 'fixed' ? `Rp ${v.discount_value}` : `${v.discount_value}%`,
          v.min_purchase_amount,
          v.status,
          v.expires_at ? v.expires_at.slice(0, 10) : '',
          `"${(v.event_name || '').replace(/"/g, '""')}"`,
          `"${(v.recipient_name || '').replace(/"/g, '""')}"`,
          v.redeemed_invoice || '',
        ].join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `voucher-batch-${batchFilter || 'semua'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 text-xs">
      {/* Left: Batch Generator Form */}
      <form
        onSubmit={handleGenerate}
        className="xl:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 shadow-sm h-fit"
      >
        <div>
          <h2 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <Ticket className="h-4 w-4 text-amber-500" />
            Generator Batch Voucher Unik (Single-Use)
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Cetak 1–500 kode voucher unik untuk goodie bag Wisata Quran VIP, pameran, atau promo khusus. Otomatis
            tervalidasi &amp; langsung berstatus <b>REDEEMED</b> saat dipakai di kasir POS.
          </p>
        </div>

        <div>
          <label className="font-semibold text-slate-600 dark:text-slate-300">Nama Batch / Kampanye *</label>
          <input
            required
            value={form.batch_name}
            onChange={(e) => setForm({ ...form, batch_name: e.target.value })}
            placeholder="Mis. Goodie Bag Wisata Quran VIP Des 2026"
            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
          />
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Prefix Kode</label>
            <input
              value={form.prefix}
              onChange={(e) => setForm({ ...form, prefix: e.target.value.toUpperCase() })}
              placeholder="WQ-VIP"
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-mono font-bold uppercase"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Jumlah (1–500)</label>
            <input
              type="number"
              min={1}
              max={500}
              required
              value={form.quantity}
              onChange={(e) => setForm({ ...form, quantity: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right font-bold"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Maks. Pakai</label>
            <input
              type="number"
              min={1}
              max={100}
              value={form.max_uses}
              onChange={(e) => setForm({ ...form, max_uses: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right font-bold"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Tipe Potongan</label>
            <select
              value={form.discount_type}
              onChange={(e) => setForm({ ...form, discount_type: e.target.value as 'percentage' | 'fixed' })}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-semibold"
            >
              <option value="percentage">Persentase (%)</option>
              <option value="fixed">Nominal Potongan (Rp)</option>
            </select>
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">
              {form.discount_type === 'fixed' ? 'Nilai Potongan (Rp) *' : 'Diskon (%) *'}
            </label>
            <input
              type="number"
              min={1}
              required
              value={form.discount_value}
              onChange={(e) => setForm({ ...form, discount_value: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right font-bold"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Min. Belanja (Rp)</label>
            <input
              type="number"
              min={0}
              step={5000}
              value={form.min_purchase_amount}
              onChange={(e) => setForm({ ...form, min_purchase_amount: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Maks. Potongan (Rp)</label>
            <input
              type="number"
              min={0}
              step={5000}
              value={form.max_discount_amount}
              onChange={(e) => setForm({ ...form, max_discount_amount: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Tgl Kedaluwarsa</label>
            <AppDateInput
              value={form.expires_at}
              onChange={(val) => setForm({ ...form, expires_at: val })}
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 dark:text-slate-300">Penerima / Instansi</label>
            <input
              value={form.recipient_name}
              onChange={(e) => setForm({ ...form, recipient_name: e.target.value })}
              placeholder="Opsional..."
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
            />
          </div>
        </div>

        <div>
          <label className="font-semibold text-slate-600 dark:text-slate-300">Tautkan ke Event (Opsional)</label>
          <select
            value={form.event_id}
            onChange={(e) => setForm({ ...form, event_id: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
          >
            <option value="">-- Berlaku Umum (Tanpa Event Khusus) --</option>
            {events.slice(0, 60).map((ev) => (
              <option key={ev.event_id} value={ev.event_id}>
                [{ev.kode_event}] {ev.nama_event}
              </option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          disabled={generating}
          className="w-full rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 py-2.5 font-extrabold shadow-sm transition"
        >
          {generating ? 'Membuat Batch Voucher...' : `Generate ${form.quantity || 1} Kode Voucher Unik`}
        </button>
      </form>

      {/* Right: Voucher List & Export */}
      <div className="xl:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
              Daftar Voucher Unik ({counts.total})
            </h3>
            <div className="text-[11px] text-slate-500">
              Aktif: <b className="text-emerald-600">{counts.active}</b> · Sudah Terpakai:{' '}
              <b className="text-indigo-600">{counts.redeemed}</b>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-semibold"
            >
              <option value="ALL">Semua Status</option>
              <option value="ACTIVE">Aktif (Belum Dipakai)</option>
              <option value="REDEEMED">Terpakai (Redeemed)</option>
              <option value="REVOKED">Dicabut (Revoked)</option>
              <option value="EXPIRED">Kedaluwarsa</option>
            </select>
            {uniqueBatches.length > 0 && (
              <select
                value={batchFilter}
                onChange={(e) => setBatchFilter(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-semibold max-w-[190px]"
              >
                <option value="">Semua Batch</option>
                {uniqueBatches.map(([bCode, bName]) => (
                  <option key={bCode} value={bCode}>
                    {bCode} — {bName}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={handleExportCSV}
              disabled={vouchers.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 px-2.5 py-1.5 font-bold disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => void vouchersQ.refetch()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-bold"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${vouchersQ.isFetching ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[620px]">
          <table className="w-full text-left text-[11px]">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 uppercase text-[10px] sticky top-0">
              <tr>
                <th className="px-3.5 py-2.5">Kode Voucher</th>
                <th className="px-3.5 py-2.5">Batch &amp; Event</th>
                <th className="px-3.5 py-2.5 text-right">Benefit</th>
                <th className="px-3.5 py-2.5 text-center">Status</th>
                <th className="px-3.5 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {vouchers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                    Belum ada voucher unik. Generate batch pertama di formulir sebelah kiri.
                  </td>
                </tr>
              ) : (
                vouchers.map((v) => (
                  <tr key={v.voucher_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-3.5 py-2.5">
                      <div className="font-mono font-extrabold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                        <span>{v.voucher_code}</span>
                        <button
                          type="button"
                          onClick={() => void handleCopyCode(v.voucher_code)}
                          className="text-slate-400 hover:text-indigo-600"
                          title="Salin kode"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Pakai: {v.used_count}/{v.max_uses}
                        {v.expires_at ? ` · Exp: ${v.expires_at.slice(0, 10)}` : ''}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="font-bold text-slate-900 dark:text-white">{v.batch_name || v.batch_code}</div>
                      <div className="text-[10px] text-slate-500">
                        <span className="font-mono">{v.batch_code}</span>
                        {v.event_name ? ` · ${v.event_name}` : ''}
                        {v.recipient_name ? ` · ${v.recipient_name}` : ''}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 text-right tabular-nums">
                      <div className="font-extrabold text-emerald-700 dark:text-emerald-400">
                        {v.discount_type === 'fixed' ? formatCurrency(v.discount_value) : `${v.discount_value}%`}
                      </div>
                      {v.min_purchase_amount > 0 && (
                        <div className="text-[10px] text-slate-400">
                          Min. {formatCurrency(v.min_purchase_amount)}
                        </div>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-center">
                      {v.status === 'ACTIVE' ? (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-extrabold">
                          <CheckCircle2 className="h-3 w-3" /> AKTIF
                        </span>
                      ) : v.status === 'REDEEMED' ? (
                        <div>
                          <span className="rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-300 px-2 py-0.5 text-[10px] font-extrabold">
                            TERPAKAI
                          </span>
                          {v.redeemed_invoice && (
                            <div className="text-[9.5px] font-mono text-slate-400 mt-0.5">{v.redeemed_invoice}</div>
                          )}
                        </div>
                      ) : (
                        <span className="rounded-full bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2 py-0.5 text-[10px] font-bold">
                          {v.status}
                        </span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      {v.status === 'ACTIVE' && (
                        <button
                          type="button"
                          onClick={() => void handleRevoke(v)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 px-2 py-1 text-[10px] font-bold hover:bg-rose-100"
                        >
                          <Ban className="h-3 w-3" /> Cabut
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
