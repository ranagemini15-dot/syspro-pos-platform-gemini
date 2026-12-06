import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Image as ImageIcon, MapPin, Receipt, RotateCcw, ShieldCheck, Store, Upload } from 'lucide-react';
import {
  backofficeApi,
  type OrgBranchOption,
  type OrgEntityOption,
  type OrgOutletOption,
} from '../../../lib/backofficeApi';
import { APIError } from '../../../lib/api';
import { useBrandingStore } from '../../../store/brandingStore';
import type { DataGridColumn } from '../../../hooks/useDataGrid';
import { TenantBrandLogo } from '../../common/TenantBrandLogo';
import { FormTemplateMaster } from '../../templates/FormTemplateMaster';
import { OrgAddressBookPanel } from './OrgAddressBookPanel';

const OUTLET_TYPES = [
  { value: 'STORE', label: 'STORE — Toko Permanen / Retail' },
  { value: 'EXHIBITION', label: 'EXHIBITION — Pameran / Event / Bazaar' },
  { value: 'WAREHOUSE', label: 'WAREHOUSE — Gudang / Distribusi' },
  { value: 'ONLINE', label: 'ONLINE — Marketplace / E-Commerce' },
] as const;

const ROUNDING_MODES = [
  { value: 'NONE', label: 'NONE (Tanpa Pembulatan)' },
  { value: 'NEAREST', label: 'NEAREST (Terdekat)' },
  { value: 'UP', label: 'UP (Ke Atas)' },
  { value: 'DOWN', label: 'DOWN (Ke Bawah)' },
] as const;

function outletTypeBadge(rawType?: string) {
  const t = (rawType || 'STORE').toUpperCase();
  switch (t) {
    case 'EXHIBITION':
    case 'POPUP':
      return 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    case 'WAREHOUSE':
      return 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700';
    case 'ONLINE':
      return 'bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800';
    default:
      return 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
  }
}

interface CompanyOutletSectionProps {
  entities: OrgEntityOption[];
  branches: OrgBranchOption[];
  outlets: OrgOutletOption[];
  isLoading: boolean;
  onRefresh: () => void;
  topBanner?: ReactNode;
  onFeedback?: (fb: { type: 'ok' | 'err'; text: string } | null) => void;
}

