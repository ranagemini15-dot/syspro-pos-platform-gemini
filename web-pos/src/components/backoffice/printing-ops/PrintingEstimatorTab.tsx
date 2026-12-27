import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import {
  backofficeApi,
  type PrintEstimate,
  type PrintEstimateCompInput,
  type PrintEstimatePreview,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { CrudButton, EmptyState, FeedbackAlert, StatCard, StatCardGrid, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintEstimate: (e: PrintEstimate) => void;
}

const DEFAULT_COMPS: PrintEstimateCompInput[] = [
  { comp_type: 'ISI', comp_name: 'Isi HVS 70gr', pages: 160, imposition_up: 16, colors_front: 1, colors_back: 1, insheet_pct: 5, paper_unit_price: 950, plate_unit_cost: 55000, machine_bop_btkl: 2200000, finishing_cost: 0 },
  { comp_type: 'COVER', comp_name: 'Cover AC 260gr', pages: 0, imposition_up: 4, colors_front: 4, colors_back: 0, insheet_pct: 8, paper_unit_price: 3200, plate_unit_cost: 55000, machine_bop_btkl: 450000, finishing_cost: 0 },
  { comp_type: 'FINISHING', comp_name: 'Laminasi Doft & Lem Panas', pages: 0, imposition_up: 1, colors_front: 0, colors_back: 0, insheet_pct: 0, paper_unit_price: 0, plate_unit_cost: 0, machine_bop_btkl: 0, finishing_cost: 1800000 },
];

export function PrintingEstimatorTab({ onPrintEstimate }: Props) {
  const perms = useCurrentMenuAccess();
  const canInv = perms.hasPermission('can_manage_inventory');
  const [title, setTitle] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [oplah, setOplah] = useState(1000);
  const [bindingType, setBindingType] = useState('SOFTCOVER');
  const [marginPct, setMarginPct] = useState(25);
  const [comps, setComps] = useState<PrintEstimateCompInput[]>(DEFAULT_COMPS);
  const [preview, setPreview] = useState<PrintEstimatePreview | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const listQ = useQuery({ queryKey: ['prn-estimates'], queryFn: backofficeApi.listPrintEstimates });
  const papersQ = useQuery({ queryKey: ['prn-papers-feed'], queryFn: backofficeApi.listPrnPapers });
  const platesQ = useQuery({ queryKey: ['prn-plates-feed'], queryFn: backofficeApi.listPrnPlates });
  const finsQ = useQuery({ queryKey: ['prn-fins-feed'], queryFn: backofficeApi.listPrnFinishings });
  const estimates = listQ.data?.items ?? [];

  const applyPaperRate = (paperId: number) => {
    const p = (papersQ.data?.items ?? []).find((x) => x.paper_id === paperId);
    if (!p) return;
    setComps((prev) => prev.map((c) => (c.comp_type === 'ISI' ? { ...c, comp_name: p.paper_name, paper_unit_price: p.price_per_sheet } : c)));
    setFeedback({ tone: 'success', text: `Tarif kertas "${p.paper_name}" diterapkan ke komponen ISI.` });
  };
  const applyPlateRate = (plateId: number) => {
    const p = (platesQ.data?.items ?? []).find((x) => x.plate_id === plateId);
    if (!p) return;
    setComps((prev) => prev.map((c) => (c.comp_type === 'ISI' || c.comp_type === 'COVER' ? { ...c, plate_unit_cost: p.plate_cost } : c)));
    setFeedback({ tone: 'success', text: `Tarif plate "${p.plate_name}" diterapkan ke komponen ISI/COVER.` });
  };
  const applyFinRate = (finId: number) => {
    const f = (finsQ.data?.items ?? []).find((x) => x.fin_id === finId);
    if (!f) return;
    const total = Math.max(f.min_charge, f.unit_cost * (Number(oplah) || 1));
    setComps((prev) => prev.map((c) => (c.comp_type === 'FINISHING' ? { ...c, comp_name: f.fin_name, finishing_cost: total } : c)));
    setFeedback({ tone: 'success', text: `Tarif finishing "${f.fin_name}" (${formatCurrency(total)}) diterapkan.` });
  };

  const updateComp = (idx: number, patch: Partial<PrintEstimateCompInput>) =>
    setComps((prev) => prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)));

  const handlePreview = async () => {
    setFeedback(null);
    try {
      const res = await backofficeApi.previewPrintEstimate({ oplah: Number(oplah), margin_pct: Number(marginPct), components: comps });
      setPreview(res);
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menghitung estimasi.' });
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const saved = await backofficeApi.createPrintEstimate({
        book_title: title,
        customer_name: customerName,
        oplah: Number(oplah),
        binding_type: bindingType,
        margin_pct: Number(marginPct),
        components: comps,
      });
      setTitle('');
      setPreview(saved);
      setFeedback({ tone: 'success', text: `Estimasi ${saved.estimate_no} tersimpan — HPP/buku ${formatCurrency(saved.hpp_per_copy)}.` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menyimpan estimasi.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      <form onSubmit={handleSave} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">Kalkulator Estimasi Biaya Cetak Buku (Modular)</h2>
            <p className="text-[11px] text-slate-500">Pengganti modern tabel 100+ kolom `calc_mstr`: susun komponen ISI, COVER, SISIPAN, KARTON, FINISHING &amp; OUTSOURCE.</p>
          </div>
          <div className="flex gap-2">
            <CrudButton variant="secondary" icon="sparkles" onClick={handlePreview}>Hitung Preview</CrudButton>
            {canInv && perms.canAdd && <CrudButton variant="primary" icon="save" type="submit">Simpan Estimasi</CrudButton>}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Judul Buku / Proyek Cetak" className="md:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Nama Pelanggan" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          <input type="number" min={1} value={oplah} onChange={(e) => setOplah(Number(e.target.value))} placeholder="Oplah (ex)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
          <div className="flex gap-1">
            <select value={bindingType} onChange={(e) => setBindingType(e.target.value)} className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-[11px]">
              {['SOFTCOVER', 'HARDCOVER', 'STAPLE', 'SPIRAL', 'BOARD_BOOK', 'OTHER'].map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <input type="number" min={0} value={marginPct} onChange={(e) => setMarginPct(Number(e.target.value))} title="Margin %" className="w-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-[11px]" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-indigo-200 dark:border-indigo-900 bg-indigo-50/40 dark:bg-indigo-950/20 px-3 py-2 text-[11px]">
          <span className="font-semibold text-indigo-700 dark:text-indigo-300">Isi Cepat dari Master Tarif:</span>
          <select defaultValue="" onChange={(e) => { if (e.target.value) applyPaperRate(Number(e.target.value)); e.target.value = ''; }} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px]">
            <option value="">+ Kertas (ISI)</option>
            {(papersQ.data?.items ?? []).map((p) => <option key={p.paper_id} value={p.paper_id}>{p.paper_name} ({formatCurrency(p.price_per_sheet)})</option>)}
          </select>
          <select defaultValue="" onChange={(e) => { if (e.target.value) applyPlateRate(Number(e.target.value)); e.target.value = ''; }} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px]">
            <option value="">+ Plate CTP</option>
            {(platesQ.data?.items ?? []).map((p) => <option key={p.plate_id} value={p.plate_id}>{p.plate_name} ({formatCurrency(p.plate_cost)})</option>)}
          </select>
          <select defaultValue="" onChange={(e) => { if (e.target.value) applyFinRate(Number(e.target.value)); e.target.value = ''; }} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px]">
            <option value="">+ Finishing</option>
            {(finsQ.data?.items ?? []).map((f) => <option key={f.fin_id} value={f.fin_id}>{f.fin_name} ({formatCurrency(f.unit_cost)}/ex)</option>)}
          </select>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-[11px]">
            <thead className="bg-slate-50 dark:bg-slate-800 text-left">
              <tr>
                <th className="px-2 py-1.5">Tipe</th>
                <th className="px-2 py-1.5">Nama Komponen</th>
                <th className="px-2 py-1.5 w-16">Hal</th>
                <th className="px-2 py-1.5 w-16">Up</th>
                <th className="px-2 py-1.5 w-20">W/F-B</th>
                <th className="px-2 py-1.5 w-20">Insh%</th>
                <th className="px-2 py-1.5 w-24">Harga Plano</th>
                <th className="px-2 py-1.5 w-24">Harga Plate</th>
                <th className="px-2 py-1.5 w-24">BOP/BTKL</th>
                <th className="px-2 py-1.5 w-24">Finishing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {comps.map((c, idx) => (
                <tr key={idx}>
                  <td className="px-1.5 py-1.5">
                    <select value={c.comp_type} onChange={(e) => updateComp(idx, { comp_type: e.target.value as PrintEstimateCompInput['comp_type'] })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1 py-1 text-[10px]">
                      {['ISI', 'COVER', 'SISIPAN', 'KARTON', 'FINISHING', 'OUTSOURCE'].map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </td>
                  <td className="px-1.5 py-1.5"><input value={c.comp_name} onChange={(e) => updateComp(idx, { comp_name: e.target.value })} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-1" /></td>
                  <td className="px-1.5 py-1.5"><input type="number" value={c.pages} onChange={(e) => updateComp(idx, { pages: Number(e.target.value) })} className="w-14 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1 py-1" /></td>
                  <td className="px-1.5 py-1.5"><input type="number" value={c.imposition_up} onChange={(e) => updateComp(idx, { imposition_up: Number(e.target.value) })} className="w-14 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1 py-1" /></td>
                  <td className="px-1.5 py-1.5 flex gap-1">
                    <input type="number" value={c.colors_front} onChange={(e) => updateComp(idx, { colors_front: Number(e.target.value) })} className="w-9 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1 py-1" />
                    <input type="number" value={c.colors_back} onChange={(e) => updateComp(idx, { colors_back: Number(e.target.value) })} className="w-9 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1 py-1" />
                  </td>
                  <td className="px-1.5 py-1.5"><input type="number" value={c.insheet_pct} onChange={(e) => updateComp(idx, { insheet_pct: Number(e.target.value) })} className="w-14 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1 py-1" /></td>
                  <td className="px-1.5 py-1.5"><input type="number" value={c.paper_unit_price} onChange={(e) => updateComp(idx, { paper_unit_price: Number(e.target.value) })} className="w-20 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1 py-1" /></td>
                  <td className="px-1.5 py-1.5"><input type="number" value={c.plate_unit_cost} onChange={(e) => updateComp(idx, { plate_unit_cost: Number(e.target.value) })} className="w-20 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1 py-1" /></td>
                  <td className="px-1.5 py-1.5"><input type="number" value={c.machine_bop_btkl} onChange={(e) => updateComp(idx, { machine_bop_btkl: Number(e.target.value) })} className="w-24 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1 py-1" /></td>
                  <td className="px-1.5 py-1.5"><input type="number" value={c.finishing_cost} onChange={(e) => updateComp(idx, { finishing_cost: Number(e.target.value) })} className="w-24 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1 py-1" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <CrudButton
          variant="ghost"
          size="xs"
          icon="add"
          onClick={() => setComps([...comps, { comp_type: 'SISIPAN', comp_name: 'Sisipan Art Paper', pages: 8, imposition_up: 16, colors_front: 4, colors_back: 4, insheet_pct: 5, paper_unit_price: 2000, plate_unit_cost: 55000, machine_bop_btkl: 0, finishing_cost: 0 }])}
        >
          Tambah Komponen
        </CrudButton>
      </form>

      {preview && (
        <StatCardGrid cols={4}>
          <StatCard label="Total Bahan & Plate" value={formatCurrency(preview.total_material_cost + preview.total_plate_cost)} icon="product" tone="sky" />
          <StatCard label="BOP / BTKL & Finishing" value={formatCurrency(preview.total_print_labor_bop + preview.total_finishing_outsource)} icon="settings" tone="violet" />
          <StatCard label="HPP / Eksemplar" value={formatCurrency(preview.hpp_per_copy)} subtitle={`Total ${formatCurrency(preview.total_hpp)}`} icon="finance" tone="indigo" />
          <StatCard label="Saran Harga Jual / Ex" value={formatCurrency(preview.suggested_price_per_copy)} subtitle={`Margin ${preview.margin_pct}%`} icon="success" tone="emerald" />
        </StatCardGrid>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
        <div className="font-bold text-sm text-slate-900 dark:text-white">Riwayat Estimasi Cetak</div>
        {estimates.length === 0 ? (
          <EmptyState icon="print" title="Belum ada estimasi cetak" description="Isi komponen di atas lalu klik Simpan Estimasi." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr>
                  <th className="px-3 py-2">No. Estimasi</th>
                  <th className="px-3 py-2">Judul Buku</th>
                  <th className="px-3 py-2 text-right">Oplah</th>
                  <th className="px-3 py-2 text-right">HPP / Ex</th>
                  <th className="px-3 py-2 text-right">Harga Jual / Ex</th>
                  <th className="px-3 py-2 text-center">Status</th>
                  <th className="px-3 py-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {estimates.map((e) => (
                  <tr key={e.estimate_id}>
                    <td className="px-3 py-2 font-mono font-bold">{e.estimate_no}<div className="font-sans font-normal text-slate-500">{e.estimate_date}</div></td>
                    <td className="px-3 py-2"><div className="font-semibold">{e.book_title}</div><div className="text-slate-500">{e.converted_sq_no ? `SQ: ${e.converted_sq_no}` : e.binding_type}</div></td>
                    <td className="px-3 py-2 text-right font-mono">{e.oplah}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatCurrency(e.hpp_per_copy)}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-emerald-600">{formatCurrency(e.suggested_price_per_copy)}</td>
                    <td className="px-3 py-2 text-center"><StatusBadge status={e.status} label={e.status} /></td>
                    <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                      {e.status === 'DRAFT' && perms.isAdmin && perms.canEdit && <CrudButton variant="indigoSoft" size="xs" onClick={async () => { await backofficeApi.approvePrintEstimate(e.estimate_id); void listQ.refetch(); }}>Approve</CrudButton>}
                      {e.status !== 'CONVERTED_SQ' && e.status !== 'CANCELLED' && canInv && perms.canEdit && (
                        <CrudButton variant="success" size="xs" icon="next" onClick={async () => {
                          try {
                            const conv = await backofficeApi.convertPrintEstimateToSQ(e.estimate_id);
                            setFeedback({ tone: 'success', text: `Estimasi ${conv.estimate_no} dikonversi ke ${conv.converted_sq_no}!` });
                            void listQ.refetch();
                          } catch (err) {
                            setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal konversi ke SQ.' });
                          }
                        }}>Ke SQ</CrudButton>
                      )}
                      <CrudButton variant="secondary" size="xs" icon="print" onClick={async () => onPrintEstimate(await backofficeApi.getPrintEstimate(e.estimate_id))}>Cetak</CrudButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
