import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, CornerDownRight, Info, Layers, RefreshCw } from 'lucide-react';
import {
  backofficeApi,
  type AccScopeDrilldownNode,
} from '../../lib/backofficeApi';
import { formatCurrency } from '../../lib/format';
import { getAppMonthStartIso, getAppTodayIso } from '../../lib/regional';
import { AppDateInput } from '../ui/AppDateInput';
import type { OrgScopeLevel, OrgScopeSelection } from '../common/OrgScopeBar';

interface BreadcrumbStep {
  label: string;
  level: OrgScopeLevel;
  entityId: number | null;
  branchId: number | null;
  outletId: number | null;
}

export function AccountingScopeDrilldownPanel({
  scope,
  onSelectScope,
}: {
  scope: OrgScopeSelection;
  onSelectScope: (next: OrgScopeSelection) => void;
}) {
  const [startDate, setStartDate] = useState(() => getAppMonthStartIso());
  const [endDate, setEndDate] = useState(() => getAppTodayIso());
  const [includeStores, setIncludeStores] = useState(false);
  const [expandedRowKey, setExpandedRowKey] = useState<string | null>(null);

  useEffect(() => {
    setExpandedRowKey(null);
  }, [scope.level, scope.entityId, scope.branchId, scope.outletId, startDate, endDate]);

  const drillQ = useQuery({
    queryKey: [
      'acc-scope-drilldown',
      scope.level,
      scope.entityId,
      scope.branchId,
      scope.outletId,
      startDate,
      endDate,
    ],
    queryFn: () =>
      backofficeApi.getAccScopeDrilldown({
        level: scope.level,
        entity_id: scope.entityId ?? undefined,
        branch_id: scope.branchId ?? undefined,
        outlet_id: scope.outletId ?? undefined,
        tgl_awal: startDate,
        tgl_akhir: endDate,
        as_of_date: endDate,
      }),
  });

  const data = drillQ.data;
  const eff = data?.effective_scope;
  const nodes: AccScopeDrilldownNode[] = data?.nodes ?? [];
  const sum = data?.summary;

  const breadcrumbs: BreadcrumbStep[] = [];
  if (!eff || eff.ceiling_level === 'HOLDING') {
    breadcrumbs.push({
      label: 'Holding (Konsolidasi)',
      level: 'HOLDING',
      entityId: null,
      branchId: null,
      outletId: null,
    });
  }
  if (scope.entityId && (!eff?.locked_entity_id || scope.entityId === eff.locked_entity_id)) {
    breadcrumbs.push({
      label: `Entity #${scope.entityId}`,
      level: 'ENTITY',
      entityId: scope.entityId,
      branchId: null,
      outletId: null,
    });
  }
  if (scope.branchId) {
    breadcrumbs.push({
      label: `Cabang #${scope.branchId}`,
      level: 'BRANCH',
      entityId: scope.entityId,
      branchId: scope.branchId,
      outletId: null,
    });
  }
  if (scope.outletId) {
    breadcrumbs.push({
      label: `Toko #${scope.outletId}`,
      level: 'OUTLET',
      entityId: scope.entityId,
      branchId: scope.branchId,
      outletId: scope.outletId,
    });
  }

  const handleDrillNode = (n: AccScopeDrilldownNode) => {
    if (n.IsUnallocated || n.is_unallocated) return;
    if (n.node_level === 'ENTITY' && n.entity_id) {
      onSelectScope({
        level: 'ENTITY',
        entityId: n.entity_id,
        branchId: null,
        outletId: null,
      });
    } else if (n.node_level === 'BRANCH' && n.branch_id) {
      onSelectScope({
        level: 'BRANCH',
        entityId: n.entity_id ?? scope.entityId,
        branchId: n.branch_id,
        outletId: null,
      });
    } else if (n.node_level === 'OUTLET' && n.outlet_id) {
      onSelectScope({
        level: 'OUTLET',
        entityId: n.entity_id ?? scope.entityId,
        branchId: n.branch_id ?? scope.branchId,
        outletId: n.outlet_id,
      });
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-indigo-600" />
          <div>
            <h2 className="text-xs font-extrabold text-slate-900 dark:text-white">
              Drill-Down Kinerja Laba Rugi &amp; Posisi Kas per Lingkup Area
            </h2>
            <p className="text-[11px] text-slate-500">
              {data?.scope_label || 'Memuat cakupan hierarki...'} · Klik baris untuk turun ke level berikutnya.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <AppDateInput
            value={startDate}
            onChange={setStartDate}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs w-32"
          />
          <span className="text-xs text-slate-400">s/d</span>
          <AppDateInput
            value={endDate}
            onChange={setEndDate}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs w-32"
          />

          {scope.level !== 'BRANCH' && scope.level !== 'OUTLET' && (
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeStores}
                onChange={(e) => setIncludeStores(e.target.checked)}
                className="rounded border-slate-300"
              />
              Sertakan Level Toko (Opsional)
            </label>
          )}

          <button
            type="button"
            onClick={() => void drillQ.refetch()}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-bold"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {breadcrumbs.length > 0 && (
        <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center gap-1 text-[11px] font-bold">
          {breadcrumbs.map((bc, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <span key={`${bc.level}-${idx}`} className="inline-flex items-center gap-1">
                {idx > 0 && <ChevronRight className="h-3 w-3 text-slate-400" />}
                <button
                  type="button"
                  disabled={isLast}
                  onClick={() =>
                    onSelectScope({
                      level: bc.level,
                      entityId: bc.entityId,
                      branchId: bc.branchId,
                      outletId: bc.outletId,
                    })
                  }
                  className={
                    isLast
                      ? 'text-indigo-700 dark:text-indigo-400 cursor-default'
                      : 'text-slate-600 dark:text-slate-300 hover:text-indigo-600 underline-offset-2 hover:underline'
                  }
                >
                  {bc.label}
                </button>
              </span>
            );
          })}
        </div>
      )}

      {data?.consolidation_note && (
        <div className="mx-4 mt-3 rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/25 px-3 py-2 text-[11px] text-sky-900 dark:text-sky-200 flex items-center gap-2">
          <Info className="h-3.5 w-3.5 shrink-0 text-sky-600" />
          <span>{data.consolidation_note}</span>
        </div>
      )}

      {sum && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 pb-2">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-[10px] font-bold uppercase text-slate-500">Pendapatan Neto</div>
            <div className="mt-0.5 text-sm font-black font-mono tabular-nums text-slate-900 dark:text-white">
              {formatCurrency(sum.revenue)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-[10px] font-bold uppercase text-slate-500">Laba Kotor (Gross Profit)</div>
            <div className="mt-0.5 text-sm font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatCurrency(sum.gross_profit)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-[10px] font-bold uppercase text-slate-500">Laba / (Rugi) Bersih</div>
            <div className="mt-0.5 text-sm font-black font-mono tabular-nums text-indigo-700 dark:text-indigo-400">
              {formatCurrency(sum.net_profit)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-[10px] font-bold uppercase text-slate-500">Saldo Kas &amp; Bank</div>
            <div className="mt-0.5 text-sm font-black font-mono tabular-nums text-slate-900 dark:text-white">
              {formatCurrency(sum.cash_balance)}
            </div>
          </div>
        </div>
      )}

      <div className="p-4 pt-2 overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-2.5 px-3">Unit / Area ({data?.child_level || data?.current_level})</th>
              <th className="py-2.5 px-3 text-right">Pendapatan</th>
              <th className="py-2.5 px-3 text-right">HPP</th>
              <th className="py-2.5 px-3 text-right">Laba Kotor</th>
              <th className="py-2.5 px-3 text-right">Beban Ops</th>
              <th className="py-2.5 px-3 text-right">Laba Bersih</th>
              <th className="py-2.5 px-3 text-right">Kas &amp; Bank</th>
              <th className="py-2.5 px-3 text-right">Drill-Down</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {drillQ.isLoading ? (
              <tr>
                <td colSpan={8} className="py-6 text-center text-slate-400">
                  Memuat data drill-down hierarki...
                </td>
              </tr>
            ) : nodes.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-6 text-center text-slate-400">
                  Tidak ada data pada lingkup area ini.
                </td>
              </tr>
            ) : (
              nodes.map((n) => {
                const isUnalloc = Boolean(n.is_unallocated || n.IsUnallocated);
                const rowId = `${n.node_level}-${n.node_id}`;
                const isExpanded = expandedRowKey === rowId;
                const canDrill = !isUnalloc && (n.node_level === 'ENTITY' || n.node_level === 'BRANCH');

                return (
                  <FragmentWithLazyStore
                    key={rowId}
                    node={n}
                    isUnalloc={isUnalloc}
                    canDrill={canDrill}
                    isExpanded={isExpanded && includeStores}
                    startDate={startDate}
                    endDate={endDate}
                    onToggleExpand={() => {
                      if (includeStores && n.node_level === 'BRANCH' && n.branch_id) {
                        setExpandedRowKey(isExpanded ? null : rowId);
                      } else {
                        handleDrillNode(n);
                      }
                    }}
                    onDrill={() => handleDrillNode(n)}
                  />
                );
              })
            )}
          </tbody>
          {sum && nodes.length > 0 && (
            <tfoot className="bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 font-extrabold tabular-nums">
              <tr>
                <td className="py-2.5 px-3">TOTAL LINGKUP AKTIF</td>
                <td className="py-2.5 px-3 text-right font-mono">{formatCurrency(sum.revenue)}</td>
                <td className="py-2.5 px-3 text-right font-mono">{formatCurrency(sum.cogs)}</td>
                <td className="py-2.5 px-3 text-right font-mono text-emerald-700 dark:text-emerald-400">
                  {formatCurrency(sum.gross_profit)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono">{formatCurrency(sum.expense)}</td>
                <td className="py-2.5 px-3 text-right font-mono text-indigo-700 dark:text-indigo-400">
                  {formatCurrency(sum.net_profit)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono">{formatCurrency(sum.cash_balance)}</td>
                <td className="py-2.5 px-3 text-right text-[10px] text-slate-400">100%</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}

function FragmentWithLazyStore({
  node: n,
  isUnalloc,
  canDrill,
  isExpanded,
  startDate,
  endDate,
  onToggleExpand,
  onDrill,
}: {
  node: AccScopeDrilldownNode;
  isUnalloc: boolean;
  canDrill: boolean;
  isExpanded: boolean;
  startDate: string;
  endDate: string;
  onToggleExpand: () => void;
  onDrill: () => void;
}) {
  const storesQ = useQuery({
    queryKey: ['acc-scope-lazy-stores', n.branch_id, startDate, endDate],
    queryFn: () =>
      backofficeApi.getAccScopeDrilldown({
        level: 'BRANCH',
        entity_id: n.entity_id ?? undefined,
        branch_id: n.branch_id ?? undefined,
        tgl_awal: startDate,
        tgl_akhir: endDate,
        as_of_date: endDate,
      }),
    enabled: isExpanded && Boolean(n.branch_id),
  });

  return (
    <>
      <tr
        className={
          isUnalloc
            ? 'bg-amber-50/40 dark:bg-amber-950/15 text-slate-600 dark:text-slate-300 italic'
            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
        }
      >
        <td className="py-2 px-3">
          <div className="flex items-center gap-1.5">
            {n.node_code && (
              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                {n.node_code}
              </span>
            )}
            <span className="font-bold text-slate-900 dark:text-white">{n.node_name}</span>
          </div>
        </td>
        <td className="py-2 px-3 text-right font-mono tabular-nums">{formatCurrency(n.revenue)}</td>
        <td className="py-2 px-3 text-right font-mono tabular-nums">{formatCurrency(n.cogs)}</td>
        <td className="py-2 px-3 text-right font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
          {formatCurrency(n.gross_profit)}
        </td>
        <td className="py-2 px-3 text-right font-mono tabular-nums">{formatCurrency(n.expense)}</td>
        <td className="py-2 px-3 text-right font-mono font-extrabold tabular-nums text-indigo-700 dark:text-indigo-400">
          {formatCurrency(n.net_profit)}
        </td>
        <td className="py-2 px-3 text-right font-mono font-bold tabular-nums">{formatCurrency(n.cash_balance)}</td>
        <td className="py-2 px-3 text-right">
          {canDrill ? (
            <button
              type="button"
              onClick={onToggleExpand}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 px-2 py-1 text-[10px] font-bold"
            >
              <span>{isExpanded ? 'Tutup Toko' : n.node_level === 'ENTITY' ? 'Lihat Cabang' : 'Lihat Toko'}</span>
              <ChevronRight className="h-3 w-3" />
            </button>
          ) : (
            <button type="button" onClick={onDrill} className="text-[10px] text-slate-400 cursor-default" disabled>
              —
            </button>
          )}
        </td>
      </tr>

      {isExpanded &&
        (storesQ.data?.nodes ?? []).map((st) => (
          <tr
            key={`sub-${st.node_level}-${st.node_id}`}
            className="bg-indigo-50/25 dark:bg-indigo-950/15 text-[11px]"
          >
            <td className="py-1.5 pl-8 pr-3">
              <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                <CornerDownRight className="h-3 w-3 text-indigo-400" />
                <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{st.node_code}</span>
                <span>{st.node_name}</span>
              </span>
            </td>
            <td className="py-1.5 px-3 text-right font-mono tabular-nums">{formatCurrency(st.revenue)}</td>
            <td className="py-1.5 px-3 text-right font-mono tabular-nums">{formatCurrency(st.cogs)}</td>
            <td className="py-1.5 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatCurrency(st.gross_profit)}
            </td>
            <td className="py-1.5 px-3 text-right font-mono tabular-nums">{formatCurrency(st.expense)}</td>
            <td className="py-1.5 px-3 text-right font-mono font-bold tabular-nums text-indigo-700 dark:text-indigo-400">
              {formatCurrency(st.net_profit)}
            </td>
            <td className="py-1.5 px-3 text-right font-mono tabular-nums">{formatCurrency(st.cash_balance)}</td>
            <td className="py-1.5 px-3 text-right text-[10px] text-slate-400">Toko</td>
          </tr>
        ))}
    </>
  );
}