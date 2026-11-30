import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useNavigate } from 'react-router-dom';
import { Building2, FolderKanban, Layers, Store } from 'lucide-react';
import { backofficeApi, type OrgBranchOption, type OrgEntityOption, type OrgTenantOption } from '../../lib/backofficeApi';
import { APIError } from '../../lib/api';
import type { DataGridColumn } from '../../hooks/useDataGrid';
import { FormTemplateMaster } from '../../components/templates/FormTemplateMaster';

type CompanyLevel = 'tenant' | 'entity' | 'branch';

/**
 * Porting Company Setup (menu_id: 40):
 * - frmMasterTenant (/backoffice/company/tenant)
 * - frmMasterEntity (/backoffice/company/entity)
 * - frmMasterBranch (/backoffice/company/branch)
 * - Links directly to frmMasterOutlet (/backoffice/outlets)
 * Populates t_org_tenant -> t_org_entity -> t_org_branch used by frmMasterUser NullMeansAll scopes!
 */
export function CompanySetupPage() {
  const { level: rawLevel } = useParams<{ level: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const level: CompanyLevel =
    rawLevel === 'entity' ? 'entity' : rawLevel === 'branch' ? 'branch' : 'tenant';

  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [tenantForm, setTenantForm] = useState({ tenant_id: 0, tenant_code: '', tenant_name: '', brand_name: '', base_currency_code: 'IDR', is_active: true });
  const [entityForm, setEntityForm] = useState({ entity_id: 0, tenant_id: 0, entity_code: '', entity_name: '', npwp: '', base_currency_code: 'IDR', is_active: true });
  const [branchForm, setBranchForm] = useState({ branch_id: 0, entity_id: 0, branch_code: '', branch_name: '', branch_type: 'RETAIL', cost_center_code: '', is_active: true });

  const { data: org, isLoading, refetch } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
  });

  const tenants = org?.tenants ?? [];
  const entities = org?.entities ?? [];
  const branches = org?.branches ?? [];

  const switchLevel = (next: CompanyLevel) => {
    setMode('list');
    setFeedback(null);
    navigate(`/backoffice/company/${next}`);
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      if (level === 'tenant') {
        await backofficeApi.upsertTenant(tenantForm);
        setFeedback({ type: 'ok', text: `Tenant "${tenantForm.tenant_name}" berhasil disimpan.` });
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
        onClick={() => navigate('/backoffice/outlets')}
        className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
      >
        <Store className="h-3.5 w-3.5" /> 4. Outlet &amp; Pameran →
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
      { key: 'tenant_id', header: 'ID', width: 70, align: 'center' },
      { key: 'tenant_code', header: 'Kode Tenant', render: (t) => <span className="font-mono font-bold">{t.tenant_code}</span> },
      { key: 'tenant_name', header: 'Nama Tenant / Holding' },
    ];
    return (
      <FormTemplateMaster
        title="Company Setup — Tenant / Domain (frmMasterTenant)"
        subtitle="Level 1 hierarki NullMeansAll (public.t_org_tenant). Data ini langsung tampil di dropdown frmMasterUser."
        rows={tenants}
        columns={cols}
        getRowId={(t) => t.tenant_id}
        loading={isLoading}
        mode={mode}
        saving={saving}
        onAdd={() => {
          setTenantForm({ tenant_id: 0, tenant_code: '', tenant_name: '', brand_name: '', base_currency_code: 'IDR', is_active: true });
          setMode('form');
        }}
        onEdit={(t) => {
          setTenantForm({ tenant_id: t.tenant_id, tenant_code: t.tenant_code, tenant_name: t.tenant_name, brand_name: '', base_currency_code: 'IDR', is_active: true });
          setMode('form');
        }}
        onSave={() => void handleSave()}
        onCancel={() => setMode('list')}
        onRefresh={() => void refetch()}
        feedbackBanner={feedbackBanner}
        renderForm={() => (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="font-semibold">Kode Tenant *</label>
              <input value={tenantForm.tenant_code} onChange={(e) => setTenantForm({ ...tenantForm, tenant_code: e.target.value })} placeholder="SYAAMIL" className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm" />
            </div>
            <div>
              <label className="font-semibold">Nama Tenant / Holding *</label>
              <input value={tenantForm.tenant_name} onChange={(e) => setTenantForm({ ...tenantForm, tenant_name: e.target.value })} placeholder="Syaamil Group" className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="font-semibold">Mata Uang Dasar</label>
              <input value={tenantForm.base_currency_code} onChange={(e) => setTenantForm({ ...tenantForm, base_currency_code: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm" />
            </div>
          </div>
        )}
      />
    );
  }

  if (level === 'entity') {
    const cols: DataGridColumn<OrgEntityOption>[] = [
      { key: 'entity_id', header: 'ID', width: 70, align: 'center' },
      { key: 'tenant_id', header: 'Tenant', render: (e) => tenants.find((t) => t.tenant_id === e.tenant_id)?.tenant_name ?? `#${e.tenant_id}` },
      { key: 'entity_code', header: 'Kode Entitas', render: (e) => <span className="font-mono font-bold">{e.entity_code}</span> },
      { key: 'entity_name', header: 'Nama Entitas / PT' },
    ];
    return (
      <FormTemplateMaster
        title="Company Setup — Entitas (frmMasterEntity)"
        subtitle="Level 2 hierarki organisasi (public.t_org_entity)."
        rows={entities}
        columns={cols}
        getRowId={(e) => e.entity_id}
        loading={isLoading}
        mode={mode}
        saving={saving}
        onAdd={() => {
          setEntityForm({ entity_id: 0, tenant_id: tenants[0]?.tenant_id ?? 0, entity_code: '', entity_name: '', npwp: '', base_currency_code: 'IDR', is_active: true });
          setMode('form');
        }}
        onEdit={(e) => {
          setEntityForm({ entity_id: e.entity_id, tenant_id: e.tenant_id, entity_code: e.entity_code, entity_name: e.entity_name, npwp: '', base_currency_code: 'IDR', is_active: true });
          setMode('form');
        }}
        onSave={() => void handleSave()}
        onCancel={() => setMode('list')}
        onRefresh={() => void refetch()}
        feedbackBanner={feedbackBanner}
        renderForm={() => (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="font-semibold">Tenant (Holding) *</label>
              <select value={entityForm.tenant_id} onChange={(e) => setEntityForm({ ...entityForm, tenant_id: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm">
                <option value={0}>-- Pilih Tenant --</option>
                {tenants.map((t) => <option key={t.tenant_id} value={t.tenant_id}>{t.tenant_name}</option>)}
              </select>
            </div>
            <div>
              <label className="font-semibold">Kode Entitas *</label>
              <input value={entityForm.entity_code} onChange={(e) => setEntityForm({ ...entityForm, entity_code: e.target.value })} placeholder="ENT-01" className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm" />
            </div>
            <div>
              <label className="font-semibold">Nama Entitas *</label>
              <input value={entityForm.entity_name} onChange={(e) => setEntityForm({ ...entityForm, entity_name: e.target.value })} placeholder="PT Syaamil Store" className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
            </div>
          </div>
        )}
      />
    );
  }

  const branchCols: DataGridColumn<OrgBranchOption>[] = [
    { key: 'branch_id', header: 'ID', width: 70, align: 'center' },
    { key: 'entity_id', header: 'Entitas', render: (b) => entities.find((e) => e.entity_id === b.entity_id)?.entity_name ?? `#${b.entity_id}` },
    { key: 'branch_code', header: 'Kode Cabang', render: (b) => <span className="font-mono font-bold">{b.branch_code}</span> },
    { key: 'branch_name', header: 'Nama Cabang' },
  ];
  return (
    <FormTemplateMaster
      title="Company Setup — Cabang (frmMasterBranch)"
      subtitle="Level 3 hierarki organisasi (public.t_org_branch)."
      rows={branches}
      columns={branchCols}
      getRowId={(b) => b.branch_id}
      loading={isLoading}
      mode={mode}
      saving={saving}
      onAdd={() => {
        setBranchForm({ branch_id: 0, entity_id: entities[0]?.entity_id ?? 0, branch_code: '', branch_name: '', branch_type: 'RETAIL', cost_center_code: '', is_active: true });
        setMode('form');
      }}
      onEdit={(b) => {
        setBranchForm({ branch_id: b.branch_id, entity_id: b.entity_id, branch_code: b.branch_code, branch_name: b.branch_name, branch_type: 'RETAIL', cost_center_code: '', is_active: true });
        setMode('form');
      }}
      onSave={() => void handleSave()}
      onCancel={() => setMode('list')}
      onRefresh={() => void refetch()}
      feedbackBanner={feedbackBanner}
      renderForm={() => (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="font-semibold">Entitas *</label>
            <select value={branchForm.entity_id} onChange={(e) => setBranchForm({ ...branchForm, entity_id: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm">
              <option value={0}>-- Pilih Entitas --</option>
              {entities.map((e) => <option key={e.entity_id} value={e.entity_id}>{e.entity_name}</option>)}
            </select>
          </div>
          <div>
            <label className="font-semibold">Kode Cabang *</label>
            <input value={branchForm.branch_code} onChange={(e) => setBranchForm({ ...branchForm, branch_code: e.target.value })} placeholder="BDG-01" className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm" />
          </div>
          <div>
            <label className="font-semibold">Nama Cabang *</label>
            <input value={branchForm.branch_name} onChange={(e) => setBranchForm({ ...branchForm, branch_name: e.target.value })} placeholder="Cabang Bandung" className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
          </div>
        </div>
      )}
    />
  );
}
