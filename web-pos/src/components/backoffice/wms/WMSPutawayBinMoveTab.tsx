import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRightLeft, CheckCircle2, Plus, Printer } from 'lucide-react';
import { APIError } from '../../../lib/api';
import { backofficeApi, type WMSBinMove, type WMSPutawayTask } from '../../../lib/backofficeApi';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  warehouseId?: number;
  onPrintPutaway: (t: WMSPutawayTask) => void;
  onPrintBinMove: (m: WMSBinMove) => void;
}

export function WMSPutawayBinMoveTab({ warehouseId, onPrintPutaway, onPrintBinMove }: Props) {
  const perms = useCurrentMenuAccess();
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [pWh, setPWh] = useState(warehouseId ?? 0);
  const [pSku, setPSku] = useState('');
  const [pBatch, setPBatch] = useState('');
  const [pExp, setPExp] = useState('');
  const [pQty, setPQty] = useState(1);
  const [pGrn, setPGrn] = useState('');

  const [mWh, setMWh] = useState(warehouseId ?? 0);
  const [mSku, setMSku] = useState('');
  const [mBatch, setMBatch] = useState('');
  const [mFrom, setMFrom] = useState(0);
  const [mTo, setMTo] = useState(0);
  const [mQty, setMQty] = useState(1);
  const [mReason, setMReason] = useState('RELOCATION');

  const whQ = useQuery({ queryKey: ['bo-wh-wms'], queryFn: () => backofficeApi.listWarehouses({}) });
  const activeMoveWh = mWh || warehouseId || whQ.data?.items?.[0]?.warehouse_id || 0;
  const locQ = useQuery({
    queryKey: ['bo-loc-wms', activeMoveWh],
    queryFn: () => (activeMoveWh > 0 ? backofficeApi.listWarehouseLocations(activeMoveWh, false) : Promise.resolve({ items: [], count: 0 })),
    enabled: activeMoveWh > 0,
  });
  const putQ = useQuery({ queryKey: ['wms-putaway', warehouseId], queryFn: () => backofficeApi.listWMSPutaway({ warehouse_id: warehouseId }) });
  const movQ = useQuery({ queryKey: ['wms-moves', warehouseId], queryFn: () => backofficeApi.listWMSBinMoves({ warehouse_id: warehouseId }) });

  const handleCreatePutaway = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await backofficeApi.createWMSPutaway({
        warehouse_id: Number(pWh || warehouseId || whQ.data?.items?.[0]?.warehouse_id || 0),
        kode_produk: pSku.trim(),
        batch_no: pBatch.trim() || undefined,
        expiry_date: pExp || undefined,
        qty_expected: Number(pQty),
        grn_no: pGrn.trim() || undefined,
      });
      setFeedback({ type: 'ok', text: `Antrean Putaway/QC ${res.putaway_no} dibuat.` });
      void putQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membuat antrean putaway.' });
    }
  };

  const handleCompletePutaway = async (t: WMSPutawayTask, qcStatus: 'PASSED' | 'QUARANTINE' | 'REJECTED') => {
    try {
      await backofficeApi.completeWMSPutaway(t.putaway_id, {
        to_location_id: t.to_location_id,
        qty_putaway: qcStatus === 'REJECTED' ? 0 : t.qty_expected,
        qc_status: qcStatus,
      });
      setFeedback({ type: 'ok', text: `Putaway ${t.putaway_no} diselesaikan (${qcStatus}).` });
      void putQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyelesaikan putaway.' });
    }
  };

  const handleCreateMove = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await backofficeApi.createWMSBinMove({
        warehouse_id: Number(activeMoveWh),
        kode_produk: mSku.trim(),
        batch_no: mBatch.trim() || undefined,
        from_location_id: Number(mFrom),
        to_location_id: Number(mTo),
        qty: Number(mQty),
        reason: mReason.trim() || 'RELOCATION',
      });
      setFeedback({ type: 'ok', text: `Pindah rak ${res.move_no} berhasil diposting.` });
      void movQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal memindahkan stok antar bin.' });
    }
  };

  const whOptions = whQ.data?.items ?? [];
  const locOptions = locQ.data?.items ?? [];

  return (
    <div className="space-y-5">
      {feedback && (
        <div className={`rounded-xl px-4 py-2.5 text-xs font-semibold ${feedback.type === 'ok' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
          {feedback.text}
        </div>
      )}

      {/* Putaway & QC */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Antrean Putaway &amp; QC Barang Masuk</h3>
        {perms.canAdd && (
        <form onSubmit={handleCreatePutaway} className="grid grid-cols-1 md:grid-cols-6 gap-2 text-xs">
          <select value={pWh || warehouseId || ''} onChange={(e) => setPWh(Number(e.target.value))} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required>
            <option value="">Gudang</option>
            {whOptions.map((w) => <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_name}</option>)}
          </select>
          <input value={pGrn} onChange={(e) => setPGrn(e.target.value)} placeholder="Ref. GRN (opsional)" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" />
          <input value={pSku} onChange={(e) => setPSku(e.target.value)} placeholder="Kode SKU" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required />
          <input value={pBatch} onChange={(e) => setPBatch(e.target.value)} placeholder="Batch" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" />
          <input type="date" value={pExp} onChange={(e) => setPExp(e.target.value)} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" />
          <div className="flex gap-1">
            <input type="number" min="0.001" step="0.001" value={pQty} onChange={(e) => setPQty(Number(e.target.value))} className="w-20 rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required />
            <button type="submit" className="flex-1 inline-flex items-center justify-center gap-1 rounded bg-indigo-600 px-2 font-bold text-white">
              <Plus className="h-3.5 w-3.5" /> Antre
            </button>
          </div>
        </form>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left">No. Putaway / GRN</th>
                <th className="px-3 py-2 text-left">SKU / Batch</th>
                <th className="px-3 py-2 text-right">Qty</th>
                <th className="px-3 py-2 text-center">QC / Status</th>
                <th className="px-3 py-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(putQ.data ?? []).map((t) => (
                <tr key={t.putaway_id}>
                  <td className="px-3 py-2"><div className="font-mono font-bold">{t.putaway_no}</div><div className="text-[11px] text-slate-500">{t.grn_no || t.warehouse_name}</div></td>
                  <td className="px-3 py-2"><div className="font-semibold">{t.kode_produk}</div><div className="text-[11px] text-slate-500">{t.batch_no || '-'} {t.expiry_date ? `/ ${t.expiry_date}` : ''}</div></td>
                  <td className="px-3 py-2 text-right font-mono">{t.qty_putaway > 0 ? t.qty_putaway : t.qty_expected}</td>
                  <td className="px-3 py-2 text-center font-semibold">{t.qc_status} · {t.status}</td>
                  <td className="px-3 py-2 text-right space-x-1 whitespace-nowrap">
                    {t.status !== 'COMPLETED' && perms.canEdit && (
                      <>
                        <button type="button" onClick={() => handleCompletePutaway(t, 'PASSED')} className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-bold text-white"><CheckCircle2 className="h-3 w-3" /> Lolos QC</button>
                        <button type="button" onClick={() => handleCompletePutaway(t, 'QUARANTINE')} className="rounded bg-amber-500 px-2 py-1 text-[11px] font-bold text-white">Karantina</button>
                      </>
                    )}
                    <button type="button" onClick={() => onPrintPutaway(t)} className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px]"><Printer className="h-3 w-3" /></button>
                  </td>
                </tr>
              ))}
              {(putQ.data ?? []).length === 0 && (
                <tr><td colSpan={5} className="px-4 py-4 text-center text-slate-400">Belum ada antrean putaway.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bin-to-Bin Move */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Mutasi Antar Rak / Bin-to-Bin Move</h3>
        {perms.canAdd && (
        <form onSubmit={handleCreateMove} className="grid grid-cols-1 md:grid-cols-7 gap-2 text-xs">
          <select value={activeMoveWh} onChange={(e) => setMWh(Number(e.target.value))} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required>
            <option value="">Gudang</option>
            {whOptions.map((w) => <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_name}</option>)}
          </select>
          <input value={mSku} onChange={(e) => setMSku(e.target.value)} placeholder="SKU" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required />
          <input value={mBatch} onChange={(e) => setMBatch(e.target.value)} placeholder="Batch (kosong=default)" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" />
          <select value={mFrom} onChange={(e) => setMFrom(Number(e.target.value))} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required>
            <option value={0}>Bin Asal</option>
            {locOptions.map((l) => <option key={l.location_id} value={l.location_id}>{l.location_code}</option>)}
          </select>
          <select value={mTo} onChange={(e) => setMTo(Number(e.target.value))} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required>
            <option value={0}>Bin Tujuan</option>
            {locOptions.map((l) => <option key={l.location_id} value={l.location_id}>{l.location_code}</option>)}
          </select>
          <input type="number" min="0.001" step="0.001" value={mQty} onChange={(e) => setMQty(Number(e.target.value))} placeholder="Qty" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required />
          <button type="submit" className="inline-flex items-center justify-center gap-1 rounded bg-slate-900 dark:bg-indigo-600 px-3 font-bold text-white">
            <ArrowRightLeft className="h-3.5 w-3.5" /> Pindah
          </button>
          <input value={mReason} onChange={(e) => setMReason(e.target.value)} placeholder="Alasan (RELOCATION / REPLENISH_PICK)" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950 md:col-span-3" />
        </form>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left">No. Move</th>
                <th className="px-3 py-2 text-left">SKU / Batch</th>
                <th className="px-3 py-2 text-left">Asal → Tujuan</th>
                <th className="px-3 py-2 text-right">Qty</th>
                <th className="px-3 py-2 text-right">Cetak</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(movQ.data ?? []).map((m) => (
                <tr key={m.move_id}>
                  <td className="px-3 py-2 font-mono font-bold">{m.move_no}</td>
                  <td className="px-3 py-2">{m.kode_produk} {m.batch_no ? `(${m.batch_no})` : ''}</td>
                  <td className="px-3 py-2 font-mono">{m.from_location_code || m.from_location_id} → {m.to_location_code || m.to_location_id}</td>
                  <td className="px-3 py-2 text-right font-mono">{m.qty}</td>
                  <td className="px-3 py-2 text-right">
                    <button type="button" onClick={() => onPrintBinMove(m)} className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px]"><Printer className="h-3 w-3" /></button>
                  </td>
                </tr>
              ))}
              {(movQ.data ?? []).length === 0 && (
                <tr><td colSpan={5} className="px-4 py-4 text-center text-slate-400">Belum ada riwayat bin move.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
