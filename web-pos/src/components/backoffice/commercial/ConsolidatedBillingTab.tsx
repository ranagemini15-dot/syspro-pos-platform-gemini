import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { CrudButton, EmptyState, FeedbackAlert, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

export function ConsolidatedBillingTab() {
  const perms = useCurrentMenuAccess();
  const [selectedDOs, setSelectedDOs] = useState<number[]>([]);
  const [selectedGRNs, setSelectedGRNs] = useState<number[]>([]);
  const [vendorInvNo, setVendorInvNo] = useState('');
  const [billedTotal, setBilledTotal] = useState('');
  const [taxRate, setTaxRate] = useState(11);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const doQ = useQuery({ queryKey: ['com-unbilled-dos'], queryFn: backofficeApi.listUnbilledDOs });
  const grnQ = useQuery({ queryKey: ['com-unbilled-grns'], queryFn: backofficeApi.listUnbilledGRNs });
  const soSchedQ = useQuery({ queryKey: ['com-so-sched'], queryFn: () => backofficeApi.listSOSchedules() });
  const poSchedQ = useQuery({ queryKey: ['com-po-sched'], queryFn: () => backofficeApi.listPOSchedules() });

  const toggleId = (list: number[], id: number, setter: (v: number[]) => void) =>
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const unbilledDOs = doQ.data?.items ?? [];
  const unbilledGRNs = grnQ.data?.items ?? [];
  const grnSum = unbilledGRNs.filter((g) => selectedGRNs.includes(g.grn_id)).reduce((s, g) => s + g.total_cost, 0);
  const ppvPreview = billedTotal ? Number(billedTotal) - grnSum : 0;

  const handleConsolidateAR = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await backofficeApi.consolidateDOsToAR({ do_ids: selectedDOs, tax_rate: taxRate, payment_term_days: 30 });
      setFeedback({ tone: 'success', text: `AR Invoice ${res.invoice_no} berhasil dibuat dari ${res.linked_do_nos.length} DO (${formatCurrency(res.total_amount)}).` });
      setSelectedDOs([]);
      void doQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal konsolidasi DO ke AR Invoice.' });
    } finally {
      setBusy(false);
    }
  };

  const handleConsolidateAP = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await backofficeApi.consolidateGRNsToAP({
        grn_ids: selectedGRNs,
        vendor_invoice_no: vendorInvNo || undefined,
        billed_total: billedTotal ? Number(billedTotal) : undefined,
        tolerance_pct: 2,
        tax_rate: taxRate,
      });
      setFeedback({ tone: 'success', text: `AP Bill ${res.bill_no} (${res.match_status}) berhasil dibuat — PPV: ${formatCurrency(res.ppv_amount)}.` });
      setSelectedGRNs([]);
      setVendorInvNo('');
      setBilledTotal('');
      void grnQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal konsolidasi GRN ke AP Bill.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Multi-DO -> 1 AR Invoice */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-sm text-slate-900 dark:text-white">Multi-DO → 1 AR Invoice</h2>
              <p className="text-[11px] text-slate-500">Centang beberapa Surat Jalan milik pelanggan yang sama untuk digabung dalam 1 tagihan AR.</p>
            </div>
            {perms.isAdmin && perms.canEdit && (
              <CrudButton variant="primary" size="xs" icon="check" loading={busy} disabled={selectedDOs.length === 0} onClick={handleConsolidateAR}>
                Terbitkan AR ({selectedDOs.length})
              </CrudButton>
            )}
          </div>
          {unbilledDOs.length === 0 ? (
            <EmptyState icon="scm" title="Tidak ada DO tertunda" description="Semua Surat Jalan SHIPPED/DELIVERED sudah ditagihkan." />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 max-h-64">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 dark:bg-slate-800 text-left sticky top-0">
                  <tr>
                    <th className="px-2 py-2 w-8" />
                    <th className="px-2 py-2">No. DO</th>
                    <th className="px-2 py-2">Pelanggan</th>
                    <th className="px-2 py-2 text-right">Est. Nilai</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {unbilledDOs.map((d) => (
                    <tr key={d.do_id}>
                      <td className="px-2 py-2"><input type="checkbox" checked={selectedDOs.includes(d.do_id)} onChange={() => toggleId(selectedDOs, d.do_id, setSelectedDOs)} /></td>
                      <td className="px-2 py-2 font-mono font-bold">{d.do_no}<div className="text-[10px] font-normal text-slate-500">{d.do_date}</div></td>
                      <td className="px-2 py-2">{d.customer_name}<div className="font-mono text-[10px] text-slate-400">{d.kode_customer}</div></td>
                      <td className="px-2 py-2 text-right font-mono">{formatCurrency(d.est_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Multi-GRN -> 1 AP Bill (3-Way Match + PPV) */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-sm text-slate-900 dark:text-white">Multi-GRN → 1 AP Bill (3-Way Match PPV)</h2>
              <p className="text-[11px] text-slate-500">Gabung beberapa GRN supplier yang sama; selisih harga otomatis masuk akun `PRC_PPVACC`.</p>
            </div>
            {perms.isAdmin && perms.canEdit && (
              <CrudButton variant="primary" size="xs" icon="check" loading={busy} disabled={selectedGRNs.length === 0} onClick={handleConsolidateAP}>
                Terbitkan AP ({selectedGRNs.length})
              </CrudButton>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input value={vendorInvNo} onChange={(e) => setVendorInvNo(e.target.value)} placeholder="No. Faktur Vendor" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-[11px]" />
            <input type="number" value={billedTotal} onChange={(e) => setBilledTotal(e.target.value)} placeholder={`Tagihan (GRN: ${grnSum})`} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-[11px]" />
            <input type="number" value={taxRate} onChange={(e) => setTaxRate(Number(e.target.value))} placeholder="PPN %" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-[11px]" />
          </div>
          {selectedGRNs.length > 0 && (
            <div className="text-[11px] flex justify-between px-2 py-1 rounded bg-slate-50 dark:bg-slate-800/60">
              <span>Akrual GRN: <strong>{formatCurrency(grnSum)}</strong></span>
              <span className={Math.abs(ppvPreview) > 0.01 ? 'text-amber-600 font-bold' : 'text-emerald-600 font-bold'}>
                PPV: {formatCurrency(ppvPreview)}
              </span>
            </div>
          )}
          {unbilledGRNs.length === 0 ? (
            <EmptyState icon="inventory" title="Tidak ada GRN belum tertagih" description="Semua GRN sudah terhubung ke AP Bill." />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 max-h-56">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 dark:bg-slate-800 text-left sticky top-0">
                  <tr>
                    <th className="px-2 py-2 w-8" />
                    <th className="px-2 py-2">No. GRN</th>
                    <th className="px-2 py-2">Supplier</th>
                    <th className="px-2 py-2 text-right">Nilai GRN</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {unbilledGRNs.map((g) => (
                    <tr key={g.grn_id}>
                      <td className="px-2 py-2"><input type="checkbox" checked={selectedGRNs.includes(g.grn_id)} onChange={() => toggleId(selectedGRNs, g.grn_id, setSelectedGRNs)} /></td>
                      <td className="px-2 py-2 font-mono font-bold">{g.grn_no}<div className="text-[10px] font-normal text-slate-500">{g.grn_date}</div></td>
                      <td className="px-2 py-2">{g.supplier_name}</td>
                      <td className="px-2 py-2 text-right font-mono">{formatCurrency(g.total_cost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Termin Jadwal SO & PO */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2 shadow-sm">
          <div className="font-bold text-sm">Jadwal Termin Pembayaran SO (`sokp`)</div>
          {(soSchedQ.data?.items ?? []).length === 0 ? (
            <p className="text-[11px] text-slate-500">Belum ada termin cicilan/DP SO yang terdaftar.</p>
          ) : (
            (soSchedQ.data?.items ?? []).slice(0, 10).map((s) => (
              <div key={s.schedule_id} className="flex items-center justify-between text-[11px] border-b border-slate-100 dark:border-slate-800 py-1.5">
                <span className="font-mono font-bold">{s.so_no || `SO#${s.so_id}`} #{s.term_seq} ({s.term_type})</span>
                <span>{s.due_date}</span>
                <span className="font-mono">{formatCurrency(s.amount)}</span>
                <StatusBadge status={s.status} />
              </div>
            ))
          )}
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2 shadow-sm">
          <div className="font-bold text-sm">Jadwal Pembayaran / Kirim PO</div>
          {(poSchedQ.data?.items ?? []).length === 0 ? (
            <p className="text-[11px] text-slate-500">Belum ada jadwal termin PO yang terdaftar.</p>
          ) : (
            (poSchedQ.data?.items ?? []).slice(0, 10).map((s) => (
              <div key={s.schedule_id} className="flex items-center justify-between text-[11px] border-b border-slate-100 dark:border-slate-800 py-1.5">
                <span className="font-mono font-bold">{s.po_no || `PO#${s.po_id}`} #{s.term_seq} ({s.schedule_kind})</span>
                <span>{s.due_date}</span>
                <span className="font-mono">{formatCurrency(s.amount)}</span>
                <StatusBadge status={s.status} />
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
