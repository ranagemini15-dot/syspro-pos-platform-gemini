import { formatAppDateTime, getTimezoneShortLabel, syncRegionalFromPOSSettings } from '../../lib/regional';
import { saveCachedCashierPolicy } from '../../lib/cashierPolicyCache';
import { StoreIdentityAndReceiptPanel } from '../../components/backoffice/StoreIdentityAndReceiptPanel';
import { saveCachedReceiptTemplate, saveCachedStoreBranding } from '../../lib/receiptTemplate';
import { RowActionButtons } from '../../components/common/RowActionButtons';
import { DeviceAllowlistPanel } from '../../components/backoffice/DeviceAllowlistPanel';
import { PaymentGatewaySettingsPanel } from '../../components/backoffice/PaymentGatewaySettingsPanel';
import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Globe,
  Monitor,
  Plus,
  Save,
  ScrollText,
  ShieldAlert,
  SlidersHorizontal,
  Store,
} from 'lucide-react';
import { backofficeApi, type AuditLogRow, type TerminalRow } from '../../lib/backofficeApi';
import { APIError, type POSSettingsConfig } from '../../lib/api';
import { isAdminOrDeveloperRole, isDeveloperRole, resolveSessionRoleId } from '../../lib/roleAccess';
import { useAuthStore } from '../../store/authStore';
import type { DataGridColumn } from '../../hooks/useDataGrid';
import { DataGridTable } from '../../components/common/DataGridTable';
import {
  EditModeBanner,
  SystemAutoCodeField,
  editModeFormCardClass,
  editModeSubmitButtonClass,
} from '../../components/common/EditModeBanner';
import { HardwareSettingsPanel } from '../../components/backoffice/HardwareSettingsPanel';
import { CommunicationSettingsPanel } from '../../components/backoffice/CommunicationSettingsPanel';
import { CFDSettingsStudio } from '../../components/backoffice/CFDSettingsStudio';
import { SystemLogConsolePanel } from '../../components/backoffice/SystemLogConsolePanel';
import { ChangePasswordPanel } from '../../components/backoffice/ChangePasswordPanel';
import { IntegrationHubPanel } from '../../components/backoffice/IntegrationHubPanel';
import { MediaStorageSettingsPanel } from '../../components/backoffice/MediaStorageSettingsPanel';
import {
  SuperAdminConsolePanel,
  type SuperAdminSection,
} from '../../components/backoffice/SuperAdminConsolePanel';

/**
 * Pengaturan & Tools migrated from t_menu (menu_id: 8 & 9) + frmMDI.vb SUPER ADMIN CONSOLE (role_id = 99):
 * - Local hardware & Change Password: allowed for Cashier (2), Administrator (1), Developer (99)
 * - Terminal / Store / Global settings: strictly Administrator (1) & Developer (99)
 * - Super Admin Console / System Log / SQL Query Console / Reset / Backup / Restore / Updater: strictly Developer (99) ONLY!
 */
