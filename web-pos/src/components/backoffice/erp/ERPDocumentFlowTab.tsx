import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { GitBranch, Link2, Trash2 } from 'lucide-react';
import { APIError } from '../../../lib/api';
import { backofficeApi } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { DocumentFlowDrawer } from '../../common/DocumentFlowDrawer';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

const DOC_TYPES = ['PR', 'RFQ', 'PO', 'GRN', 'RTV', 'SQ', 'SO', 'DO', 'CN', 'DN', 'AR_INV', 'AP_BILL', 'CASH_VOUCHER'];
const LINK_TYPES = ['CONVERTED_TO', 'FULFILLED_BY', 'BILLED_BY', 'RETURNED_BY', 'PAID_BY', 'APPROVED_BY', 'INTERCOMPANY_MIRROR', 'RELATED'];

export function ERPDocumentFlowTab() {
  const perms = useCurrentMenuAccess();
  const [searchDocId, setSearchDocId] = useState('');
  const [srcType, setSrcType] = useState('SQ');
  const [srcNo, setSrcNo] = useState('');
  const [dstType, setDstType] = useState('SO');
  const [dstNo, setDstNo] = useState('');
  const [linkType, setLinkType] = useState('CONVERTED_TO');
  const [amount, setAmount] = useState(0);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [drawerTarget, setDrawerTarget] = useState<{ docType: string; docId: string; docNo: string } | null>(null);

  const linksQ = useQuery({
    queryKey: ['erp-doc-links', searchDocId],
    queryFn: () => backofficeApi.listERPDocLinks({ doc_id: searchDocId || undefined, limit: 100 }),
  });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await backofficeApi.createERPDocLink({
        source_doc_type: srcType,
        source_doc_id: srcNo.trim(),
        source_doc_no: srcNo.trim(),
        target_doc_type: dstType,
        target_doc_id: dstNo.trim(),
        target_doc_no: dstNo.trim(),
        link_type: linkType,
        amount: Number(amount) || 0,
      });
      setFeedback({ type: 'ok', text: `Relasi ${srcType}:${srcNo} → ${dstType}:${dstNo} ditambahkan.` });
      setSrcNo('');
      setDstNo('');
      setAmount(0);
      void linksQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal membuat relasi dokumen.' });
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm('Hapus relasi dokumen ini?')) return;
    try {
      await backofficeApi.deleteERPDocLink(id);
      void linksQ.refetch();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menghapus relasi.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && (
        <div className={`rounded-xl border px-4 py-2.5 font-medium ${feedback.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
          {feedback.text}
        </div>
      )}

      {perms.canAdd && (
      <form onSubmit={handleCreate} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="font-bold text-sm flex items-center gap-2">
          <Link2 className="h-4 w-4 text-indigo-600" /> Tambah Relasi Dokumen (Document Flow Link)
        </div>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5">
          <select value={srcType} onChange={(e) => setSrcType(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2">{DOC_TYPES.map((d) => <option key={d}>{d}</option>)}</select>
          <input required value={srcNo} onChange={(e) => setSrcNo(e.target.value)} placeholder="No. Sumber" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono" />
          <select value={linkType} onChange={(e) => setLinkType(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2">{LINK_TYPES.map((l) => <option key={l}>{l}</option>)}</select>
          <select value={dstType} onChange={(e) => setDstType(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2">{DOC_TYPES.map((d) => <option key={d}>{d}</option>)}</select>
          <input required value={dstNo} onChange={(e) => setDstNo(e.target.value)} placeholder="No. Tujuan" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 font-mono" />
          <button type="submit" className="rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3 py-2 font-bold text-white">Simpan Link</button>
        </div>
      </form>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 overflow-x-auto">
        <input
          value={searchDocId}
          onChange={(e) => setSearchDocId(e.target.value)}
          placeholder="Filter nomor dokumen..."
          className="w-64 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 font-mono"
        />
        <table className="w-full text-left">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
            <tr>
              <th className="py-2 pr-3">Sumber</th>
              <th className="py-2 pr-3">Relasi</th>
              <th className="py-2 pr-3">Tujuan</th>
              <th className="py-2 pr-3 text-right">Nominal</th>
              <th className="py-2 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {(linksQ.data ?? []).map((l) => (
              <tr key={l.link_id}>
                <td className="py-2 pr-3 font-mono font-bold">{l.source_doc_type} • {l.source_doc_no}</td>
                <td className="py-2 pr-3"><span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold">{l.link_type}</span></td>
                <td className="py-2 pr-3 font-mono font-bold text-indigo-600">{l.target_doc_type} • {l.target_doc_no}</td>
                <td className="py-2 pr-3 text-right font-mono">{l.amount > 0 ? formatCurrency(l.amount) : '-'}</td>
                <td className="py-2 text-right">
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setDrawerTarget({ docType: l.source_doc_type, docId: l.source_doc_id, docNo: l.source_doc_no })}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 hover:bg-slate-50"
                      title="Lihat Graf"
                    >
                      <GitBranch className="h-3.5 w-3.5" />
                    </button>
                    {perms.isAdmin && perms.canDelete && (
                      <button
                        type="button"
                        onClick={() => void handleDelete(l.link_id)}
                        className="rounded-lg border border-rose-200 dark:border-rose-900 p-1.5 text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!linksQ.isLoading && (linksQ.data ?? []).length === 0 && (
              <tr>
                <td colSpan={5} className="py-6 text-center text-slate-400">Belum ada relasi dokumen tercatat.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <DocumentFlowDrawer
        open={drawerTarget !== null}
        docType={drawerTarget?.docType ?? ''}
        docId={drawerTarget?.docId ?? ''}
        docNo={drawerTarget?.docNo}
        onClose={() => setDrawerTarget(null)}
      />
    </div>
  );
}
