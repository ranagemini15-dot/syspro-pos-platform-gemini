import { lazy, Suspense, useCallback, useState } from 'react';
import type { PaperFormat, PrintableDocument } from '../lib/documentPrintStandard';

const PrintDocumentViewer = lazy(() =>
  import('../components/common/PrintDocumentViewer').then((m) => ({
    default: m.PrintDocumentViewer,
  })),
);

interface PrintStudioState {
  docs: PrintableDocument[];
  defaultPaper?: PaperFormat;
}

/**
 * Reusable React hook for opening the unified SYSPro Document Print Studio
 * from any Backoffice, SCM, Report, or B2B Supplier Portal component without
 * duplicating lazy-loading, Suspense, or modal state boilerplate.
 */
export function useDocumentPrintStudio() {
  const [state, setState] = useState<PrintStudioState | null>(null);

  const openPrintStudio = useCallback(
    (docOrDocs: PrintableDocument | PrintableDocument[], opts?: { defaultPaper?: PaperFormat }) => {
      const docs = Array.isArray(docOrDocs) ? docOrDocs : [docOrDocs];
      if (docs.length === 0) return;
      setState({ docs, defaultPaper: opts?.defaultPaper });
    },
    [],
  );

  const closePrintStudio = useCallback(() => setState(null), []);

  const PrintStudioPortal = state ? (
    <Suspense fallback={null}>
      <PrintDocumentViewer
        open
        documents={state.docs}
        defaultPaper={state.defaultPaper}
        onClose={closePrintStudio}
      />
    </Suspense>
  ) : null;

  return {
    openPrintStudio,
    closePrintStudio,
    isPrintStudioOpen: Boolean(state),
    PrintStudioPortal,
  };
}
