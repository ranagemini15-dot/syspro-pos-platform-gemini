import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, PackageCheck, Plus, Printer, Trash2 } from 'lucide-react';
import { APIError } from '../../../lib/api';
import { backofficeApi, type WMSPickWave } from '../../../lib/backofficeApi';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  warehouseId?: number;
  onPrintWave: (wave: WMSPickWave) => void;
}

export function WMSWavePickPackTab({ warehouseId, onPrintWave }: Props) {
  const perms = useCurrentMenuAccess();
  const [strategy, setStrategy] = useState<'FEFO' | 'FIFO'>('FEFO');
  const [whId, setWhId] = useState(warehouseId ?? 0);
  const [refType, setRefType] = useState('SO');
  const [refNo, setRefNo] = useState('');
  const [lines, setLines] = useState<Array<{ kode_produk: string; qty_requested: number }>>([
    { kode_produk: '', qty_requested: 1 },
  ]);
  const [selectedWave, setSelectedWave] = useState<WMSPickWave | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const whQ = useQuery({ queryKey: ['bo-wh-wms'], queryFn: () => backofficeApi.listWarehouses({}) });
  const wavesQ = useQuery({
    queryKey: ['wms-waves', warehouseId],
    queryFn: () => backofficeApi.listWMSPickWaves({ warehouse_id: warehouseId }),
  });

  const handleCreateWave = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const validLines = lines.filter((l) => l.kode_produk.trim() && l.qty_requested > 0);
    if (validLines.length === 0) {
      setFeedback({ type: 'err', text: 'Minimal 1 SKU wajib diisi.' });
      return;
    }
    try {
      const wave = await backofficeApi.createWMSPickWave({
        warehouse_id: Number(whId || warehouseId || whQ.data?.items?.[0]?.warehouse_id || 0),
        strategy,
        source_doc_type: refType,
        source_doc_no: refNo.trim() || undefined,
        items: validLines.map((l) => ({ kode_produk: l.kode_produk.trim(), qty_requested: Number(l.qty_requested) })),
      });
      setSelectedWave(wave);
      setFeedback({ type: 'ok', text: `Wave ${wave.wave_no} (${wave.strategy}) berhasil dialokasikan.` });
      void wavesQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membuat wave pick.' });
    }
  };

  const handleOpenWave = async (id: number) => {
    const detail = await backofficeApi.getWMSPickWave(id);
    setSelectedWave(detail);
  };

  const handleConfirm = async (id: number, action: 'PICK' | 'PACK' | 'COMPLETE') => {
    try {
      const updated = await backofficeApi.confirmWMSPickWave(id, {
        action,
        packed_packages: action === 'PACK' || action === 'COMPLETE' ? 1 : 0,
      });
      setSelectedWave(updated);
      setFeedback({ type: 'ok', text: `Wave ${updated.wave_no} diperbarui ke status ${updated.status}.` });
      void wavesQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal memperbarui wave.' });
    }
  };

  const whOptions = whQ.data?.items ?? [];

  return (
    <div className="space-y-4">
      {feedback && (
        <div className={`rounded-xl px-4 py-2.5 text-xs font-semibold ${feedback.type === 'ok' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
          {feedback.text}
        </div>
      )}

      {perms.canAdd && (
      <form onSubmit={handleCreateWave} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 text-xs">
        <div className="font-bold uppercase tracking-wider text-slate-500">Buat Wave Pick/Pack Otomatis (Alokasi Batch/Bin)</div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
          <select value={whId || warehouseId || ''} onChange={(e) => setWhId(Number(e.target.value))} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required>
            <option value="">Pilih Gudang</option>
            {whOptions.map((w) => <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_name}</option>)}
          </select>
          <select value={strategy} onChange={(e) => setStrategy(e.target.value as 'FEFO' | 'FIFO')} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950 font-semibold">
            <option value="FEFO">FEFO (Expired Terdekat)</option>
            <option value="FIFO">FIFO (Masuk Terdahulu)</option>
          </select>
          <select value={refType} onChange={(e) => setRefType(e.target.value)} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950">
            <option value="SO">Sales Order (SO)</option>
            <option value="DO">Delivery Order (DO)</option>
            <option value="TRF">Transfer (TRF)</option>
            <option value="MANUAL">Manual Wave</option>
          </select>
          <input value={refNo} onChange={(e) => setRefNo(e.target.value)} placeholder="No. Dokumen Ref." className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" />
        </div>

        <div className="space-y-2">
          {lines.map((l, idx) => (
            <div key={idx} className="flex gap-2">
              <input
                value={l.kode_produk}
                onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, kode_produk: e.target.value } : x)))}
                placeholder="Kode SKU"
                className="flex-1 rounded border px-2 py-1.5 bg-white dark:bg-slate-950"
                required
              />
              <input
                type="number"
                min="0.001"
                step="0.001"
                value={l.qty_requested}
                onChange={(e) => setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, qty_requested: Number(e.target.value) } : x)))}
                className="w-28 rounded border px-2 py-1.5 bg-white dark:bg-slate-950"
                required
              />
              {lines.length > 1 && (
                <button type="button" onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))} className="rounded border px-2 text-rose-500">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="flex justify-between">
          <button type="button" onClick={() => setLines((prev) => [...prev, { kode_produk: '', qty_requested: 1 }])} className="inline-flex items-center gap-1 rounded border px-2.5 py-1 font-semibold">
            <Plus className="h-3.5 w-3.5" /> Tambah SKU
          </button>
          <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 font-bold text-white hover:bg-indigo-700">
            <PackageCheck className="h-3.5 w-3.5" /> Alokasikan Wave
          </button>
        </div>
      </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <div className="px-4 py-2.5 border-b text-xs font-bold">Daftar Pick Wave</div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left">No. Wave</th>
                <th className="px-3 py-2 text-center">Strat</th>
                <th className="px-3 py-2 text-center">Status</th>
                <th className="px-3 py-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(wavesQ.data ?? []).map((w) => (
                <tr key={w.wave_id} className={selectedWave?.wave_id === w.wave_id ? 'bg-indigo-50/50 dark:bg-indigo-950/30' : ''}>
                  <td className="px-3 py-2">
                    <button type="button" onClick={() => handleOpenWave(w.wave_id)} className="font-mono font-bold text-indigo-600 hover:underline">{w.wave_no}</button>
                    <div className="text-[11px] text-slate-500">{w.source_doc_type} {w.source_doc_no || ''} · {w.item_count ?? 0} baris</div>
                  </td>
                  <td className="px-3 py-2 text-center font-semibold">{w.strategy}</td>
                  <td className="px-3 py-2 text-center">
                    <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-bold">{w.status}</span>
                    {(w.short_count ?? 0) > 0 && <div className="text-[10px] text-rose-600 font-bold">{w.short_count} SHORT</div>}
                  </td>
                  <td className="px-3 py-2 text-right space-x-1 whitespace-nowrap">
                    <button type="button" onClick={async () => onPrintWave(await backofficeApi.getWMSPickWave(w.wave_id))} className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px]"><Printer className="h-3 w-3" /></button>
                  </td>
                </tr>
              ))}
              {(wavesQ.data ?? []).length === 0 && (
                <tr><td colSpan={4} className="px-4 py-6 text-center text-slate-400">Belum ada wave pick/pack.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          {selectedWave ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-sm font-bold">{selectedWave.wave_no} ({selectedWave.strategy})</div>
                  <div className="text-[11px] text-slate-500">Status: {selectedWave.status}</div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {perms.canEdit && (
                    <>
                      <button type="button" onClick={() => handleConfirm(selectedWave.wave_id, 'PICK')} className="rounded bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white">Pick</button>
                      <button type="button" onClick={() => handleConfirm(selectedWave.wave_id, 'PACK')} className="rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white">Pack</button>
                      <button type="button" onClick={() => handleConfirm(selectedWave.wave_id, 'COMPLETE')} className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white"><CheckCircle2 className="h-3 w-3" /> Selesai</button>
                    </>
                  )}
                  <button type="button" onClick={() => onPrintWave(selectedWave)} className="inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-bold"><Printer className="h-3 w-3" /> Cetak</button>
                </div>
              </div>
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                  <tr>
                    <th className="px-2 py-1.5 text-left">Bin / Batch</th>
                    <th className="px-2 py-1.5 text-left">SKU</th>
                    <th className="px-2 py-1.5 text-right">Qty</th>
                    <th className="px-2 py-1.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(selectedWave.items ?? []).map((it) => (
                    <tr key={it.wave_item_id} className={it.pick_status === 'SHORT' ? 'bg-rose-50/70 dark:bg-rose-950/30' : ''}>
                      <td className="px-2 py-1.5 font-mono">{it.location_code || '-'} / {it.batch_no || '-'} {it.expiry_date ? `(${it.expiry_date})` : ''}</td>
                      <td className="px-2 py-1.5">{it.kode_produk}</td>
                      <td className="px-2 py-1.5 text-right font-mono">{it.qty_requested}</td>
                      <td className="px-2 py-1.5 text-center font-bold">{it.pick_status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <div className="py-10 text-center text-xs text-slate-400">Pilih wave di sebelah kiri untuk melihat alokasi bin/batch dan konfirmasi Pick/Pack.</div>
          )}
        </div>
      </div>
    </div>
  );
}