export function CompanyOutletSection({
  entities,
  branches,
  outlets,
  isLoading,
  onRefresh,
  topBanner,
  onFeedback,
}: CompanyOutletSectionProps) {
  const queryClient = useQueryClient();
  const tenantLogoFallback = useBrandingStore((s) => s.branding.logo_url);
  const outletLogoInputRef = useRef<HTMLInputElement | null>(null);
  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [localFeedback, setLocalFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [filterEntityId, setFilterEntityId] = useState<number>(0);
  const [filterBranchId, setFilterBranchId] = useState<number>(0);
  const [filterType, setFilterType] = useState<string>('');

  const [form, setForm] = useState({
    outlet_id: 0,
    branch_id: 0,
    outlet_code: '',
    outlet_name: '',
    outlet_type: 'STORE',
    alamat: '',
    kota: '',
    provinsi: '',
    kode_pos: '',
    phone: '',
    email: '',
    manager_name: '',
    manager_phone: '',
    operating_hours: '',
    maps_url: '',
    logo_url: '',
    is_active: true,
    is_pkp: false,
    tax_rate: '0',
    service_charge_rate: '0',
    rounding_mode: 'NONE',
    rounding_value: '100',
    is_tax_included: true,
    is_current_event: false,
    use_sesi_kasir: true,
    receipt_header: 'SYAAMIL STORE',
    receipt_header_2: '',
    receipt_footer: 'Terima kasih telah berbelanja!',
    receipt_footer_2: '',
  });

  const entityMap = useMemo(() => {
    const m = new Map<number, OrgEntityOption>();
    entities.forEach((e) => m.set(e.entity_id, e));
    return m;
  }, [entities]);

  const branchMap = useMemo(() => {
    const m = new Map<number, OrgBranchOption>();
    branches.forEach((b) => m.set(b.branch_id, b));
    return m;
  }, [branches]);

  const branchesByEntity = useMemo(() => {
    const groups: { entity: OrgEntityOption; items: OrgBranchOption[] }[] = [];
    entities.forEach((e) => {
      const items = branches.filter((b) => b.entity_id === e.entity_id);
      if (items.length > 0) groups.push({ entity: e, items });
    });
    return groups;
  }, [entities, branches]);

  const filterBranches = useMemo(
    () => (filterEntityId > 0 ? branches.filter((b) => b.entity_id === filterEntityId) : branches),
    [branches, filterEntityId],
  );

  const filteredOutlets = useMemo(() => {
    return outlets.filter((o) => {
      const b = branchMap.get(o.branch_id);
      const entId = o.entity_id || b?.entity_id || 0;
      if (filterEntityId > 0 && entId !== filterEntityId) return false;
      if (filterBranchId > 0 && o.branch_id !== filterBranchId) return false;
      if (filterType && (o.outlet_type || 'STORE').toUpperCase() !== filterType) return false;
      return true;
    });
  }, [outlets, branchMap, filterEntityId, filterBranchId, filterType]);

  const reportFeedback = (fb: { type: 'ok' | 'err'; text: string } | null) => {
    if (onFeedback) {
      onFeedback(fb);
    } else {
      setLocalFeedback(fb);
    }
  };

  const handleUploadOutletLogo = async (file: File) => {
    if (!form.outlet_id) {
      reportFeedback({ type: 'err', text: 'Simpan lokasi terlebih dahulu sebelum mengunggah logo store.' });
      return;
    }
    setUploadingLogo(true);
    reportFeedback(null);
    try {
      const updated = await backofficeApi.uploadOutletLogo(form.outlet_id, file);
      setForm((prev) => ({ ...prev, logo_url: updated.logo_url }));
      reportFeedback({ type: 'ok', text: `Logo Store berhasil diunggah (${updated.logo_url}).` });
      onRefresh();
      void queryClient.invalidateQueries({ queryKey: ['bo-org-hierarchy'] });
      void queryClient.invalidateQueries({ queryKey: ['bo-outlets'] });
    } catch (err) {
      reportFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : err instanceof Error ? err.message : 'Gagal mengunggah logo store.',
      });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    reportFeedback(null);
    try {
      if (!form.branch_id) throw new Error('Pilih Cabang induk terlebih dahulu.');
      if (!form.outlet_code.trim() || !form.outlet_name.trim()) {
        throw new Error('Kode dan Nama Lokasi wajib diisi.');
      }
      await backofficeApi.upsertOutlet({
        outlet_id: form.outlet_id || undefined,
        branch_id: form.branch_id,
        outlet_code: form.outlet_code.trim().toUpperCase(),
        outlet_name: form.outlet_name.trim(),
        outlet_type: form.outlet_type,
        alamat: form.alamat.trim(),
        kota: form.kota.trim(),
        provinsi: form.provinsi.trim(),
        kode_pos: form.kode_pos.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        manager_name: form.manager_name.trim(),
        manager_phone: form.manager_phone.trim(),
        operating_hours: form.operating_hours.trim(),
        maps_url: form.maps_url.trim(),
        logo_url: form.logo_url.trim(),
        is_active: form.is_active,
        is_pkp: form.is_pkp,
        tax_rate: Number(form.tax_rate) || 0,
        service_charge_rate: Number(form.service_charge_rate) || 0,
        rounding_mode: form.rounding_mode,
        rounding_value: Number(form.rounding_value) || 100,
        is_tax_included: form.is_tax_included,
        is_current_event: form.is_current_event,
        use_sesi_kasir: form.use_sesi_kasir,
        receipt_header: form.receipt_header.trim(),
        receipt_header_2: form.receipt_header_2.trim(),
        receipt_footer: form.receipt_footer.trim(),
        receipt_footer_2: form.receipt_footer_2.trim(),
      });
      reportFeedback({
        type: 'ok',
        text: `Lokasi "${form.outlet_name}" (${form.outlet_code.toUpperCase()}) berhasil disimpan & disinkronkan ke POS.`,
      });
      setMode('list');
      onRefresh();
      void queryClient.invalidateQueries({ queryKey: ['bo-org-hierarchy'] });
      void queryClient.invalidateQueries({ queryKey: ['bo-outlets'] });
      void queryClient.invalidateQueries({ queryKey: ['bo-pameran'] });
    } catch (err) {
      reportFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : err instanceof Error ? err.message : 'Gagal menyimpan lokasi.',
      });
    } finally {
      setSaving(false);
    }
  };

  const columns: DataGridColumn<OrgOutletOption>[] = [
    {
      key: 'outlet_code',
      header: 'Kode Lokasi',
      render: (o) => (
        <div className="flex items-center gap-1.5">
          <span className="font-mono font-bold text-slate-900 dark:text-white">{o.outlet_code}</span>
          {o.is_current_event && (
            <span
              title="Lokasi Default Aktif POS"
              className="rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 px-1.5 py-0.5 text-[10px] font-bold"
            >
              DEFAULT
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'outlet_name',
      header: 'Nama Outlet / Pameran',
      accessor: (o) => `${o.outlet_name} ${o.outlet_type ?? 'STORE'} ${o.kota ?? ''}`,
      render: (o) => (
        <div>
          <div className="font-semibold text-slate-900 dark:text-white">{o.outlet_name}</div>
          <div className="flex items-center gap-1.5 mt-0.5">
            <span
              className={`inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase ${outletTypeBadge(
                o.outlet_type,
              )}`}
            >
              {o.outlet_type || 'STORE'}
            </span>
            {o.kota && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-0.5">
                <MapPin className="h-3 w-3" /> {o.kota}
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'branch_id',
      header: 'Entitas → Cabang',
      accessor: (o) => {
        const b = branchMap.get(o.branch_id);
        const e = entityMap.get(o.entity_id || b?.entity_id || 0);
        return `${e?.entity_name ?? ''} ${b?.branch_name ?? ''}`;
      },
      render: (o) => {
        const b = branchMap.get(o.branch_id);
        const e = entityMap.get(o.entity_id || b?.entity_id || 0);
        return (
          <div className="text-xs">
            <div className="font-semibold text-slate-700 dark:text-slate-200">{b?.branch_name ?? `Cabang #${o.branch_id}`}</div>
            <div className="text-[11px] text-slate-400">
              {e?.entity_name ?? `Entitas #${o.entity_id ?? '-'}`}
              {o.default_warehouse_code ? ` • Gudang: ${o.default_warehouse_code}` : ''}
            </div>
          </div>
        );
      },
    },
    {
      key: 'tax_rate',
      header: 'Pajak / Bulat',
      align: 'right',
      accessor: (o) => `${o.tax_rate ?? 0}% ${o.rounding_mode ?? 'NONE'}`,
      render: (o) => (
        <div className="text-right text-[11px]">
          <div className="font-mono font-semibold text-slate-700 dark:text-slate-200">
            PPN {o.tax_rate ?? 0}% / Svc {o.service_charge_rate ?? 0}%
          </div>
          <div className="text-slate-400">
            {o.rounding_mode && o.rounding_mode !== 'NONE'
              ? `${o.rounding_mode} (${o.rounding_value ?? 100})`
              : 'Eksak Rp 1'}
          </div>
        </div>
      ),
    },
    {
      key: 'use_sesi_kasir',
      header: 'Shift Kasir',
      align: 'center',
      accessor: (o) => (o.use_sesi_kasir ? 'Wajib Shift' : 'Bebas'),
      render: (o) =>
        o.use_sesi_kasir ? (
          <span className="rounded-full bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 text-[11px] font-bold">
            Wajib Shift
          </span>
        ) : (
          <span className="text-[11px] text-slate-400">Bebas</span>
        ),
    },
    {
      key: 'is_active',
      header: 'Status',
      align: 'center',
      accessor: (o) => (o.is_active !== false ? 'Aktif' : 'Non-Aktif'),
      render: (o) =>
        o.is_active !== false ? (
          <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[11px] font-bold">
            Aktif
          </span>
        ) : (
          <span className="rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 px-2 py-0.5 text-[11px] font-bold">
            Non-Aktif
          </span>
        ),
    },
  ];

  const hierarchyFilterBar = (
    <div className="space-y-3">
      {topBanner}
      {!onFeedback && localFeedback && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${
            localFeedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
              : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
          }`}
        >
          {localFeedback.text}
        </div>
      )}
      {mode === 'list' && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-3 py-2 text-xs">
          <span className="font-bold text-slate-500 dark:text-slate-400">Filter Hierarki:</span>
          <select
            value={filterEntityId}
            onChange={(e) => {
              setFilterEntityId(Number(e.target.value));
              setFilterBranchId(0);
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium"
          >
            <option value={0}>Semua Entitas ({entities.length})</option>
            {entities.map((e) => (
              <option key={e.entity_id} value={e.entity_id}>
                {e.entity_code} — {e.entity_name}
              </option>
            ))}
          </select>
          <select
            value={filterBranchId}
            onChange={(e) => setFilterBranchId(Number(e.target.value))}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium"
          >
            <option value={0}>Semua Cabang ({filterBranches.length})</option>
            {filterBranches.map((b) => (
              <option key={b.branch_id} value={b.branch_id}>
                {b.branch_code} — {b.branch_name}
              </option>
            ))}
          </select>
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium"
          >
            <option value="">Semua Tipe Lokasi</option>
            {OUTLET_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.value}
              </option>
            ))}
          </select>
          <span className="ml-auto text-[11px] text-slate-400">
            Menampilkan <strong className="text-slate-700 dark:text-slate-200">{filteredOutlets.length}</strong> dari {outlets.length} lokasi (SSOT)
          </span>
        </div>
      )}
    </div>
  );

  return (
    <FormTemplateMaster
      title="Company Setup — Outlet & Pameran (SSOT)"
      subtitle="Level 4 hierarki Multi-Tenant (public.t_org_outlet). Satu sumber kebenaran untuk Toko Retail, Booth Pameran, Gudang, dan Online — otomatis tersinkron ke konfigurasi POS & struk."
      rows={filteredOutlets}
      columns={columns}
      getRowId={(o) => o.outlet_id}
      loading={isLoading}
      mode={mode}
      saving={saving}
      onAdd={() => {
        const defaultBranch = filterBranchId || filterBranches[0]?.branch_id || branches[0]?.branch_id || 0;
        setForm({
          outlet_id: 0,
          branch_id: defaultBranch,
          outlet_code: '',
          outlet_name: '',
          outlet_type: 'STORE',
          alamat: '',
          kota: '',
          provinsi: '',
          kode_pos: '',
          phone: '',
          email: '',
          manager_name: '',
          manager_phone: '',
          operating_hours: '',
          maps_url: '',
          logo_url: '',
          is_active: true,
          is_pkp: false,
          tax_rate: '0',
          service_charge_rate: '0',
          rounding_mode: 'NONE',
          rounding_value: '100',
          is_tax_included: true,
          is_current_event: false,
          use_sesi_kasir: true,
          receipt_header: 'SYAAMIL STORE',
          receipt_header_2: '',
          receipt_footer: 'Terima kasih telah berbelanja!',
          receipt_footer_2: '',
        });
        setMode('form');
      }}
      onEdit={(o) => {
        setForm({
          outlet_id: o.outlet_id,
          branch_id: o.branch_id,
          outlet_code: o.outlet_code,
          outlet_name: o.outlet_name,
          outlet_type: (o.outlet_type || 'STORE').toUpperCase(),
          alamat: o.alamat || '',
          kota: o.kota || '',
          provinsi: o.provinsi || '',
          kode_pos: o.kode_pos || '',
          phone: o.phone || '',
          email: o.email || '',
          manager_name: o.manager_name || '',
          manager_phone: o.manager_phone || '',
          operating_hours: o.operating_hours || '',
          maps_url: o.maps_url || '',
          logo_url: o.logo_url || '',
          is_active: o.is_active !== false,
          is_pkp: Boolean(o.is_pkp),
          tax_rate: String(o.tax_rate ?? 0),
          service_charge_rate: String(o.service_charge_rate ?? 0),
          rounding_mode: (o.rounding_mode || 'NONE').toUpperCase(),
          rounding_value: String(o.rounding_value || 100),
          is_tax_included: o.is_tax_included !== false,
          is_current_event: Boolean(o.is_current_event),
          use_sesi_kasir: Boolean(o.use_sesi_kasir),
          receipt_header: o.receipt_header || '',
          receipt_header_2: o.receipt_header_2 || '',
          receipt_footer: o.receipt_footer || '',
          receipt_footer_2: o.receipt_footer_2 || '',
        });
        setMode('form');
      }}
      onSave={() => void handleSave()}
      onCancel={() => setMode('list')}
      onRefresh={onRefresh}
      feedbackBanner={hierarchyFilterBar}
      renderForm={() => (
        <div className="space-y-5 text-xs">
          {/* 1. Identitas & Parent Hierarki */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-4">
            <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-white">
              <Store className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Identitas Lokasi &amp; Induk Organisasi
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="md:col-span-2">
                <label className="font-semibold">Cabang Induk (Entitas → Cabang) *</label>
                <select
                  value={form.branch_id}
                  onChange={(e) => setForm({ ...form, branch_id: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                >
                  <option value={0}>-- Pilih Cabang Induk --</option>
                  {branchesByEntity.map((grp) => (
                    <optgroup key={grp.entity.entity_id} label={`${grp.entity.entity_code} — ${grp.entity.entity_name}`}>
                      {grp.items.map((b) => (
                        <option key={b.branch_id} value={b.branch_id}>
                          {b.branch_code} — {b.branch_name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold">Kode Lokasi *</label>
                <input
                  value={form.outlet_code}
                  onChange={(e) => setForm({ ...form, outlet_code: e.target.value.toUpperCase() })}
                  placeholder="OUT-BDG-01 / PMR-008"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Tipe Lokasi *</label>
                <select
                  value={form.outlet_type}
                  onChange={(e) => setForm({ ...form, outlet_type: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                >
                  {OUTLET_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="font-semibold">Nama Outlet / Booth Pameran *</label>
                <input
                  value={form.outlet_name}
                  onChange={(e) => setForm({ ...form, outlet_name: e.target.value })}
                  placeholder="Syaamil Store Dago / Booth IBF Jakarta"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Kota</label>
                <input
                  value={form.kota}
                  onChange={(e) => setForm({ ...form, kota: e.target.value })}
                  placeholder="Bandung"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Telepon Lokasi / WhatsApp</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="022-7208298 / 0812-..."
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2 lg:col-span-4">
                <label className="font-semibold">Alamat Lengkap Lokasi (Tampil di Struk &amp; Auto-Sync `t_pameran`)</label>
                <input
                  value={form.alamat}
                  onChange={(e) => setForm({ ...form, alamat: e.target.value })}
                  placeholder="Jl. Babakan Sari No. 71, Bandung"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Provinsi</label>
                <input
                  value={form.provinsi}
                  onChange={(e) => setForm({ ...form, provinsi: e.target.value })}
                  placeholder="Jawa Barat"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Kode Pos</label>
                <input
                  value={form.kode_pos}
                  onChange={(e) => setForm({ ...form, kode_pos: e.target.value })}
                  placeholder="40283"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Email Outlet / Toko</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="store@syaamil.co.id"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Jam Operasional</label>
                <input
                  value={form.operating_hours}
                  onChange={(e) => setForm({ ...form, operating_hours: e.target.value })}
                  placeholder="Senin–Sabtu, 08:30–17:00 WIB"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Kepala Toko / PIC Lokasi</label>
                <input
                  value={form.manager_name}
                  onChange={(e) => setForm({ ...form, manager_name: e.target.value })}
                  placeholder="Nama Store Manager / PIC"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">No. HP / WA PIC Lokasi</label>
                <input
                  value={form.manager_phone}
                  onChange={(e) => setForm({ ...form, manager_phone: e.target.value })}
                  placeholder="0812-xxxx-xxxx"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="font-semibold">Link Google Maps Lokasi</label>
                <input
                  value={form.maps_url}
                  onChange={(e) => setForm({ ...form, maps_url: e.target.value })}
                  placeholder="https://maps.google.com/..."
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <OrgAddressBookPanel
              ownerLevel="OUTLET"
              ownerId={form.outlet_id}
              ownerLabel={`Outlet ${form.outlet_name || ''}`}
              onSynced={onRefresh}
            />

            {/* Logo Store (Opsional - Warisi Logo PT -> Holding jika kosong) */}
            {(() => {
              const selectedBranch = branchMap.get(form.branch_id);
              const parentEntity = selectedBranch ? entityMap.get(selectedBranch.entity_id) : undefined;
              const inheritedLogo = parentEntity?.logo_url || tenantLogoFallback || '/syaamil-group-logo.svg';
              const inheritedSource = parentEntity?.logo_url
                ? `Warisan Logo PT (${parentEntity.entity_name})`
                : 'Warisan Logo Holding (Tenant)';
              return (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-3.5 flex flex-wrap items-center gap-4">
                  <TenantBrandLogo
                    src={form.logo_url || inheritedLogo}
                    alt={form.outlet_name || 'Logo Store'}
                    size="lg"
                    className="bg-slate-900"
                  />
                  <div className="flex-1 min-w-[220px] space-y-1.5">
                    <div className="font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                      <ImageIcon className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      Logo Store / Booth (Untuk Struk &amp; Customer Display)
                      <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                        {form.logo_url ? 'Logo Khusus Store' : inheritedSource}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Kosongkan jika ingin otomatis mewarisi Logo PT / Holding. Upload di sini hanya jika toko/pameran ini memiliki logo sendiri.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={outletLogoInputRef}
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,.svg"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleUploadOutletLogo(file);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        disabled={uploadingLogo || !form.outlet_id}
                        onClick={() => outletLogoInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-3 py-1.5 text-xs font-bold transition"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {uploadingLogo ? 'Mengunggah...' : 'Upload Logo Store'}
                      </button>
                      <button
                        type="button"
                        disabled={!form.logo_url}
                        onClick={() => setForm({ ...form, logo_url: '' })}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Reset Default (Ikuti PT / Holding)
                      </button>
                      {!form.outlet_id && (
                        <span className="text-[11px] text-amber-600 dark:text-amber-400">Simpan lokasi dahulu untuk upload file logo.</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* 2. Kebijakan Pajak, Pembulatan Tunai & Operasional Shift */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-4">
            <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-white">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Pajak, Pembulatan Tunai &amp; Kebijakan Kasir
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="font-semibold">Tarif PPN (%)</label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={form.tax_rate}
                  onChange={(e) => setForm({ ...form, tax_rate: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Service Charge (%)</label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={form.service_charge_rate}
                  onChange={(e) => setForm({ ...form, service_charge_rate: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Pembulatan Tunai (Cash Only)</label>
                <select
                  value={form.rounding_mode}
                  onChange={(e) => setForm({ ...form, rounding_mode: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                >
                  {ROUNDING_MODES.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold">Kelipatan Pembulatan (Rp)</label>
                <input
                  type="number"
                  min={1}
                  step={50}
                  value={form.rounding_value}
                  onChange={(e) => setForm({ ...form, rounding_value: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-5 pt-1">
              <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.use_sesi_kasir}
                  onChange={(e) => setForm({ ...form, use_sesi_kasir: e.target.checked })}
                />
                Wajib Buka Sesi Kasir (Shift)
              </label>
              <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_current_event}
                  onChange={(e) => setForm({ ...form, is_current_event: e.target.checked })}
                />
                Jadikan Lokasi Default Aktif di POS
              </label>
              <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_tax_included}
                  onChange={(e) => setForm({ ...form, is_tax_included: e.target.checked })}
                />
                Harga Sudah Termasuk Pajak (Tax Included)
              </label>
              <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_pkp}
                  onChange={(e) => setForm({ ...form, is_pkp: e.target.checked })}
                />
                Status PKP
              </label>
              <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                />
                Lokasi Aktif
              </label>
            </div>
          </div>

          {/* 3. Header & Footer Struk */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-3">
            <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-white">
              <Receipt className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              Header &amp; Footer Struk Belanja
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold">Header Struk Baris 1</label>
                <input
                  value={form.receipt_header}
                  onChange={(e) => setForm({ ...form, receipt_header: e.target.value })}
                  placeholder="SYAAMIL STORE PUSAT"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Header Struk Baris 2</label>
                <input
                  value={form.receipt_header_2}
                  onChange={(e) => setForm({ ...form, receipt_header_2: e.target.value })}
                  placeholder="Jl. Babakan Sari No. 71 Bandung"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Footer Struk Baris 1</label>
                <input
                  value={form.receipt_footer}
                  onChange={(e) => setForm({ ...form, receipt_footer: e.target.value })}
                  placeholder="Terima kasih telah berbelanja!"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Footer Struk Baris 2</label>
                <input
                  value={form.receipt_footer_2}
                  onChange={(e) => setForm({ ...form, receipt_footer_2: e.target.value })}
                  placeholder="Barang yang sudah dibeli tidak dapat ditukar"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-emerald-700 dark:text-emerald-400 pt-1">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              Single Source of Truth: Menyimpan lokasi di sini otomatis menyinkronkan konfigurasi POS &amp; tabel bridge pameran secara atomik.
            </div>
          </div>
        </div>
      )}
    />
  );
}
