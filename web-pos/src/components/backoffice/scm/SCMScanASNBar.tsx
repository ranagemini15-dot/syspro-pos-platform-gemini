import { lazy, Suspense, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Camera, QrCode, Search, Truck, X } from 'lucide-react';
import { backofficeApi, type ASNShipment } from '../../../lib/backofficeApi';

const CameraBarcodeModal = lazy(() =>
  import('../../CameraBarcodeModal').then((m) => ({ default: m.CameraBarcodeModal })),
);

interface SCMScanASNBarProps {
  activeASN: ASNShipment | null;
  onASNLoaded: (asn: ASNShipment) => void;
  onClearASN: () => void;
}

export function SCMScanASNBar({ activeASN, onASNLoaded, onClearASN }: SCMScanASNBarProps) {
  const [scanInput, setScanInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [scanErr, setScanErr] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);

  const { data: incomingRes } = useQuery({
    queryKey: ['bo-scm-asns-shipped'],
    queryFn: () => backofficeApi.listASNs({ status: 'SHIPPED' }),
    staleTime: 20_000,
  });
  const incomingASNs = incomingRes?.items ?? [];

  const handleLookup = async (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean) return;
    setLoading(true);
    setScanErr(null);
    try {
      const asn = await backofficeApi.lookupASNByCode(clean);
      if (asn.status === 'CANCELLED' || asn.status === 'RECEIVED') {
        setScanErr(`e-Surat Jalan ${asn.asn_no} berstatus ${asn.status} dan tidak dapat diterima lagi.`);
        return;
      }
      onASNLoaded(asn);
      setScanInput('');
    } catch (e) {
      setScanErr(e instanceof Error ? e.message : 'QR / No. ASN tidak ditemukan.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-xl border border-sky-200 dark:border-sky-800/80 bg-sky-50/70 dark:bg-sky-950/30 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-extrabold text-sky-900 dark:text-sky-200">
          <QrCode className="h-4 w-4 text-sky-600" />
          Scan QR e-Surat Jalan (ASN Supplier) — Auto-Fill GRN Paperless
        </div>
        {activeASN && (
          <button
            type="button"
            onClick={onClearASN}
            className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-700 px-2 py-1 text-[11px] font-bold text-slate-600 dark:text-slate-300"
          >
            <X className="h-3 w-3" /> Lepas ASN ({activeASN.asn_no})
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
        <div className="md:col-span-6 flex items-center gap-1.5">
          <input
            type="text"
            value={scanInput}
            onChange={(e) => setScanInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleLookup(scanInput);
              }
            }}
            placeholder="Scan QR (SYSASN-...) atau ketik No. ASN / SJ Supplier lalu Enter..."
            className="flex-1 rounded-lg border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-mono"
          />
          <button
            type="button"
            disabled={loading || !scanInput.trim()}
            onClick={() => void handleLookup(scanInput)}
            className="inline-flex items-center gap-1 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white px-3 py-1.5 text-xs font-bold"
          >
            <Search className="h-3.5 w-3.5" />
            {loading ? 'Cari...' : 'Tarik'}
          </button>
          <button
            type="button"
            onClick={() => setCameraOpen(true)}
            title="Scan QR Code e-Surat Jalan menggunakan Kamera HP / Tablet"
            className="inline-flex items-center gap-1 rounded-lg border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-100"
          >
            <Camera className="h-3.5 w-3.5" /> Kamera
          </button>
        </div>

        <div className="md:col-span-6">
          <select
            value={activeASN?.asn_id ?? ''}
            onChange={(e) => {
              const target = incomingASNs.find((a) => a.asn_id === Number(e.target.value));
              if (target) void handleLookup(target.qr_token);
            }}
            className="w-full rounded-lg border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
          >
            <option value="">
              -- Atau pilih e-Surat Jalan Masuk ({incomingASNs.length} kiriman dalam perjalanan) --
            </option>
            {incomingASNs.map((a) => (
              <option key={a.asn_id} value={a.asn_id}>
                {a.asn_no} • {a.supplier_name || a.kode_suplier} • PO: {a.po_no || '—'} ({a.total_qty} pcs)
              </option>
            ))}
          </select>
        </div>
      </div>

      {activeASN && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-sky-900 dark:text-sky-200 bg-white/80 dark:bg-slate-900/60 rounded-lg px-3 py-1.5 border border-sky-200/80 dark:border-sky-800">
          <span className="inline-flex items-center gap-1 font-bold">
            <Truck className="h-3.5 w-3.5 text-sky-600" /> {activeASN.asn_no}
          </span>
          <span>
            Supplier: <b>{activeASN.supplier_name || activeASN.kode_suplier}</b>
          </span>
          {activeASN.po_no && (
            <span>
              PO: <b className="font-mono">{activeASN.po_no}</b>
            </span>
          )}
          <span>
            Kirim: <b>{activeASN.total_qty}</b> pcs ({activeASN.total_colli} kolli)
          </span>
          {activeASN.carrier_name && <span>Armada: {activeASN.carrier_name}</span>}
        </div>
      )}

      {scanErr && (
        <div className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">{scanErr}</div>
      )}

      {cameraOpen && (
        <Suspense fallback={null}>
          <CameraBarcodeModal
            onClose={() => setCameraOpen(false)}
            onDetected={(code: string) => {
              setCameraOpen(false);
              void handleLookup(code);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
