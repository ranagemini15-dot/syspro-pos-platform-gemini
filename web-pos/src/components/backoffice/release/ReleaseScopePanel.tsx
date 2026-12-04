import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Check, CheckCircle2, Globe, Plus, Trash2 } from 'lucide-react';
import {
  backofficeApi,
  type OrgBranchOption,
  type OrgEntityOption,
  type OrgOutletOption,
  type ReleaseCatalogRow,
  type ReleaseResourceType,
  type ReleaseScopeMode,
} from '../../../lib/backofficeApi';

interface ReleaseScopePanelProps {
  entities: OrgEntityOption[];
  branches: OrgBranchOption[];
  outlets: OrgOutletOption[];
}

interface DraftTarget {
  rule_effect: 'INCLUDE' | 'EXCLUDE';
  entity_id?: number | null;
  branch_id?: number | null;
  outlet_id?: number | null;
  outlet_type?: string | null;
}

const RESOURCE_TABS: Array<{ id: ReleaseResourceType; label: string }> = [
  { id: 'DISCOUNT_RULE', label: 'Aturan Diskon' },
  { id: 'PROMOTION', label: 'Program Promo' },
  { id: 'EVENT', label: 'Event & Pameran' },
  { id: 'PAKET', label: 'Paket Bundling' },
  { id: 'BANK', label: 'Bank / QRIS' },
  { id: 'PAYMENT_METHOD', label: 'Metode Bayar' },
];

const OUTLET_TYPES = ['STORE', 'PAMERAN', 'KIOSK', 'ONLINE'];

