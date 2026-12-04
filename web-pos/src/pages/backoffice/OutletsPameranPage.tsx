import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Building2, FolderKanban, Layers, Store, Warehouse } from 'lucide-react';
import { backofficeApi } from '../../lib/backofficeApi';
import { CompanyOutletSection } from '../../components/backoffice/company/CompanyOutletSection';

/**
 * Legacy route `/backoffice/outlets` unified with 4-Level Company Setup SSOT (`t_org_outlet`).
 * Preserves deep-link compatibility from `t_menu` while eliminating duplicate Outlet vs Pameran UI.
 */
export function OutletsPameranPage() {
  const navigate = useNavigate();
  const { data: org, isLoading, refetch } = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
  });

  const tenants = org?.tenants ?? [];
  const entities = org?.entities ?? [];
  const branches = org?.branches ?? [];
  const outlets = org?.outlets ?? [];

  const levelTabs = (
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
        className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold bg-indigo-600 text-white"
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

  return (
    <CompanyOutletSection
      entities={entities}
      branches={branches}
      outlets={outlets}
      isLoading={isLoading}
      onRefresh={() => void refetch()}
      topBanner={levelTabs}
    />
  );
}
