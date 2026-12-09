import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  Pencil,
  FolderKanban,
  Info,
  Layers,
  MapPin,
  Plus,
  Power,
  Store,
  Warehouse,
} from 'lucide-react';
import {
  backofficeApi,
  WAREHOUSE_TYPE_META,
  type WarehouseItem,
  type WarehouseUpsertPayload,
} from '../../lib/backofficeApi';
import { FormTemplateMasterDetail } from '../../components/templates/FormTemplateMasterDetail';
import type { DataGridColumn } from '../../hooks/useDataGrid';
import type { SidebarActionItem, SidebarAuditItem } from '../../components/common/FormActionSidebar';
import { WarehouseEditorForm } from '../../components/backoffice/warehouse/WarehouseEditorForm';
import { WarehouseLocationPanel } from '../../components/backoffice/warehouse/WarehouseLocationPanel';

const createEmptyWarehouseForm = (defaultEntityId = 0): WarehouseUpsertPayload => ({
  warehouse_id: undefined,
  entity_id: defaultEntityId,
  branch_id: null,
  outlet_id: null,
  warehouse_code: '',
  warehouse_name: '',
  warehouse_type: 'STORE_STOCK',
  address: '',
  phone: '',
  allow_negative_stock: false,
  is_active: true,
  set_as_outlet_default: false,
});

