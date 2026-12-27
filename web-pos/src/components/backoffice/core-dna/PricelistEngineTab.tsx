import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi, type PricelistEvalResult } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { CrudButton, EmptyState, FeedbackAlert, ModalDialog, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

export function PricelistEngineTab() {
  const perms = useCurrentMenuAccess();
  const canInv = perms.hasPermission('can_manage_inventory');
  const [selectedId, setSelectedId] = useState<number>(0);
  const [plModal, setPlModal] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [plForm, setPlForm] = useState({
    price_list_code: '', price_list_name: '', priority: 20, so_type: 'ALL',
    sales_channel: '', customer_group: '', area_code: '', valid_from: '', valid_to: '',
  });
  const [slabForm, setSlabForm] = useState({
    kode_produk: '', min_qty: 1, price: 0, discount_pct: 0, next_discount_pct: 0,
    dp_pct: 0, commission_pct: 0, payment_type: 'ALL',
  });
  const [simReq, setSimReq] = useState({
    kode_produk: '', qty: 10, sales_channel: '', customer_group: '', area_code: '', payment_type: 'ALL',
  });
  const [simRes, setSimRes] = useState<PricelistEvalResult | null>(null);

  const listQ = useQuery({ queryKey: ['dna-pricelists'], queryFn: () => backofficeApi.listPriceLists(true) });
  const detailQ = useQuery({
    queryKey: ['dna-pricelist-detail', selectedId],
    queryFn: () => backofficeApi.getPriceList(selectedId),
    enabled: selectedId > 0,
  });

  const handleSaveHeader = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const saved = await backofficeApi.upsertPriceList({ ...plForm, priority: Number(plForm.priority) || 10 });
      setPlModal(false);
      setSelectedId(saved.price_list_id);
      setPlForm({ price_list_code: '', price_list_name: '', priority: 20, so_type: 'ALL', sales_channel: '', customer_group: '', area_code: '', valid_from: '', valid_to: '' });
      setFeedback({ tone: 'success', text: `Pricelist ${saved.price_list_code} berhasil disimpan.` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menyimpan pricelist.' });
    }
  };

  const handleAddSlab = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    try {
      await backofficeApi.upsertPriceListItem(selectedId, {
        ...slabForm,
        min_qty: Number(slabForm.min_qty) || 1,
        price: Number(slabForm.price) || 0,
        discount_pct: Number(slabForm.discount_pct) || 0,
        next_discount_pct: Number(slabForm.next_discount_pct) || 0,
        dp_pct: Number(slabForm.dp_pct) || 0,
        commission_pct: Number(slabForm.commission_pct) || 0,
      });
      setSlabForm({ kode_produk: '', min_qty: 1, price: 0, discount_pct: 0, next_discount_pct: 0, dp_pct: 0, commission_pct: 0, payment_type: 'ALL' });
      setFeedback({ tone: 'success', text: 'Slab harga SKU berhasil ditambahkan.' });
      void detailQ.refetch();
      void listQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menyimpan slab harga.' });
    }
  };

  const handleSimulate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await backofficeApi.evaluatePricelist({ ...simReq, qty: Number(simReq.qty) || 1 });
      setSimRes(res);
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menjalankan simulasi.' });
    }
  };

  const lists = listQ.data?.items ?? [];

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      {/* Interactive Simulator */}
      <form onSubmit={handleSimulate} className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-3">
        <div className="font-bold text-sm text-indigo-900 dark:text-indigo-200">Simulator Evaluasi Pricelist Deterministik</div>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
          <input required value={simReq.kode_produk} onChange={(e) => setSimReq({ ...simReq, kode_produk: e.target.value })} placeholder="SKU Produk" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
          <input type="number" min={1} value={simReq.qty} onChange={(e) => setSimReq({ ...simReq, qty: Number(e.target.value) })} placeholder="Qty" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
          <input value={simReq.sales_channel} onChange={(e) => setSimReq({ ...simReq, sales_channel: e.target.value })} placeholder="Channel (B2B/POS)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
          <input value={simReq.customer_group} onChange={(e) => setSimReq({ ...simReq, customer_group: e.target.value })} placeholder="Group (DIST/AGEN)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
          <input value={simReq.area_code} onChange={(e) => setSimReq({ ...simReq, area_code: e.target.value })} placeholder="Area" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
          <CrudButton variant="primary" icon="sparkles" type="submit">Uji Harga</CrudButton>
        </div>
        {simRes && (
          <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <StatusBadge tone={simRes.matched ? 'emerald' : 'amber'} label={simRes.source} />
                <span className="font-bold text-slate-900 dark:text-white">{simRes.price_list_code || 'Harga Dasar Produk'}</span>
                <span className="text-slate-500">{simRes.explanation}</span>
              </div>
              <div className="text-[11px] text-slate-500">
                Harga Dasar: {formatCurrency(simRes.base_price)} • Disc 1: {simRes.discount_pct}% • Disc 2: {simRes.next_discount_pct}% • Efektif: {simRes.effective_disc_pct.toFixed(2)}% • DP: {formatCurrency(simRes.dp_amount)} • Komisi: {formatCurrency(simRes.commission_amount)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase font-bold text-slate-500">Net / Unit &amp; Total</div>
              <div className="text-sm font-extrabold text-indigo-600 dark:text-indigo-300">{formatCurrency(simRes.net_unit_price)} × {simRes.qty} = {formatCurrency(simRes.line_total)}</div>
            </div>
          </div>
        )}
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="font-bold text-sm text-slate-900 dark:text-white">Daftar Pricelist Multi-Tier</span>
            {canInv && perms.canAdd && (
              <CrudButton variant="primary" icon="add" size="xs" onClick={() => setPlModal(true)}>Pricelist Baru</CrudButton>
            )}
          </div>
          {lists.length === 0 ? (
            <EmptyState icon="promo" title="Belum ada pricelist" description="Buat pricelist B2B, Distributor, Event, atau Area dengan prioritas & masa berlaku." />
          ) : (
            <div className="space-y-2 max-h-[420px] overflow-y-auto">
              {lists.map((pl) => (
                <button
                  key={pl.price_list_id}
                  type="button"
                  onClick={() => setSelectedId(pl.price_list_id)}
                  className={`w-full text-left rounded-xl border p-3 transition ${
                    selectedId === pl.price_list_id
                      ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-slate-900 dark:text-white">{pl.price_list_code}</span>
                    <div className="flex items-center gap-1">
                      <StatusBadge tone="violet" label={`P${pl.priority}`} />
                      <StatusBadge tone={pl.is_active ? 'emerald' : 'neutral'} label={pl.is_active ? 'AKTIF' : 'NONAKTIF'} />
                    </div>
                  </div>
                  <div className="font-semibold text-slate-700 dark:text-slate-200 mt-0.5">{pl.price_list_name}</div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    {pl.sales_channel || 'ALL CH'} • {pl.customer_group || 'ALL GRP'} • {pl.area_code || 'ALL AREA'} • {pl.item_count} slab
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
          <div className="font-bold text-sm text-slate-900 dark:text-white">
            Detail Slab Harga {detailQ.data ? `— ${detailQ.data.price_list_code}` : ''}
          </div>
          {!selectedId ? (
            <EmptyState icon="promo" title="Pilih Pricelist" description="Klik salah satu pricelist di panel kiri untuk mengelola slab qty & diskon bertingkat." />
          ) : (
            <>
              {canInv && perms.canAdd && (
              <form onSubmit={handleAddSlab} className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <input required value={slabForm.kode_produk} onChange={(e) => setSlabForm({ ...slabForm, kode_produk: e.target.value })} placeholder="SKU" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 font-mono" />
                <input type="number" min={1} value={slabForm.min_qty} onChange={(e) => setSlabForm({ ...slabForm, min_qty: Number(e.target.value) })} placeholder="Min Qty" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5" />
                <input type="number" min={0} value={slabForm.price} onChange={(e) => setSlabForm({ ...slabForm, price: Number(e.target.value) })} placeholder="Harga Bruto" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5" />
                <input type="number" min={0} max={100} step="0.1" value={slabForm.discount_pct} onChange={(e) => setSlabForm({ ...slabForm, discount_pct: Number(e.target.value) })} placeholder="Disc 1 (%)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5" />
                <input type="number" min={0} max={100} step="0.1" value={slabForm.next_discount_pct} onChange={(e) => setSlabForm({ ...slabForm, next_discount_pct: Number(e.target.value) })} placeholder="Disc 2 (%)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5" />
                <input type="number" min={0} max={100} step="0.1" value={slabForm.dp_pct} onChange={(e) => setSlabForm({ ...slabForm, dp_pct: Number(e.target.value) })} placeholder="DP (%)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5" />
                <input type="number" min={0} max={100} step="0.1" value={slabForm.commission_pct} onChange={(e) => setSlabForm({ ...slabForm, commission_pct: Number(e.target.value) })} placeholder="Komisi (%)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5" />
                <CrudButton variant="primary" icon="add" type="submit" size="xs">Tambah Slab</CrudButton>
              </form>
              )}
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-[11px]">
                  <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                    <tr>
                      <th className="px-2.5 py-2">SKU</th>
                      <th className="px-2.5 py-2 text-right">Min Qty</th>
                      <th className="px-2.5 py-2 text-right">Harga</th>
                      <th className="px-2.5 py-2 text-right">Disc 1+2</th>
                      <th className="px-2.5 py-2 text-right">DP/Komisi</th>
                      <th className="px-2.5 py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(detailQ.data?.items ?? []).map((it) => (
                      <tr key={it.price_list_item_id}>
                        <td className="px-2.5 py-2 font-mono font-bold">{it.kode_produk}<div className="font-sans font-normal text-slate-500 truncate max-w-[160px]">{it.nama_produk}</div></td>
                        <td className="px-2.5 py-2 text-right">{it.min_qty}</td>
                        <td className="px-2.5 py-2 text-right">{formatCurrency(it.price)}</td>
                        <td className="px-2.5 py-2 text-right">{it.discount_pct}% + {it.next_discount_pct}%</td>
                        <td className="px-2.5 py-2 text-right">{it.dp_pct}% / {it.commission_pct}%</td>
                        <td className="px-2.5 py-2 text-right">
                          {canInv && perms.canDelete && (
                          <CrudButton
                            variant="dangerSoft"
                            size="xs"
                            icon="delete"
                            onClick={async () => {
                              await backofficeApi.deletePriceListItem(selectedId, it.price_list_item_id);
                              void detailQ.refetch();
                              void listQ.refetch();
                            }}
                          />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      <ModalDialog open={plModal} onClose={() => setPlModal(false)} title="Buat Pricelist Multi-Tier Baru" icon="promo" size="md">
        <form onSubmit={handleSaveHeader} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <input required value={plForm.price_list_code} onChange={(e) => setPlForm({ ...plForm, price_list_code: e.target.value })} placeholder="Kode (mis. PL-DIST-2027)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
            <input type="number" value={plForm.priority} onChange={(e) => setPlForm({ ...plForm, priority: Number(e.target.value) })} placeholder="Prioritas" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          </div>
          <input required value={plForm.price_list_name} onChange={(e) => setPlForm({ ...plForm, price_list_name: e.target.value })} placeholder="Nama Pricelist" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          <div className="grid grid-cols-3 gap-2">
            <input value={plForm.sales_channel} onChange={(e) => setPlForm({ ...plForm, sales_channel: e.target.value })} placeholder="Channel" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
            <input value={plForm.customer_group} onChange={(e) => setPlForm({ ...plForm, customer_group: e.target.value })} placeholder="Cust Group" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
            <input value={plForm.area_code} onChange={(e) => setPlForm({ ...plForm, area_code: e.target.value })} placeholder="Area Code" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input type="date" value={plForm.valid_from} onChange={(e) => setPlForm({ ...plForm, valid_from: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
            <input type="date" value={plForm.valid_to} onChange={(e) => setPlForm({ ...plForm, valid_to: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <CrudButton variant="secondary" onClick={() => setPlModal(false)}>Batal</CrudButton>
            <CrudButton variant="primary" icon="save" type="submit">Simpan Pricelist</CrudButton>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
