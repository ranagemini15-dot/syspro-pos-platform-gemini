import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  CreditCard,
  FileCheck2,
  FileText,
  Plus,
  Printer,
  RefreshCw,
  Users,
  X,
} from 'lucide-react';
import {
  backofficeApi,
  type AccCOA,
  type FinAPBill,
  type FinARInvoice,
  type FinPaymentAllocation,
} from '../../../lib/backofficeApi';
import type { PrintableDocument } from '../../../lib/documentPrintStandard';
import { formatCurrency } from '../../../lib/format';
import { formatAppDate, getAppMonthStartIso, getAppTodayIso } from '../../../lib/regional';
import type { OrgScopeSelection } from '../../common/OrgScopeBar';
import { PrintDocumentViewer } from '../../common/PrintDocumentViewer';
import { AppDateInput } from '../../ui/AppDateInput';
import { FinanceAllocationModal } from './FinanceAllocationModal';
import { CreateAPBillModal, CreateARInvoiceModal } from './FinanceArapModals';
import { FinanceHRISPanel } from './FinanceHRISPanel';
import {
  buildAPBillPrintableDoc,
  buildARInvoicePrintableDoc,
  buildPaymentAllocationPrintableDoc,
} from './financeArapPrintDocs';

type SubTab = 'ar' | 'ap' | 'alloc' | 'hris';

