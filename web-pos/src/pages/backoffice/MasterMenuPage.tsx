import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  ExternalLink,
  FolderKanban,
  Pencil,
  Power,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { backofficeApi, type BackofficeMenuItem } from '../../lib/backofficeApi';
import { APIError } from '../../lib/api';
import {
  KNOWN_LEGACY_FORMS,
  findKnownFormSpec,
  resolveMenuIcon,
} from '../../lib/menuRegistry';
import type { DataGridColumn } from '../../hooks/useDataGrid';
import { FormTemplateMaster } from '../../components/templates/FormTemplateMaster';
import { TreeParentPicker, type TreeNodeItem } from '../../components/common/TreeParentPicker';

type GroupFilterValue = 'active' | 'roots' | 'inactive' | 'misplaced' | number;

/**
 * Porting & Optimasi Penuh frmMasterMenu.vb (Manajemen Menu — public.t_menu):
 * - Pengurutan hierarkis rapi berdasarkan Grup Induk -> Urutan (1..N)
 * - Smart Functional Placement Guard: deteksi otomatis jika form diletakkan di grup yang salah fungsi
 * - Auto-fill parent_id, menu_url, web_route, menu_icon & urutan berikutnya saat memilih Form ID
 * - Tombol geser urutan cepat (▲ / ▼) & tombol 1-klik "Standarisasi Struktur & Urutan"
 */
