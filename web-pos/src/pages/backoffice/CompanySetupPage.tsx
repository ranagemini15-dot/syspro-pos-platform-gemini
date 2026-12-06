import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useNavigate } from 'react-router-dom';
import { Building2, Check, FolderKanban, Image as ImageIcon, Laptop, Layers, Moon, Palette, RotateCcw, Store, Sun, Upload, Warehouse } from 'lucide-react';
import { backofficeApi, type OrgBranchOption, type OrgEntityOption, type OrgTenantOption } from '../../lib/backofficeApi';
import { APIError } from '../../lib/api';
import { isDeveloperRole, resolveSessionRoleId } from '../../lib/roleAccess';
import { useAuthStore } from '../../store/authStore';
import { useBrandingStore } from '../../store/brandingStore';
import { THEME_PRESETS, type ThemeMode, normalizeThemeAccent, normalizeThemeMode } from '../../store/themeStore';
import type { DataGridColumn } from '../../hooks/useDataGrid';
import { TenantBrandLogo } from '../../components/common/TenantBrandLogo';
import { FormTemplateMaster } from '../../components/templates/FormTemplateMaster';
import { CompanyOutletSection } from '../../components/backoffice/company/CompanyOutletSection';

type CompanyLevel = 'tenant' | 'entity' | 'branch' | 'outlet';

/**
 * Unified 4-Level Multi-Tenant Company Setup:
 * 1. Tenant & Branding (/backoffice/company/tenant)
 * 2. Entitas / PT      (/backoffice/company/entity)
 * 3. Cabang / Region   (/backoffice/company/branch)
 * 4. Outlet & Pameran  (/backoffice/company/outlet — SSOT)
 */