export function FinanceArapTab({
  entityId,
  entityName,
  scope,
  coaList,
}: {
  entityId: number;
  entityName?: string;
  scope: OrgScopeSelection;
  coaList: AccCOA[];
}) {
  const qc = useQueryClient();
  const [subTab, setSubTab] = useState<SubTab>('ar');
  const [startDate, setStartDate] = useState(() => getAppMonthStartIso());
  const [endDate, setEndDate] = useState(() => getAppTodayIso());
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [arModalOpen, setArModalOpen] = useState(false);
  const [apModalOpen, setApModalOpen] = useState(false);
  const [allocModal, setAllocModal] = useState<{ mode: 'AR_RECEIPT' | 'AP_PAYMENT'; docNo?: string } | null>(null);
  const [voidModal, setVoidModal] = useState<{ kind: 'ar' | 'ap' | 'alloc'; id: number; docNo: string } | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [printDoc, setPrintDoc] = useState<PrintableDocument | null>(null);

  const currenciesQ = useQuery({
    queryKey: ['fin-currencies', false],
    queryFn: () => backofficeApi.listFinCurrencies(false),
    staleTime: 60_000,
  });

  const arQ = useQuery({
    queryKey: ['fin-ar-invoices', entityId, scope.branchId, scope.outletId, statusFilter, startDate, endDate, search],
    queryFn: () =>
      backofficeApi.listFinARInvoices({
        entity_id: entityId || undefined,
        branch_id: scope.branchId,
        outlet_id: scope.outletId,
        status: statusFilter || undefined,
        tgl_awal: startDate,
        tgl_akhir: endDate,
        q: search.trim() || undefined,
      }),
    enabled: subTab === 'ar',
  });

  const apQ = useQuery({
    queryKey: ['fin-ap-bills', entityId, scope.branchId, scope.outletId, statusFilter, startDate, endDate, search],
    queryFn: () =>
      backofficeApi.listFinAPBills({
        entity_id: entityId || undefined,
        branch_id: scope.branchId,
        outlet_id: scope.outletId,
        status: statusFilter || undefined,
        tgl_awal: startDate,
        tgl_akhir: endDate,
        q: search.trim() || undefined,
      }),
    enabled: subTab === 'ap',
  });

  const allocQ = useQuery({
    queryKey: ['fin-allocations', entityId, scope.branchId, scope.outletId, statusFilter, startDate, endDate, search],
    queryFn: () =>
      backofficeApi.listFinPaymentAllocations({
        entity_id: entityId || undefined,
        branch_id: scope.branchId,
        outlet_id: scope.outletId,
        status: statusFilter || undefined,
        tgl_awal: startDate,
        tgl_akhir: endDate,
        q: search.trim() || undefined,
      }),
    enabled: subTab === 'alloc',
  });

  const invalidateAll = () => {
    void qc.invalidateQueries({ queryKey: ['fin-ar-invoices'] });
    void qc.invalidateQueries({ queryKey: ['fin-ap-bills'] });
    void qc.invalidateQueries({ queryKey: ['fin-allocations'] });
    void qc.invalidateQueries({ queryKey: ['fin-hris-batches'] });
    void qc.invalidateQueries({ queryKey: ['fin-open-items-alloc'] });
    void qc.invalidateQueries({ queryKey: ['acc-journals'] });
    void qc.invalidateQueries({ queryKey: ['acc-pending-cutoff'] });
  };

  const postArMut = useMutation({
    mutationFn: (id: number) => backofficeApi.postFinARInvoice(id),
    onSuccess: (d) => {
      setBanner({ type: 'ok', text: `AR Invoice ${d.invoice_no} berhasil diposting (${d.journal_no || 'POSTED'}).` });
      invalidateAll();
    },
    onError: (e: Error) => setBanner({ type: 'err', text: e.message }),
  });

  const postApMut = useMutation({
    mutationFn: (id: number) => backofficeApi.postFinAPBill(id),
    onSuccess: (d) => {
      setBanner({ type: 'ok', text: `AP Bill ${d.bill_no} berhasil diposting (${d.journal_no || 'POSTED'}).` });
      invalidateAll();
    },
    onError: (e: Error) => setBanner({ type: 'err', text: e.message }),
  });

  const voidMut = useMutation({
    mutationFn: async (p: { kind: 'ar' | 'ap' | 'alloc'; id: number; reason: string }): Promise<void> => {
      if (p.kind === 'ar') {
        await backofficeApi.voidFinARInvoice(p.id, { reason: p.reason });
        return;
      }
      if (p.kind === 'ap') {
        await backofficeApi.voidFinAPBill(p.id, { reason: p.reason });
        return;
      }
      await backofficeApi.voidFinPaymentAllocation(p.id, { reason: p.reason });
    },
    onSuccess: () => {
      const no = voidModal?.docNo || '';
      setVoidModal(null);
      setVoidReason('');
      setBanner({ type: 'ok', text: `Dokumen ${no} berhasil dibatalkan (VOIDED + Reversal GL).` });
      invalidateAll();
    },
    onError: (e: Error) => setBanner({ type: 'err', text: e.message }),
  });

  const handlePrintAR = async (id: number) => {
    try {
      const full: FinARInvoice = await backofficeApi.getFinARInvoice(id);
      setPrintDoc(buildARInvoicePrintableDoc(full, { entityName }));
    } catch (e) {
      setBanner({ type: 'err', text: e instanceof Error ? e.message : 'Gagal memuat cetak AR Invoice.' });
    }
  };

  const handlePrintAP = async (id: number) => {
    try {
      const full: FinAPBill = await backofficeApi.getFinAPBill(id);
      setPrintDoc(buildAPBillPrintableDoc(full, { entityName }));
    } catch (e) {
      setBanner({ type: 'err', text: e instanceof Error ? e.message : 'Gagal memuat cetak AP Bill.' });
    }
  };

  const handlePrintAlloc = async (id: number) => {
    try {
      const full: FinPaymentAllocation = await backofficeApi.getFinPaymentAllocation(id);
      setPrintDoc(buildPaymentAllocationPrintableDoc(full, { entityName }));
    } catch (e) {
      setBanner({ type: 'err', text: e instanceof Error ? e.message : 'Gagal memuat cetak Alokasi.' });
    }
  };

  const currencies = currenciesQ.data?.items ?? [];
  const arList = arQ.data?.items ?? [];
  const apList = apQ.data?.items ?? [];
  const allocList = allocQ.data?.items ?? [];

  const subTabs: Array<{ id: SubTab; label: string; icon: typeof FileText }> = [
    { id: 'ar', label: 'Piutang B2B (AR)', icon: FileText },
    { id: 'ap', label: 'Utang & 3-Way Match (AP)', icon: FileCheck2 },
    { id: 'alloc', label: 'Alokasi Pembayaran', icon: CreditCard },
    { id: 'hris', label: 'Pelunasan HRIS 1202.01', icon: Users },
  ];

  return (
    <div className="space-y-4">
      {banner && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 ${
            banner.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {subTabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  subTab === t.id
                    ? 'bg-slate-900 dark:bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setArModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 text-xs font-bold"
          >
            <Plus className="h-3.5 w-3.5" /> + AR Invoice
          </button>
          <button
            type="button"
            onClick={() => setApModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 text-xs font-bold"
          >
            <Plus className="h-3.5 w-3.5" /> + AP Bill
          </button>
          <button
            type="button"
            onClick={() => setAllocModal({ mode: 'AR_RECEIPT' })}
            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-bold"
          >
            <CreditCard className="h-3.5 w-3.5" /> Terima AR
          </button>
          <button
            type="button"
            onClick={() => setAllocModal({ mode: 'AP_PAYMENT' })}
            className="inline-flex items-center gap-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 text-xs font-bold"
          >
            <CreditCard className="h-3.5 w-3.5" /> Bayar AP
          </button>
        </div>
      </div>

      {subTab !== 'hris' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <AppDateInput
              value={startDate}
              onChange={setStartDate}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs w-32"
            />
            <span className="text-xs text-slate-400">s/d</span>
            <AppDateInput
              value={endDate}
              onChange={setEndDate}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs w-32"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold"
            >
              <option value="">Semua Status</option>
              <option value="DRAFT">DRAFT</option>
              <option value="POSTED">POSTED</option>
              <option value="PARTIAL">PARTIAL</option>
              <option value="PAID">PAID</option>
              <option value="VOIDED">VOIDED</option>
            </select>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nomor dokumen / pihak..."
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs w-52"
            />
          </div>
          <button
            type="button"
            onClick={() => invalidateAll()}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-bold"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      )}

      {subTab === 'ar' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4">No. Faktur / GL</th>
                <th className="py-2.5 px-3">Tgl / Jatuh Tempo</th>
                <th className="py-2.5 px-3">Pelanggan &amp; Uraian</th>
                <th className="py-2.5 px-3 text-right">Total (IDR)</th>
                <th className="py-2.5 px-3 text-right">Sisa Piutang</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {arList.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Belum ada AR Invoice B2B pada rentang &amp; lingkup area ini.
                  </td>
                </tr>
              ) : (
                arList.map((d) => (
                  <tr key={d.invoice_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-4">
                      <div className="font-mono font-extrabold text-slate-900 dark:text-white">{d.invoice_no}</div>
                      {d.journal_no && <div className="font-mono text-[10px] text-indigo-600">{d.journal_no}</div>}
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px]">
                      <div>{formatAppDate(d.invoice_date)}</div>
                      <div className="text-[10px] text-slate-500">JT: {formatAppDate(d.due_date)}</div>
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-bold text-slate-900 dark:text-white">{d.customer_name}</div>
                      <div className="text-[10px] text-slate-500 truncate max-w-xs">{d.description}</div>
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      <div className="font-bold">{formatCurrency(d.total_base)}</div>
                      {d.dp_applied_base > 0 && (
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                          DP: -{formatCurrency(d.dp_applied_base)}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-extrabold tabular-nums text-rose-600">
                      {formatCurrency(d.remaining_base)}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">
                        {d.status}
                      </span>
                    </td>
                    <td className="py-2 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handlePrintAR(d.invoice_id)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-indigo-600"
                          title="Cetak PDF Faktur"
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </button>
                        {d.status === 'DRAFT' && (
                          <button
                            type="button"
                            onClick={() => postArMut.mutate(d.invoice_id)}
                            className="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold"
                          >
                            Post
                          </button>
                        )}
                        {(d.status === 'POSTED' || d.status === 'PARTIAL') && (
                          <button
                            type="button"
                            onClick={() => setAllocModal({ mode: 'AR_RECEIPT', docNo: d.invoice_no })}
                            className="px-2 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-bold"
                          >
                            Terima
                          </button>
                        )}
                        {d.status !== 'VOIDED' && d.paid_base_amount <= 0.005 && (
                          <button
                            type="button"
                            onClick={() => setVoidModal({ kind: 'ar', id: d.invoice_id, docNo: d.invoice_no })}
                            className="p-1.5 rounded-lg border border-rose-200 text-rose-600"
                            title="Void Invoice"
                          >
                            <Ban className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'ap' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4">No. AP Bill / GL</th>
                <th className="py-2.5 px-3">Tgl / JT</th>
                <th className="py-2.5 px-3">Vendor &amp; 3-Way Match</th>
                <th className="py-2.5 px-3 text-right">Net Utang (IDR)</th>
                <th className="py-2.5 px-3 text-right">Sisa Utang</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {apList.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Belum ada AP Vendor Bill pada rentang &amp; lingkup area ini.
                  </td>
                </tr>
              ) : (
                apList.map((b) => (
                  <tr key={b.bill_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-4">
                      <div className="font-mono font-extrabold text-slate-900 dark:text-white">{b.bill_no}</div>
                      {b.journal_no && <div className="font-mono text-[10px] text-indigo-600">{b.journal_no}</div>}
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px]">
                      <div>{formatAppDate(b.bill_date)}</div>
                      <div className="text-[10px] text-slate-500">JT: {formatAppDate(b.due_date)}</div>
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-bold text-slate-900 dark:text-white">{b.vendor_name}</div>
                      <div className="text-[10px] text-slate-500">
                        <span className="font-bold text-sky-700 dark:text-sky-400">{b.match_status}</span>
                        {b.po_no ? ` · PO ${b.po_no}` : ''}
                        {b.grn_no ? ` · GRN ${b.grn_no}` : ''}
                        {b.wht_base > 0 ? ` · ${b.wht_code} ${formatCurrency(b.wht_base)}` : ''}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold tabular-nums">
                      {formatCurrency(b.total_base)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-extrabold tabular-nums text-rose-600">
                      {formatCurrency(b.remaining_base)}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">
                        {b.status}
                      </span>
                    </td>
                    <td className="py-2 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handlePrintAP(b.bill_id)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-indigo-600"
                          title="Cetak PDF AP Bill"
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </button>
                        {b.status === 'DRAFT' && (
                          <button
                            type="button"
                            onClick={() => postApMut.mutate(b.bill_id)}
                            className="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold"
                          >
                            Post
                          </button>
                        )}
                        {(b.status === 'POSTED' || b.status === 'PARTIAL') && (
                          <button
                            type="button"
                            onClick={() => setAllocModal({ mode: 'AP_PAYMENT', docNo: b.bill_no })}
                            className="px-2 py-1 rounded-lg bg-amber-600 text-white text-[10px] font-bold"
                          >
                            Bayar
                          </button>
                        )}
                        {b.status !== 'VOIDED' && b.paid_base_amount <= 0.005 && (
                          <button
                            type="button"
                            onClick={() => setVoidModal({ kind: 'ap', id: b.bill_id, docNo: b.bill_no })}
                            className="p-1.5 rounded-lg border border-rose-200 text-rose-600"
                            title="Void AP Bill"
                          >
                            <Ban className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'alloc' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4">No. Alokasi / GL</th>
                <th className="py-2.5 px-3">Tanggal</th>
                <th className="py-2.5 px-3">Tipe &amp; Rekening</th>
                <th className="py-2.5 px-3 text-right">Pokok / PPh</th>
                <th className="py-2.5 px-3 text-right">Selisih Kurs</th>
                <th className="py-2.5 px-3 text-right">Kas/Bank Neto</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {allocList.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Belum ada riwayat alokasi pembayaran pada rentang ini.
                  </td>
                </tr>
              ) : (
                allocList.map((a) => (
                  <tr key={a.allocation_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-4">
                      <div className="font-mono font-extrabold text-slate-900 dark:text-white">{a.allocation_no}</div>
                      {a.journal_no && <div className="font-mono text-[10px] text-indigo-600">{a.journal_no}</div>}
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px]">{formatAppDate(a.payment_date)}</td>
                    <td className="py-2 px-3">
                      <div className="font-bold">{a.allocation_type}</div>
                      <div className="text-[10px] text-slate-500">
                        {a.cash_account_code} {a.cash_account_name} · {a.partner_name || '-'}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      <div>{formatCurrency(a.total_allocated_base)}</div>
                      {a.total_wht_base > 0 && (
                        <div className="text-[10px] text-amber-600">PPh: {formatCurrency(a.total_wht_base)}</div>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {Math.abs(a.total_fx_gain_loss) > 0.005 ? formatCurrency(a.total_fx_gain_loss) : '-'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(a.net_cash_base)}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">
                        {a.status}
                      </span>
                    </td>
                    <td className="py-2 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handlePrintAlloc(a.allocation_id)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-indigo-600"
                          title="Cetak PDF Alokasi"
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </button>
                        {a.status !== 'VOIDED' && (
                          <button
                            type="button"
                            onClick={() => setVoidModal({ kind: 'alloc', id: a.allocation_id, docNo: a.allocation_no })}
                            className="p-1.5 rounded-lg border border-rose-200 text-rose-600"
                            title="Void Alokasi"
                          >
                            <Ban className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'hris' && (
        <FinanceHRISPanel
          entityId={entityId}
          branchId={scope.branchId}
          outletId={scope.outletId}
          coaList={coaList}
          onPrintAllocation={(doc) => setPrintDoc(buildPaymentAllocationPrintableDoc(doc, { entityName }))}
        />
      )}

      {arModalOpen && (
        <CreateARInvoiceModal
          entityId={entityId}
          branchId={scope.branchId}
          outletId={scope.outletId}
          coaList={coaList}
          currencies={currencies}
          onClose={() => setArModalOpen(false)}
          onCreated={(doc) => {
            setArModalOpen(false);
            setSubTab('ar');
            setBanner({ type: 'ok', text: `AR Invoice ${doc.invoice_no} berhasil dibuat (${doc.status}).` });
            invalidateAll();
          }}
        />
      )}

      {apModalOpen && (
        <CreateAPBillModal
          entityId={entityId}
          branchId={scope.branchId}
          outletId={scope.outletId}
          coaList={coaList}
          currencies={currencies}
          onClose={() => setApModalOpen(false)}
          onCreated={(doc) => {
            setApModalOpen(false);
            setSubTab('ap');
            setBanner({ type: 'ok', text: `AP Bill ${doc.bill_no} berhasil dibuat (${doc.status} · ${doc.match_status}).` });
            invalidateAll();
          }}
        />
      )}

      {allocModal && (
        <FinanceAllocationModal
          mode={allocModal.mode}
          entityId={entityId}
          branchId={scope.branchId}
          outletId={scope.outletId}
          coaList={coaList}
          currencies={currencies}
          initialDocNo={allocModal.docNo}
          onClose={() => setAllocModal(null)}
          onSuccess={(doc) => {
            setAllocModal(null);
            setSubTab('alloc');
            setBanner({
              type: 'ok',
              text: `Alokasi ${doc.allocation_no} (${doc.journal_no || 'POSTED'}) berhasil dicatat sebesar ${formatCurrency(doc.net_cash_base)}.`,
            });
            invalidateAll();
          }}
        />
      )}

      {voidModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-rose-700 text-white">
              <h3 className="text-sm font-extrabold">Batalkan Dokumen {voidModal.docNo}</h3>
              <button type="button" onClick={() => setVoidModal(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600 dark:text-slate-300">
                Pembatalan otomatis membuat <strong>Jurnal Pembalik (Reversal)</strong> di Buku Besar dan memulihkan status Open Item sesuai standar audit PSAK.
              </p>
              <label className="block space-y-1">
                <span className="font-bold">Alasan Pembatalan *</span>
                <input
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="Contoh: Salah nominal / revisi faktur"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setVoidModal(null)} className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold">
                  Batal
                </button>
                <button
                  type="button"
                  disabled={voidMut.isPending || !voidReason.trim()}
                  onClick={() => voidMut.mutate({ kind: voidModal.kind, id: voidModal.id, reason: voidReason.trim() })}
                  className="rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white px-4 py-2 font-bold"
                >
                  {voidMut.isPending ? 'Memproses...' : 'Konfirmasi Void & Reversal'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {printDoc && <PrintDocumentViewer open={Boolean(printDoc)} documents={[printDoc]} onClose={() => setPrintDoc(null)} />}
    </div>
  );
}