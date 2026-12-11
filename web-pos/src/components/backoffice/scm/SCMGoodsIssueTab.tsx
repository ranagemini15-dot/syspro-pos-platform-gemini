import { useDynamicLookup } from '../../../hooks/useDynamicLookup';
import { RowActionButtons } from '../../common/RowActionButtons';
import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  CheckCircle2,
  Gift,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  backofficeApi,
  COST_BEARER_OPTIONS,
  GOODS_ISSUE_TYPES,
  type CostBearer,
  type GoodsIssue,
  type GoodsIssueType,
  type OrgHierarchyResult,
  type WarehouseItem,
} from '../../../lib/backofficeApi';
import { APIError } from '../../../lib/api';
import { formatCurrency } from '../../../lib/format';
import { useAuthStore } from '../../../store/authStore';
import { resolveSessionRoleId } from '../../../lib/roleAccess';
import type { PrintableDocument } from '../../../lib/documentPrintStandard';
import { PrintDocumentViewer } from '../../common/PrintDocumentViewer';
import { buildGoodsIssuePrintableDoc } from './scmPrintDocs';

interface SCMGoodsIssueTabProps {
  warehouses: WarehouseItem[];
  org?: OrgHierarchyResult | null;
}

interface DraftLine {
  kode_produk: string;
  nama_produk: string;
  qty: number;
  hpp_est: number;
  harga_est: number;
  item_note: string;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  DRAFT: {
    label: 'DRAFT (Menunggu Approval)',
    cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  },
  APPROVED: {
    label: 'APPROVED (Stok Terpotong)',
    cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  VOIDED: {
    label: 'VOIDED (Dibatalkan)',
    cls: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  },
};

function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function monthStartISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

export function SCMGoodsIssueTab({ warehouses, org }: SCMGoodsIssueTabProps) {
  const { options: dynamicIssueTypes } = useDynamicLookup('GI_REASON', GOODS_ISSUE_TYPES);
  const { options: dynamicBearers } = useDynamicLookup('COST_BEARER', COST_BEARER_OPTIONS);
  const queryClient = useQueryClient();
  const { user, role, scopes } = useAuthStore();
  const sessionRoleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  const isAdminOrDev = sessionRoleId === 1 || sessionRoleId === 99;

  const [tglAwal, setTglAwal] = useState(monthStartISO());
  const [tglAkhir, setTglAkhir] = useState(todayISO());
  const [kodePameran, setKodePameran] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [bearerFilter, setBearerFilter] = useState('');
  const [searchQ, setSearchQ] = useState('');

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [printDocs, setPrintDocs] = useState<PrintableDocument[] | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [formLokasi, setFormLokasi] = useState('');
  const [formWarehouseId, setFormWarehouseId] = useState<number>(0);
  const [formTanggal, setFormTanggal] = useState(todayISO());
  const [formType, setFormType] = useState<GoodsIssueType>('SPONSORSHIP');
  const [formBearer, setFormBearer] = useState<CostBearer>('INTERNAL');
  const [formRecipient, setFormRecipient] = useState('');
  const [formRecipientOrg, setFormRecipientOrg] = useState('');
  const [formCostCenter, setFormCostCenter] = useState('Marketing / Promosi');
  const [formEventCode, setFormEventCode] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);
  const [skuSearch, setSkuSearch] = useState('');
  const [manualSku, setManualSku] = useState('');
  const [manualQty, setManualQty] = useState(1);
  const [savingDraft, setSavingDraft] = useState(false);

