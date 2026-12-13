import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BookOpen,
  Calculator,
  CalendarRange,
  Coins,
  FileSpreadsheet,
  GitBranch,
  Landmark,
  Scale,
  Wallet, ReceiptText, Boxes } from 'lucide-react';
import { backofficeApi } from '../../lib/backofficeApi';
import { formatCurrency } from '../../lib/format';
import { OrgScopeBar, type OrgScopeSelection } from '../../components/common/OrgScopeBar';
import { AccountingScopeDrilldownPanel } from '../../components/accounting/AccountingScopeDrilldownPanel';
import { AccountingCOATab } from '../../components/backoffice/accounting/AccountingCOATab';
import { AccountingMappingTab } from '../../components/backoffice/accounting/AccountingMappingTab';
import { AccountingPeriodsTab } from '../../components/backoffice/accounting/AccountingPeriodsTab';
import { AccountingJournalsTab } from '../../components/backoffice/accounting/AccountingJournalsTab';
import { AccountingReconcileTab } from '../../components/backoffice/accounting/AccountingReconcileTab';
import { AccountingReportsTab } from '../../components/backoffice/accounting/AccountingReportsTab';
import { FinanceCashbookTab } from '../../components/backoffice/accounting/FinanceCashbookTab';
import { FinanceCurrencyTab } from '../../components/backoffice/accounting/FinanceCurrencyTab';
import { FinanceArapTab } from '../../components/backoffice/accounting/FinanceArapTab';
import { FinanceFixedAssetsTab } from '../../components/backoffice/accounting/FinanceFixedAssetsTab';
import { FinanceFXRevalPanel } from '../../components/backoffice/accounting/FinanceFXRevalPanel';

type AccTab = 'coa' | 'mapping' | 'periods' | 'journals' | 'cashbook' | 'arap' | 'assets' | 'currencies' | 'reconciliation' | 'reports';

const VALID_TABS: AccTab[] = ['coa', 'mapping', 'periods', 'journals', 'cashbook', 'arap', 'assets', 'currencies', 'reconciliation', 'reports'];

