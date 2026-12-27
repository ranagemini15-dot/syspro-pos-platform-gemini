import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Lock, Plus, Unlock } from 'lucide-react';
import { APIError } from '../../../lib/api';
import { backofficeApi } from '../../../lib/backofficeApi';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  warehouseId?: number;
}

export function WMSLotATPTab({ warehouseId }: Props) {
  const perms = useCurrentMenuAccess();
  const [search, setSearch] = useState('');
  const [qcFilter, setQcFilter] = useState('');
  const [showLotForm, setShowLotForm] = useState(false);
  const [showResForm, setShowResForm] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [lotWh, setLotWh] = useState(warehouseId ?? 0);
  const [lotSku, setLotSku] = useState('');
  const [lotBatch, setLotBatch] = useState('');
  const [lotExp, setLotExp] = useState('');
  const [lotQty, setLotQty] = useState(0);
  const [lotCost, setLotCost] = useState(0);
  const [lotQC, setLotQC] = useState('AVAILABLE');

  const [resWh, setResWh] = useState(warehouseId ?? 0);
  const [resSku, setResSku] = useState('');
  const [resDocType, setResDocType] = useState('SO');
  const [resDocNo, setResDocNo] = useState('');
  const [resQty, setResQty] = useState(1);

  const whQ = useQuery({ queryKey: ['bo-wh-wms'], queryFn: () => backofficeApi.listWarehouses({}) });
  const lotsQ = useQuery({
    queryKey: ['wms-lots', warehouseId, qcFilter, search],
    queryFn: () => backofficeApi.listWMSLots({ warehouse_id: warehouseId, qc_status: qcFilter || undefined, q: search || undefined }),
  });
  const atpQ = useQuery({
    queryKey: ['wms-atp', warehouseId, search],
    queryFn: () => backofficeApi.listWMSATP({ warehouse_id: warehouseId, q: search || undefined }),
  });
  const resQ = useQuery({
    queryKey: ['wms-res', warehouseId],
    queryFn: () => backofficeApi.listWMSReservations({ warehouse_id: warehouseId }),
  });

  const whOptions = whQ.data?.items ?? [];

  const handleSaveLot = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await backofficeApi.upsertWMSLot({
        warehouse_id: Number(lotWh || warehouseId || whOptions[0]?.warehouse_id || 0),
        kode_produk: lotSku.trim(),
        batch_no: lotBatch.trim(),
        expiry_date: lotExp || undefined,
        qc_status: lotQC,
        qty_delta: Number(lotQty),
        unit_cost: Number(lotCost),
      });
      setFeedback({ type: 'ok', text: `Lot ${lotSku} / ${lotBatch || '-'} berhasil disimpan.` });
      setShowLotForm(false);
      void lotsQ.refetch();
      void atpQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan lot.' });
    }
  };

  const handleChangeQC = async (lotId: number, qcStatus: string) => {
    try {
      await backofficeApi.updateWMSLotQC(lotId, { qc_status: qcStatus });
      setFeedback({ type: 'ok', text: `Status QC lot #${lotId} diubah ke ${qcStatus}.` });
      void lotsQ.refetch();
      void atpQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal ubah QC.' });
    }
  };

  const handleCreateRes = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await backofficeApi.createWMSReservation({
        warehouse_id: Number(resWh || warehouseId || whOptions[0]?.warehouse_id || 0),
        kode_produk: resSku.trim(),
        source_doc_type: resDocType,
        source_doc_no: resDocNo.trim() || undefined,
        qty_reserved: Number(resQty),
      });
      setFeedback({ type: 'ok', text: `Reservasi stok ${resSku} (${resQty}) dibuat.` });
      setShowResForm(false);
      void lotsQ.refetch();
      void atpQ.refetch();
      void resQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membuat reservasi.' });
    }
  };

  const handleReleaseRes = async (id: number) => {
    try {
      await backofficeApi.releaseWMSReservation(id, 'RELEASED');
      setFeedback({ type: 'ok', text: `Reservasi #${id} dilepas kembali ke ATP.` });
      void lotsQ.refetch();
      void atpQ.refetch();
      void resQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal melepas reservasi.' });
    }
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-semibold ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
              : 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari SKU / nama / batch..."
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
          />
          <select
            value={qcFilter}
            onChange={(e) => setQcFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
          >
            <option value="">Semua Status QC</option>
            <option value="AVAILABLE">AVAILABLE</option>
            <option value="QUARANTINE">QUARANTINE</option>
            <option value="BLOCKED">BLOCKED</option>
            <option value="EXPIRED">EXPIRED</option>
          </select>
        </div>
        <div className="flex gap-2">
          {perms.canAdd && (
            <button
              type="button"
              onClick={() => setShowLotForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" /> Tambah / Sesuaikan Lot
            </button>
          )}
          {perms.canAdd && (
            <button
              type="button"
              onClick={() => setShowResForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700"
            >
              <Lock className="h-3.5 w-3.5" /> Reservasi Stok (ATP)
            </button>
          )}
        </div>
      </div>

      {showLotForm && (
        <form onSubmit={handleSaveLot} className="grid grid-cols-1 md:grid-cols-6 gap-2 rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/40 dark:bg-slate-900 p-3 text-xs">
          <select value={lotWh || warehouseId || ''} onChange={(e) => setLotWh(Number(e.target.value))} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required>
            <option value="">Pilih Gudang</option>
            {whOptions.map((w) => <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_name}</option>)}
          </select>
          <input value={lotSku} onChange={(e) => setLotSku(e.target.value)} placeholder="Kode SKU" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required />
          <input value={lotBatch} onChange={(e) => setLotBatch(e.target.value)} placeholder="No. Batch / Lot" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" />
          <input type="date" value={lotExp} onChange={(e) => setLotExp(e.target.value)} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" />
          <input type="number" step="0.001" value={lotQty} onChange={(e) => setLotQty(Number(e.target.value))} placeholder="Qty +/-" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required />
          <div className="flex gap-1">
            <select value={lotQC} onChange={(e) => setLotQC(e.target.value)} className="flex-1 rounded border px-2 py-1.5 bg-white dark:bg-slate-950">
              <option value="AVAILABLE">AVAILABLE</option>
              <option value="QUARANTINE">QUARANTINE</option>
              <option value="BLOCKED">BLOCKED</option>
            </select>
            <button type="submit" className="rounded bg-indigo-600 px-3 font-bold text-white">Simpan</button>
          </div>
          <input type="number" step="1" value={lotCost} onChange={(e) => setLotCost(Number(e.target.value))} placeholder="HPP Unit (opsional)" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950 md:col-span-2" />
        </form>
      )}

      {showResForm && (
        <form onSubmit={handleCreateRes} className="grid grid-cols-1 md:grid-cols-6 gap-2 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/40 dark:bg-slate-900 p-3 text-xs">
          <select value={resWh || warehouseId || ''} onChange={(e) => setResWh(Number(e.target.value))} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required>
            <option value="">Pilih Gudang</option>
            {whOptions.map((w) => <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_name}</option>)}
          </select>
          <input value={resSku} onChange={(e) => setResSku(e.target.value)} placeholder="Kode SKU" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required />
          <select value={resDocType} onChange={(e) => setResDocType(e.target.value)} className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950">
            <option value="SO">Sales Order (SO)</option>
            <option value="DO">Delivery Order (DO)</option>
            <option value="TRF">Transfer (TRF)</option>
            <option value="MANUAL">Manual Hold</option>
          </select>
          <input value={resDocNo} onChange={(e) => setResDocNo(e.target.value)} placeholder="No. Dokumen Ref." className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" />
          <input type="number" step="0.001" min="0.001" value={resQty} onChange={(e) => setResQty(Number(e.target.value))} placeholder="Qty" className="rounded border px-2 py-1.5 bg-white dark:bg-slate-950" required />
          <button type="submit" className="rounded bg-amber-600 px-3 font-bold text-white">Kunci ATP</button>
        </form>
      )}

      {/* Lots FEFO table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-bold">
          Saldo Lot / Batch &amp; Expiry (Urut FEFO — Expired Terdekat Di Atas)
        </div>
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2 text-left">SKU &amp; Nama</th>
              <th className="px-3 py-2 text-left">Gudang / Bin</th>
              <th className="px-3 py-2 text-left">Batch / Exp</th>
              <th className="px-3 py-2 text-right">On Hand</th>
              <th className="px-3 py-2 text-right">Reserved</th>
              <th className="px-3 py-2 text-right">ATP</th>
              <th className="px-3 py-2 text-center">Status QC</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(lotsQ.data ?? []).map((l) => (
              <tr key={l.lot_id}>
                <td className="px-3 py-2">
                  <div className="font-semibold">{l.kode_produk}</div>
                  <div className="text-[11px] text-slate-500">{l.nama_produk}</div>
                </td>
                <td className="px-3 py-2">{l.warehouse_name} / <span className="font-mono">{l.location_code || '-'}</span></td>
                <td className="px-3 py-2">
                  <div className="font-mono">{l.batch_no || '-'}</div>
                  {l.expiry_date && (
                    <div className={`inline-flex items-center gap-1 text-[11px] ${l.is_expiring_soon ? 'text-rose-600 font-bold' : 'text-slate-500'}`}>
                      {l.is_expiring_soon && <AlertTriangle className="h-3 w-3" />}
                      Exp: {l.expiry_date} {l.days_to_expiry !== undefined ? `(${l.days_to_expiry}h)` : ''}
                    </div>
                  )}
                </td>
                <td className="px-3 py-2 text-right font-mono">{l.qty_on_hand}</td>
                <td className="px-3 py-2 text-right font-mono text-amber-600">{l.qty_reserved}</td>
                <td className="px-3 py-2 text-right font-mono font-bold text-emerald-600">{l.qty_available}</td>
                <td className="px-3 py-2 text-center">
                  <select
                    value={l.qc_status}
                    disabled={!perms.canEdit}
                    onChange={(e) => handleChangeQC(l.lot_id, e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px] font-semibold disabled:opacity-60"
                  >
                    <option value="AVAILABLE">AVAILABLE</option>
                    <option value="QUARANTINE">QUARANTINE</option>
                    <option value="BLOCKED">BLOCKED</option>
                    <option value="EXPIRED">EXPIRED</option>
                  </select>
                </td>
              </tr>
            ))}
            {(lotsQ.data ?? []).length === 0 && (
              <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-400">Belum ada data lot.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* ATP Summary + Active Reservations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-bold">Ringkasan ATP per SKU</div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600">
              <tr>
                <th className="px-3 py-2 text-left">SKU</th>
                <th className="px-3 py-2 text-right">Avail</th>
                <th className="px-3 py-2 text-right">Quar</th>
                <th className="px-3 py-2 text-right">Resv</th>
                <th className="px-3 py-2 text-right">ATP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(atpQ.data ?? []).map((a) => (
                <tr key={`${a.warehouse_id}-${a.kode_produk}`}>
                  <td className="px-3 py-1.5 font-medium">{a.kode_produk} <span className="text-slate-400">({a.lot_count} lot)</span></td>
                  <td className="px-3 py-1.5 text-right font-mono">{a.qty_on_hand}</td>
                  <td className="px-3 py-1.5 text-right font-mono text-rose-500">{a.qty_quarantine}</td>
                  <td className="px-3 py-1.5 text-right font-mono text-amber-600">{a.qty_reserved}</td>
                  <td className="px-3 py-1.5 text-right font-mono font-bold text-emerald-600">{a.qty_atp}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-bold">Daftar Reservasi Stok</div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600">
              <tr>
                <th className="px-3 py-2 text-left">SKU / Ref</th>
                <th className="px-3 py-2 text-right">Qty</th>
                <th className="px-3 py-2 text-center">Status</th>
                <th className="px-3 py-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(resQ.data ?? []).map((r) => (
                <tr key={r.reservation_id}>
                  <td className="px-3 py-1.5">
                    <div className="font-semibold">{r.kode_produk}</div>
                    <div className="text-[11px] text-slate-500">{r.source_doc_type} {r.source_doc_no || ''}</div>
                  </td>
                  <td className="px-3 py-1.5 text-right font-mono">{r.qty_reserved}</td>
                  <td className="px-3 py-1.5 text-center font-semibold">{r.status}</td>
                  <td className="px-3 py-1.5 text-right">
                    {r.status === 'ACTIVE' && perms.canEdit && (
                      <button type="button" onClick={() => handleReleaseRes(r.reservation_id)} className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-0.5 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800">
                        <Unlock className="h-3 w-3" /> Release
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {(resQ.data ?? []).length === 0 && (
                <tr><td colSpan={4} className="px-4 py-4 text-center text-slate-400">Belum ada reservasi stok.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