const SCOPE_BADGE: Record<ReleaseScopeMode, { label: string; cls: string }> = {
  ALL_TENANT: { label: 'Nasional (Semua Lokasi)', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' },
  BY_OUTLET_TYPE: { label: 'Per Tipe Lokasi', cls: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300' },
  SPECIFIC_TARGETS: { label: 'Lokasi Terpilih', cls: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300' },
};

export function ReleaseScopePanel({ entities, branches, outlets }: ReleaseScopePanelProps) {
  const qc = useQueryClient();
  const [resourceType, setResourceType] = useState<ReleaseResourceType>('DISCOUNT_RULE');
  const [selectedId, setSelectedId] = useState<string>('');
  const [mode, setMode] = useState<ReleaseScopeMode>('ALL_TENANT');
  const [outletTypes, setOutletTypes] = useState<string[]>([]);
  const [targets, setTargets] = useState<DraftTarget[]>([]);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  // Quick rule adder state
  const [newEffect, setNewEffect] = useState<'INCLUDE' | 'EXCLUDE'>('INCLUDE');
  const [newLevel, setNewLevel] = useState<'ENTITY' | 'BRANCH' | 'OUTLET' | 'OUTLET_TYPE'>('OUTLET');
  const [newVal, setNewVal] = useState<string>('');

  const { data: catalogRes, isLoading } = useQuery({
    queryKey: ['bo-release-catalog', resourceType],
    queryFn: () => backofficeApi.listReleaseCatalog(resourceType),
  });
  const catalog = catalogRes?.items ?? [];

  useEffect(() => {
    if (catalog.length > 0 && !catalog.some((c) => c.resource_id === selectedId)) {
      setSelectedId(catalog[0].resource_id);
    } else if (catalog.length === 0) {
      setSelectedId('');
    }
  }, [catalog, selectedId]);

  const { data: cfg } = useQuery({
    queryKey: ['bo-release-scope', resourceType, selectedId],
    queryFn: () => backofficeApi.getReleaseScope(resourceType, selectedId),
    enabled: Boolean(selectedId),
  });

  useEffect(() => {
    if (!cfg) return;
    setMode(cfg.release_scope || 'ALL_TENANT');
    setOutletTypes(cfg.target_outlet_types ?? []);
    setTargets(
      (cfg.targets ?? []).map((t) => ({
        rule_effect: t.rule_effect,
        entity_id: t.entity_id ?? null,
        branch_id: t.branch_id ?? null,
        outlet_id: t.outlet_id ?? null,
        outlet_type: t.outlet_type ?? null,
      })),
    );
  }, [cfg]);

  const saveMut = useMutation({
    mutationFn: backofficeApi.saveReleaseScope,
    onSuccess: () => {
      setSavedToast('Aturan rilis lokasi berhasil disimpan & aktif.');
      setTimeout(() => setSavedToast(null), 3000);
      void qc.invalidateQueries({ queryKey: ['bo-release-catalog', resourceType] });
      void qc.invalidateQueries({ queryKey: ['bo-release-scope', resourceType, selectedId] });
    },
  });

  const handleAddRule = () => {
    if (!newVal) return;
    const rule: DraftTarget = { rule_effect: newEffect };
    if (newLevel === 'ENTITY') rule.entity_id = Number(newVal);
    else if (newLevel === 'BRANCH') rule.branch_id = Number(newVal);
    else if (newLevel === 'OUTLET') rule.outlet_id = Number(newVal);
    else rule.outlet_type = newVal;
    setTargets([...targets, rule]);
    setNewVal('');
  };

  const describeRule = (t: DraftTarget): string => {
    if (t.outlet_id) {
      const o = outlets.find((x) => x.outlet_id === t.outlet_id);
      return o ? `Outlet: ${o.outlet_code} — ${o.outlet_name}` : `Outlet #${t.outlet_id}`;
    }
    if (t.branch_id) {
      const b = branches.find((x) => x.branch_id === t.branch_id);
      return b ? `Cabang: ${b.branch_code} — ${b.branch_name}` : `Cabang #${t.branch_id}`;
    }
    if (t.entity_id) {
      const e = entities.find((x) => x.entity_id === t.entity_id);
      return e ? `Entitas (PT): ${e.entity_code} — ${e.entity_name}` : `Entitas #${t.entity_id}`;
    }
    return `Tipe Lokasi: ${t.outlet_type ?? '-'}`;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5">
        {RESOURCE_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setResourceType(t.id);
              setSelectedId('');
            }}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              resourceType === t.id
                ? 'bg-slate-900 text-white dark:bg-indigo-600'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Item Catalog */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 text-xs font-extrabold text-slate-700 dark:text-slate-200">
            Daftar Item ({catalog.length})
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
            {isLoading ? (
              <div className="p-6 text-center text-xs text-slate-400">Memuat data...</div>
            ) : catalog.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">Belum ada data pada kategori ini.</div>
            ) : (
              catalog.map((row: ReleaseCatalogRow) => {
                const badge = SCOPE_BADGE[row.release_scope] ?? SCOPE_BADGE.ALL_TENANT;
                const active = row.resource_id === selectedId;
                return (
                  <button
                    key={row.resource_id}
                    type="button"
                    onClick={() => setSelectedId(row.resource_id)}
                    className={`w-full text-left px-4 py-3 transition flex items-start justify-between gap-2 ${
                      active
                        ? 'bg-indigo-50/90 dark:bg-indigo-950/40 border-l-4 border-l-indigo-600'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{row.resource_name}</div>
                      <div className="text-[10px] font-mono text-slate-400">{row.resource_code}</div>
                    </div>
                    <div className="shrink-0 text-right space-y-1">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      {(row.include_count > 0 || row.exclude_count > 0) && (
                        <div className="text-[10px] text-slate-500">
                          +{row.include_count} target / -{row.exclude_count} kecuali
                        </div>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Scope Configurator */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          {!selectedId || !cfg ? (
            <div className="py-16 text-center text-xs text-slate-400">
              Pilih salah satu item di sebelah kiri untuk mengatur lokasi rilisnya.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <div className="text-sm font-extrabold text-slate-900 dark:text-white">{cfg.resource_label}</div>
                  <div className="text-[11px] text-slate-500">
                    Tentukan apakah item ini berlaku Nasional, berdasarkan Tipe Lokasi, atau hanya di Toko/Pameran tertentu.
                  </div>
                </div>
                <button
                  type="button"
                  disabled={saveMut.isPending}
                  onClick={() =>
                    saveMut.mutate({
                      resource_type: resourceType,
                      resource_id: selectedId,
                      release_scope: mode,
                      target_outlet_types: outletTypes,
                      targets,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  {saveMut.isPending ? 'Menyimpan...' : 'Simpan Aturan Rilis'}
                </button>
              </div>

              {savedToast && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  {savedToast}
                </div>
              )}

              {/* Release Mode Radio Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {[
                  {
                    id: 'ALL_TENANT' as ReleaseScopeMode,
                    title: 'Nasional (Seluruh Holding)',
                    desc: 'Berlaku di semua PT, cabang, dan toko (bisa ditambah pengecualian).',
                  },
                  {
                    id: 'BY_OUTLET_TYPE' as ReleaseScopeMode,
                    title: 'Berdasarkan Tipe Lokasi',
                    desc: 'Misal: hanya semua Pameran atau hanya Store Reguler.',
                  },
                  {
                    id: 'SPECIFIC_TARGETS' as ReleaseScopeMode,
                    title: 'Pilih Lokasi Spesifik',
                    desc: 'Pilih bebas beberapa PT, Cabang, atau Toko/Pameran sekaligus.',
                  },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMode(opt.id)}
                    className={`text-left rounded-xl border p-3 transition ${
                      mode === opt.id
                        ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40 ring-1 ring-indigo-500'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Globe className="h-3.5 w-3.5 text-indigo-600" />
                      {opt.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{opt.desc}</div>
                  </button>
                ))}
              </div>

              {mode === 'BY_OUTLET_TYPE' && (
                <div className="rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50/40 dark:bg-sky-950/20 p-3.5 space-y-2">
                  <div className="text-xs font-bold text-sky-900 dark:text-sky-200">Pilih Tipe Lokasi yang Berlaku:</div>
                  <div className="flex flex-wrap gap-3">
                    {OUTLET_TYPES.map((ot) => {
                      const checked = outletTypes.includes(ot);
                      return (
                        <label key={ot} className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) setOutletTypes([...outletTypes, ot]);
                              else setOutletTypes(outletTypes.filter((x) => x !== ot));
                            }}
                            className="h-4 w-4 rounded border-slate-300 text-sky-600"
                          />
                          {ot}
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Include / Exclude Builder */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
                <div className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                  Target Lokasi &amp; Pengecualian (Multi-Pilih Include / Exclude)
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                  <select
                    value={newEffect}
                    onChange={(e) => setNewEffect(e.target.value as 'INCLUDE' | 'EXCLUDE')}
                    className="md:col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-bold"
                  >
                    <option value="INCLUDE">Sertakan (INCLUDE)</option>
                    <option value="EXCLUDE">Kecualikan (EXCLUDE)</option>
                  </select>

                  <select
                    value={newLevel}
                    onChange={(e) => {
                      setNewLevel(e.target.value as 'ENTITY' | 'BRANCH' | 'OUTLET' | 'OUTLET_TYPE');
                      setNewVal('');
                    }}
                    className="md:col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                  >
                    <option value="OUTLET">Toko / Pameran</option>
                    <option value="BRANCH">Cabang (Branch)</option>
                    <option value="ENTITY">Entitas (PT)</option>
                    <option value="OUTLET_TYPE">Tipe Lokasi</option>
                  </select>

                  <select
                    value={newVal}
                    onChange={(e) => setNewVal(e.target.value)}
                    className="md:col-span-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                  >
                    <option value="">-- Pilih Target --</option>
                    {newLevel === 'ENTITY' &&
                      entities.map((e) => (
                        <option key={e.entity_id} value={e.entity_id}>
                          {e.entity_code} — {e.entity_name}
                        </option>
                      ))}
                    {newLevel === 'BRANCH' &&
                      branches.map((b) => (
                        <option key={b.branch_id} value={b.branch_id}>
                          {b.branch_code} — {b.branch_name}
                        </option>
                      ))}
                    {newLevel === 'OUTLET' &&
                      outlets.map((o) => (
                        <option key={o.outlet_id} value={o.outlet_id}>
                          {o.outlet_code} — {o.outlet_name}
                        </option>
                      ))}
                    {newLevel === 'OUTLET_TYPE' &&
                      OUTLET_TYPES.map((ot) => (
                        <option key={ot} value={ot}>
                          {ot}
                        </option>
                      ))}
                  </select>

                  <button
                    type="button"
                    onClick={handleAddRule}
                    disabled={!newVal}
                    className="md:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 dark:bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" /> Tambah
                  </button>
                </div>

                {targets.length === 0 ? (
                  <div className="text-[11px] text-slate-400 italic py-2">
                    Belum ada target atau pengecualian khusus yang ditambahkan.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {targets.map((t, idx) => (
                      <span
                        key={idx}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold ${
                          t.rule_effect === 'EXCLUDE'
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        }`}
                      >
                        {t.rule_effect === 'EXCLUDE' ? (
                          <Ban className="h-3 w-3" />
                        ) : (
                          <CheckCircle2 className="h-3 w-3" />
                        )}
                        <span>{t.rule_effect === 'EXCLUDE' ? 'KECUALI ' : ''}{describeRule(t)}</span>
                        <button
                          type="button"
                          onClick={() => setTargets(targets.filter((_, i) => i !== idx))}
                          className="ml-0.5 hover:opacity-70"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
