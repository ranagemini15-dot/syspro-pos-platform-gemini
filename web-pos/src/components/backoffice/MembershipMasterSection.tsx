import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Award, CheckCircle2, Sparkles, TrendingUp, Users } from 'lucide-react';
import {
  backofficeApi,
  type MembershipBadgeColor,
  type MembershipRow,
} from '../../lib/backofficeApi';
import { APIError } from '../../lib/api';
import { formatCurrency } from '../../lib/format';
import type { DataGridColumn } from '../../hooks/useDataGrid';
import { FormTemplateMaster } from '../templates/FormTemplateMaster';

export function membershipBadgeClass(color?: string | null): string {
  switch ((color || 'slate').toLowerCase()) {
    case 'sky':
      return 'bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800';
    case 'amber':
      return 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    case 'violet':
      return 'bg-violet-100 dark:bg-violet-950 text-violet-800 dark:text-violet-300 border-violet-200 dark:border-violet-800';
    case 'emerald':
      return 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    case 'rose':
      return 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800';
    case 'indigo':
      return 'bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800';
    default:
      return 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  }
}

const BADGE_OPTIONS: Array<{ value: MembershipBadgeColor; label: string }> = [
  { value: 'slate', label: 'Slate (Basic)' },
  { value: 'sky', label: 'Biru (Silver)' },
  { value: 'amber', label: 'Emas (Gold)' },
  { value: 'violet', label: 'Ungu (Platinum / VIP)' },
  { value: 'emerald', label: 'Hijau (Employee / Khusus)' },
  { value: 'indigo', label: 'Indigo' },
  { value: 'rose', label: 'Rose' },
];

const createInitialForm = () => ({
  membership_id: undefined as number | undefined,
  tier_code: '',
  membership_name: '',
  description: '',
  min_points: '0',
  min_spending: '0',
  discount_percentage: '0',
  cashback_percentage: '1',
  spend_per_point: '10000',
  point_earned: '1',
  point_value_rupiah: '100',
  validity_days: '365',
  auto_upgrade: true,
  tier_order: '5',
  badge_color: 'indigo' as MembershipBadgeColor,
  is_active: true,
});

