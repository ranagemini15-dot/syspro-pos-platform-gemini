import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2, Globe2, Lock } from 'lucide-react';
import { backofficeApi, type OrgEntityOption } from '../../lib/backofficeApi';
import { useAuthStore } from '../../store/authStore';

/**
 * Resolves whether the current user is locked to a single Entity/PT (non-holding admin)
 * so low-level users cannot accidentally publish PT-specific items to "Semua PT (Holding)".
 */
export function useLockedEntityId(): number | null {
  const { isSuperAdmin, user, scopes } = useAuthStore();
  return useMemo(() => {
    if (isSuperAdmin) return null;
    if (scopes && scopes.length > 0) {
      // If any scope has entity_id == null, user has Holding-wide access across all entities
      if (scopes.some((s) => s.entity_id == null)) return null;
      const uniqueEntities = Array.from(
        new Set(scopes.map((s) => s.entity_id).filter((id): id is number => typeof id === 'number' && id > 0)),
      );
      return uniqueEntities.length === 1 ? uniqueEntities[0] : null;
    }
    return user?.entity_id && user.entity_id > 0 ? user.entity_id : null;
  }, [isSuperAdmin, user, scopes]);
}

export function EntityScopeBadge({ entityName }: { entityName?: string | null }) {
  const name = (entityName ?? '').trim();
  if (!name) {
    return (
      <span
        title="Berlaku di seluruh PT / Entitas dalam Holding ini"
        className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-bold whitespace-nowrap"
      >
        <Globe2 className="h-2.5 w-2.5 shrink-0" />
        Semua PT
      </span>
    );
  }
  return (
    <span
      title={`Eksklusif untuk ${name}`}
      className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 text-[10px] font-bold whitespace-nowrap max-w-[150px] truncate"
    >
      <Building2 className="h-2.5 w-2.5 shrink-0" />
      <span className="truncate">{name}</span>
    </span>
  );
}

interface EntityScopeSelectorProps {
  value: number | null;
  onChange: (entityId: number | null) => void;
  label?: string;
  helperText?: string;
  entities?: OrgEntityOption[];
  className?: string;
}

/**
 * User-friendly Ownership Scope selector ("Cakupan Kepemilikan").
 * Never exposes technical "NULL" / "NullMeansAll" terminology to operational users.
 */
export function EntityScopeSelector({
  value,
  onChange,
  label = 'Cakupan Kepemilikan (PT / Entitas)',
  helperText,
  entities: externalEntities,
  className = '',
}: EntityScopeSelectorProps) {
  const lockedEntityId = useLockedEntityId();
  const orgQ = useQuery({
    queryKey: ['bo-org-hierarchy'],
    queryFn: backofficeApi.orgHierarchy,
    enabled: !externalEntities,
    staleTime: 5 * 60_000,
  });

  const entities = externalEntities ?? orgQ.data?.entities ?? [];
  const isLocked = lockedEntityId !== null;

  useEffect(() => {
    if (isLocked && value !== lockedEntityId) {
      onChange(lockedEntityId);
    }
  }, [isLocked, lockedEntityId, value, onChange]);

  const effectiveVal = isLocked ? lockedEntityId : value;

  return (
    <div className={className}>
      <label className="font-semibold flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
        <span>{label}</span>
        {isLocked && (
          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 px-1.5 py-0.5 text-[10px] font-bold">
            <Lock className="h-2.5 w-2.5" /> Khusus PT Anda
          </span>
        )}
      </label>
      <select
        value={effectiveVal ?? 0}
        disabled={isLocked}
        onChange={(e) => {
          const num = Number(e.target.value);
          onChange(num > 0 ? num : null);
        }}
        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm disabled:opacity-70"
      >
        {!isLocked && (
          <option value={0}>Semua PT (Berlaku Lintas Entitas / Holding)</option>
        )}
        {entities.map((ent) => (
          <option key={ent.entity_id} value={ent.entity_id}>
            Khusus PT: {ent.entity_code} — {ent.entity_name}
          </option>
        ))}
      </select>
      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
        {helperText ??
          (isLocked
            ? 'Otomatis terkunci ke PT Anda agar data tidak tercampur dengan PT/lini bisnis lain.'
            : 'Pilih "Semua PT" untuk data bersama Holding, atau pilih PT tertentu agar terisolasi khusus PT tersebut.')}
      </p>
    </div>
  );
}