export function CompanySetupPage() {
  const { level: rawLevel } = useParams<{ level: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, role, scopes } = useAuthStore();
  const setBranding = useBrandingStore((s) => s.setBranding);
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);
  const entityLogoInputRef = useRef<HTMLInputElement | null>(null);

  const roleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  const isDev = isDeveloperRole(roleId);

  const level: CompanyLevel =
    rawLevel === 'entity'
      ? 'entity'
      : rawLevel === 'branch'
        ? 'branch'
        : rawLevel === 'outlet'
          ? 'outlet'
          : 'tenant';

  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [branchFilterEntityId, setBranchFilterEntityId] = useState<number>(0);

  const [tenantForm, setTenantForm] = useState({
    tenant_id: 0,
    tenant_code: '',
    tenant_name: '',
    brand_name: 'Syaamil Group',
    app_title: 'Syaamil Group',
    app_subtitle: 'SYSPro Point of Sales',
    logo_url: '/syaamil-group-logo.svg',
    default_theme_mode: 'dark' as ThemeMode,
    default_theme_preset: 'syaamil',
    base_currency_code: 'IDR',
    is_active: true,
  });
  const [entityForm, setEntityForm] = useState({
    entity_id: 0,
    tenant_id: 0,
    entity_code: '',
    entity_name: '',
    legal_name: '',
    npwp: '',
    alamat: '',
    phone: '',
    logo_url: '',
    base_currency_code: 'IDR',
    is_active: true,
  });
  const [branchForm, setBranchForm] = useState({
    branch_id: 0,
    entity_id: 0,
    branch_code: '',
    branch_name: '',
    branch_type: 'RETAIL',
    cost_center_code: '',
    is_active: true,
  });

  const { data: org, isLoading, refetch } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
  });

  const tenants = org?.tenants ?? [];
  const entities = org?.entities ?? [];
  const branches = org?.branches ?? [];
  const outlets = org?.outlets ?? [];

  const filteredBranches = useMemo(
    () => (branchFilterEntityId > 0 ? branches.filter((b) => b.entity_id === branchFilterEntityId) : branches),
    [branches, branchFilterEntityId],
  );

  const switchLevel = (next: CompanyLevel) => {
    setMode('list');
    setFeedback(null);
    navigate(`/backoffice/company/${next}`);
  };

  const handleUploadTenantLogo = async (file: File) => {
    if (!tenantForm.tenant_id) {
      setFeedback({ type: 'err', text: 'Simpan tenant terlebih dahulu sebelum mengunggah file logo.' });
      return;
    }
    setUploadingLogo(true);
    setFeedback(null);
    try {
      const updated = await backofficeApi.uploadTenantLogo(tenantForm.tenant_id, file);
      setTenantForm((prev) => ({ ...prev, logo_url: updated.logo_url }));
      setBranding(updated);
      setFeedback({ type: 'ok', text: `Logo tenant berhasil diunggah (${updated.logo_url}).` });
      void refetch();
      void queryClient.invalidateQueries({ queryKey: ['bo-org-hierarchy'] });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : err instanceof Error ? err.message : 'Gagal mengunggah logo.',
      });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleUploadEntityLogo = async (file: File) => {
    if (!entityForm.entity_id) {
      setFeedback({ type: 'err', text: 'Simpan entitas terlebih dahulu sebelum mengunggah logo PT.' });
      return;
    }
    setUploadingLogo(true);
    setFeedback(null);
    try {
      const updated = await backofficeApi.uploadEntityLogo(entityForm.entity_id, file);
      setEntityForm((prev) => ({ ...prev, logo_url: updated.logo_url }));
      setFeedback({ type: 'ok', text: `Logo PT berhasil diunggah (${updated.logo_url}).` });
      void refetch();
      void queryClient.invalidateQueries({ queryKey: ['bo-org-hierarchy'] });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : err instanceof Error ? err.message : 'Gagal mengunggah logo PT.',
      });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      if (level === 'tenant') {
        if (!isDev && tenantForm.tenant_id > 0) {
          const updated = await backofficeApi.updateTenantBranding(tenantForm.tenant_id, {
            brand_name: tenantForm.brand_name,
            app_title: tenantForm.app_title,
            app_subtitle: tenantForm.app_subtitle,
            logo_url: tenantForm.logo_url,
            default_theme_mode: tenantForm.default_theme_mode,
            default_theme_preset: tenantForm.default_theme_preset,
          });
          setBranding(updated, true);
          setFeedback({ type: 'ok', text: `Branding & Tema Default tenant "${updated.app_title}" berhasil disimpan.` });
        } else {
          await backofficeApi.upsertTenant(tenantForm);
          if (tenantForm.tenant_id > 0) {
            const refreshed = await backofficeApi.getSessionBranding().catch(() => null);
            if (refreshed && refreshed.tenant_id === tenantForm.tenant_id) {
              setBranding(refreshed, true);
            }
          }
          setFeedback({ type: 'ok', text: `Tenant "${tenantForm.tenant_name}" & pengaturan branding berhasil disimpan.` });
        }
      } else if (level === 'entity') {
        if (!entityForm.tenant_id) throw new Error('Pilih Tenant (Holding) terlebih dahulu.');
        await backofficeApi.upsertEntity(entityForm);
        setFeedback({ type: 'ok', text: `Entitas "${entityForm.entity_name}" berhasil disimpan.` });
      } else {
        if (!branchForm.entity_id) throw new Error('Pilih Entitas terlebih dahulu.');
        await backofficeApi.upsertBranch(branchForm);
        setFeedback({ type: 'ok', text: `Cabang "${branchForm.branch_name}" berhasil disimpan.` });
      }
      setMode('list');
      void refetch();
      void queryClient.invalidateQueries({ queryKey: ['bo-org-hierarchy'] });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : err instanceof Error ? err.message : 'Gagal menyimpan.' });
    } finally {
      setSaving(false);
    }
  };

  const levelTabs = (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => switchLevel('tenant')}
        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
          level === 'tenant' ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
        }`}
      >
        <Building2 className="h-3.5 w-3.5" /> 1. Tenant ({tenants.length})
      </button>
      <button
        type="button"
        onClick={() => switchLevel('entity')}
        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
          level === 'entity' ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
        }`}
      >
        <Layers className="h-3.5 w-3.5" /> 2. Entitas ({entities.length})
      </button>
      <button
        type="button"
        onClick={() => switchLevel('branch')}
        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
          level === 'branch' ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
        }`}
      >
        <FolderKanban className="h-3.5 w-3.5" /> 3. Cabang ({branches.length})
      </button>
      <button
        type="button"
        onClick={() => switchLevel('outlet')}
        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
          level === 'outlet'
            ? 'bg-indigo-600 text-white'
            : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
        }`}
      >
        <Store className="h-3.5 w-3.5" /> 4. Outlet &amp; Pameran ({outlets.length})
      </button>
      <button
        type="button"
        onClick={() => navigate('/backoffice/warehouses')}
        className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
      >
        <Warehouse className="h-3.5 w-3.5" /> 5. Gudang &amp; Rak
      </button>
    </div>
  );

  const feedbackBanner = (
    <div className="space-y-3">
      {levelTabs}
      {feedback && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
              : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}
    </div>
  );

  if (level === 'tenant') {
    const cols: DataGridColumn<OrgTenantOption>[] = [
      { key: 'tenant_id', header: 'ID', width: 64, align: 'center' },
      {
        key: 'logo_url',
        header: 'Logo',
        width: 72,
        align: 'center',
        sortable: false,
        filterable: false,
        render: (t) => (
          <div className="flex justify-center">
            <TenantBrandLogo src={t.logo_url} alt={t.app_title || t.tenant_name} size="sm" className="bg-slate-900" />
          </div>
        ),
      },
      { key: 'tenant_code', header: 'Kode Tenant', render: (t) => <span className="font-mono font-bold">{t.tenant_code}</span> },
      {
        key: 'tenant_name',
        header: 'Tenant & Brand Aplikasi',
        accessor: (t) => `${t.tenant_name} ${t.app_title ?? ''} ${t.brand_name ?? ''}`,
        render: (t) => (
          <div>
            <div className="font-bold text-slate-900 dark:text-white">{t.tenant_name}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Brand: <span className="font-semibold text-slate-700 dark:text-slate-200">{t.app_title || t.brand_name || t.tenant_name}</span>
              {t.app_subtitle ? ` • ${t.app_subtitle}` : ''}
            </div>
          </div>
        ),
      },
      {
        key: 'default_theme_preset',
        header: 'Tema Default Tenant',
        accessor: (t) => `${t.default_theme_preset ?? 'syaamil'} ${t.default_theme_mode ?? 'dark'}`,
        render: (t) => {
          const preset = THEME_PRESETS.find((p) => p.id === normalizeThemeAccent(t.default_theme_preset)) ?? THEME_PRESETS[0];
          return (
            <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-1 text-[11px] font-semibold">
              <span
                className="h-3 w-3 rounded-full shrink-0"
                style={{ background: `linear-gradient(135deg, ${preset.swatch}, ${preset.secondarySwatch})` }}
              />
              <span>{preset.label}</span>
              <span className="text-[10px] uppercase text-slate-400">({t.default_theme_mode || 'dark'})</span>
            </div>
          );
        },
      },
    ];
    return (
      <FormTemplateMaster
        title="Company Setup — Tenant, Branding & Tema (frmMasterTenant)"
        subtitle="Level 1 hierarki Multi-Tenant (public.t_org_tenant). Kelola logo tenant, nama aplikasi, serta tema default bagi seluruh pengguna di tenant ini."
        rows={tenants}
        columns={cols}
        getRowId={(t) => t.tenant_id}
        loading={isLoading}
        mode={mode}
        saving={saving}
        onAdd={
          isDev
            ? () => {
                setTenantForm({
                  tenant_id: 0,
                  tenant_code: '',
                  tenant_name: '',
                  brand_name: '',
                  app_title: '',
                  app_subtitle: 'SYSPro Point of Sales',
                  logo_url: '/syaamil-group-logo.svg',
                  default_theme_mode: 'dark',
                  default_theme_preset: 'syaamil',
                  base_currency_code: 'IDR',
                  is_active: true,
                });
                setMode('form');
              }
            : undefined
        }
        onEdit={(t) => {
          setTenantForm({
            tenant_id: t.tenant_id,
            tenant_code: t.tenant_code,
            tenant_name: t.tenant_name,
            brand_name: t.brand_name || t.tenant_name,
            app_title: t.app_title || t.brand_name || t.tenant_name,
            app_subtitle: t.app_subtitle || 'SYSPro Point of Sales',
            logo_url: t.logo_url || '/syaamil-group-logo.svg',
            default_theme_mode: normalizeThemeMode(t.default_theme_mode),
            default_theme_preset: normalizeThemeAccent(t.default_theme_preset),
            base_currency_code: t.base_currency_code || 'IDR',
            is_active: true,
          });
          setMode('form');
        }}
        onSave={() => void handleSave()}
        onCancel={() => setMode('list')}
        onRefresh={() => void refetch()}
        feedbackBanner={feedbackBanner}
        renderForm={() => {
          const activePreset =
            THEME_PRESETS.find((p) => p.id === normalizeThemeAccent(tenantForm.default_theme_preset)) ?? THEME_PRESETS[0];
          return (
            <div className="space-y-6 text-xs">
              {/* Identitas Dasar Tenant */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="font-semibold">Kode Tenant *</label>
                  <input
                    value={tenantForm.tenant_code}
                    disabled={!isDev && tenantForm.tenant_id > 0}
                    onChange={(e) => setTenantForm({ ...tenantForm, tenant_code: e.target.value.toUpperCase() })}
                    placeholder="SYAAMIL"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="font-semibold">Nama Tenant / Holding *</label>
                  <input
                    value={tenantForm.tenant_name}
                    disabled={!isDev && tenantForm.tenant_id > 0}
                    onChange={(e) => setTenantForm({ ...tenantForm, tenant_name: e.target.value })}
                    placeholder="Syaamil Group"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="font-semibold">Mata Uang Dasar</label>
                  <input
                    value={tenantForm.base_currency_code}
                    disabled={!isDev && tenantForm.tenant_id > 0}
                    onChange={(e) => setTenantForm({ ...tenantForm, base_currency_code: e.target.value.toUpperCase() })}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm disabled:opacity-60"
                  />
                </div>
              </div>

              {/* Branding & Logo Tenant */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-white">
                    <ImageIcon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    Identitas Visual &amp; Logo Tenant
                  </div>
                  <span className="text-[11px] text-slate-400">
                    Tampil di Sidebar, Layar Login, Topbar Kasir POS &amp; Favicon Browser
                  </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                  {/* Live Preview Card */}
                  <div className="lg:col-span-5 space-y-2.5">
                    <div
                      className="rounded-2xl p-4 text-white border border-white/10 shadow-md flex items-center gap-3"
                      style={{ backgroundColor: activePreset.sidebarPreview }}
                    >
                      <TenantBrandLogo src={tenantForm.logo_url} alt={tenantForm.app_title || tenantForm.tenant_name} size="lg" />
                      <div className="min-w-0">
                        <div className="font-bold text-base truncate">
                          {tenantForm.app_title || tenantForm.brand_name || tenantForm.tenant_name || 'Syaamil Group'}
                        </div>
                        <div className="text-[11px] text-slate-300 truncate">
                          {tenantForm.app_subtitle || 'SYSPro Point of Sales'}
                        </div>
                        <span
                          className="mt-1.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
                          style={{ backgroundColor: activePreset.swatch }}
                        >
                          {activePreset.label}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={logoFileInputRef}
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,.svg"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleUploadTenantLogo(file);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        disabled={uploadingLogo || !tenantForm.tenant_id}
                        onClick={() => logoFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-3 py-2 text-xs font-bold shadow-xs transition"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {uploadingLogo ? 'Mengunggah...' : 'Upload Logo (PNG/JPG/SVG)'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setTenantForm({
                            ...tenantForm,
                            logo_url: '/syaamil-group-logo.svg',
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-3 py-2 text-xs font-semibold transition"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Logo Syaamil Default
                      </button>
                    </div>
                    {!tenantForm.tenant_id && (
                      <p className="text-[11px] text-amber-600 dark:text-amber-400">
                        Simpan tenant terlebih dahulu jika ingin mengunggah file gambar dari komputer.
                      </p>
                    )}
                  </div>

                  {/* Text Fields */}
                  <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold">Nama Brand / Judul Aplikasi</label>
                      <input
                        value={tenantForm.app_title}
                        onChange={(e) => setTenantForm({ ...tenantForm, app_title: e.target.value, brand_name: e.target.value })}
                        placeholder="Syaamil Group"
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="font-semibold">Sub-judul / Tagline</label>
                      <input
                        value={tenantForm.app_subtitle}
                        onChange={(e) => setTenantForm({ ...tenantForm, app_subtitle: e.target.value })}
                        placeholder="SYSPro Point of Sales"
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="font-semibold">URL Logo (Otomatis terisi saat upload atau tempel URL)</label>
                      <input
                        value={tenantForm.logo_url}
                        onChange={(e) => setTenantForm({ ...tenantForm, logo_url: e.target.value })}
                        placeholder="/syaamil-group-logo.svg atau /uploads/branding/..."
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Pengaturan Tema Default Tenant */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-white">
                    <Palette className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    Tema Default Tingkat Tenant
                  </div>
                  <div className="inline-flex rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-1 gap-1">
                    {(
                      [
                        { id: 'light', label: 'Terang', icon: Sun },
                        { id: 'dark', label: 'Gelap', icon: Moon },
                        { id: 'system', label: 'Otomatis', icon: Laptop },
                      ] as const
                    ).map((m) => {
                      const Icon = m.icon;
                      const active = tenantForm.default_theme_mode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setTenantForm({ ...tenantForm, default_theme_mode: m.id })}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                            active
                              ? 'bg-indigo-600 text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Icon className="h-3 w-3" /> {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {THEME_PRESETS.map((p) => {
                    const selected = normalizeThemeAccent(tenantForm.default_theme_preset) === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setTenantForm({ ...tenantForm, default_theme_preset: p.id })}
                        className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${
                          selected
                            ? 'border-indigo-500 bg-white dark:bg-slate-900 ring-2 ring-indigo-500/30 shadow-xs'
                            : 'border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/50 hover:bg-white dark:hover:bg-slate-900'
                        }`}
                      >
                        <span
                          className="relative h-10 w-10 rounded-xl shrink-0 flex items-center justify-center border border-black/15 shadow-xs"
                          style={{ backgroundColor: p.sidebarPreview }}
                        >
                          <span
                            className="h-5 w-5 rounded-full"
                            style={{ background: `linear-gradient(135deg, ${p.swatch}, ${p.secondarySwatch})` }}
                          />
                          {selected && (
                            <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow">
                              <Check className="h-2.5 w-2.5 stroke-[3]" />
                            </span>
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold text-xs text-slate-900 dark:text-white truncate">{p.label}</div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-1">{p.tagline}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        }}
      />
    );
  }

  if (level === 'entity') {
    const cols: DataGridColumn<OrgEntityOption>[] = [
      { key: 'entity_id', header: 'ID', width: 64, align: 'center' },
      {
        key: 'logo_url',
        header: 'Logo PT',
        width: 72,
        align: 'center',
        sortable: false,
        filterable: false,
        render: (e) => {
          const parentTenant = tenants.find((t) => t.tenant_id === e.tenant_id);
          return (
            <div className="flex justify-center">
              <TenantBrandLogo
                src={e.logo_url || parentTenant?.logo_url}
                alt={e.entity_name}
                size="sm"
                className={e.logo_url ? 'bg-slate-900' : 'bg-slate-800/60 opacity-60'}
              />
            </div>
          );
        },
      },
      { key: 'tenant_id', header: 'Tenant', render: (e) => tenants.find((t) => t.tenant_id === e.tenant_id)?.tenant_name ?? `#${e.tenant_id}` },
      { key: 'entity_code', header: 'Kode Entitas', render: (e) => <span className="font-mono font-bold">{e.entity_code}</span> },
      {
        key: 'entity_name',
        header: 'Nama Entitas / Badan Hukum',
        accessor: (e) => `${e.entity_name} ${e.legal_name ?? ''} ${e.npwp ?? ''}`,
        render: (e) => (
          <div>
            <div className="font-semibold text-slate-900 dark:text-white">{e.entity_name}</div>
            {(e.legal_name || e.npwp) && (
              <div className="text-[11px] text-slate-400">
                {e.legal_name ? e.legal_name : ''}
                {e.legal_name && e.npwp ? ' • ' : ''}
                {e.npwp ? `NPWP: ${e.npwp}` : ''}
              </div>
            )}
          </div>
        ),
      },
      {
        key: 'branch_count',
        header: 'Cabang',
        align: 'center',
        width: 90,
        accessor: (e) => branches.filter((b) => b.entity_id === e.entity_id).length,
        render: (e) => {
          const count = branches.filter((b) => b.entity_id === e.entity_id).length;
          return (
            <button
              type="button"
              onClick={() => {
                setBranchFilterEntityId(e.entity_id);
                switchLevel('branch');
              }}
              className="rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 px-2.5 py-0.5 text-[11px] font-bold hover:underline"
            >
              {count} cabang
            </button>
          );
        },
      },
      {
        key: 'is_active',
        header: 'Status',
        align: 'center',
        width: 90,
        accessor: (e) => (e.is_active !== false ? 'Aktif' : 'Non-Aktif'),
        render: (e) =>
          e.is_active !== false ? (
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
    return (
      <FormTemplateMaster
        title="Company Setup — Entitas / Badan Hukum (frmMasterEntity)"
        subtitle="Level 2 hierarki organisasi (public.t_org_entity). Memisahkan badan usaha / PT / unit bisnis beserta NPWP di bawah Tenant."
        rows={entities}
        columns={cols}
        getRowId={(e) => e.entity_id}
        loading={isLoading}
        mode={mode}
        saving={saving}
        onAdd={() => {
          setEntityForm({
            entity_id: 0,
            tenant_id: tenants[0]?.tenant_id ?? 0,
            entity_code: '',
            entity_name: '',
            legal_name: '',
            npwp: '',
            alamat: '',
            phone: '',
            logo_url: '',
            base_currency_code: 'IDR',
            is_active: true,
          });
          setMode('form');
        }}
        onEdit={(e) => {
          setEntityForm({
            entity_id: e.entity_id,
            tenant_id: e.tenant_id,
            entity_code: e.entity_code,
            entity_name: e.entity_name,
            legal_name: e.legal_name || '',
            npwp: e.npwp || '',
            alamat: e.alamat || '',
            phone: e.phone || '',
            logo_url: e.logo_url || '',
            base_currency_code: e.base_currency_code || 'IDR',
            is_active: e.is_active !== false,
          });
          setMode('form');
        }}
        onSave={() => void handleSave()}
        onCancel={() => setMode('list')}
        onRefresh={() => void refetch()}
        feedbackBanner={feedbackBanner}
        renderForm={() => {
          const parentTenant = tenants.find((t) => t.tenant_id === entityForm.tenant_id);
          return (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="font-semibold">Tenant (Holding) *</label>
                <select
                  value={entityForm.tenant_id}
                  onChange={(e) => setEntityForm({ ...entityForm, tenant_id: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                >
                  <option value={0}>-- Pilih Tenant --</option>
                  {tenants.map((t) => (
                    <option key={t.tenant_id} value={t.tenant_id}>
                      {t.tenant_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold">Kode Entitas *</label>
                <input
                  value={entityForm.entity_code}
                  onChange={(e) => setEntityForm({ ...entityForm, entity_code: e.target.value.toUpperCase() })}
                  placeholder="SYG-RTL"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Nama Entitas *</label>
                <input
                  value={entityForm.entity_name}
                  onChange={(e) => setEntityForm({ ...entityForm, entity_name: e.target.value })}
                  placeholder="PT Syaamil Retail Indonesia"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Nama Legal (Akta / Faktur Pajak)</label>
                <input
                  value={entityForm.legal_name}
                  onChange={(e) => setEntityForm({ ...entityForm, legal_name: e.target.value })}
                  placeholder="PT Sygma Daya Insani"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">NPWP (Otomatis cetak di struk PKP)</label>
                <input
                  value={entityForm.npwp}
                  onChange={(e) => setEntityForm({ ...entityForm, npwp: e.target.value })}
                  placeholder="00.000.000.0-000.000"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Telepon Kantor PT</label>
                <input
                  value={entityForm.phone}
                  onChange={(e) => setEntityForm({ ...entityForm, phone: e.target.value })}
                  placeholder="022-7208298"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div className="md:col-span-2">
                <label className="font-semibold">Alamat Kantor Pusat PT (Fallback jika outlet belum mengisi alamat)</label>
                <input
                  value={entityForm.alamat}
                  onChange={(e) => setEntityForm({ ...entityForm, alamat: e.target.value })}
                  placeholder="Jl. Babakan Sari I No. 71, Kiaracondong, Bandung"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-semibold">Mata Uang Dasar</label>
                <input
                  value={entityForm.base_currency_code}
                  onChange={(e) => setEntityForm({ ...entityForm, base_currency_code: e.target.value.toUpperCase() })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>

            {/* Logo PT (Entity Branding) */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 flex flex-wrap items-center gap-4">
              <TenantBrandLogo
                src={entityForm.logo_url || parentTenant?.logo_url}
                alt={entityForm.entity_name || 'Logo PT'}
                size="lg"
                className="bg-slate-900"
              />
              <div className="flex-1 min-w-[220px] space-y-2">
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <ImageIcon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  Logo Entitas / PT
                  <span className="rounded-full bg-slate-200 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                    {entityForm.logo_url ? 'Logo Khusus PT' : 'Warisan Logo Holding (Tenant)'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Dipakai pada dokumen legal PT &amp; otomatis diwarisi seluruh Outlet/Store di bawah PT ini yang belum memiliki Logo Store sendiri.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={entityLogoInputRef}
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,.svg"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleUploadEntityLogo(file);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingLogo || !entityForm.entity_id}
                    onClick={() => entityLogoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-3 py-1.5 text-xs font-bold transition"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingLogo ? 'Mengunggah...' : 'Upload Logo PT'}
                  </button>
                  <button
                    type="button"
                    disabled={!entityForm.logo_url}
                    onClick={() => setEntityForm({ ...entityForm, logo_url: '' })}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Reset Default (Ikuti Holding)
                  </button>
                  {!entityForm.entity_id && (
                    <span className="text-[11px] text-amber-600 dark:text-amber-400">Simpan PT terlebih dahulu untuk upload file logo.</span>
                  )}
                </div>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={entityForm.is_active}
                onChange={(e) => setEntityForm({ ...entityForm, is_active: e.target.checked })}
              />
              Entitas Aktif
            </label>
          </div>
          );
        }}
      />
    );
  }

  if (level === 'outlet') {
    return (
      <CompanyOutletSection
        entities={entities}
        branches={branches}
        outlets={outlets}
        isLoading={isLoading}
        onRefresh={() => void refetch()}
        topBanner={feedbackBanner}
        onFeedback={setFeedback}
      />
    );
  }

  const branchCols: DataGridColumn<OrgBranchOption>[] = [
    { key: 'branch_id', header: 'ID', width: 64, align: 'center' },
    {
      key: 'entity_id',
      header: 'Entitas Induk',
      accessor: (b) => entities.find((e) => e.entity_id === b.entity_id)?.entity_name ?? '',
      render: (b) => entities.find((e) => e.entity_id === b.entity_id)?.entity_name ?? `#${b.entity_id}`,
    },
    { key: 'branch_code', header: 'Kode Cabang', render: (b) => <span className="font-mono font-bold">{b.branch_code}</span> },
    {
      key: 'branch_name',
      header: 'Nama Cabang / Region',
      render: (b) => (
        <div>
          <div className="font-semibold text-slate-900 dark:text-white">{b.branch_name}</div>
          {(b.branch_type || b.cost_center_code) && (
            <div className="text-[11px] text-slate-400">
              {b.branch_type || 'RETAIL'}
              {b.cost_center_code ? ` • Cost Center: ${b.cost_center_code}` : ''}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'outlet_count',
      header: 'Outlet',
      align: 'center',
      width: 90,
      accessor: (b) => outlets.filter((o) => o.branch_id === b.branch_id).length,
      render: (b) => {
        const count = outlets.filter((o) => o.branch_id === b.branch_id).length;
        return (
          <button
            type="button"
            onClick={() => switchLevel('outlet')}
            className="rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 px-2.5 py-0.5 text-[11px] font-bold hover:underline"
          >
            {count} outlet
          </button>
        );
      },
    },
    {
      key: 'is_active',
      header: 'Status',
      align: 'center',
      width: 90,
      accessor: (b) => (b.is_active !== false ? 'Aktif' : 'Non-Aktif'),
      render: (b) =>
        b.is_active !== false ? (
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
  return (
    <FormTemplateMaster
      title="Company Setup — Cabang / Region (frmMasterBranch)"
      subtitle="Level 3 hierarki organisasi (public.t_org_branch). Mengelompokkan Outlet & Pameran berdasarkan area atau cost center."
      rows={filteredBranches}
      columns={branchCols}
      getRowId={(b) => b.branch_id}
      loading={isLoading}
      mode={mode}
      saving={saving}
      onAdd={() => {
        setBranchForm({
          branch_id: 0,
          entity_id: branchFilterEntityId || entities[0]?.entity_id || 0,
          branch_code: '',
          branch_name: '',
          branch_type: 'RETAIL',
          cost_center_code: '',
          is_active: true,
        });
        setMode('form');
      }}
      onEdit={(b) => {
        setBranchForm({
          branch_id: b.branch_id,
          entity_id: b.entity_id,
          branch_code: b.branch_code,
          branch_name: b.branch_name,
          branch_type: b.branch_type || 'RETAIL',
          cost_center_code: b.cost_center_code || '',
          is_active: b.is_active !== false,
        });
        setMode('form');
      }}
      onSave={() => void handleSave()}
      onCancel={() => setMode('list')}
      onRefresh={() => void refetch()}
      feedbackBanner={
        <div className="space-y-3">
          {feedbackBanner}
          {mode === 'list' && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-3 py-2 text-xs">
              <span className="font-bold text-slate-500 dark:text-slate-400">Filter Entitas:</span>
              <select
                value={branchFilterEntityId}
                onChange={(e) => setBranchFilterEntityId(Number(e.target.value))}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium"
              >
                <option value={0}>Semua Entitas ({entities.length})</option>
                {entities.map((e) => (
                  <option key={e.entity_id} value={e.entity_id}>
                    {e.entity_code} — {e.entity_name}
                  </option>
                ))}
              </select>
              <span className="ml-auto text-[11px] text-slate-400">
                Menampilkan <strong className="text-slate-700 dark:text-slate-200">{filteredBranches.length}</strong> dari {branches.length} cabang
              </span>
            </div>
          )}
        </div>
      }
      renderForm={() => (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="font-semibold">Entitas Induk *</label>
              <select
                value={branchForm.entity_id}
                onChange={(e) => setBranchForm({ ...branchForm, entity_id: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              >
                <option value={0}>-- Pilih Entitas --</option>
                {entities.map((e) => (
                  <option key={e.entity_id} value={e.entity_id}>
                    {e.entity_code} — {e.entity_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-semibold">Kode Cabang *</label>
              <input
                value={branchForm.branch_code}
                onChange={(e) => setBranchForm({ ...branchForm, branch_code: e.target.value.toUpperCase() })}
                placeholder="BDG-01"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="font-semibold">Nama Cabang *</label>
              <input
                value={branchForm.branch_name}
                onChange={(e) => setBranchForm({ ...branchForm, branch_name: e.target.value })}
                placeholder="Cabang Bandung"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="font-semibold">Tipe Cabang</label>
              <select
                value={branchForm.branch_type}
                onChange={(e) => setBranchForm({ ...branchForm, branch_type: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              >
                <option value="RETAIL">RETAIL — Operasional Toko</option>
                <option value="DISTRIBUTION">DISTRIBUTION — Distribusi / Sales</option>
                <option value="EXHIBITION">EXHIBITION — Tim Event / Pameran</option>
                <option value="REGIONAL">REGIONAL — Kantor Wilayah</option>
                <option value="WAREHOUSE">WAREHOUSE — Logistik / Gudang</option>
              </select>
            </div>
            <div>
              <label className="font-semibold">Kode Cost Center</label>
              <input
                value={branchForm.cost_center_code}
                onChange={(e) => setBranchForm({ ...branchForm, cost_center_code: e.target.value.toUpperCase() })}
                placeholder="CC-BDG-01"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={branchForm.is_active}
              onChange={(e) => setBranchForm({ ...branchForm, is_active: e.target.checked })}
            />
            Cabang Aktif
          </label>
        </div>
      )}
    />
  );
}
