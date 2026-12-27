import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, BarChart3, History, RefreshCw } from 'lucide-react';
import { backofficeApi } from '../../lib/backofficeApi';
import { PrintDocumentViewer } from '../../components/common/PrintDocumentViewer';
import { MenuPermissionBanner, MenuPermissionProvider } from '../../components/common/MenuPermissionScope';
import { ExecutiveOverviewTab } from '../../components/backoffice/bi/ExecutiveOverviewTab';
import { POSATPSyncTab } from '../../components/backoffice/bi/POSATPSyncTab';
import { KPISnapshotsTab } from '../../components/backoffice/bi/KPISnapshotsTab';
import { buildExecutiveBriefPrintDoc } from '../../components/backoffice/bi/executiveBIPrintDocs';
import type { PrintableDocument } from '../../lib/documentPrintStandard';

export function ExecutiveBIHubPage() {
  const qc = useQueryClient();
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = `${today.slice(0, 8)}01`;

  const [tab, setTab] = useState<'overview' | 'sync' | 'snapshots'>('overview');
  const [entityId, setEntityId] = useState<number | undefined>(undefined);
  const [startDate, setStartDate] = useState(monthStart);
  const [endDate, setEndDate] = useState(today);
  const [capturing, setCapturing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);

  const orgQ = useQuery({ queryKey: ['org-hier-bi'], queryFn: () => backofficeApi.orgHierarchy() });
  const ovQ = useQuery({
    queryKey: ['bi-overview', entityId, startDate, endDate],
    queryFn: () => backofficeApi.getExecutiveOverview({ entity_id: entityId, start_date: startDate, end_date: endDate }),
  });

  const handleCapture = async () => {
    setCapturing(true);
    setToast(null);
    try {
      const snap = await backofficeApi.captureKPISnapshot(entityId);
      setToast(`Snapshot KPI ${snap.snapshot_date} berhasil disimpan.`);
      void qc.invalidateQueries({ queryKey: ['bi-snapshots'] });
    } finally {
      setCapturing(false);
    }
  };

  return (
    <MenuPermissionProvider formName="frmExecutiveBI">
    <div className="space-y-4">
      <MenuPermissionBanner />
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/60 p-2.5 text-indigo-600 dark:text-indigo-300">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                Executive BI &amp; POS ↔ ERP ATP Command Center
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pantau KPI lintas modul (POS, B2B O2C, P2P, WMS FEFO, AR/AP, Approval), deteksi peringatan eksekutif, serta sinkronkan ketersediaan stok ATP dari WMS ke kasir POS.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <select
              value={entityId ?? ''}
              onChange={(e) => setEntityId(e.target.value ? Number(e.target.value) : undefined)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-semibold"
            >
              <option value="">Semua Entitas (PT)</option>
              {(orgQ.data?.entities ?? []).map((en) => (
                <option key={en.entity_id} value={en.entity_id}>{en.entity_name}</option>
              ))}
            </select>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="rounded-lg border px-2 py-1.5 bg-white dark:bg-slate-950" />
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="rounded-lg border px-2 py-1.5 bg-white dark:bg-slate-950" />
            <button type="button" onClick={() => void ovQ.refetch()} className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-semibold">
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {toast && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">{toast}</div>
        )}

        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1 text-xs font-bold">
          {[
            { id: 'overview', label: '1. Executive Overview', icon: Activity },
            { id: 'sync', label: '2. POS ↔ WMS ATP Sync', icon: RefreshCw },
            { id: 'snapshots', label: '3. Histori Snapshot KPI', icon: History },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {tab === 'overview' && ovQ.data && (
        <ExecutiveOverviewTab
          data={ovQ.data}
          onCaptureSnapshot={handleCapture}
          onPrintBrief={() => setPrintDocs([buildExecutiveBriefPrintDoc(ovQ.data!)])}
          capturing={capturing}
        />
      )}
      {tab === 'overview' && ovQ.isLoading && (
        <div className="rounded-xl border bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-400">Memuat KPI eksekutif...</div>
      )}
      {tab === 'sync' && <POSATPSyncTab />}
      {tab === 'snapshots' && <KPISnapshotsTab entityId={entityId} onCaptureSnapshot={handleCapture} capturing={capturing} />}

      <PrintDocumentViewer
        open={printDocs !== null}
        documents={printDocs ?? []}
        defaultPaper="A4_LANDSCAPE"
        onClose={() => setPrintDocs(null)}
      />
    </div>
    </MenuPermissionProvider>
  );
}
