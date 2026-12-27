import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi, type FinTaxInvoice } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { CrudButton, EmptyState, FeedbackAlert, ModalDialog, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintTaxInvoice: (ti: FinTaxInvoice) => void;
}

export function TaxInvoiceCoreTaxTab({ onPrintTaxInvoice }: Props) {
  const perms = useCurrentMenuAccess();
  const [seriesModal, setSeriesModal] = useState(false);
  const [issueModal, setIssueModal] = useState(false);
  const [sellerTIN, setSellerTIN] = useState('0123456789012345');
  const [seriesForm, setSeriesForm] = useState({ fiscal_year: new Date().getFullYear(), prefix_code: '010-26', start_no: 1, end_no: 100 });
  const [issueForm, setIssueForm] = useState({ series_id: 0, tx_code: '01', buyer_npwp: '', buyer_name: '', buyer_address: '', dpp_amount: 0, ppn_rate: 11, notes: '' });
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const seriesQ = useQuery({ queryKey: ['com-tax-series'], queryFn: backofficeApi.listTaxSeries });
  const invQ = useQuery({ queryKey: ['com-tax-invoices'], queryFn: () => backofficeApi.listTaxInvoices() });
  const series = seriesQ.data?.items ?? [];
  const invoices = invQ.data?.items ?? [];

  const handleSaveSeries = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await backofficeApi.createTaxSeries({ ...seriesForm, start_no: Number(seriesForm.start_no), end_no: Number(seriesForm.end_no) });
      setSeriesModal(false);
      setFeedback({ tone: 'success', text: 'Rentang Seri Faktur Pajak (NSFP) berhasil disimpan.' });
      void seriesQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menyimpan NSFP.' });
    }
  };

  const handleIssue = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const targetSeries = issueForm.series_id || series[0]?.series_id || 0;
      const ti = await backofficeApi.issueTaxInvoice({ ...issueForm, series_id: targetSeries, dpp_amount: Number(issueForm.dpp_amount), ppn_rate: Number(issueForm.ppn_rate) });
      setIssueModal(false);
      setIssueForm({ series_id: 0, tx_code: '01', buyer_npwp: '', buyer_name: '', buyer_address: '', dpp_amount: 0, ppn_rate: 11, notes: '' });
      setFeedback({ tone: 'success', text: `Faktur Pajak ${ti.tax_invoice_no} berhasil diterbitkan.` });
      void invQ.refetch();
      void seriesQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menerbitkan Faktur Pajak.' });
    }
  };

  const handleExportXML = async () => {
    try {
      await backofficeApi.downloadCoreTaxXML(sellerTIN);
      setFeedback({ tone: 'success', text: 'XML CoreTax DJP berhasil diunduh & ditandai sudah diekspor.' });
      void invQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Gagal ekspor XML CoreTax.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      {/* NSFP Series */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">Master Seri Faktur Pajak (NSFP)</h2>
            <p className="text-[11px] text-slate-500">Alokasi nomor berurutan anti-duplikat untuk Faktur Pajak Normal &amp; Pengganti.</p>
          </div>
          {perms.isAdmin && perms.canAdd && (
            <CrudButton variant="secondary" icon="add" onClick={() => setSeriesModal(true)}>Tambah Rentang NSFP</CrudButton>
          )}
        </div>
        {series.length === 0 ? (
          <EmptyState icon="exportPdf" title="Belum ada NSFP" description="Tambahkan rentang seri Faktur Pajak dari DJP sebelum menerbitkan faktur." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {series.map((s) => (
              <div key={s.series_id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold">{s.prefix_code} ({s.fiscal_year})</span>
                  <StatusBadge tone={s.remaining > 10 ? 'emerald' : 'amber'} label={`Sisa ${s.remaining}`} />
                </div>
                <div className="text-[11px] text-slate-500 font-mono">Rentang: {s.start_no} — {s.end_no} (terakhir: {s.current_no})</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Issued Tax Invoices */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">Daftar Faktur Pajak &amp; Ekspor CoreTax XML</h2>
            <input value={sellerTIN} onChange={(e) => setSellerTIN(e.target.value)} placeholder="NPWP/TIN Penjual (16 digit)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px] font-mono w-44" />
          </div>
          <div className="flex gap-2">
            <CrudButton variant="secondary" icon="export" onClick={handleExportXML}>Download CoreTax XML</CrudButton>
            {perms.isAdmin && perms.canAdd && (
              <CrudButton variant="primary" icon="add" disabled={series.length === 0} onClick={() => setIssueModal(true)}>Terbitkan Faktur</CrudButton>
            )}
          </div>
        </div>

        {invoices.length === 0 ? (
          <EmptyState icon="exportPdf" title="Belum ada Faktur Pajak" description="Klik Terbitkan Faktur untuk membuat Faktur Pajak keluaran baru." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr>
                  <th className="px-3 py-2">No. Faktur Pajak</th>
                  <th className="px-3 py-2">Tanggal</th>
                  <th className="px-3 py-2">Pembeli / NPWP</th>
                  <th className="px-3 py-2 text-right">DPP</th>
                  <th className="px-3 py-2 text-right">PPN</th>
                  <th className="px-3 py-2 text-center">Status</th>
                  <th className="px-3 py-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {invoices.map((ti) => (
                  <tr key={ti.tax_invoice_id}>
                    <td className="px-3 py-2 font-mono font-bold">{ti.tax_invoice_no}</td>
                    <td className="px-3 py-2 font-mono">{ti.invoice_date}</td>
                    <td className="px-3 py-2"><div className="font-semibold">{ti.buyer_name}</div><div className="font-mono text-slate-500">{ti.buyer_npwp || ti.buyer_nik || '-'}</div></td>
                    <td className="px-3 py-2 text-right font-mono">{formatCurrency(ti.dpp_amount)}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold">{formatCurrency(ti.ppn_amount)}</td>
                    <td className="px-3 py-2 text-center"><StatusBadge status={ti.status} label={ti.status} /></td>
                    <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                      {ti.status === 'ISSUED' && perms.isAdmin && (
                        <>
                          {perms.canEdit && <CrudButton variant="warningSoft" size="xs" onClick={async () => { await backofficeApi.replaceTaxInvoice(ti.tax_invoice_id, { notes: 'Faktur Pengganti' }); void invQ.refetch(); }}>Pengganti</CrudButton>}
                          {perms.canDelete && <CrudButton variant="dangerSoft" size="xs" onClick={async () => { await backofficeApi.cancelTaxInvoice(ti.tax_invoice_id, 'Dibatalkan admin'); void invQ.refetch(); }}>Batal</CrudButton>}
                        </>
                      )}
                      <CrudButton variant="secondary" size="xs" icon="print" onClick={() => onPrintTaxInvoice(ti)}>Cetak</CrudButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ModalDialog open={seriesModal} onClose={() => setSeriesModal(false)} title="Tambah Rentang Seri Faktur Pajak (NSFP)" icon="exportPdf" size="sm">
        <form onSubmit={handleSaveSeries} className="space-y-3 text-xs">
          <input type="number" required value={seriesForm.fiscal_year} onChange={(e) => setSeriesForm({ ...seriesForm, fiscal_year: Number(e.target.value) })} placeholder="Tahun Pajak" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
          <input required value={seriesForm.prefix_code} onChange={(e) => setSeriesForm({ ...seriesForm, prefix_code: e.target.value })} placeholder="Prefix (mis. 010-26)" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono" />
          <div className="grid grid-cols-2 gap-2">
            <input type="number" min={1} required value={seriesForm.start_no} onChange={(e) => setSeriesForm({ ...seriesForm, start_no: Number(e.target.value) })} placeholder="Mulai" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
            <input type="number" min={1} required value={seriesForm.end_no} onChange={(e) => setSeriesForm({ ...seriesForm, end_no: Number(e.target.value) })} placeholder="Akhir" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
          </div>
          <div className="flex justify-end gap-2">
            <CrudButton variant="secondary" onClick={() => setSeriesModal(false)}>Batal</CrudButton>
            <CrudButton variant="primary" icon="save" type="submit">Simpan NSFP</CrudButton>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={issueModal} onClose={() => setIssueModal(false)} title="Terbitkan Faktur Pajak Keluaran" icon="exportPdf" size="md">
        <form onSubmit={handleIssue} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <select value={issueForm.series_id} onChange={(e) => setIssueForm({ ...issueForm, series_id: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2">
              {series.map((s) => <option key={s.series_id} value={s.series_id}>{s.prefix_code} (sisa {s.remaining})</option>)}
            </select>
            <input required value={issueForm.tx_code} onChange={(e) => setIssueForm({ ...issueForm, tx_code: e.target.value })} placeholder="Kode Trx (01/04/07)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono" />
          </div>
          <input required value={issueForm.buyer_name} onChange={(e) => setIssueForm({ ...issueForm, buyer_name: e.target.value })} placeholder="Nama Pembeli / PKP" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
          <input value={issueForm.buyer_npwp} onChange={(e) => setIssueForm({ ...issueForm, buyer_npwp: e.target.value })} placeholder="NPWP Pembeli (16 digit)" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono" />
          <div className="grid grid-cols-2 gap-2">
            <input type="number" min={1} required value={issueForm.dpp_amount} onChange={(e) => setIssueForm({ ...issueForm, dpp_amount: Number(e.target.value) })} placeholder="Nilai DPP" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
            <input type="number" min={0} step="0.5" required value={issueForm.ppn_rate} onChange={(e) => setIssueForm({ ...issueForm, ppn_rate: Number(e.target.value) })} placeholder="Tarif PPN (%)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
          </div>
          <div className="flex justify-end gap-2">
            <CrudButton variant="secondary" onClick={() => setIssueModal(false)}>Batal</CrudButton>
            <CrudButton variant="primary" icon="save" type="submit">Terbitkan</CrudButton>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
