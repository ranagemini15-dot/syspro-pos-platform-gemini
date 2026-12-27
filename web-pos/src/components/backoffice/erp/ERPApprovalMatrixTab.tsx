import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Play, Plus, Save, Trash2 } from 'lucide-react';
import { APIError } from '../../../lib/api';
import { backofficeApi, type ERPApprovalRule } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

const DOC_TYPES = ['PR', 'RFQ', 'PO', 'RTV', 'SQ', 'SO', 'DO', 'CN', 'DN', 'AR_INV', 'AP_BILL', 'CASH_VOUCHER', 'OPNAME'];

export function ERPApprovalMatrixTab() {
  const perms = useCurrentMenuAccess();
  const [docTypeFilter, setDocTypeFilter] = useState('');
  const [ruleId, setRuleId] = useState(0);
  const [docType, setDocType] = useState('PO');
  const [ruleName, setRuleName] = useState('');
  const [stepOrder, setStepOrder] = useState(1);
  const [minAmount, setMinAmount] = useState(0);
  const [maxAmount, setMaxAmount] = useState('');
  const [approverRoleId, setApproverRoleId] = useState(1);
  const [notifyWA, setNotifyWA] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Simulator
  const [simDocType, setSimDocType] = useState('PO');
  const [simAmount, setSimAmount] = useState(10000000);
  const [simResult, setSimResult] = useState<{ steps: ERPApprovalRule[]; auto_approved: boolean } | null>(null);

  const rulesQ = useQuery({
    queryKey: ['erp-approval-matrix', docTypeFilter],
    queryFn: () => backofficeApi.listERPApprovalRules({ doc_type: docTypeFilter || undefined }),
  });

  const rolesQ = useQuery({
    queryKey: ['bo-roles-for-matrix'],
    queryFn: backofficeApi.listRoles,
  });

  const resetForm = () => {
    setRuleId(0);
    setRuleName('');
    setStepOrder(1);
    setMinAmount(0);
    setMaxAmount('');
    setApproverRoleId(1);
    setNotifyWA(false);
    setIsActive(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const saved = await backofficeApi.saveERPApprovalRule({
        rule_id: ruleId || undefined,
        doc_type: docType,
        rule_name: ruleName.trim(),
        step_order: Number(stepOrder) || 1,
        min_amount: Number(minAmount) || 0,
        max_amount: maxAmount.trim() !== '' ? Number(maxAmount) : null,
        approver_role_id: Number(approverRoleId),
        require_comment_on_reject: true,
        notify_whatsapp: notifyWA,
        is_active: isActive,
      });
      setFeedback({ type: 'ok', text: `Aturan "${saved.rule_name}" (${saved.doc_type} T${saved.step_order}) tersimpan.` });
      resetForm();
      void rulesQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan aturan approval.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number, name: string) => {
    if (!window.confirm(`Hapus aturan approval "${name}"?`)) return;
    try {
      await backofficeApi.deleteERPApprovalRule(id);
      setFeedback({ type: 'ok', text: `Aturan "${name}" dihapus.` });
      void rulesQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menghapus aturan.' });
    }
  };

  const handleSimulate = async () => {
    try {
      const res = await backofficeApi.simulateERPApprovalMatrix({
        doc_type: simDocType,
        amount: Number(simAmount) || 0,
      });
      setSimResult(res);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Simulasi gagal.' });
    }
  };

  const roles = (rolesQ.data?.items ?? []).filter((r) => r.role_id !== 2);

  return (
    <div className="space-y-4 text-xs">
      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
      >
        <div className="flex items-center justify-between">
          <div className="font-bold text-sm text-slate-900 dark:text-white">
            {ruleId ? `Edit Aturan #${ruleId}` : 'Tambah Aturan Matriks Approval'}
          </div>
          {ruleId > 0 && (
            <button type="button" onClick={resetForm} className="text-slate-500 underline">
              Batal Edit
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-6 gap-3">
          <label className="space-y-1">
            <span className="font-semibold">Dokumen</span>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2"
            >
              {DOC_TYPES.map((dt) => (
                <option key={dt} value={dt}>{dt}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1 md:col-span-2">
            <span className="font-semibold">Nama Aturan *</span>
            <input
              required
              value={ruleName}
              onChange={(e) => setRuleName(e.target.value)}
              placeholder="Mis. Persetujuan Manager PO > 10 Jt"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold">Tahap</span>
            <input
              type="number"
              min={1}
              value={stepOrder}
              onChange={(e) => setStepOrder(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold">Min Nominal</span>
            <input
              type="number"
              min={0}
              value={minAmount}
              onChange={(e) => setMinAmount(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold">Max (kosong=∞)</span>
            <input
              type="number"
              min={0}
              value={maxAmount}
              onChange={(e) => setMaxAmount(e.target.value)}
              placeholder="Tak terbatas"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2">
              <span className="font-semibold">Role Approver:</span>
              <select
                value={approverRoleId}
                onChange={(e) => setApproverRoleId(Number(e.target.value))}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
              >
                {roles.map((r) => (
                  <option key={r.role_id} value={r.role_id}>
                    {r.role_name} (#{r.role_id})
                  </option>
                ))}
                {roles.length === 0 && <option value={1}>Administrator (#1)</option>}
              </select>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={notifyWA} onChange={(e) => setNotifyWA(e.target.checked)} />
              <span>Notifikasi WA</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
              <span>Aktif</span>
            </label>
          </div>
          {perms.isAdmin && (ruleId ? perms.canEdit : perms.canAdd) && (
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 font-bold text-white disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : ruleId ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {ruleId ? 'Update Aturan' : 'Tambah Aturan'}
            </button>
          )}
        </div>
      </form>

      {/* Matrix Simulator */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 flex flex-wrap items-center gap-3">
        <span className="font-bold text-slate-700 dark:text-slate-200">Simulasi Routing:</span>
        <select
          value={simDocType}
          onChange={(e) => setSimDocType(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
        >
          {DOC_TYPES.map((dt) => (
            <option key={dt} value={dt}>{dt}</option>
          ))}
        </select>
        <input
          type="number"
          min={0}
          value={simAmount}
          onChange={(e) => setSimAmount(Number(e.target.value))}
          className="w-40 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono"
        />
        <button
          type="button"
          onClick={() => void handleSimulate()}
          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-white dark:text-slate-900 text-white px-3 py-1.5 font-bold"
        >
          <Play className="h-3 w-3" /> Simulasikan
        </button>
        {simResult && (
          <div className="font-medium text-slate-700 dark:text-slate-200">
            {simResult.auto_approved
              ? '→ Auto-Approved (tidak ada aturan yang cocok).'
              : `→ ${simResult.steps.length} tahap: ${simResult.steps.map((s) => `T${s.step_order} (${s.approver_role_name || `Role #${s.approver_role_id}`})`).join(' → ')}`}
          </div>
        )}
      </div>

      {/* Rules Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 overflow-x-auto">
        <div className="flex items-center gap-2">
          <select
            value={docTypeFilter}
            onChange={(e) => setDocTypeFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
          >
            <option value="">Semua Jenis Dokumen</option>
            {DOC_TYPES.map((dt) => (
              <option key={dt} value={dt}>{dt}</option>
            ))}
          </select>
        </div>
        <table className="w-full text-left">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
            <tr>
              <th className="py-2 pr-3">Dokumen</th>
              <th className="py-2 pr-3">Tahap</th>
              <th className="py-2 pr-3">Nama Aturan</th>
              <th className="py-2 pr-3">Rentang Nominal</th>
              <th className="py-2 pr-3">Role Approver</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {(rulesQ.data ?? []).map((r) => (
              <tr key={r.rule_id}>
                <td className="py-2 pr-3 font-mono font-bold text-indigo-600">{r.doc_type}</td>
                <td className="py-2 pr-3 font-mono">T{r.step_order}</td>
                <td className="py-2 pr-3 font-semibold">{r.rule_name}</td>
                <td className="py-2 pr-3 font-mono">
                  {formatCurrency(r.min_amount)} — {r.max_amount != null ? formatCurrency(r.max_amount) : '∞'}
                </td>
                <td className="py-2 pr-3">{r.approver_role_name || `Role #${r.approver_role_id}`}</td>
                <td className="py-2 pr-3">
                  <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${r.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                    {r.is_active ? 'AKTIF' : 'NONAKTIF'}
                  </span>
                </td>
                <td className="py-2 text-right">
                  {perms.isAdmin && perms.canDelete && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(r.rule_id, r.rule_name)}
                      className="rounded-lg border border-rose-200 dark:border-rose-900 p-1 text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {!rulesQ.isLoading && (rulesQ.data ?? []).length === 0 && (
              <tr>
                <td colSpan={7} className="py-6 text-center text-slate-400">
                  Belum ada aturan matriks approval.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
