import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi } from '../../../lib/backofficeApi';
import { DocumentCommentPanel } from '../../common/DocumentCommentPanel';
import { CrudButton, EmptyState, FeedbackAlert, ModalDialog, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

export function DMSRevisionsTab() {
  const perms = useCurrentMenuAccess();
  const canInv = perms.hasPermission('can_manage_inventory');
  const [catFilter, setCatFilter] = useState('');
  const [selectedDocId, setSelectedDocId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [revOpen, setRevOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [docForm, setDocForm] = useState({
    doc_category: 'SOP',
    title: '',
    linked_doc_type: '',
    linked_doc_no: '',
    owner_name: '',
    change_summary: 'Rilis awal v1',
    media_uuid: '',
    file_name: '',
  });
  const [revForm, setRevForm] = useState({
    change_summary: '',
    media_uuid: '',
    file_name: '',
  });

  const listQ = useQuery({
    queryKey: ['dms-docs', catFilter],
    queryFn: () => backofficeApi.listDMSDocuments(catFilter || undefined),
  });
  const detailQ = useQuery({
    queryKey: ['dms-doc-detail', selectedDocId],
    queryFn: () => backofficeApi.getDMSDocument(selectedDocId!),
    enabled: selectedDocId !== null,
  });

  const docs = listQ.data?.items ?? [];
  const activeDoc = detailQ.data;

  const handleCreateDoc = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const created = await backofficeApi.createDMSDocument(docForm);
      setCreateOpen(false);
      setSelectedDocId(created.doc_id);
      setDocForm({
        doc_category: 'SOP',
        title: '',
        linked_doc_type: '',
        linked_doc_no: '',
        owner_name: '',
        change_summary: 'Rilis awal v1',
        media_uuid: '',
        file_name: '',
      });
      setFeedback({ tone: 'success', text: `Dokumen DMS ${created.doc_no} berhasil didaftarkan.` });
      void listQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal membuat dokumen DMS.' });
    }
  };

  const handleAddRev = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedDocId) return;
    setFeedback(null);
    try {
      const updated = await backofficeApi.addDMSRevision(selectedDocId, revForm);
      setRevOpen(false);
      setRevForm({ change_summary: '', media_uuid: '', file_name: '' });
      setFeedback({ tone: 'success', text: `Revisi v${updated.current_rev_no} berhasil ditambahkan ke ${updated.doc_no}.` });
      void detailQ.refetch();
      void listQ.refetch();
    } catch (err) {
      setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal menambah revisi.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && (
        <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>
          {feedback.text}
        </FeedbackAlert>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-sm">Document Management System (DMS) &amp; Revision Control</h2>
            <p className="text-[11px] text-slate-500">
              Registrasi SOP, kontrak, spesifikasi teknis &amp; gambar kerja dengan riwayat revisi terversi dan thread catatan terintegrasi.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
            >
              <option value="">Semua Kategori</option>
              <option value="SOP">SOP</option>
              <option value="CONTRACT">Kontrak</option>
              <option value="SPEC">Spesifikasi</option>
              <option value="DRAWING">Desain / Layout</option>
              <option value="LEGAL">Legal / Perizinan</option>
              <option value="GENERAL">Umum</option>
            </select>
            {canInv && perms.canAdd && (
              <CrudButton variant="primary" icon="add" onClick={() => setCreateOpen(true)}>
                Dokumen Baru
              </CrudButton>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-2">
          <div className="space-y-2 max-h-[540px] overflow-y-auto">
            {docs.length === 0 ? (
              <EmptyState icon="inventory" title="Belum ada dokumen DMS" description="Klik Dokumen Baru untuk memulai arsip terkontrol." />
            ) : (
              docs.map((d) => (
                <button
                  key={d.doc_id}
                  type="button"
                  onClick={() => setSelectedDocId(d.doc_id)}
                  className={`w-full text-left rounded-xl border p-3 transition space-y-1 ${
                    selectedDocId === d.doc_id
                      ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">{d.doc_no}</span>
                    <StatusBadge status={d.status} label={`Rev v${d.current_rev_no}`} tone="sky" />
                  </div>
                  <div className="font-semibold text-slate-800 dark:text-slate-100">{d.title}</div>
                  <div className="text-[10px] text-slate-500">
                    {d.doc_category} {d.owner_name ? `• PIC: ${d.owner_name}` : ''}
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="lg:col-span-2 space-y-4">
            {!activeDoc ? (
              <EmptyState icon="search" title="Pilih Dokumen DMS" description="Pilih dokumen di kiri untuk melihat riwayat revisi dan catatan diskusi." />
            ) : (
              <>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-sm">{activeDoc.doc_no}</span>
                        <StatusBadge status={activeDoc.status} label={activeDoc.status} />
                        <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold">
                          {activeDoc.doc_category}
                        </span>
                      </div>
                      <h3 className="font-bold text-sm mt-1">{activeDoc.title}</h3>
                      {activeDoc.linked_doc_no && (
                        <p className="text-[11px] text-slate-500">
                          Terkait: {activeDoc.linked_doc_type} #{activeDoc.linked_doc_no}
                        </p>
                      )}
                    </div>
                    {canInv && perms.canAdd && (
                      <CrudButton variant="indigoSoft" size="xs" icon="add" onClick={() => setRevOpen(true)}>
                        Tambah Revisi (v{activeDoc.current_rev_no + 1})
                      </CrudButton>
                    )}
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-[11px]">
                      <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                        <tr>
                          <th className="px-3 py-1.5">Rev</th>
                          <th className="px-3 py-1.5">Ringkasan Perubahan</th>
                          <th className="px-3 py-1.5">Berkas / Media</th>
                          <th className="px-3 py-1.5">Tanggal Efektif</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {(activeDoc.revisions ?? []).map((rev) => (
                          <tr key={rev.rev_id}>
                            <td className="px-3 py-2 font-mono font-bold">v{rev.rev_no}</td>
                            <td className="px-3 py-2">{rev.change_summary}<div className="text-[10px] text-slate-400">oleh {rev.created_by || '-'}</div></td>
                            <td className="px-3 py-2 font-mono text-[10px]">
                              {rev.media_uuid ? (
                                <a href={`/api/v1/media/${rev.media_uuid}`} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline">
                                  {rev.file_name || rev.media_uuid}
                                </a>
                              ) : (
                                rev.file_name || '—'
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono text-[10px]">{rev.effective_date}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <DocumentCommentPanel docType="DMS" docId={activeDoc.doc_id} docNo={activeDoc.doc_no} />
              </>
            )}
          </div>
        </div>
      </div>

      <ModalDialog open={createOpen} onClose={() => setCreateOpen(false)} title="Daftarkan Dokumen DMS Baru" icon="add" size="md">
        <form onSubmit={handleCreateDoc} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-semibold">Kategori</label>
              <select value={docForm.doc_category} onChange={(e) => setDocForm({ ...docForm, doc_category: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5">
                <option value="SOP">SOP</option>
                <option value="CONTRACT">Kontrak</option>
                <option value="SPEC">Spesifikasi</option>
                <option value="DRAWING">Desain / Layout</option>
                <option value="LEGAL">Legal / Perizinan</option>
                <option value="GENERAL">Umum</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold">PIC / Owner</label>
              <input value={docForm.owner_name} onChange={(e) => setDocForm({ ...docForm, owner_name: e.target.value })} placeholder="Nama pemilik dokumen" className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
            </div>
          </div>
          <div>
            <label className="text-[11px] font-semibold">Judul Dokumen</label>
            <input required value={docForm.title} onChange={(e) => setDocForm({ ...docForm, title: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input value={docForm.linked_doc_type} onChange={(e) => setDocForm({ ...docForm, linked_doc_type: e.target.value })} placeholder="Tipe Dokumen Terkait (opsional)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
            <input value={docForm.linked_doc_no} onChange={(e) => setDocForm({ ...docForm, linked_doc_no: e.target.value })} placeholder="No. Dokumen Terkait (opsional)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
          </div>
          <div>
            <label className="text-[11px] font-semibold">Ringkasan Revisi Awal</label>
            <input value={docForm.change_summary} onChange={(e) => setDocForm({ ...docForm, change_summary: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input value={docForm.media_uuid} onChange={(e) => setDocForm({ ...docForm, media_uuid: e.target.value })} placeholder="Media UUID (opsional)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
            <input value={docForm.file_name} onChange={(e) => setDocForm({ ...docForm, file_name: e.target.value })} placeholder="Nama file (opsional)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <CrudButton variant="secondary" type="button" onClick={() => setCreateOpen(false)}>Batal</CrudButton>
            <CrudButton variant="primary" type="submit" icon="save">Simpan Dokumen</CrudButton>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog open={revOpen} onClose={() => setRevOpen(false)} title="Tambah Revisi Baru DMS" icon="edit" size="md">
        <form onSubmit={handleAddRev} className="space-y-3 text-xs">
          <div>
            <label className="text-[11px] font-semibold">Ringkasan Perubahan</label>
            <textarea required rows={3} value={revForm.change_summary} onChange={(e) => setRevForm({ ...revForm, change_summary: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input value={revForm.media_uuid} onChange={(e) => setRevForm({ ...revForm, media_uuid: e.target.value })} placeholder="Media UUID (opsional)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
            <input value={revForm.file_name} onChange={(e) => setRevForm({ ...revForm, file_name: e.target.value })} placeholder="Nama file (opsional)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <CrudButton variant="secondary" type="button" onClick={() => setRevOpen(false)}>Batal</CrudButton>
            <CrudButton variant="primary" type="submit" icon="save">Rilis Revisi</CrudButton>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