export function SettingsToolsPage() {
  const { section = 'hardware' } = useParams<{ section: string }>();
  const { user, role, scopes } = useAuthStore();
  const roleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  const isDev = isDeveloperRole(roleId);
  const isAdmin = isAdminOrDeveloperRole(roleId);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const isDevSection =
    section === 'super-console' ||
    section === 'system-log' ||
    section === 'query-console' ||
    section === 'reset-transactions' ||
    section === 'backup' ||
    section === 'restore' ||
    section === 'updater';
  const isAdminSection =
    section === 'terminal' ||
    section === 'toko' ||
    section === 'global' ||
    section === 'kasir' ||
    section === 'cfd' ||
    section === 'audit' ||
    section === 'communication' ||
    section === 'integrations' ||
    section === 'payment-gateway' ||
    section === 'media-storage' ||
    section === 'device-allowlist';

  // Terminal CRUD state (frmMasterTerminal)
  const [termFormOpen, setTermFormOpen] = useState(false);
  const [termForm, setTermForm] = useState({
    terminal_id: 0,
    terminal_code: '',
    terminal_name: '',
    outlet_id: 0,
    machine_name: '',
    ip_address: '',
    is_active: true,
  });

  // POS / Store / Global settings draft (t_app_config)
  const [kasirSubTab, setKasirSubTab] = useState<'policy' | 'gateway'>('policy');
  const [termSubTab, setTermSubTab] = useState<'allowlist' | 'master'>('allowlist');
  const [cfgDraft, setCfgDraft] = useState<POSSettingsConfig | null>(null);

  const auditQ = useQuery({
    queryKey: ['bo-audit-logs'],
    queryFn: () => backofficeApi.listAuditLogs({ limit: 150 }),
    enabled: section === 'audit' && isAdmin,
  });

  const terminalsQ = useQuery({
    queryKey: ['bo-terminals'],
    queryFn: backofficeApi.listTerminals,
    enabled: section === 'terminal' && isAdmin,
  });

  const outletsQ = useQuery({
    queryKey: ['bo-outlets'],
    queryFn: backofficeApi.listOutlets,
    enabled: section === 'terminal' && isAdmin,
  });

  const posSettingsQ = useQuery({
    queryKey: ['bo-pos-settings'],
    queryFn: backofficeApi.getPOSSettings,
    enabled: isAdmin && (section === 'kasir' || section === 'global' || section === 'toko'),
  });

  useEffect(() => {
    if (posSettingsQ.data) {
      setCfgDraft(posSettingsQ.data);
    }
  }, [posSettingsQ.data]);

  // Enforce README §3 Role Isolation visually & functionally
  if (isDevSection && !isDev) {
    return (
      <div className="rounded-2xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 p-6 text-rose-800 dark:text-rose-200 space-y-2">
        <div className="flex items-center gap-2 font-bold text-sm">
          <ShieldAlert className="h-5 w-5" />
          Akses Ditolak — Khusus Developer (role_id = 99)
        </div>
        <p className="text-xs">
          Sesuai standar keamanan Role Isolation, modul Maintenance / System Log / Backup Database hanya dapat diakses oleh role_id = 99.
        </p>
      </div>
    );
  }

  if (isAdminSection && !isAdmin) {
    return (
      <div className="rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 p-6 text-amber-800 dark:text-amber-200 space-y-2">
        <div className="flex items-center gap-2 font-bold text-sm">
          <ShieldAlert className="h-5 w-5" />
          Akses Ditolak — Khusus Administrator (role_id = 1) atau Developer (99)
        </div>
        <p className="text-xs">
          Role Kasir (role_id = 2) hanya diizinkan mengakses pengaturan perangkat lokal kasir dan ganti password pribadi.
        </p>
      </div>
    );
  }

  if (section === 'password') {
    return <ChangePasswordPanel />;
  }

  if (section === 'integrations') {
    return <IntegrationHubPanel />;
  }

  if (isAdmin && section === 'media-storage') {
    return <MediaStorageSettingsPanel />;
  }

  if (isAdmin && section === 'device-allowlist') {
    return <DeviceAllowlistPanel />;
  }

  if (isAdmin && section === 'terminal' && termSubTab === 'allowlist') {
    return (
      <div className="space-y-4">
        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setTermSubTab('allowlist')}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white"
          >
            Device Allowlist &amp; Aktivasi (Lapis 1)
          </button>
          <button
            type="button"
            onClick={() => setTermSubTab('master')}
            className="px-3 py-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Master Terminal Legacy
          </button>
        </div>
        <DeviceAllowlistPanel />
      </div>
    );
  }

  if (section === 'terminal') {
    const outlets = outletsQ.data?.items ?? [];
    const outletMap = new Map(outlets.map((o) => [o.outlet_id, `${o.outlet_code} — ${o.outlet_name}`]));

    const openNewTerminal = () => {
      setFeedback(null);
      setTermForm({
        terminal_id: 0,
        terminal_code: '',
        terminal_name: '',
        outlet_id: outlets[0]?.outlet_id ?? 1,
        machine_name: '',
        ip_address: '',
        is_active: true,
      });
      setTermFormOpen(true);
    };

    const openEditTerminal = (t: TerminalRow) => {
      setFeedback(null);
      setTermForm({
        terminal_id: t.terminal_id,
        terminal_code: t.terminal_code,
        terminal_name: t.terminal_name,
        outlet_id: t.outlet_id ?? outlets[0]?.outlet_id ?? 1,
        machine_name: t.machine_name ?? '',
        ip_address: t.ip_address ?? '',
        is_active: t.is_active,
      });
      setTermFormOpen(true);
    };

    const saveTerminal = async (e: FormEvent) => {
      e.preventDefault();
      setSaving(true);
      setFeedback(null);
      try {
        await backofficeApi.upsertTerminal({
          terminal_id: termForm.terminal_id,
          terminal_code: termForm.terminal_code.trim().toUpperCase(),
          terminal_name: termForm.terminal_name.trim(),
          outlet_id: termForm.outlet_id,
          machine_name: termForm.machine_name.trim() || undefined,
          ip_address: termForm.ip_address.trim() || undefined,
          is_active: termForm.is_active,
        });
        setFeedback({ type: 'ok', text: `Terminal "${termForm.terminal_code}" berhasil disimpan.` });
        setTermFormOpen(false);
        void terminalsQ.refetch();
      } catch (err) {
        setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan terminal.' });
      } finally {
        setSaving(false);
      }
    };

    const cols: DataGridColumn<TerminalRow>[] = [
      { key: 'terminal_code', header: 'Kode Terminal', render: (t) => <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{t.terminal_code}</span> },
      { key: 'terminal_name', header: 'Nama Terminal', render: (t) => <span className="font-semibold">{t.terminal_name}</span> },
      {
        key: 'outlet_id',
        header: 'Outlet / Cabang',
        accessor: (t) => (t.outlet_id ? outletMap.get(t.outlet_id) ?? `Outlet #${t.outlet_id}` : '-'),
      },
      { key: 'machine_name', header: 'Nama PC', accessor: (t) => t.machine_name ?? '-' },
      { key: 'ip_address', header: 'IP Address', accessor: (t) => t.ip_address ?? '-' },
      {
        key: 'is_active',
        header: 'Status',
        align: 'center',
        render: (t) => (
          <button
            type="button"
            onClick={async (e) => {
              e.stopPropagation();
              await backofficeApi.setTerminalStatus(t.terminal_id, !t.is_active);
              void terminalsQ.refetch();
            }}
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${t.is_active
                ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
              }`}
          >
            {t.is_active ? 'Aktif' : 'Non-Aktif'}
          </button>
        ),
      },
      {
        key: '_actions',
        header: 'Aksi',
        align: 'right',
        sortable: false,
        filterable: false,
        render: (t) => (
          <div onClick={(e) => e.stopPropagation()}>
            <RowActionButtons onEdit={() => openEditTerminal(t)} editTitle="Edit Terminal" />
          </div>
        ),
      },
    ];
    return (
      <div className="space-y-4">
        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 text-xs font-bold mb-4">
          <button
            type="button"
            onClick={() => setTermSubTab('allowlist')}
            className="px-3 py-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Device Allowlist &amp; Aktivasi (Lapis 1)
          </button>
          <button
            type="button"
            onClick={() => setTermSubTab('master')}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white"
          >
            Master Terminal Legacy
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold flex items-center gap-2">
              <Monitor className="h-5 w-5 text-indigo-600" />
              Master Terminal POS (frmMasterTerminal)
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Daftarkan terminal kasir (`t_terminal`), kaitkan ke outlet, dan gunakan `terminal_code` untuk sinkronisasi Customer Display.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewTerminal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold shadow-sm"
          >
            <Plus className="h-3.5 w-3.5" /> Tambah Terminal
          </button>
        </div>

        {feedback && (
          <div
            className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${feedback.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
              }`}
          >
            {feedback.text}
          </div>
        )}

        {termFormOpen && (
          <form
            onSubmit={saveTerminal}
            className={editModeFormCardClass(Boolean(termForm.terminal_id), 'text-xs')}
          >
            <EditModeBanner
              isEditing={Boolean(termForm.terminal_id)}
              itemLabel={
                termForm.terminal_id
                  ? `${termForm.terminal_code} — ${termForm.terminal_name || `#${termForm.terminal_id}`}`
                  : undefined
              }
              createTitle="Tambah Terminal Kasir Baru"
              createIcon={<Monitor className="h-4 w-4 text-indigo-600 shrink-0" />}
              onCancelEdit={() => setTermFormOpen(false)}
            />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <SystemAutoCodeField
                label="Kode Terminal"
                code={termForm.terminal_code}
                isEditing={Boolean(termForm.terminal_id)}
                formatExample="TERM-01"
              />
              <div>
                <label className="font-semibold">Nama Terminal *</label>
                <input
                  required
                  value={termForm.terminal_name}
                  onChange={(e) => setTermForm((f) => ({ ...f, terminal_name: e.target.value }))}
                  placeholder="Kasir Utama 1"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-semibold">Outlet *</label>
                <select
                  value={termForm.outlet_id}
                  onChange={(e) => setTermForm((f) => ({ ...f, outlet_id: Number(e.target.value) }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                >
                  {outlets.map((o) => (
                    <option key={o.outlet_id} value={o.outlet_id}>
                      {o.outlet_code} — {o.outlet_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold">Nama PC / Hostname</label>
                <input
                  value={termForm.machine_name}
                  onChange={(e) => setTermForm((f) => ({ ...f, machine_name: e.target.value }))}
                  placeholder="KASIR-PC-01"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-semibold">IP Address</label>
                <input
                  value={termForm.ip_address}
                  onChange={(e) => setTermForm((f) => ({ ...f, ip_address: e.target.value }))}
                  placeholder="192.168.1.50"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={termForm.is_active}
                    onChange={(e) => setTermForm((f) => ({ ...f, is_active: e.target.checked }))}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  Terminal Aktif
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTermFormOpen(false)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className={`inline-flex items-center gap-1.5 rounded-xl px-5 py-2 font-extrabold transition ${editModeSubmitButtonClass(
                  Boolean(termForm.terminal_id),
                  'bg-indigo-600 hover:bg-indigo-700 text-white',
                )}`}
              >
                <Save className="h-3.5 w-3.5" />{' '}
                {saving
                  ? 'Menyimpan...'
                  : termForm.terminal_id
                    ? 'Simpan Perubahan Terminal'
                    : 'Simpan Terminal Baru'}
              </button>
            </div>
          </form>
        )}

        <DataGridTable
          rows={terminalsQ.data?.items ?? []}
          columns={cols}
          getRowId={(t) => t.terminal_id}
          loading={terminalsQ.isLoading}
          exportTitle="Master Terminal POS"
          exportFileName="master-terminal-pos"
        />
      </div>
    );
  }

  if (section === 'cfd') {
    return <CFDSettingsStudio />;
  }

  if (section === 'audit') {
    const cols: DataGridColumn<AuditLogRow>[] = [
      { key: 'action_timestamp', header: 'Waktu', width: 150 },
      { key: 'user_id', header: 'User' },
      { key: 'action_type', header: 'Aksi', render: (r) => <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{r.action_type}</span> },
      { key: 'table_name', header: 'Tabel', render: (r) => <span className="font-mono">{r.table_name}</span> },
      { key: 'record_id', header: 'Record ID', render: (r) => <span className="font-mono">{r.record_id}</span> },
      { key: 'notes', header: 'Catatan' },
      { key: 'ip_address', header: 'IP' },
    ];
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-extrabold flex items-center gap-2">
              <ScrollText className="h-5 w-5 text-indigo-600" />
              Enterprise Audit Trail (<span className="font-mono text-sm">t_audit_log</span>)
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Rekaman otomatis perubahan sensitif (Retur, Stok Opname, Pembelian, Paket Bundling, Komisi PIC) lengkap dengan IP &amp; nilai sebelum/sesudah.
            </p>
          </div>
          <button type="button" onClick={() => void auditQ.refetch()} className="rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold">
            Refresh
          </button>
        </div>
        <DataGridTable
          rows={auditQ.data?.items ?? []}
          columns={cols}
          getRowId={(r) => r.log_id}
          loading={auditQ.isLoading}
          exportTitle="Enterprise Audit Trail"
          exportFileName="enterprise-audit-trail"
        />
      </div>
    );
  }

  if (section === 'system-log') {
    return <SystemLogConsolePanel />;
  }

  if (isDevSection) {
    return <SuperAdminConsolePanel mode={section as SuperAdminSection} />;
  }

  // Dedicated POS / Store / Global Configuration Forms (frmSettingCashier, frmSettingToko, frmSettingGlobal)
  if (isAdmin && section === 'payment-gateway') {
    return <PaymentGatewaySettingsPanel />;
  }

  if (isAdmin && section === 'kasir' && kasirSubTab === 'gateway') {
    return (
      <div className="space-y-4">
        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setKasirSubTab('policy')}
            className="px-3 py-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Kebijakan Kasir
          </button>
          <button
            type="button"
            onClick={() => setKasirSubTab('gateway')}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white"
          >
            Payment Gateway (Dual-Mode)
          </button>
        </div>
        <PaymentGatewaySettingsPanel />
      </div>
    );
  }
  if (isAdmin && (section === 'kasir' || section === 'toko' || section === 'global')) {
    const cfg: POSSettingsConfig = cfgDraft ?? {
      allow_negative_stock: true,
      require_shift_open: false,
      auto_print_receipt: true,
      auto_kick_drawer: true,
      allow_manual_discount: true,
      max_cashier_discount_pct: 100,
      blind_closing: false,
      shift_variance_tolerance: 5000,
      block_close_if_held: true,
      cash_drawer_limit: 5000000,
      cash_out_pin_threshold: 500000,
      store_display_name: 'Syaamil Store',
      store_address: '',
      store_phone: '',
      receipt_header: '',
      receipt_footer: 'Terima kasih telah berbelanja!',
      store_logo_url: '',
      default_tax_ppn_pct: 0,
      tax_inclusive: true,
      enable_loyalty_points: true,
      cfd_idle_interval_sec: 6,
      regional_locale: 'id-ID',
      regional_timezone: 'Asia/Jakarta',
      regional_date_format: 'DD/MM/YYYY',
      regional_time_format: '24H',
      regional_currency_code: 'IDR',
      idle_timeout_cashier_min: 15,
      idle_timeout_backoffice_min: 15,
      idle_warning_sec: 60,
    };

    const saveConfig = async (e: FormEvent) => {
      e.preventDefault();
      setSaving(true);
      setFeedback(null);
      try {
        const saved = await backofficeApi.savePOSSettings(cfg);
        setCfgDraft(saved);
        syncRegionalFromPOSSettings(saved);
        saveCachedCashierPolicy(saved);
        if (saved.receipt_template) saveCachedReceiptTemplate(saved.receipt_template);
        saveCachedStoreBranding(saved);
        void posSettingsQ.refetch();
        window.dispatchEvent(new CustomEvent('syspro-pos-settings-updated', { detail: saved }));
        setFeedback({ type: 'ok', text: `Pengaturan (${section.toUpperCase()}) berhasil disimpan ke t_app_config.` });
      } catch (err) {
        setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan pengaturan.' });
      } finally {
        setSaving(false);
      }
    };

    const sectionMeta =
      section === 'kasir'
        ? { title: 'Pengaturan Kebijakan Kasir (frmSettingCashier)', icon: SlidersHorizontal }
        : section === 'toko'
          ? { title: 'Pengaturan Identitas & Struk Toko (frmSettingToko)', icon: Store }
          : { title: 'Pengaturan Global Sistem (frmSettingGlobal)', icon: Globe };
    const HeaderIcon = sectionMeta.icon;

    return (
      <div className={`${section === 'toko' ? 'max-w-6xl' : 'max-w-3xl'} space-y-4`}>
        <h1 className="text-xl font-extrabold flex items-center gap-2">
          <HeaderIcon className="h-5 w-5 text-indigo-600" />
          {sectionMeta.title}
        </h1>
        {section === 'kasir' && (
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => setKasirSubTab('policy')}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white"
            >
              Kebijakan Kasir
            </button>
            <button
              type="button"
              onClick={() => setKasirSubTab('gateway')}
              className="px-3 py-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Payment Gateway (Dual-Mode)
            </button>
          </div>
        )}
        {feedback && (
          <div
            className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${feedback.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
              }`}
          >
            {feedback.text}
          </div>
        )}

        <form onSubmit={saveConfig} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 text-xs shadow-sm">
          {section === 'kasir' && (
            <div className="space-y-3">
              {[
                {
                  key: 'allow_negative_stock' as const,
                  title: 'Izinkan Transaksi Saat Stok Kosong / Minus',
                  desc: 'Jika aktif, kasir dapat langsung menjual produk dengan stok 0/minus atau qty > stok tanpa modal PIN Supervisor.',
                },
                {
                  key: 'require_shift_open' as const,
                  title: 'Wajibkan Buka Shift Kasir Sebelum Transaksi',
                  desc: 'Mengingatkan / mewajibkan kasir membuka sesi shift kasir terlebih dahulu sebelum checkout.',
                },
                {
                  key: 'auto_print_receipt' as const,
                  title: 'Cetak Struk Otomatis Setelah Pembayaran',
                  desc: 'Otomatis memicu cetak struk ESC/POS (atau browser print) begitu transaksi sukses.',
                },
                {
                  key: 'auto_kick_drawer' as const,
                  title: 'Buka Laci Kasir Otomatis (Transaksi Tunai)',
                  desc: 'Mengirim sinyal buka Cash Drawer ke Local Print Bridge saat pembayaran tunai selesai.',
                },
                {
                  key: 'allow_manual_discount' as const,
                  title: 'Izinkan Diskon Manual di Layar Kasir',
                  desc: 'Jika dicentang, kasir berizin bisa input diskon hingga batas maksimum. Jika TIDAK dicentang, edit diskon manual, diskon nota global, dan ubah harga tetap wajib otorisasi PIN Atasan (SPV / Kepala Toko / Admin / ID 99).',
                },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">{item.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(cfg[item.key])}
                    onChange={(e) => setCfgDraft({ ...cfg, [item.key]: e.target.checked })}
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                </label>
              ))}
              <div className="pt-1">
                <label className="font-semibold">Batas Maksimum Diskon Manual Kasir (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={cfg.max_cashier_discount_pct}
                  onChange={(e) => setCfgDraft({ ...cfg, max_cashier_discount_pct: Number(e.target.value) || 0 })}
                  className="mt-1 w-40 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                />
              </div>
            </div>
          )}

          {section === 'toko' && (
            <StoreIdentityAndReceiptPanel
              cfg={cfg}
              onChangeCfg={(nextCfg) => setCfgDraft(nextCfg)}
              onFeedback={(fb) => setFeedback(fb)}
            />
          )}
          {section === 'global' && (
            <div className="space-y-4">
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-indigo-900 dark:text-indigo-200">
                    Pengaturan Regional Sistem (Format Tanggal, Jam &amp; Zona Waktu)
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Mengunci standar tampilan Indonesia di seluruh aplikasi walaupun PC/browser kasir memakai regional English.
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 font-mono text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                  Pratinjau:{' '}
                  {formatAppDateTime(new Date(), true, {
                    locale: cfg.regional_locale || 'id-ID',
                    timezone: cfg.regional_timezone || 'Asia/Jakarta',
                    dateFormat: (cfg.regional_date_format as 'DD/MM/YYYY') || 'DD/MM/YYYY',
                    timeFormat: (cfg.regional_time_format as '24H') || '24H',
                  })}{' '}
                  {getTimezoneShortLabel(cfg.regional_timezone)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Format Tanggal</span>
                  <select
                    value={cfg.regional_date_format || 'DD/MM/YYYY'}
                    onChange={(e) => setCfgDraft({ ...cfg, regional_date_format: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold"
                  >
                    <option value="DD/MM/YYYY">13/12/2026 (DD/MM/YYYY — Indonesia)</option>
                    <option value="DD-MM-YYYY">13-12-2026 (DD-MM-YYYY)</option>
                    <option value="DD MMM YYYY">13 Des 2026 (DD MMM YYYY)</option>
                    <option value="YYYY-MM-DD">2026-12-13 (YYYY-MM-DD — ISO)</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Format Jam</span>
                  <select
                    value={cfg.regional_time_format || '24H'}
                    onChange={(e) => setCfgDraft({ ...cfg, regional_time_format: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold"
                  >
                    <option value="24H">14:20 (24 Jam — Indonesia)</option>
                    <option value="12H">02:20 PM (12 Jam AM/PM)</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Zona Waktu</span>
                  <select
                    value={cfg.regional_timezone || 'Asia/Jakarta'}
                    onChange={(e) => setCfgDraft({ ...cfg, regional_timezone: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold"
                  >
                    <option value="Asia/Jakarta">WIB — Asia/Jakarta (UTC+7)</option>
                    <option value="Asia/Makassar">WITA — Asia/Makassar (UTC+8)</option>
                    <option value="Asia/Jayapura">WIT — Asia/Jayapura (UTC+9)</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Locale Sistem</span>
                  <select
                    value={cfg.regional_locale || 'id-ID'}
                    onChange={(e) => setCfgDraft({ ...cfg, regional_locale: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold"
                  >
                    <option value="id-ID">Indonesia (id-ID)</option>
                    <option value="en-GB">English UK (en-GB)</option>
                    <option value="en-US">English US (en-US)</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Mata Uang Dasar</span>
                  <select
                    value={cfg.regional_currency_code || 'IDR'}
                    onChange={(e) => setCfgDraft({ ...cfg, regional_currency_code: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold"
                  >
                    <option value="IDR">IDR — Rupiah (Rp)</option>
                    <option value="USD">USD — US Dollar ($)</option>
                    <option value="SGD">SGD — Singapore Dollar (S$)</option>
                    <option value="MYR">MYR — Malaysian Ringgit (RM)</option>
                  </select>
                </label>
              </div>
            </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="font-semibold">Tarif PPN Default (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    value={cfg.default_tax_ppn_pct}
                    onChange={(e) => setCfgDraft({ ...cfg, default_tax_ppn_pct: Number(e.target.value) || 0 })}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold">Interval Slide Iklan CFD (Detik)</label>
                  <input
                    type="number"
                    min={2}
                    max={60}
                    value={cfg.cfd_idle_interval_sec}
                    onChange={(e) => setCfgDraft({ ...cfg, cfd_idle_interval_sec: Number(e.target.value) || 6 })}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                  />
                </div>
              </div>
              <label className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 cursor-pointer">
                <div>
                  <div className="font-bold">Harga Produk Sudah Termasuk Pajak (PPN Inklusif)</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Standar retail Indonesia: harga katalog sudah final termasuk PPN.</div>
                </div>
                <input
                  type="checkbox"
                  checked={cfg.tax_inclusive}
                  onChange={(e) => setCfgDraft({ ...cfg, tax_inclusive: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
              </label>
              <label className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 cursor-pointer">
                <div>
                  <div className="font-bold">Aktifkan Program Poin &amp; Cashback Member</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Izinkan perolehan dan penukaran poin member saat checkout di POS.</div>
                </div>
                <input
                  type="checkbox"
                  checked={cfg.enable_loyalty_points}
                  onChange={(e) => setCfgDraft({ ...cfg, enable_loyalty_points: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
              </label>
            </div>
          )}

          {section === 'kasir' && (
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/50 dark:bg-indigo-950/20 p-4 space-y-3">
              <div className="font-bold text-slate-900 dark:text-white">
                Kontrol Shift Kasir Profesional (Open &amp; Close Shift ERP)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 cursor-pointer">
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">Aktifkan Blind Closing (Anti-Fraud)</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Sembunyikan ekspektasi kas sistem di layar tutup shift kasir sampai fisik uang selesai dihitung.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(cfg.blind_closing)}
                    onChange={(e) => setCfgDraft({ ...cfg, blind_closing: e.target.checked })}
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                </label>

                <label className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 cursor-pointer">
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">Blokir Tutup Shift Jika Ada Transaksi Hold</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Mencegah penutupan shift selama masih ada nota Hold/Parkir yang belum diselesaikan.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={cfg.block_close_if_held !== false}
                    onChange={(e) => setCfgDraft({ ...cfg, block_close_if_held: e.target.checked })}
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Toleransi Selisih Kas Tutup Shift (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10000000}
                    step={500}
                    value={cfg.shift_variance_tolerance ?? 5000}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(10000000, Number(e.target.value) || 0));
                      setCfgDraft({ ...cfg, shift_variance_tolerance: val });
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono font-bold text-slate-900 dark:text-white"
                  />
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Di atas batas ini wajib alasan &amp; PIN Supervisor.
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Limit Kas Laci / Alert Safe Drop (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={500000000}
                    step={100000}
                    value={cfg.cash_drawer_limit ?? 5000000}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(500000000, Number(e.target.value) || 0));
                      setCfgDraft({ ...cfg, cash_drawer_limit: val });
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono font-bold text-slate-900 dark:text-white"
                  />
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Peringatan setor brankas muncul jika kas laci mencapai batas (0 = nonaktif).
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Batas Kas Keluar Wajib PIN SPV (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100000000}
                    step={50000}
                    value={cfg.cash_out_pin_threshold ?? 500000}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(100000000, Number(e.target.value) || 0));
                      setCfgDraft({ ...cfg, cash_out_pin_threshold: val });
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono font-bold text-slate-900 dark:text-white"
                  />
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Safe Drop selalu wajib PIN SPV; Kas Keluar &gt;= batas ini juga wajib PIN SPV.
                  </div>
                </div>
              </div>
            </div>
          )}

          {(section === 'kasir' || section === 'global') && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/50 dark:bg-amber-950/20 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    Keamanan Sesi — Kunci Otomatis Saat Tidak Aktif (Idle Auto-Logout)
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                    Mengeluarkan sesi secara otomatis bila layar ditinggalkan tanpa aktivitas (seperti screen saver).
                    Isi <strong>0</strong> menit jika ingin menonaktifkan auto-logout sementara (tutup tab tetap mewajibkan login ulang).
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Idle Kasir (Menit)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={240}
                    value={cfg.idle_timeout_cashier_min ?? 15}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(240, Number(e.target.value) || 0));
                      setCfgDraft({ ...cfg, idle_timeout_cashier_min: val });
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono font-bold text-slate-900 dark:text-white"
                  />
                  <div className="text-[10px] text-slate-500 mt-0.5">Default: 15 menit (0 = nonaktif)</div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Idle Backoffice / Admin (Menit)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={240}
                    value={cfg.idle_timeout_backoffice_min ?? 15}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(240, Number(e.target.value) || 0));
                      setCfgDraft({ ...cfg, idle_timeout_backoffice_min: val });
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono font-bold text-slate-900 dark:text-white"
                  />
                  <div className="text-[10px] text-slate-500 mt-0.5">Default: 15 menit (0 = nonaktif)</div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Hitung Mundur Peringatan (Detik)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={300}
                    value={cfg.idle_warning_sec ?? 60}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const num = raw === '' ? 0 : Math.min(300, Math.max(0, Math.floor(Number(raw) || 0)));
                      setCfgDraft({ ...cfg, idle_warning_sec: num });
                    }}
                    onBlur={() => {
                      const clamped = Math.max(10, Math.min(300, cfg.idle_warning_sec || 60));
                      if (clamped !== cfg.idle_warning_sec) {
                        setCfgDraft({ ...cfg, idle_warning_sec: clamped });
                      }
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono font-bold text-slate-900 dark:text-white"
                  />
                  <div className="text-[10px] text-slate-500 mt-0.5">Default: 60 detik (rentang 10–300 dtk)</div>
                </div>
              </div>
            </div>
          )}

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={saving || posSettingsQ.isLoading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-5 py-2.5 text-xs font-bold shadow-sm"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (section === 'communication') {
    return <CommunicationSettingsPanel />;
  }

  // Default: Local Cashier Hardware & Display Settings (frmSettingHardware 4-Tab -> public.t_terminal_setting)
  return <HardwareSettingsPanel />;
}
