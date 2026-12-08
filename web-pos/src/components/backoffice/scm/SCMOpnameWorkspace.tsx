import { useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  backofficeApi,
  type SCMOpname,
  type SCMOpnameCountLineInput,
  type SCMOpnameItem,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import {
  AppIcon,
  ConfirmDialog,
  CrudButton,
  EmptyState,
  FeedbackAlert,
  ModalDialog,
  StatCard,
  StatCardGrid,
  StatusBadge,
} from '../../ui';

interface SCMOpnameWorkspaceProps {
  opname: SCMOpname;
  onBack: () => void;
  onUpdated: (updated: SCMOpname) => void;
  onPrint: (op: SCMOpname, onlyVariance?: boolean) => void;
}

type LineFilter = 'ALL' | 'UNCOUNTED' | 'VARIANCE' | 'MATCHED';

const REASON_PRESETS = [
  '',
  'Salah hitung / penataan rak',
  'Barang rusak / cacat',
  'Barang hilang / susut',
  'Selisih penerimaan GRN',
  'Belum tercatat retur / mutasi',
  'Lainnya',
];

function fmtQty(n: number): string {
  return Number.isInteger(n) ? n.toLocaleString('id-ID') : n.toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

export function SCMOpnameWorkspace({ opname, onBack, onUpdated, onPrint }: SCMOpnameWorkspaceProps) {
  const qc = useQueryClient();
  const scanInputRef = useRef<HTMLInputElement | null>(null);

  const [drafts, setDrafts] = useState<Record<string, { qty: string; reason: string; touched: boolean }>>({});
  const [lineFilter, setLineFilter] = useState<LineFilter>('ALL');
  const [search, setSearch] = useState('');
  const [scanText, setScanText] = useState('');
  const [lastScanned, setLastScanned] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error' | 'warning'; msg: string } | null>(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [confirmPost, setConfirmPost] = useState(false);
  const [cancelModal, setCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const items = opname.items ?? [];
  const isEditable = opname.status === 'COUNTING' || opname.status === 'SUBMITTED';
  const isBlindMasked = opname.blind_count && opname.status === 'COUNTING';
  const dirtyCount = Object.values(drafts).filter((d) => d.touched).length;

  const invalidateAll = () => {
    void qc.invalidateQueries({ queryKey: ['bo-scm-opnames'] });
    void qc.invalidateQueries({ queryKey: ['bo-scm-opname-detail', opname.opname_id] });
    void qc.invalidateQueries({ queryKey: ['bo-scm-daily-stock'] });
  };

  const saveCountsMut = useMutation({
    mutationFn: (lines: SCMOpnameCountLineInput[]) => backofficeApi.saveSCMOpnameCounts(opname.opname_id, lines),
    onSuccess: (updated) => {
      setDrafts({});
      onUpdated(updated);
      invalidateAll();
      setFeedback({ tone: 'success', msg: 'Progres penghitungan fisik berhasil disimpan.' });
    },
    onError: (e: Error) => setFeedback({ tone: 'error', msg: e.message || 'Gagal menyimpan hasil hitung' }),
  });

  const submitMut = useMutation({
    mutationFn: () => backofficeApi.submitSCMOpname(opname.opname_id),
    onSuccess: (updated) => {
      setConfirmSubmit(false);
      setDrafts({});
      onUpdated(updated);
      invalidateAll();
      setFeedback({
        tone: 'success',
        msg: `Sesi ${updated.opname_no} diajukan ke Review SPV/Manager. Selisih kini terbuka penuh untuk diverifikasi sebelum Posting.`,
      });
    },
    onError: (e: Error) => {
      setConfirmSubmit(false);
      setFeedback({ tone: 'error', msg: e.message || 'Gagal mengajukan opname ke review' });
    },
  });

  const postMut = useMutation({
    mutationFn: () => backofficeApi.postSCMOpname(opname.opname_id),
    onSuccess: (updated) => {
      setConfirmPost(false);
      setDrafts({});
      onUpdated(updated);
      invalidateAll();
      setFeedback({
        tone: 'success',
        msg: `Opname ${updated.opname_no} berhasil di-POST! Saldo stok gudang, kartu stok, dan snapshot harian telah disesuaikan otomatis.`,
      });
    },
    onError: (e: Error) => {
      setConfirmPost(false);
      setFeedback({ tone: 'error', msg: e.message || 'Gagal memposting penyesuaian stok opname' });
    },
  });

  const cancelMut = useMutation({
    mutationFn: () => backofficeApi.cancelSCMOpname(opname.opname_id, cancelReason.trim()),
    onSuccess: (updated) => {
      setCancelModal(false);
      setCancelReason('');
      onUpdated(updated);
      invalidateAll();
      setFeedback({ tone: 'warning', msg: `Sesi opname ${updated.opname_no} telah dibatalkan.` });
    },
    onError: (e: Error) => {
      setCancelModal(false);
      setFeedback({ tone: 'error', msg: e.message || 'Gagal membatalkan sesi opname' });
    },
  });

  const getEffectiveQty = (it: SCMOpnameItem): { qty: number; isCounted: boolean; reason: string } => {
    const d = drafts[it.kode_produk];
    if (d && d.touched) {
      const parsed = Number(d.qty);
      return {
        qty: Number.isFinite(parsed) && parsed >= 0 ? parsed : 0,
        isCounted: d.qty.trim() !== '',
        reason: d.reason,
      };
    }
    return { qty: it.qty_counted, isCounted: it.is_counted, reason: it.reason ?? '' };
  };

  const handleSaveDirty = async () => {
    const payload: SCMOpnameCountLineInput[] = [];
    for (const [kode, d] of Object.entries(drafts)) {
      if (!d.touched) continue;
      const parsed = Number(d.qty);
      payload.push({
        kode_produk: kode,
        qty_counted: Number.isFinite(parsed) && parsed >= 0 ? parsed : 0,
        mode: 'set',
        is_counted: true,
        reason: d.reason,
      });
    }
    if (payload.length === 0) return;
    await saveCountsMut.mutateAsync(payload);
  };

  const handleBarcodeScan = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = scanText.trim();
    if (!raw || !isEditable) return;

    let qtyAdd = 1;
    let code = raw;
    const starIdx = raw.indexOf('*');
    if (starIdx > 0) {
      const parsed = Number(raw.slice(0, starIdx).trim());
      if (Number.isFinite(parsed) && parsed > 0) {
        qtyAdd = parsed;
        code = raw.slice(starIdx + 1).trim();
      }
    }

    const low = code.toLowerCase();
    const matched = items.find(
      (it) => it.kode_barcode.toLowerCase() === low || it.kode_produk.toLowerCase() === low,
    );
    if (!matched) {
      setFeedback({
        tone: 'error',
        msg: `Barcode / SKU "${code}" tidak termasuk dalam lembar opname ${opname.opname_no}.`,
      });
      setScanText('');
      scanInputRef.current?.focus();
      return;
    }

    try {
      const updated = await backofficeApi.saveSCMOpnameCounts(opname.opname_id, [
        { kode_produk: matched.kode_produk, delta: qtyAdd, mode: 'increment', is_counted: true },
      ]);
      onUpdated(updated);
      invalidateAll();
      const updatedItem = updated.items?.find((x) => x.kode_produk === matched.kode_produk);
      setLastScanned(
        `+${fmtQty(qtyAdd)} ${matched.kode_produk} — ${matched.nama_produk} (Total fisik: ${fmtQty(updatedItem?.qty_counted ?? qtyAdd)})`,
      );
      setFeedback(null);
    } catch (err) {
      setFeedback({ tone: 'error', msg: err instanceof Error ? err.message : 'Gagal mencatat scan barcode' });
    } finally {
      setScanText('');
      scanInputRef.current?.focus();
    }
  };

  const handleMarkMatchSystem = (it: SCMOpnameItem) => {
    setDrafts((prev) => ({
      ...prev,
      [it.kode_produk]: {
        qty: String(it.qty_system),
        reason: prev[it.kode_produk]?.reason ?? it.reason ?? '',
        touched: true,
      },
    }));
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      const eff = getEffectiveQty(it);
      const variance = eff.isCounted ? eff.qty - it.qty_system : 0;
      if (lineFilter === 'UNCOUNTED' && eff.isCounted) return false;
      if (lineFilter === 'VARIANCE' && (!eff.isCounted || variance === 0)) return false;
      if (lineFilter === 'MATCHED' && (!eff.isCounted || variance !== 0)) return false;
      if (!q) return true;
      return (
        it.kode_produk.toLowerCase().includes(q) ||
        it.kode_barcode.toLowerCase().includes(q) ||
        it.nama_produk.toLowerCase().includes(q) ||
        it.category.toLowerCase().includes(q) ||
        it.kode_suplier.toLowerCase().includes(q)
      );
    });
  }, [items, drafts, lineFilter, search]);

  const progressPct = opname.total_items > 0 ? Math.round((opname.total_counted / opname.total_items) * 100) : 0;

  return (
    <div className="space-y-4">
      {feedback && (
        <FeedbackAlert tone={feedback.tone} onDismiss={() => setFeedback(null)}>
          {feedback.msg}
        </FeedbackAlert>
      )}

      {/* Workspace Header Bar */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CrudButton variant="secondary" size="sm" icon="back" onClick={onBack}>
              Kembali
            </CrudButton>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-extrabold text-indigo-700 dark:text-indigo-300">
                  {opname.opname_no}
                </span>
                <StatusBadge status={opname.status} dot />
                {opname.blind_count && (
                  <StatusBadge
                    tone="violet"
                    icon={isBlindMasked ? 'lock' : 'unlock'}
                    label={isBlindMasked ? 'Blind Count (Stok Sistem Tersembunyi)' : 'Blind Count (Terbuka)'}
                  />
                )}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                <strong>{opname.warehouse_code}</strong> — {opname.warehouse_name} ({opname.entity_name}) · Tgl:{' '}
                <strong>{opname.opname_date}</strong> · Cakupan: <strong>{opname.opname_scope}</strong>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isEditable && dirtyCount > 0 && (
              <CrudButton
                variant="primary"
                size="sm"
                icon="save"
                loading={saveCountsMut.isPending}
                onClick={() => void handleSaveDirty()}
              >
                Simpan Hitungan ({dirtyCount})
              </CrudButton>
            )}
            {opname.status === 'COUNTING' && (
              <CrudButton
                variant="warning"
                size="sm"
                icon="check"
                disabled={dirtyCount > 0}
                title={dirtyCount > 0 ? 'Simpan perubahan draft terlebih dahulu sebelum mengajukan review' : undefined}
                onClick={() => setConfirmSubmit(true)}
              >
                Ajukan Review
              </CrudButton>
            )}
            {(opname.status === 'SUBMITTED' || (opname.status === 'COUNTING' && !opname.blind_count)) && (
              <CrudButton
                variant="success"
                size="sm"
                icon="check"
                disabled={dirtyCount > 0}
                title={dirtyCount > 0 ? 'Simpan perubahan draft terlebih dahulu sebelum posting' : undefined}
                onClick={() => setConfirmPost(true)}
              >
                Approve &amp; Posting Stok
              </CrudButton>
            )}
            <CrudButton variant="secondary" size="sm" icon="print" onClick={() => onPrint(opname, false)}>
              Berita Acara PDF
            </CrudButton>
            {!isBlindMasked && (opname.total_surplus_qty > 0 || opname.total_shortage_qty > 0) && (
              <CrudButton variant="secondary" size="sm" icon="exportPdf" onClick={() => onPrint(opname, true)}>
                Cetak Selisih
              </CrudButton>
            )}
            {isEditable && (
              <CrudButton variant="dangerSoft" size="sm" icon="cancel" onClick={() => setCancelModal(true)}>
                Batalkan
              </CrudButton>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span>
              Progres Penghitungan Fisik: {opname.total_counted} / {opname.total_items} SKU ({progressPct}%)
            </span>
            {!isBlindMasked && (
              <span>
                Cocok: <strong className="text-emerald-600">{opname.total_matched}</strong> · Selisih:{' '}
                <strong className="text-amber-600">{Math.max(0, opname.total_counted - opname.total_matched)}</strong>
              </span>
            )}
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all duration-300"
              style={{ width: `${Math.min(100, progressPct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <StatCardGrid cols={4}>
        <StatCard
          label="Progress Hitung SKU"
          value={`${opname.total_counted} / ${opname.total_items}`}
          subtitle={`${progressPct}% selesai dihitung`}
          tone="indigo"
          icon="inventory"
        />
        <StatCard
          label="Surplus (Fisik > Sistem)"
          value={isBlindMasked ? 'Terkunci (Blind)' : `+${fmtQty(opname.total_surplus_qty)} pcs`}
          subtitle={isBlindMasked ? 'Terbuka saat Ajukan Review' : `+${formatCurrency(opname.surplus_value)}`}
          tone="emerald"
          icon="add"
        />
        <StatCard
          label="Shortage (Fisik < Sistem)"
          value={isBlindMasked ? 'Terkunci (Blind)' : `-${fmtQty(opname.total_shortage_qty)} pcs`}
          subtitle={isBlindMasked ? 'Terbuka saat Ajukan Review' : `-${formatCurrency(opname.shortage_value)}`}
          tone="rose"
          icon="warning"
        />
        <StatCard
          label="Selisih Bersih (HPP)"
          value={
            isBlindMasked
              ? 'Terkunci (Blind)'
              : `${opname.variance_value > 0 ? '+' : ''}${formatCurrency(opname.variance_value)}`
          }
          subtitle={isBlindMasked ? 'Mode Blind Count aktif' : `${opname.total_matched} SKU cocok eksak`}
          tone={isBlindMasked ? 'violet' : opname.variance_value < 0 ? 'rose' : 'sky'}
          icon="finance"
        />
      </StatCardGrid>

      {/* Fast Barcode Scanner Input + Line Filter Pills */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 shadow-sm flex flex-wrap items-center justify-between gap-3">
        {isEditable ? (
          <form onSubmit={(e) => void handleBarcodeScan(e)} className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <AppIcon
                name="barcode"
                size="sm"
                className="text-indigo-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                ref={scanInputRef}
                type="text"
                value={scanText}
                onChange={(e) => setScanText(e.target.value)}
                placeholder="Scan barcode / SKU cepat (mendukung qty*barcode, mis. 5*899...) lalu Enter"
                className="w-full rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50/40 dark:bg-slate-800 pl-8 pr-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <CrudButton type="submit" variant="primary" size="sm" icon="barcode">
              + Tambah Scan
            </CrudButton>
            {lastScanned && (
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-lg px-2 py-1">
                {lastScanned}
              </span>
            )}
          </form>
        ) : (
          <div className="text-xs font-semibold text-slate-500">
            Lembar opname berstatus <strong>{opname.status}</strong> (read-only audit).
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter SKU / nama..."
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs w-44"
          />
          {(
            [
              { id: 'ALL', label: `Semua (${items.length})` },
              { id: 'UNCOUNTED', label: 'Belum Dihitung' },
              ...(!isBlindMasked
                ? [
                    { id: 'VARIANCE', label: 'Ada Selisih' },
                    { id: 'MATCHED', label: 'Cocok' },
                  ]
                : []),
            ] as Array<{ id: LineFilter; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setLineFilter(f.id)}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold border transition ${
                lineFilter === f.id
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Counting Table */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {filteredItems.length === 0 ? (
          <EmptyState
            icon="inventory"
            title="Tidak ada item yang sesuai filter."
            description="Ubah filter tampilan atau kata kunci pencarian di atas."
          />
        ) : (
          <div className="overflow-x-auto max-h-[58vh]">
            <table className="w-full text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2.5 text-left">SKU &amp; Barcode</th>
                  <th className="px-3 py-2.5 text-left">Nama Produk</th>
                  <th className="px-3 py-2.5 text-center">FSN</th>
                  {!isBlindMasked && <th className="px-3 py-2.5 text-right">Stok Sistem</th>}
                  <th className="px-3 py-2.5 text-right w-32">Stok Fisik</th>
                  {!isBlindMasked && <th className="px-3 py-2.5 text-right">Selisih Qty</th>}
                  {!isBlindMasked && <th className="px-3 py-2.5 text-right">Nilai Selisih (HPP)</th>}
                  <th className="px-3 py-2.5 text-left w-48">Alasan Selisih</th>
                  {isEditable && !isBlindMasked && <th className="px-2 py-2.5 text-center">Cepat</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredItems.map((it) => {
                  const d = drafts[it.kode_produk];
                  const eff = getEffectiveQty(it);
                  const variance = eff.isCounted ? eff.qty - it.qty_system : 0;
                  const varVal = variance * it.unit_cost_hpp;
                  const inputVal = d ? d.qty : it.is_counted ? String(it.qty_counted) : '';

                  return (
                    <tr
                      key={it.opname_item_id}
                      className={`${
                        d?.touched
                          ? 'bg-amber-50/50 dark:bg-amber-950/20'
                          : !eff.isCounted
                            ? 'bg-slate-50/40 dark:bg-slate-900'
                            : !isBlindMasked && variance !== 0
                              ? 'bg-rose-50/30 dark:bg-rose-950/15'
                              : ''
                      } hover:bg-slate-50/80 dark:hover:bg-slate-800/40`}
                    >
                      <td className="px-3 py-2 align-middle">
                        <div className="font-mono font-bold text-indigo-700 dark:text-indigo-300 text-[11px]">
                          {it.kode_produk}
                        </div>
                        {it.kode_barcode && <div className="font-mono text-[10px] text-slate-400">{it.kode_barcode}</div>}
                      </td>
                      <td className="px-3 py-2 align-middle">
                        <div className="font-semibold text-slate-800 dark:text-slate-100 max-w-[260px] truncate" title={it.nama_produk}>
                          {it.nama_produk}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {it.category || 'Umum'} · {it.kode_suplier || '-'} · {it.satuan}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-center align-middle">
                        <StatusBadge status={it.stock_classification || 'REGULAR'} />
                      </td>
                      {!isBlindMasked && (
                        <td className="px-3 py-2 text-right tabular-nums font-bold text-slate-700 dark:text-slate-200">
                          {fmtQty(it.qty_system)}
                        </td>
                      )}
                      <td className="px-3 py-2 text-right align-middle">
                        {isEditable ? (
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={inputVal}
                            placeholder="Belum"
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [it.kode_produk]: {
                                  qty: e.target.value,
                                  reason: prev[it.kode_produk]?.reason ?? it.reason ?? '',
                                  touched: true,
                                },
                              }))
                            }
                            className="w-24 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2 py-1 text-right text-xs font-extrabold tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        ) : (
                          <span className="font-extrabold tabular-nums">
                            {it.is_counted ? fmtQty(it.qty_counted) : '—'}
                          </span>
                        )}
                      </td>
                      {!isBlindMasked && (
                        <td className="px-3 py-2 text-right tabular-nums align-middle">
                          {!eff.isCounted ? (
                            <StatusBadge tone="neutral" label="Belum" />
                          ) : variance === 0 ? (
                            <StatusBadge tone="emerald" label="Cocok (0)" />
                          ) : (
                            <StatusBadge
                              tone={variance > 0 ? 'sky' : 'rose'}
                              label={variance > 0 ? `+${fmtQty(variance)}` : fmtQty(variance)}
                            />
                          )}
                        </td>
                      )}
                      {!isBlindMasked && (
                        <td className="px-3 py-2 text-right tabular-nums align-middle font-bold">
                          {!eff.isCounted || variance === 0 ? (
                            <span className="text-slate-400">Rp 0</span>
                          ) : (
                            <span className={varVal > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                              {varVal > 0 ? '+' : ''}
                              {formatCurrency(varVal)}
                            </span>
                          )}
                        </td>
                      )}
                      <td className="px-3 py-2 align-middle">
                        {isEditable ? (
                          <select
                            value={REASON_PRESETS.includes(eff.reason) ? eff.reason : 'Lainnya'}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [it.kode_produk]: {
                                  qty: prev[it.kode_produk]?.qty ?? (it.is_counted ? String(it.qty_counted) : String(it.qty_system)),
                                  reason: e.target.value,
                                  touched: true,
                                },
                              }))
                            }
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-[11px] text-slate-700 dark:text-slate-200"
                          >
                            {REASON_PRESETS.map((r) => (
                              <option key={r || 'none'} value={r}>
                                {r || '— Pilih alasan (opsional) —'}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-slate-500">{it.reason || '—'}</span>
                        )}
                      </td>
                      {isEditable && !isBlindMasked && (
                        <td className="px-2 py-2 text-center align-middle">
                          <button
                            type="button"
                            onClick={() => handleMarkMatchSystem(it)}
                            title="Set Fisik = Stok Sistem"
                            className="rounded-lg px-2 py-1 text-[10px] font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                          >
                            = Sistem
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Confirm Submit Review */}
      <ConfirmDialog
        open={confirmSubmit}
        onClose={() => setConfirmSubmit(false)}
        onConfirm={() => submitMut.mutate()}
        title="Ajukan Hasil Hitung ke Tahap Review?"
        tone="warning"
        confirmLabel="Ya, Ajukan Review"
        loading={submitMut.isPending}
        message={
          <div className="space-y-2">
            <p>
              Progres hitung saat ini: <strong>{opname.total_counted} dari {opname.total_items} SKU</strong>.
            </p>
            <p className="text-[11px] text-slate-500">
              Setelah diajukan ke <strong>SUBMITTED</strong>, mode Blind Count akan terbuka agar SPV/Manager dapat
              meninjau selisih qty &amp; valuasi HPP sebelum melakukan Posting penyesuaian stok.
            </p>
          </div>
        }
      />

      {/* Confirm Post Adjustment */}
      <ConfirmDialog
        open={confirmPost}
        onClose={() => setConfirmPost(false)}
        onConfirm={() => postMut.mutate()}
        title="Posting Penyesuaian Stok Permanen?"
        tone="primary"
        confirmLabel="Ya, Approve & Posting"
        loading={postMut.isPending}
        message={
          <div className="space-y-2">
            <p>
              Posting <strong>{opname.opname_no}</strong> akan menyesuaikan saldo stok gudang{' '}
              <strong>{opname.warehouse_code}</strong> secara atomik (WMS + POS + Kartu Stok + Snapshot Harian).
            </p>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-3 text-xs space-y-1 border border-slate-200 dark:border-slate-700">
              <div>SKU Dihitung: <strong>{opname.total_counted} / {opname.total_items}</strong></div>
              <div>Surplus: <strong className="text-emerald-600">+{fmtQty(opname.total_surplus_qty)} pcs (+{formatCurrency(opname.surplus_value)})</strong></div>
              <div>Shortage: <strong className="text-rose-600">-{fmtQty(opname.total_shortage_qty)} pcs (-{formatCurrency(opname.shortage_value)})</strong></div>
              <div>Selisih Bersih HPP: <strong>{formatCurrency(opname.variance_value)}</strong></div>
            </div>
            <p className="text-[11px] text-amber-700 dark:text-amber-300">
              Item yang belum dihitung (is_counted = false) tidak akan diubah stoknya.
            </p>
          </div>
        }
      />

      {/* Cancel Session Modal */}
      <ModalDialog
        open={cancelModal}
        onClose={() => setCancelModal(false)}
        title={`Batalkan Sesi ${opname.opname_no}`}
        subtitle="Pembatalan tidak mengubah saldo stok gudang."
        icon="warning"
        iconTone="rose"
        size="sm"
        footer={
          <>
            <CrudButton variant="secondary" icon="cancel" onClick={() => setCancelModal(false)}>
              Tutup
            </CrudButton>
            <CrudButton
              variant="danger"
              icon="delete"
              loading={cancelMut.isPending}
              onClick={() => cancelMut.mutate()}
            >
              Ya, Batalkan Sesi
            </CrudButton>
          </>
        }
      >
        <div className="space-y-2">
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
            Alasan Pembatalan
          </label>
          <textarea
            rows={3}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Misal: Jadwal opname digeser atau salah pilih gudang..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
          />
        </div>
      </ModalDialog>
    </div>
  );
}
