import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CreditCard, Plus, QrCode, Trash2, X } from 'lucide-react';
import {
  backofficeApi,
  type OrgBranchOption,
  type OrgEntityOption,
  type OrgOutletOption,
  type PaymentChannelConfig,
  type PaymentChannelConfigPayload,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';

interface PaymentChannelPanelProps {
  entities: OrgEntityOption[];
  branches: OrgBranchOption[];
  outlets: OrgOutletOption[];
}

const emptyForm: PaymentChannelConfigPayload = {
  entity_id: null,
  branch_id: null,
  outlet_id: null,
  id_payment: 0,
  bank_id: null,
  is_enabled: true,
  is_default: false,
  mdr_percent: 0,
  fixed_fee: 0,
  qris_nmid_override: '',
  qris_mid_override: '',
  qris_raw_override: '',
  notes: '',
};

export function PaymentChannelPanel({ entities, branches, outlets }: PaymentChannelPanelProps) {
  const qc = useQueryClient();
  const [outletFilter, setOutletFilter] = useState<number>(0);
  const [editing, setEditing] = useState<PaymentChannelConfigPayload | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const { data: channelsRes, isLoading } = useQuery({
    queryKey: ['bo-payment-channels', outletFilter],
    queryFn: () => backofficeApi.listPaymentChannels({ outlet_id: outletFilter > 0 ? outletFilter : undefined }),
  });
  const { data: methodsRes } = useQuery({
    queryKey: ['bo-payment-methods-release'],
    queryFn: () => backofficeApi.listPaymentMethods(),
    staleTime: 60_000,
  });
  const { data: banksRes } = useQuery({
    queryKey: ['bo-banks-release'],
    queryFn: () => backofficeApi.listBanks(),
    staleTime: 60_000,
  });

  const saveMut = useMutation({
    mutationFn: backofficeApi.upsertPaymentChannel,
    onSuccess: () => {
      setEditing(null);
      setErrMsg(null);
      void qc.invalidateQueries({ queryKey: ['bo-payment-channels'] });
    },
    onError: (e: Error) => setErrMsg(e.message || 'Gagal menyimpan konfigurasi channel pembayaran'),
  });

  const delMut = useMutation({
    mutationFn: backofficeApi.deletePaymentChannel,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['bo-payment-channels'] }),
  });

  const rows = channelsRes?.items ?? [];
  const methods = methodsRes?.items ?? [];
  const banks = banksRes?.items ?? [];

  const handleSave = () => {
    if (!editing || !editing.id_payment) {
      setErrMsg('Metode pembayaran wajib dipilih.');
      return;
    }
    saveMut.mutate(editing);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-500">Filter Outlet:</span>
          <select
            value={outletFilter}
            onChange={(e) => setOutletFilter(Number(e.target.value) || 0)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value={0}>Semua Level (Holding / PT / Cabang / Outlet)</option>
            {outlets.map((o) => (
              <option key={o.outlet_id} value={o.outlet_id}>
                {o.outlet_code} — {o.outlet_name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            setErrMsg(null);
            setEditing({ ...emptyForm, id_payment: methods[0]?.pay_id ?? 0 });
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 shadow-sm"
        >
          <Plus className="h-3.5 w-3.5" /> Tambah Aturan Payment / QRIS Outlet
        </button>
      </div>

      {errMsg && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-2 text-xs text-rose-700 dark:text-rose-300">
          {errMsg}
        </div>
      )}

      {editing && (
        <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-white dark:bg-slate-900 p-4 space-y-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="text-sm font-extrabold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
              <CreditCard className="h-4 w-4" /> Konfigurasi Metode Pembayaran, Bank/EDC &amp; Override QRIS
            </div>
            <button type="button" onClick={() => setEditing(null)} className="text-slate-400 hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold mb-1">Entitas / PT (Opsional)</label>
              <select
                value={editing.entity_id ?? ''}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    entity_id: e.target.value ? Number(e.target.value) : null,
                    branch_id: null,
                    outlet_id: null,
                  })
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                <option value="">Berlaku Seluruh Holding</option>
                {entities.map((ent) => (
                  <option key={ent.entity_id} value={ent.entity_id}>
                    {ent.entity_code} — {ent.entity_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">Cabang (Opsional)</label>
              <select
                value={editing.branch_id ?? ''}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    branch_id: e.target.value ? Number(e.target.value) : null,
                    outlet_id: null,
                  })
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                <option value="">Semua Cabang</option>
                {branches
                  .filter((b) => !editing.entity_id || b.entity_id === editing.entity_id)
                  .map((b) => (
                    <option key={b.branch_id} value={b.branch_id}>
                      {b.branch_code} — {b.branch_name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">Toko / Pameran Spesifik (Opsional)</label>
              <select
                value={editing.outlet_id ?? ''}
                onChange={(e) => setEditing({ ...editing, outlet_id: e.target.value ? Number(e.target.value) : null })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                <option value="">Semua Outlet pada Level di atas</option>
                {outlets
                  .filter((o) => (!editing.entity_id || o.entity_id === editing.entity_id) && (!editing.branch_id || o.branch_id === editing.branch_id))
                  .map((o) => (
                    <option key={o.outlet_id} value={o.outlet_id}>
                      {o.outlet_code} — {o.outlet_name}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold mb-1">Metode Pembayaran *</label>
              <select
                value={editing.id_payment}
                onChange={(e) => setEditing({ ...editing, id_payment: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                <option value={0}>-- Pilih Metode --</option>
                {methods.map((m) => (
                  <option key={m.pay_id} value={m.pay_id}>
                    {m.pay_code} — {m.pay_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">Bank / EDC / QRIS (Opsional)</label>
              <select
                value={editing.bank_id ?? ''}
                onChange={(e) => setEditing({ ...editing, bank_id: e.target.value ? Number(e.target.value) : null })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                <option value="">Berlaku pada Metode Bayar (Umum)</option>
                {banks.map((b) => (
                  <option key={b.bank_id} value={b.bank_id}>
                    {b.bank_code} — {b.bank_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">MDR Fee (%)</label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={editing.mdr_percent}
                onChange={(e) => setEditing({ ...editing, mdr_percent: Number(e.target.value) || 0 })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-right"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">Biaya Tetap (Rp)</label>
              <input
                type="number"
                min={0}
                value={editing.fixed_fee}
                onChange={(e) => setEditing({ ...editing, fixed_fee: Number(e.target.value) || 0 })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs text-right"
              />
            </div>
          </div>

          {/* QRIS Override per Outlet */}
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/20 p-3 space-y-2.5">
            <div className="text-[11px] font-extrabold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
              <QrCode className="h-3.5 w-3.5" /> Override QRIS Khusus Outlet (Kosongkan jika ikut QRIS default Bank/PT)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                value={editing.qris_nmid_override ?? ''}
                onChange={(e) => setEditing({ ...editing, qris_nmid_override: e.target.value })}
                placeholder="NMID Override (contoh: ID102003...)"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
              />
              <input
                type="text"
                value={editing.qris_mid_override ?? ''}
                onChange={(e) => setEditing({ ...editing, qris_mid_override: e.target.value })}
                placeholder="Merchant ID (MID) Override"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
              />
              <input
                type="text"
                value={editing.qris_raw_override ?? ''}
                onChange={(e) => setEditing({ ...editing, qris_raw_override: e.target.value })}
                placeholder="Payload Raw QRIS Statis Outlet (opsional)"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-5">
              <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={editing.is_enabled}
                  onChange={(e) => setEditing({ ...editing, is_enabled: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                />
                Aktif di Kasir POS (uncheck untuk mematikan metode/bank di outlet ini)
              </label>
            </div>
            <button
              type="button"
              disabled={saveMut.isPending}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" /> {saveMut.isPending ? 'Menyimpan...' : 'Simpan Aturan Channel'}
            </button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70">
            <tr>
              <th className="px-3 py-2.5 text-left font-bold">Cakupan Lokasi</th>
              <th className="px-3 py-2.5 text-left font-bold">Metode Pembayaran</th>
              <th className="px-3 py-2.5 text-left font-bold">Bank / EDC</th>
              <th className="px-3 py-2.5 text-left font-bold">Override QRIS</th>
              <th className="px-3 py-2.5 text-right font-bold">MDR / Fee</th>
              <th className="px-3 py-2.5 text-center font-bold">Status POS</th>
              <th className="px-3 py-2.5 text-right font-bold">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {isLoading ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-400">Memuat aturan channel pembayaran...</td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                  Belum ada aturan khusus — saat ini seluruh outlet mewarisi daftar metode bayar &amp; bank aktif default.
                </td>
              </tr>
            ) : (
              rows.map((c: PaymentChannelConfig) => (
                <tr key={c.config_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-3 py-2.5">
                    <div className="font-bold text-slate-900 dark:text-white">
                      {c.outlet_name
                        ? `Outlet: ${c.outlet_name}`
                        : c.branch_name
                          ? `Cabang: ${c.branch_name}`
                          : c.entity_name
                            ? `PT: ${c.entity_name}`
                            : 'Seluruh Holding'}
                    </div>
                    {c.entity_name && c.outlet_name && (
                      <div className="text-[10px] text-slate-400">{c.entity_name}</div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-semibold">{c.nama_payment || c.kode_payment}</td>
                  <td className="px-3 py-2.5">{c.bank_name || <span className="text-slate-400">Semua Bank</span>}</td>
                  <td className="px-3 py-2.5 font-mono text-[11px]">
                    {c.qris_nmid_override ? `NMID: ${c.qris_nmid_override}` : <span className="text-slate-400">Default PT</span>}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {c.mdr_percent}% {c.fixed_fee > 0 ? `+ ${formatCurrency(c.fixed_fee)}` : ''}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        c.is_enabled
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                      }`}
                    >
                      {c.is_enabled ? 'AKTIF' : 'DIMATIKAN'}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm('Hapus aturan channel pembayaran ini?')) delMut.mutate(c.config_id);
                      }}
                      className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
