import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi, type MktSettlementBatch } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { CrudButton, EmptyState, FeedbackAlert, ModalDialog, StatCard, StatCardGrid, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintBatch: (b: MktSettlementBatch) => void;
}

const SAMPLE_CSV = `order_no,order_date,buyer,gross,voucher,shipping,admin_fee,service_fee,pph22
SHP-2612-001,2026-12-20,Ahmad Fauzi,250000,10000,5000,12500,5000,1250
SHP-2612-002,2026-12-21,Siti Aminah,180000,0,0,9000,3600,900`;

export function MarketplaceSettlementTab({ onPrintBatch }: Props) {
  const perms = useCurrentMenuAccess();
  const [modalOpen, setModalOpen] = useState(false);
  const [platform, setPlatform] = useState('SHOPEE');
  const [storeName, setStoreName] = useState('');
  const [periodStart, setPeriodStart] = useState(new Date().toISOString().slice(0, 10));
  const [periodEnd, setPeriodEnd] = useState(new Date().toISOString().slice(0, 10));
  const [csvContent, setCsvContent] = useState(SAMPLE_CSV);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const listQ = useQuery({ queryKey: ['com-mkt-batches'], queryFn: () => backofficeApi.listMktBatches() });
  const batches = listQ.data?.items ?? [];

  const totals = batches.reduce(
    (acc, b) => ({
      gross: acc.gross + b.gross_sales,
      fees: acc.fees + b.total_platform_fees,
      pph: acc.pph + b.total_pph22,
      net: acc.net + b.net_payout,
    }),
    { gross: 0, fees: 0, pph: 0, net: 0 },
  );

  const handleImport = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const b = await backofficeApi.importMktBatchCSV({
        platform,
        store_name: storeName,
        period_start: periodStart,
        period_end: periodEnd,
        csv_content: csvContent,
      });
      setModalOpen(false);
      setStoreName('');
      setFeedback({ tone: 'success', text: `Batch settlement ${b.batch_no} (${b.total_orders} order) berhasil diimpor.` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal impor CSV settlement.' });
    }
  };

  const handlePost = async (b: MktSettlementBatch) => {
    setFeedback(null);
    try {
      const posted = await backofficeApi.postMktBatch(b.batch_id);
      setFeedback({ tone: 'success', text: `Batch ${posted.batch_no} berhasil diposting ke GL${posted.journal_id ? ` (Jurnal #${posted.journal_id})` : ''}.` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal posting settlement.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <StatCardGrid cols={4}>
        <StatCard label="Gross Sales Marketplace" value={formatCurrency(totals.gross)} icon="pos" tone="indigo" />
        <StatCard label="Potongan Fee Platform" value={formatCurrency(totals.fees)} icon="promo" tone="amber" />
        <StatCard label="Total PPh 22" value={formatCurrency(totals.pph)} icon="finance" tone="sky" />
        <StatCard label="Net Payout Diterima" value={formatCurrency(totals.net)} icon="success" tone="emerald" />
      </StatCardGrid>

      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">Batch Settlement Multi-Platform (Shopee / Tokopedia / TikTok / Lazada)</h2>
            <p className="text-[11px] text-slate-500">Normalisasi JSONB tanpa tabel datar 70-kolom per marketplace.</p>
          </div>
          {perms.isAdmin && perms.canAdd && (
            <CrudButton variant="primary" icon="upload" onClick={() => setModalOpen(true)}>Impor CSV Settlement</CrudButton>
          )}
        </div>

        {batches.length === 0 ? (
          <EmptyState icon="pos" title="Belum ada batch settlement" description="Klik Impor CSV Settlement untuk merekonsiliasi dana cair marketplace." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr>
                  <th className="px-3 py-2">Batch &amp; Periode</th>
                  <th className="px-3 py-2">Platform / Toko</th>
                  <th className="px-3 py-2 text-right">Order</th>
                  <th className="px-3 py-2 text-right">Gross</th>
                  <th className="px-3 py-2 text-right">Fee + PPh 22</th>
                  <th className="px-3 py-2 text-right">Net Payout</th>
                  <th className="px-3 py-2 text-center">Status</th>
                  <th className="px-3 py-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {batches.map((b) => (
                  <tr key={b.batch_id}>
                    <td className="px-3 py-2 font-mono font-bold">{b.batch_no}<div className="font-sans font-normal text-slate-500">{b.period_start} s/d {b.period_end}</div></td>
                    <td className="px-3 py-2"><StatusBadge tone="violet" label={b.platform} /> <span className="ml-1 font-semibold">{b.store_name}</span></td>
                    <td className="px-3 py-2 text-right">{b.total_orders}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatCurrency(b.gross_sales)}</td>
                    <td className="px-3 py-2 text-right font-mono text-amber-600">{formatCurrency(b.total_platform_fees + b.total_pph22)}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-emerald-600">{formatCurrency(b.net_payout)}</td>
                    <td className="px-3 py-2 text-center"><StatusBadge status={b.status} /></td>
                    <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                      {b.status !== 'POSTED' && perms.isAdmin && perms.canEdit && <CrudButton variant="success" size="xs" icon="check" onClick={() => handlePost(b)}>Post GL</CrudButton>}
                      <CrudButton variant="secondary" size="xs" icon="print" onClick={async () => onPrintBatch(await backofficeApi.getMktBatch(b.batch_id))}>Cetak</CrudButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ModalDialog open={modalOpen} onClose={() => setModalOpen(false)} title="Impor CSV Settlement Marketplace" icon="upload" size="lg">
        <form onSubmit={handleImport} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <select value={platform} onChange={(e) => setPlatform(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2">
              {['SHOPEE', 'TOKOPEDIA', 'TIKTOK', 'LAZADA', 'BLIBLI', 'OTHER'].map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <input required value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="Nama Toko" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
            <input type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
            <input type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2" />
          </div>
          <textarea rows={7} required value={csvContent} onChange={(e) => setCsvContent(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 font-mono text-[11px]" />
          <div className="flex justify-end gap-2">
            <CrudButton variant="secondary" onClick={() => setModalOpen(false)}>Batal</CrudButton>
            <CrudButton variant="primary" icon="save" type="submit">Impor &amp; Hitung</CrudButton>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
