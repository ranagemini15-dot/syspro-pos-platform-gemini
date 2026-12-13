import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2, GitMerge, Globe2, Lock, MapPin, Store } from 'lucide-react';
import {
  backofficeApi,
  type OrgBranchOption,
  type OrgEntityOption,
  type OrgOutletOption,
} from '../../lib/backofficeApi';

export type OrgScopeLevel = 'HOLDING' | 'ENTITY' | 'BRANCH' | 'OUTLET';

export interface OrgScopeSelection {
  level: OrgScopeLevel;
  entityId: number | null; // null = Konsolidasi Holding (hanya valid pada mode='read')
  branchId: number | null; // null = Semua Cabang dalam Entity
  outletId: number | null; // null = Semua Toko dalam Branch / Entity
}

export interface OrgScopeBarProps {
  mode?: 'read' | 'write';
  value: OrgScopeSelection;
  onChange: (next: OrgScopeSelection) => void;
  showStoreSelector?: boolean;
  className?: string;
}

export function OrgScopeBar({
  mode = 'read',
  value,
  onChange,
  showStoreSelector = true,
  className = '',
}: OrgScopeBarProps) {
  const scopeQ = useQuery({
    queryKey: ['acc-scoped-org-hierarchy'],
    queryFn: () => backofficeApi.getAccScopedOrgHierarchy(),
    staleTime: 60_000,
    retry: 1,
  });

  const fallbackOrgQ = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: () => backofficeApi.orgHierarchy(),
    enabled: Boolean(scopeQ.isError),
    staleTime: 60_000,
  });

  const eff = scopeQ.data?.effective_scope;
  const entities: OrgEntityOption[] = useMemo(
    () => scopeQ.data?.entities ?? fallbackOrgQ.data?.entities ?? [],
    [scopeQ.data?.entities, fallbackOrgQ.data?.entities],
  );
  const branches: OrgBranchOption[] = useMemo(
    () => scopeQ.data?.branches ?? fallbackOrgQ.data?.branches ?? [],
    [scopeQ.data?.branches, fallbackOrgQ.data?.branches],
  );
  const outlets: OrgOutletOption[] = useMemo(
    () => scopeQ.data?.outlets ?? fallbackOrgQ.data?.outlets ?? [],
    [scopeQ.data?.outlets, fallbackOrgQ.data?.outlets],
  );

  const lockedEntityId = eff?.locked_entity_id ?? null;
  const lockedBranchId = eff?.locked_branch_id ?? null;
  const lockedOutletId = eff?.locked_outlet_id ?? null;
  const canConsolidate = mode === 'read' && (eff ? eff.can_consolidate : entities.length > 1);

  const visibleBranches = useMemo(() => {
    if (!value.entityId) return branches;
    return branches.filter((b) => b.entity_id === value.entityId);
  }, [branches, value.entityId]);

  const visibleOutlets = useMemo(() => {
    if (value.branchId) {
      return outlets.filter((o) => o.branch_id === value.branchId);
    }
    if (value.entityId) {
      const brIds = new Set(visibleBranches.map((b) => b.branch_id));
      return outlets.filter((o) => (o.entity_id && o.entity_id === value.entityId) || brIds.has(o.branch_id));
    }
    return outlets;
  }, [outlets, value.branchId, value.entityId, visibleBranches]);

  useEffect(() => {
    let nextEnt = value.entityId;
    let nextBr = value.branchId;
    let nextOut = value.outletId;
    let changed = false;

    if (lockedEntityId && nextEnt !== lockedEntityId) {
      nextEnt = lockedEntityId;
      changed = true;
    } else if (mode === 'write' && (!nextEnt || nextEnt <= 0) && entities.length > 0) {
      nextEnt = entities[0].entity_id;
      changed = true;
    }

    if (lockedBranchId && nextBr !== lockedBranchId) {
      nextBr = lockedBranchId;
      changed = true;
    } else if (nextBr && nextEnt && !branches.some((b) => b.branch_id === nextBr && b.entity_id === nextEnt)) {
      nextBr = null;
      changed = true;
    }

    if (lockedOutletId && nextOut !== lockedOutletId) {
      nextOut = lockedOutletId;
      changed = true;
    } else if (
      nextOut &&
      ((nextBr && !outlets.some((o) => o.outlet_id === nextOut && o.branch_id === nextBr)) ||
        (!nextBr &&
          nextEnt &&
          !outlets.some(
            (o) =>
              o.outlet_id === nextOut &&
              (o.entity_id === nextEnt || branches.some((b) => b.branch_id === o.branch_id && b.entity_id === nextEnt)),
          )))
    ) {
      nextOut = null;
      changed = true;
    }

    const nextLevel: OrgScopeLevel = nextOut
      ? 'OUTLET'
      : nextBr
        ? 'BRANCH'
        : nextEnt
          ? 'ENTITY'
          : 'HOLDING';

    if (changed || nextLevel !== value.level) {
      onChange({
        level: nextLevel,
        entityId: nextEnt,
        branchId: nextBr,
        outletId: nextOut,
      });
    }
  }, [
    mode,
    value.level,
    value.entityId,
    value.branchId,
    value.outletId,
    lockedEntityId,
    lockedBranchId,
    lockedOutletId,
    entities,
    branches,
    outlets,
    onChange,
  ]);

  const ceilingLabel =
    eff?.ceiling_level === 'HOLDING'
      ? 'Scope: Holding'
      : eff?.ceiling_level === 'ENTITY'
        ? 'Scope: Entity'
        : eff?.ceiling_level === 'BRANCH'
          ? 'Scope: Cabang'
          : eff?.ceiling_level === 'OUTLET'
            ? 'Scope: Toko'
            : mode === 'write'
              ? 'Target: 1 Entity'
              : 'Scope Aktif';

  return (
    <div
      className={`flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 shadow-2xs ${className}`}
    >
      <span
        title="Batas hak akses area berdasarkan t_user_scope"
        className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 px-2 py-1 text-[10px] font-extrabold whitespace-nowrap"
      >
        {lockedEntityId || lockedBranchId || lockedOutletId ? (
          <Lock className="h-3 w-3 shrink-0" />
        ) : (
          <GitMerge className="h-3 w-3 shrink-0" />
        )}
        {ceilingLabel}
      </span>

      {/* Level 1 & 2: Holding / Entitas (PT/CV) */}
      <div className="flex items-center gap-1.5">
        {value.entityId ? (
          <Building2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
        ) : (
          <Globe2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
        )}
        <select
          aria-label="Entitas (PT/CV)"
          disabled={Boolean(lockedEntityId)}
          value={value.entityId ?? 0}
          onChange={(e) => {
            const id = Number(e.target.value);
            if (id <= 0 && canConsolidate) {
              onChange({ level: 'HOLDING', entityId: null, branchId: null, outletId: null });
            } else if (id > 0) {
              onChange({ level: 'ENTITY', entityId: id, branchId: null, outletId: null });
            }
          }}
          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-white disabled:opacity-75"
        >
          {canConsolidate && <option value={0}>Konsolidasi Holding (Semua PT)</option>}
          {entities.map((ent) => (
            <option key={ent.entity_id} value={ent.entity_id}>
              {ent.entity_code} — {ent.entity_name}
            </option>
          ))}
        </select>
      </div>

      {/* Level 3: Cabang (Branch) */}
      {visibleBranches.length > 0 && (
        <div className="flex items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <select
            aria-label="Cabang"
            disabled={Boolean(lockedBranchId) || !value.entityId}
            value={value.branchId ?? 0}
            onChange={(e) => {
              const id = Number(e.target.value);
              const nextBr = id > 0 ? id : null;
              onChange({
                level: nextBr ? 'BRANCH' : value.entityId ? 'ENTITY' : 'HOLDING',
                entityId: value.entityId,
                branchId: nextBr,
                outletId: null,
              });
            }}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white disabled:opacity-60"
          >
            <option value={0}>{value.entityId ? 'Semua Cabang' : 'Pilih PT u/ Filter Cabang'}</option>
            {visibleBranches.map((br) => (
              <option key={br.branch_id} value={br.branch_id}>
                {br.branch_code ? `${br.branch_code} — ` : ''}
                {br.branch_name}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Level 4: Toko / Outlet */}
      {showStoreSelector && visibleOutlets.length > 0 && (
        <div className="flex items-center gap-1.5">
          <Store className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <select
            aria-label="Toko / Outlet"
            disabled={Boolean(lockedOutletId) || (!value.entityId && !value.branchId)}
            value={value.outletId ?? 0}
            onChange={(e) => {
              const id = Number(e.target.value);
              const nextOut = id > 0 ? id : null;
              onChange({
                level: nextOut ? 'OUTLET' : value.branchId ? 'BRANCH' : value.entityId ? 'ENTITY' : 'HOLDING',
                entityId: value.entityId,
                branchId: value.branchId,
                outletId: nextOut,
              });
            }}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white disabled:opacity-60"
          >
            <option value={0}>{value.branchId || value.entityId ? 'Semua Toko' : 'Pilih Cabang/PT u/ Toko'}</option>
            {visibleOutlets.map((o) => (
              <option key={o.outlet_id} value={o.outlet_id}>
                {o.outlet_code ? `${o.outlet_code} — ` : ''}
                {o.outlet_name}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}