export function WarehouseManagementPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [entityFilter, setEntityFilter] = useState<number>(0);
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [includeInactive, setIncludeInactive] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<string>('locations');
  const [mode, setMode] = useState<'browse' | 'edit'>('browse');
  const [form, setForm] = useState<WarehouseUpsertPayload>(() => createEmptyWarehouseForm());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: org } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
  });

  const tenants = org?.tenants ?? [];
  const entities = org?.entities ?? [];
  const branches = org?.branches ?? [];
  const outlets = org?.outlets ?? [];

  const {
    data: whRes,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ['bo-warehouses', entityFilter, typeFilter, includeInactive],
    queryFn: () =>
      backofficeApi.listWarehouses({
        entity_id: entityFilter > 0 ? entityFilter : undefined,
        warehouse_type: typeFilter !== 'ALL' ? typeFilter : undefined,
        include_inactive: includeInactive,
      }),
  });

  const warehouses = whRes?.items ?? [];

  const selectedWarehouse = useMemo(
    () => warehouses.find((w) => w.warehouse_id === selectedId) ?? warehouses[0] ?? null,
    [warehouses, selectedId],
  );

  useEffect(() => {
    if (!selectedId && warehouses.length > 0) {
      setSelectedId(warehouses[0].warehouse_id);
    }
  }, [selectedId, warehouses]);

  const saveMutation = useMutation({
    mutationFn: (payload: WarehouseUpsertPayload) => backofficeApi.upsertWarehouse(payload),
    onSuccess: (saved) => {
      setErrorMsg(null);
      setMode('browse');
      setSelectedId(saved.warehouse_id);
      void queryClient.invalidateQueries({ queryKey: ['bo-warehouses'] });
      void queryClient.invalidateQueries({ queryKey: ['bo-org-hierarchy'] });
    },
    onError: (err: Error) => {
      setErrorMsg(err.message || 'Gagal menyimpan data gudang');
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) =>
      backofficeApi.setWarehouseStatus(id, active),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['bo-warehouses'] });
    },
  });

  const handleOpenAdd = () => {
    setErrorMsg(null);
    const defaultEnt = entityFilter > 0 ? entityFilter : entities[0]?.entity_id ?? 0;
    setForm(createEmptyWarehouseForm(defaultEnt));
    setMode('edit');
  };

  const handleOpenEdit = (row: WarehouseItem) => {
    setErrorMsg(null);
    setForm({
      warehouse_id: row.warehouse_id,
      entity_id: row.entity_id ?? entities[0]?.entity_id ?? 0,
      branch_id: row.branch_id ?? null,
      outlet_id: row.outlet_id ?? null,
      warehouse_code: row.warehouse_code,
      warehouse_name: row.warehouse_name,
      warehouse_type: row.warehouse_type || 'STORE_STOCK',
      address: row.address ?? '',
      phone: row.phone ?? '',
      allow_negative_stock: row.allow_negative_stock,
      is_active: row.is_active,
      set_as_outlet_default: row.is_default_for_outlet,
    });
    setMode('edit');
  };

  const handleSave = () => {
    if (!form.warehouse_code.trim() || !form.warehouse_name.trim()) {
      setErrorMsg('Kode gudang dan nama gudang wajib diisi.');
      return;
    }
    if (!form.entity_id) {
      setErrorMsg('Entitas (PT) pemilik gudang wajib dipilih.');
      return;
    }
    saveMutation.mutate(form);
  };

  const kpiStats = useMemo(() => {
    const activeCount = warehouses.filter((w) => w.is_active).length;
    const dcOrBranchCount = warehouses.filter(
      (w) => w.warehouse_type === 'CENTRAL_DC' || w.warehouse_type === 'BRANCH_WH',
    ).length;
    const storeOrExpoCount = warehouses.filter(
      (w) => w.warehouse_type === 'STORE_STOCK' || w.warehouse_type === 'EXHIBITION_BOX',
    ).length;
    const totalLocations = warehouses.reduce((acc, w) => acc + (w.active_location_count ?? 0), 0);
    return { activeCount, dcOrBranchCount, storeOrExpoCount, totalLocations };
  }, [warehouses]);

  const columns: DataGridColumn<WarehouseItem>[] = useMemo(
    () => [
      {
        key: 'warehouse_code',
        header: 'Kode Gudang',
        accessor: (r) => r.warehouse_code,
        sortable: true,
        filterable: true,
        minWidth: 145,
        render: (r) => (
          <div className="font-mono font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <span>{r.warehouse_code}</span>
            {r.is_default_for_outlet && (
              <span className="rounded-full bg-indigo-100 dark:bg-indigo-950/70 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                Default POS
              </span>
            )}
          </div>
        ),
      },
      {
        key: 'warehouse_name',
        header: 'Nama Gudang',
        accessor: (r) => r.warehouse_name,
        sortable: true,
        filterable: true,
        minWidth: 200,
        render: (r) => (
          <div>
            <div className="font-semibold text-slate-900 dark:text-white">{r.warehouse_name}</div>
            {r.address && <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[260px]">{r.address}</div>}
          </div>
        ),
      },
      {
        key: 'warehouse_type',
        header: 'Tipe',
        accessor: (r) => WAREHOUSE_TYPE_META[r.warehouse_type]?.label ?? r.warehouse_type,
        sortable: true,
        filterable: true,
        minWidth: 145,
        render: (r) => {
          const meta = WAREHOUSE_TYPE_META[r.warehouse_type] ?? {
            label: r.warehouse_type,
            badgeClass: 'bg-slate-100 text-slate-700',
          };
          return (
            <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}>
              {meta.label}
            </span>
          );
        },
      },
      {
        key: 'entity_name',
        header: 'Entitas (PT)',
        accessor: (r) => r.entity_name ?? '—',
        sortable: true,
        filterable: true,
        minWidth: 170,
      },
      {
        key: 'outlet_name',
        header: 'Cabang / Outlet Tertaut',
        accessor: (r) => [r.branch_name, r.outlet_name].filter(Boolean).join(' / ') || 'Pusat Entitas',
        sortable: true,
        filterable: true,
        minWidth: 190,
        render: (r) => (
          <div className="text-xs">
            <div className="font-medium text-slate-800 dark:text-slate-200">
              {r.outlet_name ?? (r.branch_name ? `Cabang ${r.branch_name}` : 'Gudang Pusat PT')}
            </div>
            {r.outlet_name && r.branch_name && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400">{r.branch_name}</div>
            )}
          </div>
        ),
      },
      {
        key: 'location_count',
        header: 'Rak / Bin',
        align: 'center',
        accessor: (r) => r.active_location_count,
        sortable: true,
        minWidth: 95,
        render: (r) => (
          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:text-slate-200">
            <MapPin className="h-3 w-3 text-indigo-500" />
            {r.active_location_count} / {r.location_count}
          </span>
        ),
      },
      {
        key: 'is_active',
        header: 'Status',
        align: 'center',
        accessor: (r) => (r.is_active ? 'Aktif' : 'Nonaktif'),
        sortable: true,
        minWidth: 90,
        render: (r) => (
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
              r.is_active
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            {r.is_active ? 'Aktif' : 'Nonaktif'}
          </span>
        ),
      },
    ],
    [],
  );

  const sidebarActions: SidebarActionItem[] = useMemo(() => {
    const actions: SidebarActionItem[] = [
      {
        label: 'Tambah Gudang Baru',
        icon: <Plus className="h-3.5 w-3.5" />,
        tone: 'primary',
        onClick: handleOpenAdd,
      },
    ];
    if (selectedWarehouse) {
      actions.push(
        {
          label: 'Ubah Data Gudang',
          icon: <Pencil className="h-3.5 w-3.5" />,
          onClick: () => handleOpenEdit(selectedWarehouse),
        },
        {
          label: selectedWarehouse.is_active ? 'Nonaktifkan Gudang' : 'Aktifkan Gudang',
          icon: <Power className="h-3.5 w-3.5" />,
          tone: selectedWarehouse.is_active ? 'danger' : 'default',
          disabled: toggleStatusMutation.isPending,
          onClick: () =>
            toggleStatusMutation.mutate({
              id: selectedWarehouse.warehouse_id,
              active: !selectedWarehouse.is_active,
            }),
        },
      );
    }
    return actions;
  }, [selectedWarehouse, toggleStatusMutation.isPending]);

  const sidebarHistory: SidebarAuditItem[] = useMemo(() => {
    if (!selectedWarehouse) return [];
    return [
      { label: 'Entitas (PT)', value: selectedWarehouse.entity_name ?? '—' },
      { label: 'Cabang', value: selectedWarehouse.branch_name ?? 'Tingkat Pusat PT' },
      { label: 'Outlet Tertaut', value: selectedWarehouse.outlet_name ?? '—' },
      {
        label: 'Stok Negatif',
        value: selectedWarehouse.allow_negative_stock ? 'Diizinkan' : 'Ditolak (Ketat)',
      },
      { label: 'Jumlah Rak Aktif', value: `${selectedWarehouse.active_location_count} rak` },
      { label: 'Diubah Oleh', value: selectedWarehouse.updated_by ?? selectedWarehouse.created_by ?? 'SYSTEM' },
    ];
  }, [selectedWarehouse]);

  const headerFilterSlot = (
    <div className="space-y-3">
      {/* 5-Level Organization & Warehouse Quick Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => navigate('/backoffice/company/tenant')}
          className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <Building2 className="h-3.5 w-3.5" /> 1. Tenant ({tenants.length})
        </button>
        <button
          type="button"
          onClick={() => navigate('/backoffice/company/entity')}
          className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <Layers className="h-3.5 w-3.5" /> 2. Entitas ({entities.length})
        </button>
        <button
          type="button"
          onClick={() => navigate('/backoffice/company/branch')}
          className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <FolderKanban className="h-3.5 w-3.5" /> 3. Cabang ({branches.length})
        </button>
        <button
          type="button"
          onClick={() => navigate('/backoffice/outlets')}
          className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <Store className="h-3.5 w-3.5" /> 4. Outlet &amp; Pameran ({outlets.length})
        </button>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold bg-indigo-600 text-white shadow-sm"
        >
          <Warehouse className="h-3.5 w-3.5" /> 5. Gudang &amp; Rak ({warehouses.length})
        </button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Entitas (PT):</span>
          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(Number(e.target.value) || 0)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
          >
            <option value={0}>Semua Entitas (PT)</option>
            {entities.map((ent) => (
              <option key={ent.entity_id} value={ent.entity_id}>
                {ent.entity_code} — {ent.entity_name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Tipe Gudang:</span>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
          >
            <option value="ALL">Semua Tipe</option>
            {Object.entries(WAREHOUSE_TYPE_META).map(([k, m]) => (
              <option key={k} value={k}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <label className="ml-auto inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(e) => setIncludeInactive(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600"
          />
          Tampilkan gudang nonaktif
        </label>
      </div>
    </div>
  );

  const summarySlot = (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Gudang Aktif</div>
        <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
          {kpiStats.activeCount} <span className="text-xs font-normal text-slate-400">/ {warehouses.length}</span>
        </div>
      </div>
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Gudang Pusat &amp; Cabang</div>
        <div className="text-xl font-extrabold text-indigo-600 dark:text-indigo-400 mt-0.5">{kpiStats.dcOrBranchCount}</div>
      </div>
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Stok Toko &amp; Pameran</div>
        <div className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
          {kpiStats.storeOrExpoCount}
        </div>
      </div>
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Total Rak / Bin Aktif</div>
        <div className="text-xl font-extrabold text-amber-600 dark:text-amber-400 mt-0.5">{kpiStats.totalLocations}</div>
      </div>
    </div>
  );

  const subTabs = [
    {
      id: 'locations',
      label: 'Daftar Rak / Bin (WMS)',
      badge: selectedWarehouse?.location_count ?? 0,
    },
    {
      id: 'profile',
      label: 'Profil & Kepemilikan Gudang',
    },
  ];

  return (
    <FormTemplateMasterDetail<WarehouseItem>
      title="Manajemen Gudang & Rak (Warehouse / WMS)"
      subtitle="Kelola gudang pusat (DC), gudang cabang, stok toko/pameran, dan pembagian rak/bin per Entitas (PT)."
      masterRows={warehouses}
      masterColumns={columns}
      getMasterRowId={(row) => row.warehouse_id}
      loading={isLoading}
      selectedMaster={selectedWarehouse}
      onSelectMaster={(row) => setSelectedId(row.warehouse_id)}
      subTabs={subTabs}
      activeSubTab={activeSubTab}
      onChangeSubTab={setActiveSubTab}
      headerFilterSlot={headerFilterSlot}
      summarySlot={summarySlot}
      sidebarStatus={selectedWarehouse ? (selectedWarehouse.is_active ? 'AKTIF' : 'NONAKTIF') : 'PILIH GUDANG'}
      sidebarActions={sidebarActions}
      sidebarHistory={sidebarHistory}
      onAdd={handleOpenAdd}
      onEdit={handleOpenEdit}
      onRefresh={() => void refetch()}
      mode={mode}
      saving={saveMutation.isPending}
      onSave={handleSave}
      onCancel={() => {
        setErrorMsg(null);
        setMode('browse');
      }}
      renderEditor={() => (
        <WarehouseEditorForm
          form={form}
          onChange={setForm}
          entities={entities}
          branches={branches}
          outlets={outlets}
          errorMsg={errorMsg}
        />
      )}
      helpSummary="Modul Manajemen Gudang & Rak menghubungkan kepemilikan stok fisik ke struktur organisasi Multi-Tenant (Entitas/PT → Cabang → Outlet) serta membagi ruang penyimpanan ke dalam Rak/Bin WMS."
      helpSteps={[
        {
          title: '1. Buat Gudang Pusat (DC) atau Gudang Toko',
          description:
            'Pilih Entitas (PT) pemilik gudang. Kosongkan Cabang & Outlet untuk Gudang Pusat PT, atau tautkan ke Outlet agar kasir POS memotong stok dari gudang ini.',
        },
        {
          title: '2. Atur Rak / Bin di Panel Detail',
          description:
            'Setiap gudang baru otomatis memiliki rak utama MAIN. Tambahkan rak tambahan (Lorong/Rak/Bin) untuk area Picking, Receiving, Karantina, atau Barang Rusak.',
        },
        {
          title: '3. Siap untuk SCM & Transfer Antar-PT',
          description:
            'Gudang yang terdaftar menjadi sumber & tujuan resmi pada modul Purchase Order (PO), Penerimaan Barang (GRN), Mutasi Antar Gudang/PT, dan Stock Opname.',
        },
      ]}
      renderSubTabContent={(tabId) => {
        if (tabId === 'locations') {
          return (
            <WarehouseLocationPanel
              warehouse={selectedWarehouse}
              onLocationsChanged={() => void refetch()}
            />
          );
        }
        if (!selectedWarehouse) {
          return (
            <div className="py-10 text-center text-xs text-slate-400">
              Pilih gudang terlebih dahulu untuk melihat detail profil.
            </div>
          );
        }
        const typeMeta = WAREHOUSE_TYPE_META[selectedWarehouse.warehouse_type] ?? {
          label: selectedWarehouse.warehouse_type,
          badgeClass: 'bg-slate-100 text-slate-700',
        };
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Info className="h-4 w-4 text-indigo-500" /> Identitas &amp; Hierarki Kepemilikan
              </div>
              <dl className="grid grid-cols-2 gap-y-2 text-slate-600 dark:text-slate-300">
                <dt className="text-slate-400">Kode Gudang</dt>
                <dd className="font-mono font-bold text-slate-900 dark:text-white">{selectedWarehouse.warehouse_code}</dd>
                <dt className="text-slate-400">Nama Gudang</dt>
                <dd className="font-semibold text-slate-900 dark:text-white">{selectedWarehouse.warehouse_name}</dd>
                <dt className="text-slate-400">Tipe Gudang</dt>
                <dd>
                  <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${typeMeta.badgeClass}`}>
                    {typeMeta.label}
                  </span>
                </dd>
                <dt className="text-slate-400">Entitas (PT)</dt>
                <dd className="font-semibold">{selectedWarehouse.entity_name ?? '—'}</dd>
                <dt className="text-slate-400">Cabang</dt>
                <dd>{selectedWarehouse.branch_name ?? 'Tingkat Pusat PT'}</dd>
                <dt className="text-slate-400">Outlet / Pameran</dt>
                <dd>
                  {selectedWarehouse.outlet_name ?? 'Tidak terikat outlet spesifik'}
                  {selectedWarehouse.is_default_for_outlet && (
                    <span className="ml-1.5 rounded-full bg-indigo-100 dark:bg-indigo-950 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                      Gudang Utama POS
                    </span>
                  )}
                </dd>
              </dl>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
              <div className="font-bold text-slate-900 dark:text-white">Kontak &amp; Kebijakan Stok</div>
              <dl className="grid grid-cols-2 gap-y-2 text-slate-600 dark:text-slate-300">
                <dt className="text-slate-400">Alamat</dt>
                <dd>{selectedWarehouse.address || '—'}</dd>
                <dt className="text-slate-400">Telepon / PIC</dt>
                <dd>{selectedWarehouse.phone || '—'}</dd>
                <dt className="text-slate-400">Stok Negatif</dt>
                <dd className="font-semibold">
                  {selectedWarehouse.allow_negative_stock ? 'Diizinkan' : 'Tidak Diizinkan (Ketat)'}
                </dd>
                <dt className="text-slate-400">Total Rak / Bin</dt>
                <dd className="font-semibold">
                  {selectedWarehouse.active_location_count} aktif dari {selectedWarehouse.location_count} terdaftar
                </dd>
                <dt className="text-slate-400">Dibuat Oleh</dt>
                <dd>{selectedWarehouse.created_by || 'SYSTEM'}</dd>
                <dt className="text-slate-400">Pembaruan Terakhir</dt>
                <dd>{selectedWarehouse.updated_by || 'SYSTEM'}</dd>
              </dl>
            </div>
          </div>
        );
      }}
    />
  );
}
