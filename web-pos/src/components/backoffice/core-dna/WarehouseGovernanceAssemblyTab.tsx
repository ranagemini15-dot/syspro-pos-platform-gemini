import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi, type WMSAssembly, type WarehouseGovernanceItem } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { CrudButton, EmptyState, FeedbackAlert, ModalDialog, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintAssembly: (asm: WMSAssembly) => void;
}

export function WarehouseGovernanceAssemblyTab({ onPrintAssembly }: Props) {
  const perms = useCurrentMenuAccess();
  const canInv = perms.hasPermission('can_manage_inventory');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [edits, setEdits] = useState<Record<number, WarehouseGovernanceItem>>({});
  const [asmModal, setAsmModal] = useState(false);
  const [asmForm, setAsmForm] = useState({
    warehouse_id: 0,
    assembly_type: 'ASSEMBLY' as 'ASSEMBLY' | 'DISASSEMBLY',
    parent_kode_produk: '',
    qty_parent: 1,
    notes: '',
    items: [{ component_kode_produk: '', qty_per_parent: 1, scrap_pct: 0, batch_no: '' }],
  });

  const govQ = useQuery({ queryKey: ['dna-wh-gov'], queryFn: backofficeApi.listWarehouseGovernance });
  const asmQ = useQuery({ queryKey: ['dna-wms-asm'], queryFn: () => backofficeApi.listWMSAssemblies() });

  const getRow = (w: WarehouseGovernanceItem) => edits[w.warehouse_id] ?? w;
  const patchRow = (w: WarehouseGovernanceItem, patch: Partial<WarehouseGovernanceItem>) =>
    setEdits((prev) => ({ ...prev, [w.warehouse_id]: { ...getRow(w), ...patch } }));

  const saveGovernance = async (w: WarehouseGovernanceItem) => {
    const cur = getRow(w);
    setFeedback(null);
    try {
      await backofficeApi.updateWarehouseGovernance(w.warehouse_id, {
        is_mrp_nettable: cur.is_mrp_nettable,
        is_production_floor: cur.is_production_floor,
        is_goods_in_transit: cur.is_goods_in_transit,
        is_consignment: cur.is_consignment,
        partner_code: cur.partner_code,
        project_code: cur.project_code,
      });
      setFeedback({ tone: 'success', text: `Governance gudang ${w.warehouse_code} berhasil disimpan.` });
      void govQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menyimpan governance gudang.' });
    }
  };

  const handleCreateAssembly = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const targetWh = asmForm.warehouse_id || govQ.data?.items?.[0]?.warehouse_id || 0;
      const created = await backofficeApi.createWMSAssembly({
        ...asmForm,
        warehouse_id: targetWh,
        qty_parent: Number(asmForm.qty_parent) || 1,
        items: asmForm.items.filter((i) => i.component_kode_produk.trim() && i.qty_per_parent > 0),
      });
      setAsmModal(false);
      setAsmForm({ warehouse_id: 0, assembly_type: 'ASSEMBLY', parent_kode_produk: '', qty_parent: 1, notes: '', items: [{ component_kode_produk: '', qty_per_parent: 1, scrap_pct: 0, batch_no: '' }] });
      setFeedback({ tone: 'success', text: `Dokumen ${created.assembly_no} berhasil dibuat (DRAFT).` });
      void asmQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal membuat dokumen assembly.' });
    }
  };

  const handlePost = async (asm: WMSAssembly) => {
    setFeedback(null);
    try {
      const posted = await backofficeApi.postWMSAssembly(asm.assembly_id);
      setFeedback({ tone: 'success', text: `Assembly ${posted.assembly_no} diposting — stok induk & komponen telah disesuaikan.` });
      void asmQ.refetch();
      void govQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal memposting assembly.' });
    }
  };

  const warehouses = govQ.data?.items ?? [];
  const assemblies = asmQ.data?.items ?? [];

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      {/* Governance Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
        <div>
          <h2 className="font-bold text-sm text-slate-900 dark:text-white">Tata Kelola Gudang (MRP Nettable, GIT, Floor Stock &amp; Konsinyasi)</h2>
          <p className="text-[11px] text-slate-500">Flag wajib agar kalkulasi ATP, WMS &amp; MRP Netting (Fase 7E) akurat tanpa mencampur stok transit atau karantina.</p>
        </div>
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-[11px]">
            <thead className="bg-slate-50 dark:bg-slate-800 text-left">
              <tr>
                <th className="px-3 py-2">Gudang</th>
                <th className="px-2 py-2 text-center">MRP Nettable</th>
                <th className="px-2 py-2 text-center">Prod. Floor</th>
                <th className="px-2 py-2 text-center">In-Transit</th>
                <th className="px-2 py-2 text-center">Konsinyasi</th>
                <th className="px-2 py-2">Partner Code</th>
                <th className="px-2 py-2">Project Code</th>
                <th className="px-2 py-2 text-right">SKU / Qty</th>
                <th className="px-2 py-2 text-right">Simpan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {warehouses.map((w) => {
                const cur = getRow(w);
                return (
                  <tr key={w.warehouse_id}>
                    <td className="px-3 py-2">
                      <div className="font-mono font-bold">{w.warehouse_code}</div>
                      <div className="text-slate-500">{w.warehouse_name} ({w.warehouse_type})</div>
                    </td>
                    <td className="px-2 py-2 text-center"><input type="checkbox" checked={cur.is_mrp_nettable} onChange={(e) => patchRow(w, { is_mrp_nettable: e.target.checked })} /></td>
                    <td className="px-2 py-2 text-center"><input type="checkbox" checked={cur.is_production_floor} onChange={(e) => patchRow(w, { is_production_floor: e.target.checked })} /></td>
                    <td className="px-2 py-2 text-center"><input type="checkbox" checked={cur.is_goods_in_transit} onChange={(e) => patchRow(w, { is_goods_in_transit: e.target.checked })} /></td>
                    <td className="px-2 py-2 text-center"><input type="checkbox" checked={cur.is_consignment} onChange={(e) => patchRow(w, { is_consignment: e.target.checked })} /></td>
                    <td className="px-2 py-2"><input value={cur.partner_code} onChange={(e) => patchRow(w, { partner_code: e.target.value })} placeholder="-" className="w-24 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" /></td>
                    <td className="px-2 py-2"><input value={cur.project_code} onChange={(e) => patchRow(w, { project_code: e.target.value })} placeholder="-" className="w-24 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" /></td>
                    <td className="px-2 py-2 text-right font-mono">{w.active_sku_count} / {w.total_stock_qty}</td>
                    <td className="px-2 py-2 text-right">{canInv && perms.canEdit && <CrudButton variant="indigoSoft" size="xs" icon="save" onClick={() => saveGovernance(w)}>Simpan</CrudButton>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* WMS Assembly / Disassembly */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">Assembly / Kitting &amp; Disassembly Gudang</h2>
            <p className="text-[11px] text-slate-500">Rakit beberapa SKU komponen menjadi produk paket/set (atau bongkar kembali) lengkap dengan scrap % dan mutasi lot otomatis.</p>
          </div>
          {canInv && perms.canAdd && (
            <CrudButton variant="primary" icon="add" onClick={() => setAsmModal(true)}>Buat Assembly</CrudButton>
          )}
        </div>

        {assemblies.length === 0 ? (
          <EmptyState icon="product" title="Belum ada transaksi assembly" description="Klik Buat Assembly untuk merakit paket stok gudang." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr>
                  <th className="px-3 py-2">No. Dokumen</th>
                  <th className="px-3 py-2">Tipe</th>
                  <th className="px-3 py-2">Produk Induk</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">Total HPP</th>
                  <th className="px-3 py-2 text-center">Status</th>
                  <th className="px-3 py-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {assemblies.map((a) => (
                  <tr key={a.assembly_id}>
                    <td className="px-3 py-2 font-mono font-bold">{a.assembly_no}<div className="font-sans font-normal text-slate-500">{a.assembly_date} • {a.warehouse_name}</div></td>
                    <td className="px-3 py-2"><StatusBadge tone={a.assembly_type === 'ASSEMBLY' ? 'indigo' : 'amber'} label={a.assembly_type} /></td>
                    <td className="px-3 py-2"><span className="font-mono font-semibold">{a.parent_kode_produk}</span> — {a.parent_nama_produk}</td>
                    <td className="px-3 py-2 text-right font-mono">{a.qty_parent}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatCurrency(a.total_cost)}</td>
                    <td className="px-3 py-2 text-center"><StatusBadge status={a.status} /></td>
                    <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                      {a.status === 'DRAFT' && canInv && perms.canEdit && (
                        <CrudButton variant="success" size="xs" icon="check" onClick={() => handlePost(a)}>Posting</CrudButton>
                      )}
                      <CrudButton
                        variant="secondary"
                        size="xs"
                        icon="print"
                        onClick={async () => {
                          const full = await backofficeApi.getWMSAssembly(a.assembly_id);
                          onPrintAssembly(full);
                        }}
                      >
                        Cetak
                      </CrudButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ModalDialog open={asmModal} onClose={() => setAsmModal(false)} title="Buat Dokumen Assembly / Disassembly" icon="product" size="lg">
        <form onSubmit={handleCreateAssembly} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <select value={asmForm.warehouse_id} onChange={(e) => setAsmForm({ ...asmForm, warehouse_id: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2">
              {warehouses.map((w) => <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_name}</option>)}
            </select>
            <select value={asmForm.assembly_type} onChange={(e) => setAsmForm({ ...asmForm, assembly_type: e.target.value as 'ASSEMBLY' | 'DISASSEMBLY' })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2">
              <option value="ASSEMBLY">ASSEMBLY (Rakit)</option>
              <option value="DISASSEMBLY">DISASSEMBLY (Bongkar)</option>
            </select>
            <input required value={asmForm.parent_kode_produk} onChange={(e) => setAsmForm({ ...asmForm, parent_kode_produk: e.target.value })} placeholder="SKU Induk / Paket" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono" />
            <input type="number" min={1} value={asmForm.qty_parent} onChange={(e) => setAsmForm({ ...asmForm, qty_parent: Number(e.target.value) })} placeholder="Qty Induk" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between font-bold">
              <span>Komponen</span>
              <CrudButton variant="secondary" size="xs" icon="add" onClick={() => setAsmForm({ ...asmForm, items: [...asmForm.items, { component_kode_produk: '', qty_per_parent: 1, scrap_pct: 0, batch_no: '' }] })}>Baris</CrudButton>
            </div>
            {asmForm.items.map((it, idx) => (
              <div key={idx} className="grid grid-cols-4 gap-2">
                <input required value={it.component_kode_produk} onChange={(e) => {
                  const next = [...asmForm.items];
                  next[idx] = { ...it, component_kode_produk: e.target.value };
                  setAsmForm({ ...asmForm, items: next });
                }} placeholder="SKU Komponen" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono" />
                <input type="number" min={0.01} step="0.01" value={it.qty_per_parent} onChange={(e) => {
                  const next = [...asmForm.items];
                  next[idx] = { ...it, qty_per_parent: Number(e.target.value) };
                  setAsmForm({ ...asmForm, items: next });
                }} placeholder="Qty/Set" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
                <input type="number" min={0} step="0.1" value={it.scrap_pct} onChange={(e) => {
                  const next = [...asmForm.items];
                  next[idx] = { ...it, scrap_pct: Number(e.target.value) };
                  setAsmForm({ ...asmForm, items: next });
                }} placeholder="Scrap %" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
                <input value={it.batch_no} onChange={(e) => {
                  const next = [...asmForm.items];
                  next[idx] = { ...it, batch_no: e.target.value };
                  setAsmForm({ ...asmForm, items: next });
                }} placeholder="Batch (opsional)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5" />
              </div>
            ))}
          </div>
          <input value={asmForm.notes} onChange={(e) => setAsmForm({ ...asmForm, notes: e.target.value })} placeholder="Catatan" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          <div className="flex justify-end gap-2 pt-2">
            <CrudButton variant="secondary" onClick={() => setAsmModal(false)}>Batal</CrudButton>
            <CrudButton variant="primary" icon="save" type="submit">Simpan Draft</CrudButton>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