export function MembershipMasterSection() {
  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [form, setForm] = useState(createInitialForm);

  const membershipsQ = useQuery({
    queryKey: ['bo-memberships-all'],
    queryFn: () => backofficeApi.listMemberships(false),
  });

  const rows = membershipsQ.data?.items ?? [];

  const openAdd = () => {
    setFeedback(null);
    const maxOrder = rows.reduce((m, r) => (r.tier_order < 90 && r.tier_order > m ? r.tier_order : m), 0);
    setForm({
      ...createInitialForm(),
      tier_order: String(maxOrder + 1),
    });
    setMode('form');
  };

  const openEdit = (m: MembershipRow) => {
    setFeedback(null);
    setForm({
      membership_id: m.membership_id,
      tier_code: m.tier_code || '',
      membership_name: m.membership_name,
      description: m.description ?? '',
      min_points: String(m.min_points ?? 0),
      min_spending: String(m.min_spending ?? 0),
      discount_percentage: String(m.discount_percentage ?? 0),
      cashback_percentage: String(m.cashback_percentage ?? 0),
      spend_per_point: String(m.spend_per_point ?? 0),
      point_earned: String(m.point_earned ?? 0),
      point_value_rupiah: String(m.point_value_rupiah ?? 0),
      validity_days: String(m.validity_days ?? 0),
      auto_upgrade: m.auto_upgrade,
      tier_order: String(m.tier_order ?? m.membership_id),
      badge_color: (m.badge_color as MembershipBadgeColor) || 'slate',
      is_active: m.is_active,
    });
    setMode('form');
  };

  const handleToggleStatus = async (m: MembershipRow) => {
    setTogglingId(m.membership_id);
    setFeedback(null);
    try {
      await backofficeApi.setMembershipStatus(m.membership_id, !m.is_active);
      setFeedback({
        type: 'ok',
        text: `Level membership "${m.membership_name}" berhasil ${!m.is_active ? 'diaktifkan' : 'dinonaktifkan'}.`,
      });
      await membershipsQ.refetch();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal mengubah status level membership.',
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleSave = async () => {
    const name = form.membership_name.trim();
    if (!name) {
      setFeedback({ type: 'err', text: 'Nama level membership wajib diisi.' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      await backofficeApi.upsertMembership({
        membership_id: form.membership_id,
        tier_code: form.tier_code.trim().toUpperCase(),
        membership_name: name,
        description: form.description.trim(),
        min_points: Number.parseInt(form.min_points, 10) || 0,
        min_spending: Number.parseFloat(form.min_spending) || 0,
        discount_percentage: Number.parseFloat(form.discount_percentage) || 0,
        cashback_percentage: Number.parseFloat(form.cashback_percentage) || 0,
        spend_per_point: Number.parseFloat(form.spend_per_point) || 0,
        point_earned: Number.parseInt(form.point_earned, 10) || 0,
        point_value_rupiah: Number.parseFloat(form.point_value_rupiah) || 0,
        validity_days: Number.parseInt(form.validity_days, 10) || 0,
        auto_upgrade: form.auto_upgrade,
        tier_order: Number.parseInt(form.tier_order, 10) || 0,
        badge_color: form.badge_color,
        is_active: form.is_active,
      });
      setFeedback({
        type: 'ok',
        text: `Rules level membership "${name}" berhasil disimpan ke public.t_membership.`,
      });
      setMode('list');
      await membershipsQ.refetch();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal menyimpan rules membership.',
      });
    } finally {
      setSaving(false);
    }
  };

  const cols: DataGridColumn<MembershipRow>[] = [
    {
      key: 'tier_order',
      header: 'Urut',
      align: 'center',
      render: (m) => <span className="font-mono font-bold text-slate-500">#{m.tier_order}</span>,
    },
    {
      key: 'membership_name',
      header: 'Level Membership',
      render: (m) => (
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold ${membershipBadgeClass(m.badge_color)}`}
            >
              <Award className="h-3 w-3" />
              {m.membership_name}
            </span>
            <span className="font-mono text-[10px] text-slate-400">{m.tier_code}</span>
          </div>
          {m.description && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 max-w-[260px]">
              {m.description}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'syarat',
      header: 'Syarat Naik Level',
      accessor: (m) => m.min_spending,
      render: (m) => (
        <div className="text-[11px] tabular-nums">
          <div className="font-semibold text-slate-800 dark:text-slate-200">
            Belanja ≥ {formatCurrency(m.min_spending)}
          </div>
          <div className="text-[10px] text-slate-500">
            atau Poin ≥ {m.min_points.toLocaleString('id-ID')} pt
          </div>
        </div>
      ),
    },
    {
      key: 'benefits',
      header: 'Diskon & Cashback',
      align: 'right',
      accessor: (m) => m.discount_percentage + m.cashback_percentage,
      render: (m) => (
        <div className="text-right tabular-nums text-[11px]">
          <div className="font-bold text-indigo-700 dark:text-indigo-400">
            Diskon {m.discount_percentage}%
          </div>
          <div className="font-semibold text-emerald-700 dark:text-emerald-400">
            Cashback {m.cashback_percentage}%
          </div>
        </div>
      ),
    },
    {
      key: 'point_rule',
      header: 'Aturan Poin & Nilai Tukar',
      accessor: (m) => m.spend_per_point,
      render: (m) =>
        m.spend_per_point > 0 && m.point_earned > 0 ? (
          <div className="text-[11px] tabular-nums">
            <div className="font-medium text-slate-800 dark:text-slate-200">
              {formatCurrency(m.spend_per_point)} → <strong>{m.point_earned} pt</strong>
            </div>
            <div className="text-[10px] text-slate-500">
              1 pt = {formatCurrency(m.point_value_rupiah)}
            </div>
          </div>
        ) : (
          <span className="text-[11px] text-slate-400">Tidak mengumpulkan poin</span>
        ),
    },
    {
      key: 'validity_days',
      header: 'Masa Aktif & Auto-Upgrade',
      render: (m) => (
        <div className="text-[11px] space-y-0.5">
          <div className="font-medium text-slate-700 dark:text-slate-300">
            {m.validity_days > 0 ? `${m.validity_days} hari` : 'Seumur Hidup'}
          </div>
          <span
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
              m.auto_upgrade
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
            }`}
          >
            <TrendingUp className="h-2.5 w-2.5" />
            {m.auto_upgrade ? 'Auto-Upgrade' : 'Manual / Khusus'}
          </span>
        </div>
      ),
    },
    {
      key: 'member_count',
      header: 'Member Aktif',
      align: 'right',
      render: (m) => (
        <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-800 dark:text-slate-200">
          <Users className="h-3 w-3 text-slate-400" />
          {m.member_count.toLocaleString('id-ID')}
        </span>
      ),
    },
    {
      key: 'is_active',
      header: 'Status',
      align: 'center',
      render: (m) => (
        <button
          type="button"
          disabled={togglingId === m.membership_id}
          onClick={(e) => {
            e.stopPropagation();
            void handleToggleStatus(m);
          }}
          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold transition ${
            m.is_active
              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
              : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
          }`}
        >
          {togglingId === m.membership_id ? '...' : m.is_active ? 'Aktif' : 'Non-Aktif'}
        </button>
      ),
    },
  ];

  return (
    <FormTemplateMaster
      title="Master Membership & Loyalty Rules"
      subtitle="Kelola tier membership (public.t_membership): syarat naik level, diskon, cashback, rasio poin, masa berlaku, dan auto-upgrade checkout POS."
      rows={rows}
      columns={cols}
      getRowId={(m) => m.membership_id}
      loading={membershipsQ.isLoading}
      mode={mode}
      formTitle={
        form.membership_id !== undefined
          ? `Edit Rules Membership #${form.membership_id} (${form.membership_name})`
          : 'Tambah Level Membership Baru'
      }
      saving={saving}
      onAdd={openAdd}
      onEdit={openEdit}
      onSave={() => void handleSave()}
      onCancel={() => setMode('list')}
      onRefresh={() => void membershipsQ.refetch()}
      feedbackBanner={
        feedback ? (
          <div
            className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
            }`}
          >
            {feedback.text}
          </div>
        ) : undefined
      }
      renderForm={() => (
        <div className="space-y-5 text-xs">
          <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 px-3.5 py-2.5 text-indigo-900 dark:text-indigo-200 flex items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>
              Perubahan rules di sini langsung menjadi sumber pilihan di <strong>Data Pelanggan &amp; Member</strong> serta
              menjadi acuan kalkulasi <strong>diskon, cashback, perolehan poin, dan auto-upgrade</strong> di Kasir POS.
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-2">
              <label className="font-semibold text-slate-700 dark:text-slate-200">Nama Level Membership *</label>
              <input
                required
                maxLength={50}
                value={form.membership_name}
                onChange={(e) => setForm({ ...form, membership_name: e.target.value })}
                placeholder="Contoh: Basic, Silver, Gold, Platinum, VIP"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-200">Kode Tier</label>
              <input
                maxLength={30}
                value={form.tier_code}
                onChange={(e) => setForm({ ...form, tier_code: e.target.value.toUpperCase() })}
                placeholder="GOLD"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-200">Urutan Level (`tier_order`)</label>
              <input
                type="number"
                min="0"
                value={form.tier_order}
                onChange={(e) => setForm({ ...form, tier_order: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="font-semibold text-slate-700 dark:text-slate-200">Deskripsi Rules</label>
              <input
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Penjelasan singkat syarat & keuntungan level ini..."
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-200">Warna Badge</label>
              <select
                value={form.badge_color}
                onChange={(e) => setForm({ ...form, badge_color: e.target.value as MembershipBadgeColor })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              >
                {BADGE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4">
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-200">Min. Akumulasi Belanja (Rp)</label>
              <input
                type="number"
                min="0"
                step="50000"
                value={form.min_spending}
                onChange={(e) => setForm({ ...form, min_spending: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-sm text-right"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-200">Min. Poin Syarat Level</label>
              <input
                type="number"
                min="0"
                value={form.min_points}
                onChange={(e) => setForm({ ...form, min_points: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-sm text-right"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-200">Diskon Otomatis (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={form.discount_percentage}
                onChange={(e) => setForm({ ...form, discount_percentage: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-sm text-right"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-200">Cashback Belanja (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={form.cashback_percentage}
                onChange={(e) => setForm({ ...form, cashback_percentage: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-sm text-right"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4">
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-200">Belanja per Poin (Rp)</label>
              <input
                type="number"
                min="0"
                step="1000"
                value={form.spend_per_point}
                onChange={(e) => setForm({ ...form, spend_per_point: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-sm text-right"
              />
              <p className="mt-1 text-[10px] text-slate-400">Contoh: 10000 (tiap belanja Rp 10.000)</p>
            </div>
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-200">Poin Diperoleh</label>
              <input
                type="number"
                min="0"
                value={form.point_earned}
                onChange={(e) => setForm({ ...form, point_earned: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-sm text-right"
              />
              <p className="mt-1 text-[10px] text-slate-400">Jumlah poin yang didapat per kelipatan</p>
            </div>
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-200">Nilai Tukar 1 Poin (Rp)</label>
              <input
                type="number"
                min="0"
                step="10"
                value={form.point_value_rupiah}
                onChange={(e) => setForm({ ...form, point_value_rupiah: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-sm text-right"
              />
              <p className="mt-1 text-[10px] text-slate-400">Contoh: 100 (100 poin = Rp 10.000)</p>
            </div>
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-200">Masa Berlaku (Hari)</label>
              <input
                type="number"
                min="0"
                value={form.validity_days}
                onChange={(e) => setForm({ ...form, validity_days: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-sm text-right"
              />
              <p className="mt-1 text-[10px] text-slate-400">0 = Seumur Hidup / Tanpa Kedaluwarsa</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={form.auto_upgrade}
                onChange={(e) => setForm({ ...form, auto_upgrade: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              <TrendingUp className="h-3.5 w-3.5 text-emerald-600" />
              Auto-Upgrade Otomatis saat Syarat Belanja / Poin Tercapai
            </label>

            <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              <CheckCircle2 className="h-3.5 w-3.5 text-indigo-600" />
              Level Aktif (tersedia di pilihan Data Pelanggan &amp; Member)
            </label>
          </div>
        </div>
      )}
    />
  );
}
