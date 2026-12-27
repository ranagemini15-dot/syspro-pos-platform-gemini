import { useState } from 'react';
import { CheckSquare, GitBranch, ShieldCheck, Sliders } from 'lucide-react';
import { ERPApprovalInboxTab } from '../../components/backoffice/erp/ERPApprovalInboxTab';
import { ERPApprovalMatrixTab } from '../../components/backoffice/erp/ERPApprovalMatrixTab';
import { ERPPartnerCreditTab } from '../../components/backoffice/erp/ERPPartnerCreditTab';
import { ERPDocumentFlowTab } from '../../components/backoffice/erp/ERPDocumentFlowTab';
import { MenuPermissionBanner, MenuPermissionProvider } from '../../components/common/MenuPermissionScope';
import { isAdminOrDeveloperRole, resolveSessionRoleId } from '../../lib/roleAccess';
import { useAuthStore } from '../../store/authStore';

export function ERPApprovalsPage() {
  const { user, role, scopes } = useAuthStore();
  const roleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  const isAdmin = isAdminOrDeveloperRole(roleId);

  const [tab, setTab] = useState<'inbox' | 'matrix' | 'partners' | 'docflow'>('inbox');

  return (
    <MenuPermissionProvider formName="frmERPApprovals">
    <div className="space-y-4">
      <MenuPermissionBanner />
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/60 p-2.5 text-indigo-600 dark:text-indigo-300">
              <CheckSquare className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                Approval, Alur Dokumen &amp; Kredit Partner ERP
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Fondasi lintas-modul Fase 1 ERP: antrian persetujuan berjenjang (PR/PO/SQ/SO/DO), matriks aturan approval, graf alur dokumen end-to-end, serta kontrol limit kredit &amp; pajak B2B.
              </p>
            </div>
          </div>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1 text-xs font-bold">
          {[
            { id: 'inbox', label: 'Approval Inbox', icon: CheckSquare, show: true },
            { id: 'matrix', label: 'Matriks Approval', icon: Sliders, show: isAdmin },
            { id: 'partners', label: 'Kredit & Pajak Partner', icon: ShieldCheck, show: true },
            { id: 'docflow', label: 'Graf Alur Dokumen', icon: GitBranch, show: true },
          ]
            .filter((t) => t.show)
            .map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id as typeof tab)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                    active
                      ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
        </div>
      </div>

      {tab === 'inbox' && <ERPApprovalInboxTab />}
      {tab === 'matrix' && isAdmin && <ERPApprovalMatrixTab />}
      {tab === 'partners' && <ERPPartnerCreditTab />}
      {tab === 'docflow' && <ERPDocumentFlowTab />}
    </div>
    </MenuPermissionProvider>
  );
}