  const [detailDoc, setDetailDoc] = useState<GoodsIssue | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionPin, setActionPin] = useState('');
  const [voidReason, setVoidReason] = useState('');
  const [showVoidBox, setShowVoidBox] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const pameranQ = useQuery({
    queryKey: ['bo-pameran-gi'],
    queryFn: backofficeApi.listPameran,
    staleTime: 60_000,
  });

  const productsQ = useQuery({
    queryKey: ['bo-products-gi-picker'],
    queryFn: () => backofficeApi.listProducts({ status_aktif: 'Y', limit: 300 }),
    enabled: createOpen,
    staleTime: 60_000,
  });

  const issuesQ = useQuery({
    queryKey: [
      'bo-goods-issues',
      tglAwal,
      tglAkhir,
      kodePameran,
      statusFilter,
      typeFilter,
      bearerFilter,
      searchQ,
    ],
    queryFn: () =>
      backofficeApi.listGoodsIssues({
        tgl_awal: tglAwal,
        tgl_akhir: tglAkhir,
        kode_pameran: kodePameran || undefined,
        status: statusFilter || undefined,
        issue_type: typeFilter || undefined,
        cost_bearer: bearerFilter || undefined,
        q: searchQ.trim() || undefined,
      }),
  });

  const rows = issuesQ.data?.items ?? [];
  const pameranList = pameranQ.data?.items ?? [];

  const summary = useMemo(() => {
    let draft = 0;
    let approved = 0;
    let totalQtyApproved = 0;
    let internalHPP = 0;
    for (const r of rows) {
      if (r.status === 'DRAFT') draft++;
      if (r.status === 'APPROVED') {
        approved++;
        totalQtyApproved += r.total_qty;
        if (r.cost_bearer === 'INTERNAL') internalHPP += r.total_hpp;
      }
    }
    return { total: rows.length, draft, approved, totalQtyApproved, internalHPP };
  }, [rows]);

  const filteredProducts = useMemo(() => {
    const all = productsQ.data?.items ?? [];
    const q = skuSearch.trim().toLowerCase();
    if (!q) return all.slice(0, 12);
    return all
      .filter(
        (p) =>
          p.kode_produk.toLowerCase().includes(q) ||
          p.nama_produk.toLowerCase().includes(q) ||
          (p.kode_barcode ?? '').toLowerCase().includes(q),
      )
      .slice(0, 12);
  }, [productsQ.data, skuSearch]);

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['bo-goods-issues'] });
    void queryClient.invalidateQueries({ queryKey: ['bo-stock-history'] });
    void queryClient.invalidateQueries({ queryKey: ['bo-stock-report'] });
    void queryClient.invalidateQueries({ queryKey: ['bo-sales-report'] });
  };

  const openCreateModal = () => {
    setFeedback(null);
    const defaultLoc = kodePameran || pameranList[0]?.kode_pameran || 'STORE';
    setFormLokasi(defaultLoc);
    setFormWarehouseId(warehouses[0]?.warehouse_id ?? 0);
    setFormTanggal(todayISO());
    setFormType('SPONSORSHIP');
    setFormBearer('INTERNAL');
    setFormRecipient('');
    setFormRecipientOrg('');
    setFormCostCenter('Marketing / Promosi');
    setFormEventCode('');
    setFormNotes('');
    setDraftLines([]);
    setSkuSearch('');
    setManualSku('');
    setManualQty(1);
    setCreateOpen(true);
  };

  const addDraftProduct = (sku: string, nama: string, qty: number, hpp: number, harga: number) => {
    const cleanSku = sku.trim().toUpperCase();
    if (!cleanSku || qty <= 0) return;
    setDraftLines((prev) => {
      const idx = prev.findIndex((l) => l.kode_produk.toUpperCase() === cleanSku);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], qty: copy[idx].qty + qty };
        return copy;
      }
      return [
        ...prev,
        {
          kode_produk: cleanSku,
          nama_produk: nama || cleanSku,
          qty,
          hpp_est: hpp,
          harga_est: harga,
          item_note: '',
        },
      ];
    });
  };

  const handleSubmitDraft = async (e: FormEvent) => {
    e.preventDefault();
    if (!formLokasi.trim()) {
      setFeedback({ type: 'err', text: 'Lokasi / Cabang asal wajib dipilih.' });
      return;
    }
    if (!formRecipient.trim() || !formCostCenter.trim()) {
      setFeedback({ type: 'err', text: 'Nama penerima dan Cost Center / Divisi wajib diisi.' });
      return;
    }
    if (draftLines.length === 0) {
      setFeedback({ type: 'err', text: 'Tambahkan minimal 1 item barang terlebih dahulu.' });
      return;
    }

    setSavingDraft(true);
    setFeedback(null);
    try {
      const created = await backofficeApi.createGoodsIssueDraft({
        kode_pameran: formLokasi.trim(),
        kode_cabang: formLokasi.trim(),
        warehouse_id: formWarehouseId > 0 ? formWarehouseId : null,
        tanggal: formTanggal,
        issue_type: formType,
        cost_bearer: formBearer,
        recipient_name: formRecipient.trim(),
        recipient_org: formRecipientOrg.trim(),
        cost_center: formCostCenter.trim(),
        event_code: formEventCode.trim(),
        notes: formNotes.trim(),
        items: draftLines.map((l) => ({
          kode_produk: l.kode_produk,
          qty: l.qty,
          item_note: l.item_note.trim(),
        })),
      });
      setCreateOpen(false);
      setFeedback({
        type: 'ok',
        text: `Draft ${created.no_issue} berhasil dibuat (${created.total_qty} pcs). Klik "Approve / Detail" untuk persetujuan SPV & potong stok.`,
      });
      invalidateAll();
      setDetailDoc(created);
      setActionPin('');
      setVoidReason('');
      setShowVoidBox(false);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal membuat dokumen Goods Issue.',
      });
    } finally {
      setSavingDraft(false);
    }
  };

  const openDetail = async (issueId: number) => {
    setDetailLoading(true);
    setFeedback(null);
    setActionPin('');
    setVoidReason('');
    setShowVoidBox(false);
    try {
      const full = await backofficeApi.getGoodsIssue(issueId);
      setDetailDoc(full);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal memuat detail dokumen.',
      });
    } finally {
      setDetailLoading(false);
    }
  };

  const handlePrintDoc = async (issueId: number) => {
    try {
      const full =
        detailDoc && detailDoc.issue_id === issueId && detailDoc.items
          ? detailDoc
          : await backofficeApi.getGoodsIssue(issueId);
      setPrintDocs([buildGoodsIssuePrintableDoc(full, { org, warehouses })]);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal menyiapkan cetak Berita Acara.',
      });
    }
  };

  const handleApprove = async () => {
    if (!detailDoc) return;
    if (!isAdminOrDev && actionPin.trim().length !== 6) {
      setFeedback({ type: 'err', text: 'Masukkan 6 digit PIN Supervisor untuk menyetujui & memotong stok.' });
      return;
    }
    setActionBusy(true);
    setFeedback(null);
    try {
      const updated = await backofficeApi.approveGoodsIssue(detailDoc.issue_id, {
        supervisor_pin: actionPin.trim() || undefined,
      });
      setDetailDoc(updated);
      setActionPin('');
      setFeedback({
        type: 'ok',
        text: `Dokumen ${updated.no_issue} DISETUJUI oleh ${updated.approved_by}. Stok terpotong atomik & tercatat di Kartu Stok.`,
      });
      invalidateAll();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal menyetujui dokumen Goods Issue.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleVoid = async () => {
    if (!detailDoc) return;
    if (!voidReason.trim()) {
      setFeedback({ type: 'err', text: 'Alasan pembatalan (VOID) wajib diisi.' });
      return;
    }
    if (!isAdminOrDev && actionPin.trim().length !== 6) {
      setFeedback({ type: 'err', text: 'Masukkan 6 digit PIN Supervisor untuk membatalkan dokumen.' });
      return;
    }
    setActionBusy(true);
    setFeedback(null);
    try {
      const updated = await backofficeApi.voidGoodsIssue(detailDoc.issue_id, {
        void_reason: voidReason.trim(),
        supervisor_pin: actionPin.trim() || undefined,
      });
      setDetailDoc(updated);
      setShowVoidBox(false);
      setActionPin('');
      setVoidReason('');
      setFeedback({
        type: 'ok',
        text: `Dokumen ${updated.no_issue} dibatalkan (VOIDED). Jika sebelumnya APPROVED, stok otomatis dikembalikan.`,
      });
      invalidateAll();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal membatalkan dokumen Goods Issue.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shrink-0">
            <Gift className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Pengeluaran Barang Non-Penjualan (Goods Issue — ISS-YYMM-XXXXX)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Dokumen resmi gudang untuk Sponsorship, Hadiah Event, Sample Display, Wakaf/CSR, &amp; Konsumsi Internal.
              Terpisah dari omzet kasir POS dan otomatis tampil di bagian bawah Laporan Penjualan Toko.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void issuesQ.refetch()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white px-4 py-2 text-xs font-extrabold shadow-sm"
          >
            <Plus className="h-4 w-4" /> Buat Berita Acara (Draft)
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="p-0.5 opacity-70 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase text-slate-400">Total Dokumen (Periode)</div>
          <div className="mt-1 text-xl font-black text-slate-900 dark:text-white">{summary.total}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/60 p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase text-amber-600 dark:text-amber-400">Menunggu Approval (Draft)</div>
          <div className="mt-1 text-xl font-black text-amber-700 dark:text-amber-300">{summary.draft}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/60 p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase text-emerald-600 dark:text-emerald-400">Disetujui (Qty Keluar)</div>
          <div className="mt-1 text-xl font-black text-emerald-700 dark:text-emerald-300">
            {summary.approved} dok · {summary.totalQtyApproved} pcs
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-900/60 p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase text-purple-600 dark:text-purple-400">Beban HPP INTERNAL (Approved)</div>
          <div className="mt-1 text-xl font-black text-purple-700 dark:text-purple-300">
            {formatCurrency(summary.internalHPP)}
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 flex flex-wrap items-center gap-2 text-xs shadow-sm">
        <input
          type="date"
          value={tglAwal}
          onChange={(e) => setTglAwal(e.target.value)}
          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
        />
        <span className="text-slate-400">s/d</span>
        <input
          type="date"
          value={tglAkhir}
          onChange={(e) => setTglAkhir(e.target.value)}
          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
        />
        <select
          value={kodePameran}
          onChange={(e) => setKodePameran(e.target.value)}
          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
        >
          <option value="">Semua Lokasi</option>
          {pameranList.map((p) => (
            <option key={p.kode_pameran} value={p.kode_pameran}>
              {p.kode_pameran} — {p.nama_pameran}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
        >
          <option value="">Semua Status</option>
          <option value="DRAFT">DRAFT</option>
          <option value="APPROVED">APPROVED</option>
          <option value="VOIDED">VOIDED</option>
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
        >
          <option value="">Semua Jenis</option>
          {dynamicIssueTypes.map((t) => (
            <option key={t.value} value={t.value}>
              {t.value}
            </option>
          ))}
        </select>
        <select
          value={bearerFilter}
          onChange={(e) => setBearerFilter(e.target.value)}
          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
        >
          <option value="">Semua Beban</option>
          <option value="INTERNAL">INTERNAL (Toko)</option>
          <option value="SUPPLIER">SUPPLIER</option>
        </select>
        <div className="relative flex-1 min-w-[180px]">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Cari no. ISS / penerima / lembaga..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-8 pr-3 py-1.5"
          />
        </div>
      </div>

      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs tabular-nums">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 pl-4 text-left">No. Dokumen</th>
                <th className="py-2.5 text-left">Tanggal &amp; Lokasi</th>
                <th className="py-2.5 text-left">Jenis &amp; Cost Bearer</th>
                <th className="py-2.5 text-left">Penerima / Cost Center</th>
                <th className="py-2.5 text-right">Total Qty</th>
                <th className="py-2.5 text-right">Beban HPP</th>
                <th className="py-2.5 text-left">Status</th>
                <th className="py-2.5 pr-4 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {issuesQ.isLoading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Memuat dokumen Goods Issue...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Belum ada dokumen pengeluaran non-penjualan pada periode ini.
                  </td>
                </tr>
              ) : (
                rows.map((r) => {
                  const badge = STATUS_BADGE[r.status] ?? {
                    label: r.status,
                    cls: 'bg-slate-100 text-slate-700',
                  };
                  return (
                    <tr
                      key={r.issue_id}
                      className="hover:bg-purple-50/40 dark:hover:bg-purple-950/20 transition"
                    >
                      <td className="py-2.5 pl-4 font-mono font-extrabold text-slate-900 dark:text-white whitespace-nowrap">
                        {r.no_issue}
                      </td>
                      <td className="py-2.5 whitespace-nowrap">
                        <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          {r.tanggal.slice(0, 16).replace('T', ' ')}
                        </div>
                        <div className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                          {r.kode_pameran}
                        </div>
                      </td>
                      <td className="py-2.5 whitespace-nowrap">
                        <div className="font-bold text-slate-800 dark:text-slate-100">{r.issue_type}</div>
                        <span
                          className={`inline-block mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-extrabold ${
                            r.cost_bearer === 'SUPPLIER'
                              ? 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {r.cost_bearer}
                        </span>
                      </td>
                      <td className="py-2.5">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {r.recipient_name}
                          {r.recipient_org ? ` — ${r.recipient_org}` : ''}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {r.cost_center}
                          {r.event_code ? ` · Event: ${r.event_code}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 text-right font-bold">{r.total_qty} pcs</td>
                      <td className="py-2.5 text-right font-extrabold text-purple-700 dark:text-purple-300">
                        {formatCurrency(r.total_hpp)}
                      </td>
                      <td className="py-2.5">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${badge.cls}`}>
                          {badge.label}
                        </span>
                        {r.approved_by && (
                          <div className="text-[10px] text-slate-400 mt-0.5">SPV: {r.approved_by}</div>
                        )}
                      </td>
                      <td className="py-2.5 pr-4 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <RowActionButtons
                            onView={() => void openDetail(r.issue_id)}
                            viewTitle={r.status === 'DRAFT' ? 'Approve / Lihat Detail' : 'Lihat Detail'}
                          />
                          <button
                            type="button"
                            onClick={() => void handlePrintDoc(r.issue_id)}
                            title="Cetak Berita Acara Serah Terima (3 TTD)"
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 px-2.5 py-1 text-[11px] font-bold hover:bg-indigo-100"
                          >
                            <Printer className="h-3.5 w-3.5" /> BA
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => !savingDraft && setCreateOpen(false)}
        >
          <div
            className="w-full max-w-3xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden my-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-purple-600/10 dark:bg-purple-950/50 border-b border-purple-200 dark:border-purple-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Buat Draft Pengeluaran Non-Penjualan (Goods Issue)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Stok belum dipotong saat DRAFT. Potong stok &amp; Kartu Stok otomatis berjalan saat SPV/Manager klik Approve.
                </p>
              </div>
              <button
                type="button"
                disabled={savingDraft}
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitDraft(e)} className="p-5 space-y-4 text-xs max-h-[82vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-500 mb-1">Lokasi / Cabang Asal *</label>
                  <select
                    value={formLokasi}
                    onChange={(e) => setFormLokasi(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  >
                    {pameranList.map((p) => (
                      <option key={p.kode_pameran} value={p.kode_pameran}>
                        {p.kode_pameran} — {p.nama_pameran}
                      </option>
                    ))}
                    {pameranList.length === 0 && <option value="STORE">STORE</option>}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-500 mb-1">Gudang (Opsional Kop Surat)</label>
                  <select
                    value={formWarehouseId}
                    onChange={(e) => setFormWarehouseId(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  >
                    <option value={0}>— Default Lokasi —</option>
                    {warehouses.map((w) => (
                      <option key={w.warehouse_id} value={w.warehouse_id}>
                        {w.warehouse_code} — {w.warehouse_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-500 mb-1">Tanggal Dokumen</label>
                  <input
                    type="date"
                    value={formTanggal}
                    onChange={(e) => setFormTanggal(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-500 mb-1">Jenis Pengeluaran *</label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value as GoodsIssueType)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-semibold"
                  >
                    {dynamicIssueTypes.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.value} — {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-500 mb-1">Penanggung Beban (Cost Bearer) *</label>
                  <select
                    value={formBearer}
                    onChange={(e) => setFormBearer(e.target.value as CostBearer)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-semibold"
                  >
                    {dynamicBearers.map((b) => (
                      <option key={b.value} value={b.value}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-500 mb-1">Nama Penerima *</label>
                  <input
                    type="text"
                    required
                    value={formRecipient}
                    onChange={(e) => setFormRecipient(e.target.value)}
                    placeholder="Misal: Ust. Ahmad / Panitia Tabligh Akbar"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-500 mb-1">Lembaga / Instansi Penerima</label>
                  <input
                    type="text"
                    value={formRecipientOrg}
                    onChange={(e) => setFormRecipientOrg(e.target.value)}
                    placeholder="Misal: Yayasan Masjid Al-Falah"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-500 mb-1">Cost Center / Divisi Penanggung Anggaran *</label>
                  <input
                    type="text"
                    required
                    value={formCostCenter}
                    onChange={(e) => setFormCostCenter(e.target.value)}
                    placeholder="Misal: Marketing / Sponsorship / CSR"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-500 mb-1">Kode Event Terkait (Opsional)</label>
                  <input
                    type="text"
                    value={formEventCode}
                    onChange={(e) => setFormEventCode(e.target.value)}
                    placeholder="Misal: EVT-2026-RAMADAN"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 space-y-3 bg-slate-50/70 dark:bg-slate-800/40">
                <div className="font-extrabold text-slate-800 dark:text-slate-100">
                  Daftar Barang Dikeluarkan ({draftLines.length} SKU)
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={manualSku}
                    onChange={(e) => setManualSku(e.target.value)}
                    placeholder="Ketik kode SKU langsung (mis. HMA-BLACK)"
                    className="flex-1 min-w-[180px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-mono"
                  />
                  <input
                    type="number"
                    min={1}
                    value={manualQty}
                    onChange={(e) => setManualQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-20 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-right font-bold"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const hit = (productsQ.data?.items ?? []).find(
                        (p) => p.kode_produk.toLowerCase() === manualSku.trim().toLowerCase(),
                      );
                      addDraftProduct(
                        manualSku,
                        hit?.nama_produk ?? manualSku,
                        manualQty,
                        hit?.hpp ?? 0,
                        hit?.harga ?? 0,
                      );
                      setManualSku('');
                      setManualQty(1);
                    }}
                    className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 font-bold"
                  >
                    + Tambah SKU
                  </button>
                </div>

                <div>
                  <input
                    type="text"
                    value={skuSearch}
                    onChange={(e) => setSkuSearch(e.target.value)}
                    placeholder="Atau cari dari katalog produk (nama / kode / barcode)..."
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5"
                  />
                  {skuSearch.trim().length >= 2 && (
                    <div className="mt-1.5 max-h-36 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredProducts.map((p) => (
                        <button
                          key={p.kode_produk}
                          type="button"
                          onClick={() => {
                            addDraftProduct(p.kode_produk, p.nama_produk, 1, p.hpp ?? 0, p.harga ?? 0);
                            setSkuSearch('');
                          }}
                          className="w-full text-left px-3 py-1.5 hover:bg-purple-50 dark:hover:bg-purple-950/40 flex items-center justify-between gap-2"
                        >
                          <span className="truncate">
                            <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 mr-2">
                              {p.kode_produk}
                            </span>
                            {p.nama_produk}
                          </span>
                          <span className="text-[10px] text-slate-500 shrink-0 tabular-nums">
                            HPP {formatCurrency(p.hpp ?? 0)}
                          </span>
                        </button>
                      ))}
                      {filteredProducts.length === 0 && (
                        <div className="px-3 py-2 text-slate-400">Produk tidak ditemukan di 300 item pertama — gunakan input SKU langsung di atas.</div>
                      )}
                    </div>
                  )}
                </div>

                {draftLines.length > 0 && (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                    <table className="w-full text-xs tabular-nums">
                      <thead className="bg-slate-50 dark:bg-slate-800 text-[10px] uppercase text-slate-500">
                        <tr>
                          <th className="py-2 pl-3 text-left">SKU &amp; Nama</th>
                          <th className="py-2 text-right w-24">Qty</th>
                          <th className="py-2 text-left pl-2">Catatan Item</th>
                          <th className="py-2 pr-2 text-center w-10"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {draftLines.map((l, idx) => (
                          <tr key={l.kode_produk}>
                            <td className="py-1.5 pl-3">
                              <div className="font-mono font-bold">{l.kode_produk}</div>
                              <div className="text-[10px] text-slate-500">{l.nama_produk}</div>
                            </td>
                            <td className="py-1.5 text-right">
                              <input
                                type="number"
                                min={1}
                                value={l.qty}
                                onChange={(e) => {
                                  const v = Math.max(1, Number(e.target.value) || 1);
                                  setDraftLines((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, qty: v } : x)),
                                  );
                                }}
                                className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-right font-bold"
                              />
                            </td>
                            <td className="py-1.5 pl-2">
                              <input
                                type="text"
                                value={l.item_note}
                                onChange={(e) =>
                                  setDraftLines((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, item_note: e.target.value } : x)),
                                  )
                                }
                                placeholder="Opsional..."
                                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                              />
                            </td>
                            <td className="py-1.5 pr-2 text-center">
                              <button
                                type="button"
                                onClick={() => setDraftLines((prev) => prev.filter((_, i) => i !== idx))}
                                className="text-rose-500 hover:text-rose-700 p-1"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div>
                <label className="block font-bold text-slate-500 mb-1">Catatan Tambahan</label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Nomor surat permohonan sponsor / keterangan acara..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={savingDraft}
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingDraft || draftLines.length === 0}
                  className="rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white px-5 py-2 font-extrabold"
                >
                  {savingDraft ? 'Menyimpan...' : 'Simpan Draft Goods Issue'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {(detailDoc || detailLoading) && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => !actionBusy && setDetailDoc(null)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden my-4"
            onClick={(e) => e.stopPropagation()}
          >
            {detailLoading || !detailDoc ? (
              <div className="p-8 text-center text-xs text-slate-500">Memuat detail dokumen...</div>
            ) : (
              <>
                <div className="px-5 py-4 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-base font-black text-slate-900 dark:text-white">
                        {detailDoc.no_issue}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                          (STATUS_BADGE[detailDoc.status] ?? { cls: 'bg-slate-100 text-slate-700' }).cls
                        }`}
                      >
                        {detailDoc.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {detailDoc.issue_type} · Cost Bearer: <b>{detailDoc.cost_bearer}</b> · Lokasi:{' '}
                      <b>{detailDoc.kode_pameran}</b>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => setDetailDoc(null)}
                    className="rounded-lg p-1 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="p-5 space-y-4 text-xs max-h-[78vh] overflow-y-auto">
                  <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/50 dark:bg-slate-950/30">
                    <div>
                      <div className="text-[10px] uppercase text-slate-400 font-bold">Penerima / Lembaga</div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {detailDoc.recipient_name}
                        {detailDoc.recipient_org ? ` — ${detailDoc.recipient_org}` : ''}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-slate-400 font-bold">Cost Center / Event</div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {detailDoc.cost_center}
                        {detailDoc.event_code ? ` · ${detailDoc.event_code}` : ''}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-slate-400 font-bold">Dibuat Oleh</div>
                      <div>{detailDoc.created_by}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-slate-400 font-bold">Disetujui SPV/Manager</div>
                      <div className="font-bold text-emerald-700 dark:text-emerald-400">
                        {detailDoc.approved_by || 'Belum disetujui'}
                      </div>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-xs tabular-nums">
                      <thead className="bg-slate-50 dark:bg-slate-800/70 text-[10px] uppercase text-slate-500">
                        <tr>
                          <th className="py-2 pl-3 text-left">SKU</th>
                          <th className="py-2 text-left">Nama Barang</th>
                          <th className="py-2 text-right">Qty</th>
                          <th className="py-2 text-right">HPP Satuan</th>
                          <th className="py-2 pr-3 text-right">Total HPP</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {(detailDoc.items ?? []).map((it) => (
                          <tr key={it.detail_id}>
                            <td className="py-2 pl-3 font-mono font-bold">{it.kode_produk}</td>
                            <td className="py-2">
                              <div>{it.nama_produk}</div>
                              {it.item_note && <div className="text-[10px] text-slate-400">{it.item_note}</div>}
                            </td>
                            <td className="py-2 text-right font-bold">{it.qty}</td>
                            <td className="py-2 text-right">{formatCurrency(it.hpp_unit)}</td>
                            <td className="py-2 pr-3 text-right font-bold text-purple-700 dark:text-purple-300">
                              {formatCurrency(it.total_hpp)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-slate-50 dark:bg-slate-800/60 font-extrabold">
                        <tr>
                          <td colSpan={2} className="py-2 pl-3 text-right">TOTAL</td>
                          <td className="py-2 text-right">{detailDoc.total_qty} pcs</td>
                          <td className="py-2 text-right text-slate-400">Omzet Rp 0</td>
                          <td className="py-2 pr-3 text-right text-purple-700 dark:text-purple-300">
                            {formatCurrency(detailDoc.total_hpp)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>

                  {detailDoc.status !== 'VOIDED' && !isAdminOrDev && (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        PIN 6-Digit Supervisor / Manager (Wajib untuk Approve / Void)
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        value={actionPin}
                        onChange={(e) => setActionPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="6 digit PIN SPV"
                        className="w-48 rounded-xl border border-purple-300 dark:border-purple-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono tracking-widest text-center font-bold"
                      />
                    </div>
                  )}

                  {showVoidBox && detailDoc.status !== 'VOIDED' && (
                    <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 p-3 space-y-2">
                      <label className="block font-bold text-rose-700 dark:text-rose-300">
                        Alasan Pembatalan (VOID) *
                      </label>
                      <input
                        type="text"
                        value={voidReason}
                        onChange={(e) => setVoidReason(e.target.value)}
                        placeholder="Misal: Acara sponsor ditunda, barang dikembalikan ke gudang"
                        className="w-full rounded-xl border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 px-3 py-2"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowVoidBox(false)}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-bold"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleVoid()}
                          className="rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-1.5 font-extrabold"
                        >
                          {actionBusy ? 'Memproses...' : 'Konfirmasi VOID'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handlePrintDoc(detailDoc.issue_id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 font-bold"
                      >
                        <Printer className="h-4 w-4" /> Cetak Berita Acara (3 TTD)
                      </button>
                      {detailDoc.status !== 'VOIDED' && !showVoidBox && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => setShowVoidBox(true)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 px-3 py-2 font-bold hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Ban className="h-4 w-4" /> Void Dokumen
                        </button>
                      )}
                    </div>

                    {detailDoc.status === 'DRAFT' && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleApprove()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-4 py-2 font-extrabold shadow-sm"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {actionBusy ? 'Memproses...' : 'Setujui & Potong Stok'}
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {printDocs && (
        <PrintDocumentViewer open={true} documents={printDocs} onClose={() => setPrintDocs(null)} />
      )}
    </div>
  );
}