export function MasterMenuPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [groupFilter, setGroupFilter] = useState<GroupFilterValue>('active');
  const [selected, setSelected] = useState<BackofficeMenuItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [standardizing, setStandardizing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [form, setForm] = useState({
    menu_id: 0,
    parent_id: null as number | null,
    menu_name: '',
    form_name: '',
    menu_url: '',
    web_route: '',
    is_web_enabled: true,
    menu_order: 1,
    menu_icon: '',
    is_active: true,
  });

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['bo-all-menus'],
    queryFn: backofficeApi.listAllMenus,
  });

  const rawRows = data?.items ?? [];

  const rootGroups = useMemo(
    () =>
      rawRows
        .filter((m) => m.parent_id === null && m.is_active)
        .sort((a, b) => a.menu_order - b.menu_order || a.menu_id - b.menu_id),
    [rawRows],
  );

  const rootOrderMap = useMemo(() => {
    const map = new Map<number, number>();
    rootGroups.forEach((g, idx) => map.set(g.menu_id, idx + 1));
    return map;
  }, [rootGroups]);

  const rootNameMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const r of rawRows) {
      if (r.parent_id === null) map.set(r.menu_id, r.menu_name);
    }
    return map;
  }, [rawRows]);

  const isMisplacedItem = (m: BackofficeMenuItem): { misplaced: boolean; expectedGroup?: string; expectedParentId?: number } => {
    if (!m.is_active || m.parent_id === null) return { misplaced: false };
    const spec = findKnownFormSpec(m.form_name || m.menu_url);
    if (!spec) return { misplaced: false };
    if (m.parent_id !== spec.recommendedParentId) {
      return {
        misplaced: true,
        expectedParentId: spec.recommendedParentId,
        expectedGroup: rootNameMap.get(spec.recommendedParentId) ?? spec.categoryLabel,
      };
    }
    return { misplaced: false };
  };

  // Sort hierarchically: Root Groups (1..7) or grouped neatly by parent order -> menu_order
  const sortedRows = useMemo(() => {
    return [...rawRows].sort((a, b) => {
      if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
      const aIsRoot = a.parent_id === null;
      const bIsRoot = b.parent_id === null;
      if (aIsRoot && bIsRoot) return a.menu_order - b.menu_order || a.menu_id - b.menu_id;
      const aGroupOrd = aIsRoot ? (rootOrderMap.get(a.menu_id) ?? 99) : (rootOrderMap.get(a.parent_id!) ?? 99);
      const bGroupOrd = bIsRoot ? (rootOrderMap.get(b.menu_id) ?? 99) : (rootOrderMap.get(b.parent_id!) ?? 99);
      if (aGroupOrd !== bGroupOrd) return aGroupOrd - bGroupOrd;
      if (aIsRoot !== bIsRoot) return aIsRoot ? -1 : 1;
      return a.menu_order - b.menu_order || a.menu_id - b.menu_id;
    });
  }, [rawRows, rootOrderMap]);

  const misplacedCount = useMemo(
    () => rawRows.filter((m) => isMisplacedItem(m).misplaced).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rawRows, rootNameMap],
  );

  const inactiveCount = useMemo(() => rawRows.filter((m) => !m.is_active).length, [rawRows]);

  const displayedRows = useMemo(() => {
    return sortedRows.filter((m) => {
      if (groupFilter === 'active') return m.is_active;
      if (groupFilter === 'roots') return m.parent_id === null && m.is_active;
      if (groupFilter === 'inactive') return !m.is_active;
      if (groupFilter === 'misplaced') return isMisplacedItem(m).misplaced;
      return m.is_active && (m.menu_id === groupFilter || m.parent_id === groupFilter);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortedRows, groupFilter, rootNameMap]);

  const treeNodes: TreeNodeItem[] = useMemo(
    () =>
      rawRows
        .filter((m) => m.menu_id !== form.menu_id && m.parent_id === null && m.is_active)
        .sort((a, b) => a.menu_order - b.menu_order)
        .map((m) => ({
          id: m.menu_id,
          parentId: m.parent_id,
          label: m.menu_name,
          code: `#${m.menu_id}`,
        })),
    [rawRows, form.menu_id],
  );

  const nextOrderForParent = (parentId: number | null): number => {
    const siblings = rawRows.filter((m) => m.is_active && (m.parent_id ?? null) === parentId);
    if (siblings.length === 0) return 1;
    return Math.max(...siblings.map((s) => s.menu_order || 0)) + 1;
  };

  const formPlacementSpec = useMemo(() => findKnownFormSpec(form.form_name || form.menu_url), [form.form_name, form.menu_url]);
  const formPlacementMismatch =
    Boolean(formPlacementSpec) &&
    form.parent_id !== null &&
    form.parent_id !== formPlacementSpec!.recommendedParentId;

  const openNew = () => {
    setFeedback(null);
    const defaultParent = typeof groupFilter === 'number' ? groupFilter : (rootGroups[0]?.menu_id ?? 5);
    setForm({
      menu_id: 0,
      parent_id: defaultParent,
      menu_name: '',
      form_name: '',
      menu_url: '',
      web_route: '',
      is_web_enabled: true,
      menu_order: nextOrderForParent(defaultParent),
      menu_icon: '',
      is_active: true,
    });
    setMode('form');
  };

  const openEdit = (m: BackofficeMenuItem) => {
    setFeedback(null);
    setSelected(m);
    setForm({
      menu_id: m.menu_id,
      parent_id: m.parent_id,
      menu_name: m.menu_name,
      form_name: m.form_name ?? '',
      menu_url: m.menu_url ?? '',
      web_route: m.web_route ?? '',
      is_web_enabled: m.is_web_enabled ?? true,
      menu_order: m.menu_order,
      menu_icon: m.menu_icon ?? '',
      is_active: m.is_active,
    });
    setMode('form');
  };

  const openDuplicate = (m: BackofficeMenuItem) => {
    setFeedback(null);
    setSelected(null);
    setForm({
      menu_id: 0,
      parent_id: m.parent_id,
      menu_name: `${m.menu_name} (Salinan)`,
      form_name: m.form_name ?? '',
      menu_url: m.menu_url ?? '',
      web_route: m.web_route ?? '',
      is_web_enabled: m.is_web_enabled ?? true,
      menu_order: (m.menu_order ?? 1) + 1,
      menu_icon: m.menu_icon ?? '',
      is_active: true,
    });
    setMode('form');
  };

  const invalidateAllMenuQueries = () => {
    void refetch();
    void queryClient.invalidateQueries({ queryKey: ['bo-nav-menus'] });
    void queryClient.invalidateQueries({ queryKey: ['bo-role-menu-matrix'] });
  };

  const handleStandardize = async () => {
    setStandardizing(true);
    setFeedback(null);
    try {
      const res = await backofficeApi.standardizeMenus();
      setFeedback({ type: 'ok', text: res.message });
      invalidateAllMenuQueries();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal menstandarisasi struktur menu.',
      });
    } finally {
      setStandardizing(false);
    }
  };

  const handleMoveOrder = async (m: BackofficeMenuItem, delta: -1 | 1) => {
    const nextOrd = Math.max(1, (m.menu_order || 1) + delta);
    if (nextOrd === m.menu_order) return;
    setFeedback(null);
    try {
      await backofficeApi.upsertMenu({
        menu_id: m.menu_id,
        parent_id: m.parent_id,
        menu_name: m.menu_name,
        form_name: m.form_name ?? '',
        menu_url: m.menu_url ?? '',
        web_route: m.web_route ?? '',
        is_web_enabled: m.is_web_enabled ?? true,
        menu_order: nextOrd,
        menu_icon: m.menu_icon ?? '',
        is_active: m.is_active,
      });
      invalidateAllMenuQueries();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal mengubah urutan menu.' });
    }
  };

  const handleQuickToggleActive = async (m: BackofficeMenuItem) => {
    setFeedback(null);
    try {
      await backofficeApi.upsertMenu({
        menu_id: m.menu_id,
        parent_id: m.parent_id,
        menu_name: m.menu_name,
        form_name: m.form_name ?? '',
        menu_url: m.menu_url ?? '',
        web_route: m.web_route ?? '',
        is_web_enabled: m.is_web_enabled ?? true,
        menu_order: m.menu_order,
        menu_icon: m.menu_icon ?? '',
        is_active: !m.is_active,
      });
      setFeedback({
        type: 'ok',
        text: `Menu "${m.menu_name}" kini ${!m.is_active ? 'Aktif' : 'Non-Aktif'}.`,
      });
      invalidateAllMenuQueries();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal mengubah status menu.' });
    }
  };

  const handleSave = async () => {
    if (!form.menu_name.trim()) {
      setFeedback({ type: 'err', text: 'Nama Menu wajib diisi.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      await backofficeApi.upsertMenu({
        menu_id: form.menu_id,
        parent_id: form.parent_id,
        menu_name: form.menu_name.trim(),
        form_name: form.form_name.trim(),
        menu_url: form.menu_url.trim() || (form.form_name.trim() ? `Retail.${form.form_name.trim()}` : ''),
        web_route: form.web_route.trim(),
        is_web_enabled: form.is_web_enabled,
        menu_order: form.menu_order,
        menu_icon: form.menu_icon.trim(),
        is_active: form.is_active,
      });
      setFeedback({ type: 'ok', text: `Menu "${form.menu_name.trim()}" berhasil disimpan ke public.t_menu.` });
      setMode('list');
      invalidateAllMenuQueries();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan menu.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (m: BackofficeMenuItem) => {
    if (!window.confirm(`Yakin hapus menu "${m.menu_name}" (#${m.menu_id})? Sub-menu terkait juga akan dihapus.`)) {
      return;
    }
    setFeedback(null);
    try {
      await backofficeApi.deleteMenu(m.menu_id);
      setFeedback({ type: 'ok', text: `Menu "${m.menu_name}" berhasil dihapus.` });
      setSelected(null);
      invalidateAllMenuQueries();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menghapus menu.' });
    }
  };

  const columns: DataGridColumn<BackofficeMenuItem>[] = [
    { key: 'menu_id', header: 'ID', width: 60, align: 'center' },
    {
      key: 'parent_name',
      header: 'Kategori / Grup Fungsi',
      accessor: (m) => m.parent_name ?? '— ROOT GROUP —',
      render: (m) => {
        const check = isMisplacedItem(m);
        return (
          <div className="space-y-0.5">
            <span
              className={
                m.parent_id
                  ? 'font-medium text-slate-600 dark:text-slate-300'
                  : 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-extrabold text-[11px]'
              }
            >
              {m.parent_id === null && <FolderKanban className="h-3 w-3" />}
              {m.parent_name || 'ROOT GROUP'}
            </span>
            {check.misplaced && (
              <div className="text-[10px] font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                Seharusnya: {check.expectedGroup}
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: 'menu_name',
      header: 'Nama Menu',
      render: (m) => {
        const Icon = resolveMenuIcon(m);
        return (
          <div className={`flex items-center gap-2 ${m.parent_id ? 'pl-2' : ''}`}>
            <Icon className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
            <span className={m.parent_id ? 'font-semibold text-slate-900 dark:text-white' : 'font-extrabold text-slate-900 dark:text-white uppercase text-[11px] tracking-wide'}>
              {m.menu_name}
            </span>
          </div>
        );
      },
    },
    {
      key: 'form_name',
      header: 'Form ID / Namespace',
      accessor: (m) => m.menu_url ?? m.form_name ?? '',
      render: (m) => (
        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
          {m.menu_url || m.form_name || '—'}
        </span>
      ),
    },
    {
      key: 'web_route',
      header: 'Route Web POS',
      accessor: (m) => m.web_route ?? '',
      render: (m) =>
        m.web_route ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate(m.web_route!);
            }}
            className="inline-flex items-center gap-1 font-mono text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            {m.web_route}
            <ExternalLink className="h-3 w-3" />
          </button>
        ) : (
          <span className="text-slate-400 text-[11px]">(Folder Induk)</span>
        ),
    },
    {
      key: 'menu_order',
      header: 'Urutan',
      align: 'center',
      width: 105,
      render: (m) => (
        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            disabled={m.menu_order <= 1}
            onClick={() => void handleMoveOrder(m, -1)}
            title="Naikkan urutan"
            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30"
          >
            <ArrowUp className="h-3 w-3" />
          </button>
          <span className="w-6 text-center font-mono font-bold tabular-nums">{m.menu_order}</span>
          <button
            type="button"
            onClick={() => void handleMoveOrder(m, 1)}
            title="Turunkan urutan"
            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowDown className="h-3 w-3" />
          </button>
        </div>
      ),
    },
    {
      key: 'is_active',
      header: 'Status',
      align: 'center',
      render: (m) => (
        <span
          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
            m.is_active
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
              : 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
          }`}
        >
          {m.is_active ? 'Aktif' : 'Arsip'}
        </span>
      ),
    },
    {
      key: '_actions',
      header: 'Aksi',
      align: 'right',
      sortable: false,
      filterable: false,
      render: (m) => (
        <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => void handleQuickToggleActive(m)}
            title={m.is_active ? 'Nonaktifkan Menu' : 'Aktifkan Menu'}
            className={`p-1.5 rounded-lg ${
              m.is_active
                ? 'hover:bg-amber-100 dark:hover:bg-amber-950 text-amber-600 dark:text-amber-400'
                : 'hover:bg-emerald-100 dark:hover:bg-emerald-950 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            <Power className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => openDuplicate(m)}
            title="Duplikat Menu"
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => openEdit(m)}
            title="Edit Menu"
            className="p-1.5 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-950 text-indigo-700 dark:text-indigo-400"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleDelete(m)}
            title="Hapus Menu"
            className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-600 dark:text-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      {mode === 'list' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-sm flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setGroupFilter('active')}
              className={`px-2.5 py-1.5 rounded-xl font-bold transition ${
                groupFilter === 'active'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
              }`}
            >
              Semua Aktif ({rawRows.filter((x) => x.is_active).length})
            </button>
            <button
              type="button"
              onClick={() => setGroupFilter('roots')}
              className={`px-2.5 py-1.5 rounded-xl font-bold transition ${
                groupFilter === 'roots'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
              }`}
            >
              Grup Utama ({rootGroups.length})
            </button>
            {rootGroups.map((g) => (
              <button
                key={g.menu_id}
                type="button"
                onClick={() => setGroupFilter(g.menu_id)}
                className={`px-2.5 py-1.5 rounded-xl font-semibold transition ${
                  groupFilter === g.menu_id
                    ? 'bg-indigo-600 text-white font-bold'
                    : 'bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                }`}
              >
                {g.menu_order}. {g.menu_name}
              </button>
            ))}
            {inactiveCount > 0 && (
              <button
                type="button"
                onClick={() => setGroupFilter('inactive')}
                className={`px-2.5 py-1.5 rounded-xl font-semibold transition ${
                  groupFilter === 'inactive'
                    ? 'bg-slate-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                }`}
              >
                Arsip ({inactiveCount})
              </button>
            )}
            {misplacedCount > 0 ? (
              <button
                type="button"
                onClick={() => setGroupFilter('misplaced')}
                className="px-2.5 py-1.5 rounded-xl bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-bold inline-flex items-center gap-1"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                Salah Penempatan ({misplacedCount})
              </button>
            ) : (
              <span className="px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" />
                0 Salah Penempatan
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={standardizing}
            onClick={() => void handleStandardize()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 hover:bg-indigo-100 dark:hover:bg-indigo-900 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 px-3 py-1.5 font-bold shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {standardizing ? 'Merapikan...' : 'Standarisasi Struktur & Urutan'}
          </button>
        </div>
      )}

      <FormTemplateMaster
        title="Manajemen Menu (frmMasterMenu)"
        subtitle="Struktur hierarki public.t_menu yang tersusun rapi per fungsi bisnis (Master Data, Promosi, Transaksi, Laporan, Organisasi, Pengaturan, Admin & Sistem)."
        rows={displayedRows}
        columns={columns}
        getRowId={(m) => m.menu_id}
        loading={isLoading}
        mode={mode}
        formTitle={form.menu_id ? `Edit Menu #${form.menu_id}` : 'Tambah Menu Baru'}
        saving={saving}
        activeRow={selected}
        onSelectRow={setSelected}
        onAdd={openNew}
        onEdit={openEdit}
        onDelete={(m) => void handleDelete(m)}
        onSave={() => void handleSave()}
        onCancel={() => setMode('list')}
        onRefresh={() => void refetch()}
        helpSummary="frmMasterMenu mengelola seluruh item navigasi di public.t_menu dilengkapi penjaga penempatan fungsi (Placement Guard) agar menu tidak pernah salah masuk kategori."
        helpSteps={[
          { title: 'Pilih Form ID dari Daftar Resmi', description: 'Memilih Form ID otomatis mengisi Grup Induk sesuai fungsinya, Route Web POS, Icon, dan nomor Urutan berikutnya.' },
          { title: 'Atur Urutan Cepat (▲ / ▼)', description: 'Gunakan panah naik/turun langsung pada tabel atau klik Standarisasi Struktur & Urutan untuk merapikan nomor 1..N.' },
          { title: 'Sinkronisasi Otomatis', description: 'Setiap perubahan langsung menyegarkan Sidebar Backoffice dan matriks Hak Akses Role (frmSettingAkses).' },
        ]}
        feedbackBanner={
          feedback && (
            <div
              className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${
                feedback.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                  : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
              }`}
            >
              {feedback.text}
            </div>
          )
        }
        renderForm={() => (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 text-xs">
            <div className="lg:col-span-2 space-y-4">
              {formPlacementMismatch && formPlacementSpec && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 p-3 flex flex-wrap items-center justify-between gap-2 text-amber-900 dark:text-amber-200">
                  <div className="flex items-center gap-2 font-semibold">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                    <span>
                      Form <code className="font-mono font-bold">{formPlacementSpec.form}</code> secara fungsi termasuk kategori{' '}
                      <strong>{formPlacementSpec.categoryLabel}</strong>.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        parent_id: formPlacementSpec.recommendedParentId,
                        menu_order: nextOrderForParent(formPlacementSpec.recommendedParentId),
                      }))
                    }
                    className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold"
                  >
                    Pindahkan ke {formPlacementSpec.categoryLabel}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Form ID (kosongkan jika Folder Induk)</label>
                  <input
                    list="syspro-legacy-forms"
                    value={form.form_name}
                    onChange={(e) => {
                      const f = e.target.value;
                      const match = KNOWN_LEGACY_FORMS.find((k) => k.form.toLowerCase() === f.trim().toLowerCase());
                      if (match) {
                        setForm((prev) => ({
                          ...prev,
                          form_name: match.form,
                          menu_name: prev.menu_name || match.label,
                          menu_url: `Retail.${match.form}`,
                          web_route: match.route,
                          menu_icon: prev.menu_icon || match.defaultIcon,
                          parent_id: prev.menu_id === 0 ? match.recommendedParentId : prev.parent_id,
                          menu_order:
                            prev.menu_id === 0 ? nextOrderForParent(match.recommendedParentId) : prev.menu_order,
                        }));
                      } else {
                        setForm((prev) => ({
                          ...prev,
                          form_name: f,
                          menu_url: f.trim() ? `Retail.${f.trim()}` : '',
                        }));
                      }
                    }}
                    placeholder="Ketik / pilih contoh: frmProduk"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2 font-mono text-sm"
                  />
                  <datalist id="syspro-legacy-forms">
                    {KNOWN_LEGACY_FORMS.map((f) => (
                      <option key={f.form} value={f.form}>
                        [{f.categoryLabel}] {f.label} ({f.route})
                      </option>
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Nama Menu *</label>
                  <input
                    required
                    value={form.menu_name}
                    onChange={(e) => setForm({ ...form, menu_name: e.target.value })}
                    placeholder="Contoh: Data Barang (Produk)"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Full Namespace (`menu_url`)</label>
                  <input
                    value={form.menu_url}
                    onChange={(e) => setForm({ ...form, menu_url: e.target.value })}
                    placeholder="Retail.frmProduk"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 dark:text-white px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Urutan (`menu_order`)</label>
                  <input
                    type="number"
                    min={1}
                    value={form.menu_order}
                    onChange={(e) => setForm({ ...form, menu_order: Number(e.target.value) || 1 })}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Route Web POS (`t_menu.web_route`)</label>
                  <input
                    value={form.web_route}
                    onChange={(e) => setForm({ ...form, web_route: e.target.value })}
                    placeholder="/backoffice/produk"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Nama Icon</label>
                  <input
                    value={form.menu_icon}
                    onChange={(e) => setForm({ ...form, menu_icon: e.target.value })}
                    placeholder="box_icon / cart_icon / shield_icon"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 dark:text-white px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-6">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  Status Menu Aktif (`is_active`)
                </label>
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_web_enabled}
                    onChange={(e) => setForm({ ...form, is_web_enabled: e.target.checked })}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  Tampil di Web POS (`is_web_enabled`)
                </label>
              </div>
            </div>

            <TreeParentPicker
              label="Kategori Grup Induk (`parent_id`)"
              nodes={treeNodes}
              value={form.parent_id}
              onChange={(id) => {
                const nextParent = id === null ? null : Number(id);
                setForm((prev) => ({
                  ...prev,
                  parent_id: nextParent,
                  menu_order: prev.menu_id === 0 ? nextOrderForParent(nextParent) : prev.menu_order,
                }));
              }}
              rootLabel="— ROOT (Grup Menu Utama) —"
            />
          </div>
        )}
      />
    </div>
  );
}