export function AccountingHubPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = (searchParams.get('tab') || 'coa').toLowerCase() as AccTab;
  const activeTab: AccTab = VALID_TABS.includes(rawTab) ? rawTab : 'coa';

  const orgQ = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    staleTime: 60_000,
  });

  const entities = orgQ.data?.entities ?? [];
  const outlets = orgQ.data?.outlets ?? [];

  const [scope, setScope] = useState<OrgScopeSelection>({
    level: 'ENTITY',
    entityId: 0,
    branchId: null,
    outletId: null,
  });

  useEffect(() => {
    if ((scope.entityId === null || scope.entityId === 0) && scope.level !== 'HOLDING' && entities.length > 0) {
      setScope((prev) => ({
        ...prev,
        level: 'ENTITY',
        entityId: entities[0].entity_id,
      }));
    }
  }, [entities, scope.entityId, scope.level]);

  const effectiveEntityId = scope.entityId && scope.entityId > 0 ? scope.entityId : 0;
  const scopeMode: 'read' | 'write' = activeTab === 'reports' ? 'read' : 'write';

  const coaQ = useQuery({
    queryKey: ['acc-coa-shared', effectiveEntityId],
    queryFn: () =>
      backofficeApi.listAccCOA({
        entity_id: effectiveEntityId || undefined,
        include_inactive: false,
      }),
    staleTime: 30_000,
  });

  const cutOffQ = useQuery({
    queryKey: ['acc-pending-cutoff', effectiveEntityId],
    queryFn: () => backofficeApi.getAccPendingCutOff(effectiveEntityId || undefined),
    staleTime: 20_000,
  });

  const switchTab = (tab: AccTab) => {
    const next = new URLSearchParams(searchParams);
    if (tab === 'coa') next.delete('tab');
    else next.set('tab', tab);
    setSearchParams(next, { replace: true });
    if (tab !== 'reports' && (!scope.entityId || scope.entityId <= 0) && entities.length > 0) {
      setScope((prev) => ({
        ...prev,
        level: 'ENTITY',
        entityId: entities[0].entity_id,
        branchId: null,
        outletId: null,
      }));
    }
  };

  const navItems: Array<{ id: AccTab; label: string; icon: typeof BookOpen }> = [
    { id: 'coa', label: 'Master COA', icon: BookOpen },
    { id: 'mapping', label: 'Account Mapping', icon: GitBranch },
    { id: 'periods', label: 'Periode & Lock', icon: CalendarRange },
    { id: 'journals', label: 'Jurnal & Auto-Post', icon: FileSpreadsheet },
    { id: 'cashbook', label: 'Kas & Bank', icon: Wallet },
    { id: 'arap', label: 'AR / AP & HRIS', icon: ReceiptText },
    { id: 'assets', label: 'Aset Tetap', icon: Boxes },
    { id: 'currencies', label: 'Kurs & Valas', icon: Coins },
    { id: 'reconciliation', label: 'Rekonsiliasi & MDR', icon: Landmark },
    { id: 'reports', label: 'Laporan Enterprise', icon: Scale },
  ];

  const cut = cutOffQ.data;
  const totalUnpostedAll =
    (cut?.draft_journals_count ?? 0) +
    (cut?.pending_sales_count ?? 0) +
    (cut?.pending_goods_issue_count ?? 0) +
    (cut?.pending_eod_count ?? 0) +
    (cut?.pending_grn_count ?? 0) +
    (cut?.pending_settlement_count ?? 0) +
    (cut?.pending_event_dp_count ?? 0) +
    (cut?.pending_commission_count ?? 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
            <Calculator className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
              Akuntansi &amp; Keuangan Enterprise
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Buku Besar Berpasangan (GL), Auto-Posting POS/Goods Issue, Period Lock, Rekonsiliasi &amp; Laporan Keuangan
            </p>
          </div>
        </div>

        <OrgScopeBar mode={scopeMode} value={scope} onChange={setScope} />
      </div>

      {cut && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
            <div className="text-[11px] font-bold text-slate-500">Total Unposted (7 Modul + Draft)</div>
            <div className="mt-1 text-base font-black font-mono tabular-nums text-amber-600">
              {totalUnpostedAll} dok (POS {cut.pending_sales_count})
            </div>
            <div className="text-[11px] font-mono text-slate-500">{formatCurrency(cut.pending_sales_amount)}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
            <div className="text-[11px] font-bold text-slate-500">Goods Issue Pending GL</div>
            <div className="mt-1 text-base font-black font-mono tabular-nums text-indigo-600">
              {cut.pending_goods_issue_count} dok
            </div>
            <div className="text-[11px] font-mono text-slate-500">HPP {formatCurrency(cut.pending_goods_issue_hpp)}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
            <div className="text-[11px] font-bold text-slate-500">Open Items (AP/AR/DP)</div>
            <div className="mt-1 text-base font-black font-mono tabular-nums text-rose-600">
              {cut.open_items_count} item
            </div>
            <div className="text-[11px] font-mono text-slate-500">{formatCurrency(cut.open_items_remaining)}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
            <div className="text-[11px] font-bold text-slate-500">Clearing Belum Direkon</div>
            <div className="mt-1 text-base font-black font-mono tabular-nums text-emerald-600">
              {cut.unreconciled_lines_count} baris
            </div>
            <div className="text-[11px] font-mono text-slate-500">{formatCurrency(cut.unreconciled_lines_amount)}</div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => switchTab(item.id)}
              className={
                isActive
                  ? 'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition bg-indigo-600 text-white shadow-sm'
                  : 'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'coa' && <AccountingCOATab entityId={effectiveEntityId} />}
      {activeTab === 'mapping' && (
        <AccountingMappingTab entityId={effectiveEntityId} coaList={coaQ.data?.items ?? []} outlets={outlets} />
      )}
      {activeTab === 'periods' && <AccountingPeriodsTab entityId={effectiveEntityId} />}
      {activeTab === 'journals' && (
        <AccountingJournalsTab entityId={effectiveEntityId} coaList={coaQ.data?.items ?? []} />
      )}
      {activeTab === 'cashbook' && (
        <FinanceCashbookTab
          entityId={effectiveEntityId}
          entityName={entities.find((e) => e.entity_id === effectiveEntityId)?.entity_name}
          coaList={coaQ.data?.items ?? []}
          outlets={outlets}
        />
      )}
            {activeTab === 'arap' && (
        <FinanceArapTab
          entityId={effectiveEntityId}
          entityName={entities.find((e) => e.entity_id === effectiveEntityId)?.entity_name}
          scope={scope}
          coaList={coaQ.data?.items ?? []}
        />
      )}
{activeTab === 'assets' && (
        <FinanceFixedAssetsTab
          entityId={effectiveEntityId}
          entityName={entities.find((e) => e.entity_id === effectiveEntityId)?.entity_name}
          scope={scope}
          coaList={coaQ.data?.items ?? []}
        />
      )}
      {activeTab === 'currencies' && (
        <div className="space-y-5">
          <FinanceCurrencyTab entityId={effectiveEntityId} />
          <FinanceFXRevalPanel
            entityId={effectiveEntityId}
            entityName={entities.find((e) => e.entity_id === effectiveEntityId)?.entity_name}
          />
        </div>
      )}
      {activeTab === 'reconciliation' && (
        <AccountingReconcileTab entityId={effectiveEntityId} coaList={coaQ.data?.items ?? []} outlets={outlets} />
      )}
      {activeTab === 'reports' && (
        <div className="space-y-5">
          <AccountingScopeDrilldownPanel scope={scope} onSelectScope={setScope} />
          <AccountingReportsTab
            entityId={effectiveEntityId}
            coaList={coaQ.data?.items ?? []}
            outlets={outlets}
            org={orgQ.data}
          />
        </div>
      )}
    </div>
  );
}