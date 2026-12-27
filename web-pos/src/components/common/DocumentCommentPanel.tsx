import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MessageSquare, Send } from 'lucide-react';
import { APIError } from '../../lib/api';
import { backofficeApi } from '../../lib/backofficeApi';
import { CrudButton, FeedbackAlert, StatusBadge } from '../ui';

interface DocumentCommentPanelProps {
  docType: string;
  docId: string | number;
  docNo?: string;
  title?: string;
}

export function DocumentCommentPanel({
  docType,
  docId,
  docNo = '',
  title = 'Catatan & Diskusi Dokumen',
}: DocumentCommentPanelProps) {
  const docIdStr = String(docId);
  const [body, setBody] = useState('');
  const [isInternal, setIsInternal] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const commentsQ = useQuery({
    queryKey: ['erp-doc-comments', docType, docIdStr],
    queryFn: () => backofficeApi.listDocComments(docType, docIdStr),
    enabled: Boolean(docType && docIdStr),
  });

  const comments = commentsQ.data?.items ?? [];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = body.trim();
    if (!trimmed) return;
    setSubmitting(true);
    setError(null);
    try {
      await backofficeApi.addDocComment({
        doc_type: docType,
        doc_id: docIdStr,
        doc_no: docNo,
        body: trimmed,
        is_internal: isInternal,
      });
      setBody('');
      void commentsQ.refetch();
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal mengirim catatan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
          <MessageSquare className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
          <span>{title}</span>
          <span className="rounded-full bg-indigo-100 dark:bg-indigo-950 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
            {comments.length}
          </span>
        </div>
        <span className="font-mono text-[10px] text-slate-500">
          {docType} #{docNo || docIdStr}
        </span>
      </div>

      {error && (
        <FeedbackAlert tone="error" onDismiss={() => setError(null)}>
          {error}
        </FeedbackAlert>
      )}

      <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
        {comments.length === 0 ? (
          <p className="py-3 text-center text-[11px] text-slate-400">
            Belum ada catatan pada dokumen ini.
          </p>
        ) : (
          comments.map((c) => (
            <div
              key={c.comment_id}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 space-y-1"
            >
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-slate-800 dark:text-slate-100">{c.author_name}</span>
                  <StatusBadge
                    status={c.is_internal ? 'INTERNAL' : 'PUBLIC'}
                    label={c.is_internal ? 'Internal' : 'Eksternal'}
                    tone={c.is_internal ? 'neutral' : 'sky'}
                  />
                </div>
                <span className="text-slate-400">
                  {new Date(c.created_at).toLocaleString('id-ID')}
                </span>
              </div>
              <p className="whitespace-pre-wrap text-[11px] text-slate-700 dark:text-slate-300">
                {c.body}
              </p>
            </div>
          ))
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-2">
        <textarea
          rows={2}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Tulis catatan audit, alasan revisi, atau tindak lanjut..."
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] focus:border-indigo-500 focus:outline-none"
        />
        <div className="flex items-center justify-between gap-2">
          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={isInternal}
              onChange={(e) => setIsInternal(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            Catatan internal saja
          </label>
          <CrudButton type="submit" variant="primary" size="xs" disabled={submitting || !body.trim()}>
            <Send className="h-3 w-3 mr-1 inline" />
            {submitting ? 'Mengirim...' : 'Kirim Catatan'}
          </CrudButton>
        </div>
      </form>
    </div>
  );
}
