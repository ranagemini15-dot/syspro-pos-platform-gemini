import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FilePlus2, Printer, RefreshCw, Trash2 } from 'lucide-react';
import { APIError } from '../../../lib/api';
import { backofficeApi, type WMSReplenishmentSuggestion } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  warehouseId?: number;
  onPrintSuggestions: (rows: WMSReplenishmentSuggestion[], warehouseLabel: string) => void;
}

export function WMSReplenishmentTab({ warehouseId, onPrintSuggestions }: Props) {
  const perms = useCurrentMenuAccess();
  const [whId, setWhId] = useState(warehouseId ?? 0);
  const [sku, setSku] = useState('');
  const [minQty, setMinQty] = useState(10);
  const [maxQty, setMaxQty] = useState(50);
  const [reorderQty, setReorderQty] = useState(20);
  const [prefSup, setPrefSup] = useState('');
  const [selectedSkus, setSelectedSkus] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const whQ = useQuery({ queryKey: ['bo-wh-wms'], queryFn: () => backofficeApi.listWarehouses({}) });
  const activeWh = whId || warehouseId || whQ.data?.items?.[0]?.warehouse_id || 0;
  const rulesQ = useQuery({
    queryKey: ['wms-replenish-rules', warehouseId],
    queryFn: () => backofficeApi.listWMSReplenishmentRules({ warehouse_id: warehouseId }),
  });
  const suggQ = useQuery({
    queryKey: ['wms-replenish-sugg', warehouseId],
    queryFn: () => backofficeApi.scanWMSReplenishmentSuggestions(warehouseId),
  });

  const handleSaveRule = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await backofficeApi.upsertWMSReplenishmentRule({
        warehouse_id: Number(activeWh),
        kode_produk: sku.trim(),
        min_qty: Number(minQty),
        max_qty: Number(maxQty),
        reorder_qty: Number(reorderQty),
        preferred_supplier: prefSup.trim() || undefined,
      });
      setFeedback({ type: 'ok', text: `Aturan Min/Max untuk ${sku} disimpan.` });
      setSku('');
      void rulesQ.refetch();
      void suggQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan aturan Min/Max.' });
    }
  };

  const handleDeleteRule = async (ruleId: number) => {
    if (!window.confirm('Hapus aturan replenishment ini?')) return;
    await backofficeApi.deleteWMSReplenishmentRule(ruleId);
    void rulesQ.refetch();
    void suggQ.refetch();
  };

  const handleGeneratePR = async () => {
    if (!activeWh) {
      setFeedback({ type: 'err', text: 'Pilih gudang terlebih dahulu.' });
      return;
    }
    setFeedback(null);
    try {
      const res = await backofficeApi.generatePRFromReplenishment({
        warehouse_id: Number(activeWh),
        kode_produks: selectedSkus.length > 0 ? selectedSkus : undefined,
      });
      setFeedback({
        type: 'ok',
        text: `PR Otomatis ${res.pr_no} berhasil dibuat (${res.item_count} SKU, estimasi ${formatCurrency(res.estimated_total)}). Silakan tinjau di menu Pengadaan ERP.`,
      });
      setSelectedSkus([]);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membuat PR otomatis.' });
    }
  };

  const toggleSku = (code: string) => {
    setSelectedSkus((prev) => (prev.includes(code) ? prev.filter((x) => x !== code) : [...prev, code]));
  };

  const whOptions = whQ.data?.items ?? [];
  const suggestions = suggQ.data ?? [];
  const whLabel = whOptions.find((w) => w.warehouse_id === activeWh)?.warehouse_name || 'Semua Gudang';

  return (
    <div className="space-y-4">
      {feedback && (
        <div className={`rounded-xl px-4 py-2.5 text-xs font-semibold ${feedback.type === 'ok' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
          {feedback.text}
        </div>
      )}

      {perms.canAdd && (
      <form onSubmit={handleSaveRule} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 md:grid-cols-7 gap-2 text-xs">
        <select value={activeWh} onChange={(e) => setWhId(Number(e.target.value))} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required>
          <option value={0}>Pilih Gudang</option>
          {whOptions.map((w) => <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_name}</option>)}
        </select>
        <input value={sku} onChange={(e) => setSku(e.target.value)} placeholder="Kode SKU" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required />
        <input type="number" min="0" step="1" value={minQty} onChange={(e) => setMinQty(Number(e.target.value))} placeholder="Min" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required />
        <input type="number" min="0" step="1" value={maxQty} onChange={(e) => setMaxQty(Number(e.target.value))} placeholder="Max" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required />
        <input type="number" min="0" step="1" value={reorderQty} onChange={(e) => setReorderQty(Number(e.target.value))} placeholder="Reorder" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" />
        <input value={prefSup} onChange={(e) => setPrefSup(e.target.value)} placeholder="Supplier Utama" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" />
        <button type="submit" className="rounded bg-indigo-600 px-3 font-bold text-white">Simpan Rule</button>
      </form>
      )}

      {/* Scanner / Suggestions */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800">
          <div className="text-xs font-bold">Scanner Kekurangan Stok (ATP &lt; Min) &amp; 1-Klik PR Otomatis</div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void suggQ.refetch()} className="inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-semibold">
              <RefreshCw className="h-3.5 w-3.5" /> Scan Ulang
            </button>
            <button type="button" onClick={() => onPrintSuggestions(suggestions, whLabel)} className="inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-semibold">
              <Printer className="h-3.5 w-3.5" /> Cetak Saran
            </button>
            {perms.canAdd && (
              <button type="button" onClick={handleGeneratePR} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-700">
                <FilePlus2 className="h-3.5 w-3.5" /> 1-Klik Buat PR Otomatis
              </button>
            )}
          </div>
        </div>
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
            <tr>
              <th className="px-3 py-2 text-center w-8">Sel</th>
              <th className="px-3 py-2 text-left">SKU &amp; Nama</th>
              <th className="px-3 py-2 text-right">ATP</th>
              <th className="px-3 py-2 text-right">Min / Max</th>
              <th className="px-3 py-2 text-right">Saran Order</th>
              <th className="px-3 py-2 text-right">Est. Total</th>
              <th className="px-3 py-2 text-center">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {suggestions.map((s) => (
              <tr key={s.rule_id} className={s.needs_reorder ? 'bg-amber-50/40 dark:bg-amber-950/20' : ''}>
                <td className="px-3 py-2 text-center">
                  {s.needs_reorder && (
                    <input type="checkbox" checked={selectedSkus.includes(s.kode_produk)} onChange={() => toggleSku(s.kode_produk)} />
                  )}
                </td>
                <td className="px-3 py-2"><div className="font-semibold">{s.kode_produk}</div><div className="text-[11px] text-slate-500">{s.nama_produk}</div></td>
                <td className="px-3 py-2 text-right font-mono font-bold">{s.qty_atp}</td>
                <td className="px-3 py-2 text-right font-mono">{s.min_qty} / {s.max_qty}</td>
                <td className="px-3 py-2 text-right font-mono font-bold text-indigo-600">{s.suggested_order_qty}</td>
                <td className="px-3 py-2 text-right font-mono">{formatCurrency(s.est_line_total)}</td>
                <td className="px-3 py-2 text-center">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${s.needs_reorder ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>
                    {s.needs_reorder ? 'ORDER' : 'AMAN'}
                  </span>
                </td>
              </tr>
            ))}
            {suggestions.length === 0 && (
              <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-400">Belum ada aturan Min/Max aktif.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Existing rules delete list */}
      {(rulesQ.data ?? []).length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
          <div className="text-[11px] font-bold text-slate-500 mb-2">Kelola Aturan Tersimpan ({rulesQ.data?.length})</div>
          <div className="flex flex-wrap gap-2">
            {(rulesQ.data ?? []).map((r) => (
              <span key={r.rule_id} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px]">
                <span className="font-mono font-semibold">{r.kode_produk}</span> ({r.min_qty}/{r.max_qty})
                {perms.canDelete && (
                  <button type="button" onClick={() => handleDeleteRule(r.rule_id)} className="text-rose-500 hover:text-rose-700">
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
