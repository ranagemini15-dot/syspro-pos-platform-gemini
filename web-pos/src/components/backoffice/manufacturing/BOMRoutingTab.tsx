import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { CrudButton, EmptyState, FeedbackAlert, ModalDialog, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

export function BOMRoutingTab() {
  const perms = useCurrentMenuAccess();
  const canInv = perms.hasPermission('can_manage_inventory');
  const [wcModal, setWcModal] = useState(false);
  const [bomModal, setBomModal] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [wcForm, setWcForm] = useState({ wc_code: '', wc_name: '', department: 'Produksi', labor_rate_per_hour: 45000, machine_bop_rate_per_hour: 75000, daily_capacity_hours: 8, efficiency_pct: 85 });
  const [bomForm, setBomForm] = useState({
    parent_kode_produk: '', base_qty: 1, yield_pct: 100,
    items: [{ component_kode_produk: '', qty_per_base: 1, insheet_pct: 5, scrap_pct: 2, lead_time_offset_days: 0 }],
  });

  const wcQ = useQuery({ queryKey: ['mfg-wcs'], queryFn: backofficeApi.listWorkCenters });
  const bomQ = useQuery({ queryKey: ['mfg-boms'], queryFn: backofficeApi.listBOMs });

  const saveWC = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await backofficeApi.upsertWorkCenter({ ...wcForm, labor_rate_per_hour: Number(wcForm.labor_rate_per_hour), machine_bop_rate_per_hour: Number(wcForm.machine_bop_rate_per_hour), daily_capacity_hours: Number(wcForm.daily_capacity_hours), efficiency_pct: Number(wcForm.efficiency_pct) });
      setWcModal(false);
      setFeedback({ tone: 'success', text: 'Work Center berhasil disimpan.' });
      void wcQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menyimpan Work Center.' });
    }
  };

  const saveBOM = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await backofficeApi.createBOM({
        parent_kode_produk: bomForm.parent_kode_produk,
        base_qty: Number(bomForm.base_qty),
        yield_pct: Number(bomForm.yield_pct),
        items: bomForm.items.filter((i) => i.component_kode_produk.trim()),
      });
      setBomModal(false);
      setFeedback({ tone: 'success', text: 'Multi-Level BOM berhasil disimpan.' });
      void bomQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menyimpan BOM.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Work Centers */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-sm">Work Center &amp; Tarif BOP/BTKL</h2>
              <p className="text-[11px] text-slate-500">Kapasitas jam/hari &amp; tarif riil untuk costing produksi &amp; CRP.</p>
            </div>
            {perms.isAdmin && perms.canAdd && <CrudButton variant="primary" size="xs" icon="add" onClick={() => setWcModal(true)}>Work Center</CrudButton>}
          </div>
          {(wcQ.data?.items ?? []).length === 0 ? (
            <EmptyState icon="settings" title="Belum ada Work Center" description="Tambahkan mesin/lini kerja (Cetak, Lipat, Jilid, Packing)." />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                  <tr><th className="px-2 py-2">Kode / Nama</th><th className="px-2 py-2 text-right">BTKL / Jam</th><th className="px-2 py-2 text-right">BOP / Jam</th><th className="px-2 py-2 text-right">Kap/Hr</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(wcQ.data?.items ?? []).map((w) => (
                    <tr key={w.work_center_id}>
                      <td className="px-2 py-2"><span className="font-mono font-bold">{w.wc_code}</span><div className="text-slate-500">{w.wc_name}</div></td>
                      <td className="px-2 py-2 text-right font-mono">{formatCurrency(w.labor_rate_per_hour)}</td>
                      <td className="px-2 py-2 text-right font-mono">{formatCurrency(w.machine_bop_rate_per_hour)}</td>
                      <td className="px-2 py-2 text-right font-mono">{w.daily_capacity_hours}h ({w.efficiency_pct}%)</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* BOM */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-sm">Multi-Level BOM (Insheet, Scrap &amp; Offset)</h2>
              <p className="text-[11px] text-slate-500">Fondasi ledakan kebutuhan bahan Work Order &amp; MRP Netting.</p>
            </div>
            {canInv && perms.canAdd && <CrudButton variant="primary" size="xs" icon="add" onClick={() => setBomModal(true)}>BOM Baru</CrudButton>}
          </div>
          {(bomQ.data?.items ?? []).length === 0 ? (
            <EmptyState icon="classification" title="Belum ada BOM" description="Tambahkan resep produksi untuk buku atau paket manufaktur." />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                  <tr><th className="px-2 py-2">Kode / Induk</th><th className="px-2 py-2 text-right">Base / Yield</th><th className="px-2 py-2 text-center">Komponen</th><th className="px-2 py-2 text-center">Status</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(bomQ.data?.items ?? []).map((b) => (
                    <tr key={b.bom_id}>
                      <td className="px-2 py-2"><span className="font-mono font-bold">{b.bom_code}</span><div className="text-slate-500">{b.parent_kode_produk} — {b.parent_nama_produk}</div></td>
                      <td className="px-2 py-2 text-right font-mono">{b.base_qty} / {b.yield_pct}%</td>
                      <td className="px-2 py-2 text-center">{b.item_count} item</td>
                      <td className="px-2 py-2 text-center"><StatusBadge tone={b.is_active ? 'emerald' : 'neutral'} label={b.is_active ? 'AKTIF' : 'OFF'} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <ModalDialog open={wcModal} onClose={() => setWcModal(false)} title="Tambah / Ubah Work Center" icon="settings" size="md">
        <form onSubmit={saveWC} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <input required value={wcForm.wc_code} onChange={(e) => setWcForm({ ...wcForm, wc_code: e.target.value })} placeholder="Kode (WC-CETAK1)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono" />
            <input required value={wcForm.wc_name} onChange={(e) => setWcForm({ ...wcForm, wc_name: e.target.value })} placeholder="Nama Work Center" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input type="number" value={wcForm.labor_rate_per_hour} onChange={(e) => setWcForm({ ...wcForm, labor_rate_per_hour: Number(e.target.value) })} placeholder="Tarif BTKL/Jam" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
            <input type="number" value={wcForm.machine_bop_rate_per_hour} onChange={(e) => setWcForm({ ...wcForm, machine_bop_rate_per_hour: Number(e.target.value) })} placeholder="Tarif BOP/Jam" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
            <input type="number" value={wcForm.daily_capacity_hours} onChange={(e) => setWcForm({ ...wcForm, daily_capacity_hours: Number(e.target.value) })} placeholder="Jam/Hari" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
            <input type="number" value={wcForm.efficiency_pct} onChange={(e) => setWcForm({ ...wcForm, efficiency_pct: Number(e.target.value) })} placeholder="Efisiensi %" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
          </div>
          <div className="flex justify-end gap-2">
            <CrudButton variant="secondary" onClick={() => setWcModal(false)}>Batal</CrudButton>
            <CrudButton variant="primary" icon="save" type="submit">Simpan</CrudButton>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={bomModal} onClose={() => setBomModal(false)} title="Buat Multi-Level BOM Baru" icon="classification" size="lg">
        <form onSubmit={saveBOM} className="space-y-3 text-xs">
          <div className="grid grid-cols-3 gap-2">
            <input required value={bomForm.parent_kode_produk} onChange={(e) => setBomForm({ ...bomForm, parent_kode_produk: e.target.value })} placeholder="SKU Induk (FG)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono" />
            <input type="number" min={1} value={bomForm.base_qty} onChange={(e) => setBomForm({ ...bomForm, base_qty: Number(e.target.value) })} placeholder="Base Qty" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
            <input type="number" min={1} max={100} value={bomForm.yield_pct} onChange={(e) => setBomForm({ ...bomForm, yield_pct: Number(e.target.value) })} placeholder="Yield %" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
          </div>
          {bomForm.items.map((it, idx) => (
            <div key={idx} className="grid grid-cols-5 gap-2">
              <input required value={it.component_kode_produk} onChange={(e) => setBomForm({ ...bomForm, items: bomForm.items.map((x, j) => (j === idx ? { ...x, component_kode_produk: e.target.value } : x)) })} placeholder="SKU Bahan" className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono" />
              <input type="number" min={0.01} step="0.01" value={it.qty_per_base} onChange={(e) => setBomForm({ ...bomForm, items: bomForm.items.map((x, j) => (j === idx ? { ...x, qty_per_base: Number(e.target.value) } : x)) })} placeholder="Qty" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
              <input type="number" min={0} value={it.insheet_pct} onChange={(e) => setBomForm({ ...bomForm, items: bomForm.items.map((x, j) => (j === idx ? { ...x, insheet_pct: Number(e.target.value) } : x)) })} placeholder="Insh%" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
              <input type="number" min={0} value={it.lead_time_offset_days} onChange={(e) => setBomForm({ ...bomForm, items: bomForm.items.map((x, j) => (j === idx ? { ...x, lead_time_offset_days: Number(e.target.value) } : x)) })} placeholder="LT Offset" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
            </div>
          ))}
          <CrudButton variant="ghost" size="xs" icon="add" onClick={() => setBomForm({ ...bomForm, items: [...bomForm.items, { component_kode_produk: '', qty_per_base: 1, insheet_pct: 0, scrap_pct: 0, lead_time_offset_days: 0 }] })}>Tambah Komponen</CrudButton>
          <div className="flex justify-end gap-2">
            <CrudButton variant="secondary" onClick={() => setBomModal(false)}>Batal</CrudButton>
            <CrudButton variant="primary" icon="save" type="submit">Simpan BOM</CrudButton>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
