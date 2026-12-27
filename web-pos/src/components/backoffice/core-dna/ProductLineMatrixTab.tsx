import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi, type AccProductLinePosting } from '../../../lib/backofficeApi';
import {
  CrudButton,
  EmptyState,
  FeedbackAlert,
  LoadingSpinner,
  ModalDialog,
  StatCard,
  StatCardGrid,
  StatusBadge,
} from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

const GROUPS = ['ALL', 'CONSIGNMENT', 'INVENTORY', 'PURCHASING', 'SALES_COGS', 'SERVICE', 'WORK_ORDER'] as const;

export function ProductLineMatrixTab() {
  const perms = useCurrentMenuAccess();
  const [entityId, setEntityId] = useState<number>(0);
  const [plId, setPlId] = useState<number>(0);
  const [group, setGroup] = useState<string>('ALL');
  const [draft, setDraft] = useState<Record<string, { account_id: number | null; sub_account_id: number | null; cost_center: string }>>({});
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [subModal, setSubModal] = useState(false);
  const [subForm, setSubForm] = useState({ sub_code: '', sub_name: '', category: 'GENERAL', notes: '' });

  const orgQ = useQuery({ queryKey: ['bo-org-hierarchy'], queryFn: backofficeApi.orgHierarchy });
  const entities = orgQ.data?.entities ?? [];

  useEffect(() => {
    if (!entityId && entities.length > 0) setEntityId(entities[0].entity_id);
  }, [entities, entityId]);

  const plQ = useQuery({
    queryKey: ['acc-product-lines-dna', entityId],
    queryFn: () => backofficeApi.listAccProductLines({ entity_id: entityId || undefined, include_inactive: true }),
    enabled: entityId > 0,
  });

  useEffect(() => {
    const first = plQ.data?.items?.[0];
    if (!plId && first) setPlId(first.product_line_id);
  }, [plQ.data, plId]);

  const coaQ = useQuery({
    queryKey: ['acc-coa-dna', entityId],
    queryFn: () => backofficeApi.listAccCOA({ entity_id: entityId || undefined, include_inactive: false }),
    enabled: entityId > 0,
  });
  const subQ = useQuery({
    queryKey: ['dna-sub-accounts', entityId],
    queryFn: () => backofficeApi.listSubAccounts({ entity_id: entityId || undefined, include_inactive: true }),
  });
  const matrixQ = useQuery({
    queryKey: ['dna-pl-matrix', entityId, plId],
    queryFn: () => backofficeApi.listProductLinePostings(entityId, plId),
    enabled: entityId > 0 && plId > 0,
  });

  useEffect(() => {
    const rows = matrixQ.data?.items ?? [];
    const next: typeof draft = {};
    for (const r of rows) {
      next[r.posting_key] = {
        account_id: r.account_id ?? null,
        sub_account_id: r.sub_account_id ?? null,
        cost_center: r.cost_center ?? '',
      };
    }
    setDraft(next);
  }, [matrixQ.data]);

  const postableCOA = useMemo(() => (coaQ.data?.items ?? []).filter((c) => !c.is_header), [coaQ.data]);
  const allRows: AccProductLinePosting[] = matrixQ.data?.items ?? [];
  const visibleRows = group === 'ALL' ? allRows : allRows.filter((r) => r.posting_group === group);
  const mappedCount = allRows.filter((r) => Boolean(draft[r.posting_key]?.account_id)).length;
  const subAccounts = subQ.data?.items ?? [];

  const handleSaveMatrix = async () => {
    if (!entityId || !plId) return;
    setSaving(true);
    setFeedback(null);
    try {
      const items = allRows.map((r) => ({
        posting_key: r.posting_key,
        account_id: draft[r.posting_key]?.account_id || null,
        sub_account_id: draft[r.posting_key]?.sub_account_id || null,
        cost_center: draft[r.posting_key]?.cost_center || '',
      }));
      await backofficeApi.saveProductLinePostings({ entity_id: entityId, product_line_id: plId, items });
      setFeedback({ tone: 'success', text: 'Matriks 44-Key Posting Product Line berhasil disimpan & disinkronkan ke POS auto-posting.' });
      void matrixQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menyimpan matriks posting.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSubAccount = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await backofficeApi.upsertSubAccount({
        entity_id: entityId || undefined,
        sub_code: subForm.sub_code,
        sub_name: subForm.sub_name,
        category: subForm.category as 'GENERAL',
        notes: subForm.notes,
      });
      setSubModal(false);
      setSubForm({ sub_code: '', sub_name: '', category: 'GENERAL', notes: '' });
      setFeedback({ tone: 'success', text: 'Sub-Account GL berhasil disimpan.' });
      void subQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menyimpan Sub-Account.' });
    }
  };

  return (
    <div className="space-y-4">
      <StatCardGrid cols={4}>
        <StatCard label="Total Posting Key" value={allRows.length} subtitle="Standar 6 domain ERP" icon="classification" tone="indigo" />
        <StatCard label="Akun Terpetakan" value={`${mappedCount} / ${allRows.length}`} subtitle="Tersinkron ke POS auto-post" icon="success" tone="emerald" />
        <StatCard label="Sub-Account GL Aktif" value={subAccounts.filter((s) => s.is_active).length} subtitle="Dimensi segmen ke-2" icon="promo" tone="sky" />
        <StatCard label="Product Line" value={plQ.data?.items?.length ?? 0} subtitle="Entitas terpilih" icon="product" tone="violet" />
      </StatCardGrid>

      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={entityId}
              onChange={(e) => setEntityId(Number(e.target.value))}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-semibold"
            >
              {entities.map((ent) => (
                <option key={ent.entity_id} value={ent.entity_id}>{ent.entity_name}</option>
              ))}
            </select>
            <select
              value={plId}
              onChange={(e) => setPlId(Number(e.target.value))}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-semibold"
            >
              {(plQ.data?.items ?? []).map((pl: { product_line_id: number; product_line_code: string; product_line_name: string }) => (
                <option key={pl.product_line_id} value={pl.product_line_id}>
                  {pl.product_line_code} — {pl.product_line_name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            {perms.isAdmin && perms.canAdd && (
              <CrudButton variant="secondary" icon="add" onClick={() => setSubModal(true)}>Sub-Account GL</CrudButton>
            )}
            {perms.isAdmin && perms.canEdit && (
              <CrudButton variant="primary" icon="save" loading={saving} loadingText="Menyimpan..." onClick={handleSaveMatrix}>
                Simpan Matriks 44-Key
              </CrudButton>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {GROUPS.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGroup(g)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                group === g
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {g}
            </button>
          ))}
        </div>

        {matrixQ.isLoading ? (
          <LoadingSpinner label="Memuat matriks 44-key..." />
        ) : visibleRows.length === 0 ? (
          <EmptyState icon="classification" title="Tidak ada posting key" description="Pilih entitas dan Product Line untuk melihat pemetaan akun GL." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 text-left">
                <tr>
                  <th className="px-3 py-2 font-bold">Key &amp; Grup</th>
                  <th className="px-3 py-2 font-bold">Label &amp; Fungsi</th>
                  <th className="px-3 py-2 font-bold min-w-[230px]">Akun GL (Segmen 1)</th>
                  <th className="px-3 py-2 font-bold min-w-[170px]">Sub-Account (Segmen 2)</th>
                  <th className="px-3 py-2 font-bold min-w-[120px]">Cost Center (Segmen 3)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleRows.map((row) => {
                  const cur = draft[row.posting_key] ?? { account_id: null, sub_account_id: null, cost_center: '' };
                  return (
                    <tr key={row.posting_key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="px-3 py-2 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900 dark:text-white">{row.posting_key}</div>
                        <StatusBadge tone="neutral" label={row.posting_group} />
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-semibold text-slate-800 dark:text-slate-100">{row.posting_label}</div>
                        <div className="text-[11px] text-slate-500">{row.description}</div>
                      </td>
                      <td className="px-3 py-2">
                        <select
                          value={cur.account_id ?? ''}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              [row.posting_key]: { ...cur, account_id: e.target.value ? Number(e.target.value) : null },
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-[11px]"
                        >
                          <option value="">— Belum Dipetakan —</option>
                          {postableCOA.map((a) => (
                            <option key={a.account_id} value={a.account_id}>
                              {a.account_code} — {a.account_name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <select
                          value={cur.sub_account_id ?? ''}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              [row.posting_key]: { ...cur, sub_account_id: e.target.value ? Number(e.target.value) : null },
                            }))
                          }
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-[11px]"
                        >
                          <option value="">— Default —</option>
                          {subAccounts.map((sa) => (
                            <option key={sa.sub_account_id} value={sa.sub_account_id}>
                              {sa.sub_code} — {sa.sub_name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          value={cur.cost_center}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              [row.posting_key]: { ...cur, cost_center: e.target.value },
                            }))
                          }
                          placeholder="CC-OPS"
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-[11px] font-mono"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ModalDialog
        open={subModal}
        onClose={() => setSubModal(false)}
        title="Master Sub-Account GL (Segmen 2)"
        subtitle="Gunakan untuk dimensi Departemen, Proyek, Kanal Penjualan, Mitra, atau Lini Produk."
        icon="promo"
        size="md"
      >
        <form onSubmit={handleSaveSubAccount} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input required value={subForm.sub_code} onChange={(e) => setSubForm({ ...subForm, sub_code: e.target.value })} placeholder="Kode (mis. CH-SHOPEE)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
            <select value={subForm.category} onChange={(e) => setSubForm({ ...subForm, category: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
              {['GENERAL', 'DEPARTMENT', 'PROJECT', 'CHANNEL', 'PARTNER', 'PRODUCT'].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <input required value={subForm.sub_name} onChange={(e) => setSubForm({ ...subForm, sub_name: e.target.value })} placeholder="Nama Sub-Account" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          <input value={subForm.notes} onChange={(e) => setSubForm({ ...subForm, notes: e.target.value })} placeholder="Catatan (opsional)" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          <div className="flex justify-end gap-2 pt-2">
            <CrudButton variant="secondary" onClick={() => setSubModal(false)}>Batal</CrudButton>
            <CrudButton variant="primary" icon="save" type="submit">Simpan Sub-Account</CrudButton>
          </div>
          {subAccounts.length > 0 && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 max-h-40 overflow-y-auto space-y-1">
              {subAccounts.map((sa) => (
                <div key={sa.sub_account_id} className="flex items-center justify-between text-[11px] px-2 py-1 rounded bg-slate-50 dark:bg-slate-800/60">
                  <span className="font-mono font-bold">{sa.sub_code}</span>
                  <span className="truncate mx-2 flex-1">{sa.sub_name}</span>
                  <StatusBadge tone="sky" label={sa.category} />
                </div>
              ))}
            </div>
          )}
        </form>
      </ModalDialog>
    </div>
  );
}
