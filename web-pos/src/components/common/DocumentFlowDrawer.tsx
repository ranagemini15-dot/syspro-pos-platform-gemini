import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Download, Eye, FileText, GitBranch, Paperclip, X } from 'lucide-react';
import { backofficeApi, getMediaPreviewUrl } from '../../lib/backofficeApi';
import { formatCurrency, formatDateTime } from '../../lib/format';

interface DocumentFlowDrawerProps {
  open: boolean;
  docType: string;
  docId: string;
  docNo?: string;
  onClose: () => void;
}

export function DocumentFlowDrawer({ open, docType, docId, docNo, onClose }: DocumentFlowDrawerProps) {
  const flowQ = useQuery({
    queryKey: ['erp-doc-flow', docType, docId],
    queryFn: () => backofficeApi.getERPDocFlowGraph(docType, docId),
    enabled: open && !!docType && !!docId,
  });

  const attQ = useQuery({
    queryKey: ['erp-doc-attachments', docType, docId],
    queryFn: () =>
      backofficeApi.listERPAttachments({
        module_code: docType,
        source_doc_id: docId,
        limit: 50,
      }),
    enabled: open && !!docType && !!docId,
  });

  if (!open) return null;

  const flow = flowQ.data;
  const attachments = attQ.data ?? [];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-lg flex-col bg-white dark:bg-slate-900 shadow-2xl border-l border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="rounded-lg bg-indigo-50 dark:bg-indigo-950/60 p-2 text-indigo-600 dark:text-indigo-300">
              <GitBranch className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Alur Dokumen &amp; Lampiran Hardcopy
              </h3>
              <p className="text-[11px] font-mono text-slate-500">
                {docType} • {docNo || docId}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6 text-xs">
          {/* Document Flow Graph */}
          <section className="space-y-3">
            <h4 className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <GitBranch className="h-3.5 w-3.5 text-indigo-600" />
              Rantai Dokumen End-to-End
            </h4>
            {flowQ.isLoading ? (
              <div className="text-slate-400">Memuat relasi dokumen...</div>
            ) : (
              <div className="space-y-2.5">
                {flow && flow.upstream.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                      <ArrowUp className="h-3 w-3" /> Dokumen Hulu (Upstream)
                    </div>
                    {flow.upstream.map((n, i) => (
                      <div
                        key={`u-${i}`}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-3 py-2 flex items-center justify-between"
                      >
                        <div>
                          <span className="font-mono font-bold text-slate-700 dark:text-slate-200">{n.doc_type}</span>
                          <span className="mx-2 text-slate-400">•</span>
                          <span className="font-mono">{n.doc_no}</span>
                        </div>
                        <span className="text-[10px] text-slate-400">depth -{n.depth}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="rounded-xl border-2 border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40 px-3.5 py-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
                    Dokumen Aktif
                  </div>
                  <div className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                    {docType} • {docNo || docId}
                  </div>
                </div>

                {flow && flow.downstream.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                      <ArrowDown className="h-3 w-3" /> Dokumen Hilir (Downstream)
                    </div>
                    {flow.downstream.map((n, i) => (
                      <div
                        key={`d-${i}`}
                        className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 px-3 py-2 flex items-center justify-between"
                      >
                        <div>
                          <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">{n.doc_type}</span>
                          <span className="mx-2 text-slate-400">•</span>
                          <span className="font-mono">{n.doc_no}</span>
                        </div>
                        <span className="text-[10px] text-emerald-600">depth +{n.depth}</span>
                      </div>
                    ))}
                  </div>
                )}

                {flow && flow.edges.length > 0 ? (
                  <div className="pt-2 space-y-1">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Detail Relasi</div>
                    {flow.edges.map((e) => (
                      <div
                        key={e.link_id}
                        className="rounded-lg border border-slate-100 dark:border-slate-800 px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2"
                      >
                        <span className="font-mono truncate">
                          {e.source_doc_type}:{e.source_doc_no} → {e.target_doc_type}:{e.target_doc_no}
                        </span>
                        <span className="shrink-0 rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold">
                          {e.link_type}
                        </span>
                        {e.amount > 0 && <span className="shrink-0 font-mono text-slate-600 dark:text-slate-300">{formatCurrency(e.amount)}</span>}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-4 text-center text-slate-400">
                    Belum ada relasi dokumen hulu/hilir yang tercatat.
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Attached Hardcopy Documents */}
          <section className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
            <h4 className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <Paperclip className="h-3.5 w-3.5 text-indigo-600" />
              Lampiran Hardcopy ({attachments.length})
            </h4>
            {attQ.isLoading ? (
              <div className="text-slate-400">Memuat lampiran...</div>
            ) : attachments.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-4 text-center text-slate-400">
                Belum ada file scan / hardcopy terlampir pada dokumen ini.
              </div>
            ) : (
              <div className="space-y-2">
                {attachments.map((a) => (
                  <div
                    key={a.attachment_uuid}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100 truncate">
                        <FileText className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                        <span className="truncate">{a.original_filename}</span>
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {a.provider_type} • {formatDateTime(a.created_at)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <a
                        href={getMediaPreviewUrl(a.attachment_uuid)}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
                        title="Lihat"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </a>
                      <a
                        href={getMediaPreviewUrl(a.attachment_uuid, true)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
                        title="Unduh"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
