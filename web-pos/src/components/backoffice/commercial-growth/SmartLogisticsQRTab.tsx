import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { APIError } from '../../../lib/api';
import { backofficeApi, type WMSQRLabel } from '../../../lib/backofficeApi';
import { CrudButton, FeedbackAlert, StatusBadge } from '../../ui';
import { useCurrentMenuAccess } from '../../common/MenuPermissionScope';

interface Props {
  onPrintQRLabels: (labels: WMSQRLabel[]) => void;
}

export function SmartLogisticsQRTab({ onPrintQRLabels }: Props) {
  const perms = useCurrentMenuAccess();
  const canInv = perms.hasPermission('can_manage_inventory');
  const [locForm, setLocForm] = useState({ zone_code: 'Z1', aisle_code: 'A1', rack_code: 'R1', bin_code: 'B01', capacity_qty: 100 });
  const [batchType, setBatchType] = useState('LOCATION');
  const [batchRefs, setBatchRefs] = useState('Z1-A1-R1-B01, Z1-A1-R1-B02');
  const [scanCode, setScanCode] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const locsQ = useQuery({ queryKey: ['wms-sub-locs'], queryFn: () => backofficeApi.listSubLocations() });
  const labelsQ = useQuery({ queryKey: ['wms-qr-labels'], queryFn: () => backofficeApi.listQRLabels() });
  const scansQ = useQuery({ queryKey: ['wms-scan-audits'], queryFn: backofficeApi.listScanAuditLogs });
  const labels = labelsQ.data?.items ?? [];

  return (
    <div className="space-y-4 text-xs">
      {feedback && <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>{feedback.text}</FeedbackAlert>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
          <h3 className="font-bold text-sm">Sub-Location Hirarkis (Zona–Lorong–Rak–Bin)</h3>
          {canInv && perms.canAdd && (
            <form onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              try { await backofficeApi.upsertSubLocation(locForm); setFeedback({ tone: 'success', text: 'Sub-lokasi tersimpan.' }); void locsQ.refetch(); }
              catch (err) { setFeedback({ tone: 'error', text: err instanceof APIError ? err.message : 'Gagal.' }); }
            }} className="grid grid-cols-5 gap-1.5">
              <input required placeholder="Zone" value={locForm.zone_code} onChange={(e) => setLocForm({ ...locForm, zone_code: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" />
              <input placeholder="Aisle" value={locForm.aisle_code} onChange={(e) => setLocForm({ ...locForm, aisle_code: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" />
              <input placeholder="Rack" value={locForm.rack_code} onChange={(e) => setLocForm({ ...locForm, rack_code: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" />
              <input required placeholder="Bin" value={locForm.bin_code} onChange={(e) => setLocForm({ ...locForm, bin_code: e.target.value })} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" />
              <CrudButton type="submit" variant="primary" size="xs" icon="add">Simpan</CrudButton>
            </form>
          )}
          <div className="flex flex-wrap gap-1.5">{(locsQ.data?.items ?? []).map((l) => <StatusBadge key={l.sub_loc_id} status={l.full_code} label={l.full_code} tone="sky" />)}</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm">Batch QR Label &amp; Cetak A4</h3>
            {labels.length > 0 && (
              canInv && perms.canEdit
                ? <CrudButton variant="secondary" size="xs" icon="print" onClick={async () => { await backofficeApi.markQRLabelsPrinted(labels.map((x) => x.qr_id)); onPrintQRLabels(labels); void labelsQ.refetch(); }}>Cetak Semua</CrudButton>
                : <CrudButton variant="secondary" size="xs" icon="print" onClick={() => onPrintQRLabels(labels)}>Cetak Semua</CrudButton>
            )}
          </div>
          {canInv && perms.canAdd && (
            <form onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              const refs = batchRefs.split(',').map((s) => s.trim()).filter(Boolean);
              await backofficeApi.generateQRLabelsBatch({ label_type: batchType, ref_codes: refs });
              setFeedback({ tone: 'success', text: `${refs.length} label QR digenerate.` });
              void labelsQ.refetch();
            }} className="flex gap-1.5">
              <select value={batchType} onChange={(e) => setBatchType(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px]"><option value="LOCATION">LOC</option><option value="SKU">SKU</option><option value="PALLET">PLT</option><option value="ASSET">AST</option></select>
              <input required value={batchRefs} onChange={(e) => setBatchRefs(e.target.value)} placeholder="Pisahkan koma..." className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono" />
              <CrudButton type="submit" variant="primary" size="xs" icon="barcode">Generate</CrudButton>
            </form>
          )}
          <div className="flex flex-wrap gap-1">{labels.map((l) => <StatusBadge key={l.qr_id} status={l.qr_code} label={`${l.qr_code} (${l.print_count}x)`} tone="indigo" />)}</div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2.5">
        <h3 className="font-bold text-sm">Log Audit Scan QR / RFID Cepat</h3>
        {canInv && perms.canAdd && (
          <form onSubmit={async (e: FormEvent) => {
            e.preventDefault();
            await backofficeApi.recordScanAuditLog({ qr_code: scanCode, scan_mode: 'QR', scanned_qty: 1 });
            setScanCode('');
            void scansQ.refetch();
          }} className="flex gap-2">
            <input required value={scanCode} onChange={(e) => setScanCode(e.target.value)} placeholder="Scan / ketik kode QR..." className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
            <CrudButton type="submit" variant="primary" size="xs">Catat Scan</CrudButton>
          </form>
        )}
        <div className="text-[11px] text-slate-500">
          {(scansQ.data?.items ?? []).slice(0, 6).map((s) => `${s.qr_code} (${s.scan_mode} • ${s.scanned_qty})`).join(' · ') || 'Belum ada riwayat scan.'}
        </div>
      </div>
    </div>
  );
}
