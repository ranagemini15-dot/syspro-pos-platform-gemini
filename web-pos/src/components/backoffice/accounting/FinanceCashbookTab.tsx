import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownCircle,
  ArrowLeftRight,
  ArrowUpCircle,
  Ban,
  CheckCircle2,
  Eye,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  backofficeApi,
  type AccCOA,
  type FinCashVoucher,
  type FinCashVoucherLineInput,
  type FinVoucherType,
  type OrgOutletOption,
} from '../../../lib/backofficeApi';
import type { PrintableDocument } from '../../../lib/documentPrintStandard';
import { formatCurrency } from '../../../lib/format';
import {
  formatAppDate,
  formatAppDateTimeSeconds,
  getAppMonthStartIso,
  getAppTodayIso,
} from '../../../lib/regional';
import { PrintDocumentViewer } from '../../common/PrintDocumentViewer';
import { AppDateInput } from '../../ui/AppDateInput';
import { buildCashVoucherPrintableDoc } from './financePrintDocs';

const VOUCHER_META: Record<string, { label: string; short: string; cls: string }> = {
  CASH_IN: { label: 'Kas/Bank Masuk (BKM)', short: 'BKM Masuk', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' },
  CASH_OUT: { label: 'Kas/Bank Keluar (BKK)', short: 'BKK Keluar', cls: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300' },
  BANK_TRANSFER: { label: 'Transfer Antar Rekening', short: 'Transfer', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300' },
  CASH_ADVANCE: { label: 'Kasbon / Uang Muka', short: 'Kasbon', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
  ADVANCE_SETTLEMENT: { label: 'Pertanggungjawaban Kasbon', short: 'PJK Kasbon', cls: 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300' },
};

export function FinanceCashbookTab({
  entityId,
  entityName,
  coaList,
  outlets,
}: {
  entityId: number;
  entityName?: string;
  coaList: AccCOA[];
  outlets: OrgOutletOption[];
}) {
  const qc = useQueryClient();
  const today = getAppTodayIso();
  const firstDay = getAppMonthStartIso();

  const [asOfDate, setAsOfDate] = useState(today);
  const [startDate, setStartDate] = useState(firstDay);
  const [endDate, setEndDate] = useState(today);
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [detailDoc, setDetailDoc] = useState<FinCashVoucher | null>(null);
  const [voidTarget, setVoidTarget] = useState<FinCashVoucher | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [printDoc, setPrintDoc] = useState<PrintableDocument | null>(null);

  const cashBankCOAs = useMemo(
    () => coaList.filter((a) => !a.is_header && a.is_active && a.is_cash_bank),
    [coaList],
  );
  const postableCOAs = useMemo(
    () => coaList.filter((a) => !a.is_header && a.is_active),
    [coaList],
  );

  // State Form Buat Voucher Baru
  const [vType, setVType] = useState<FinVoucherType>('CASH_OUT');
  const [vDate, setVDate] = useState(today);
  const [outletId, setOutletId] = useState('');
  const [cashAccId, setCashAccId] = useState<number>(0);
  const [targetCashAccId, setTargetCashAccId] = useState<number>(0);
  const [advVoucherId, setAdvVoucherId] = useState<number>(0);
  const [currencyCode, setCurrencyCode] = useState('IDR');
  const [exchangeRate, setExchangeRate] = useState<number>(1);
  const [singleAmount, setSingleAmount] = useState<number>(0);
  const [adminFee, setAdminFee] = useState<number>(0);
  const [partnerType, setPartnerType] = useState('EMPLOYEE');
  const [partnerId, setPartnerId] = useState('');
  const [partnerName, setPartnerName] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [description, setDescription] = useState('');
  const [postImmediate, setPostImmediate] = useState(true);
  const [lines, setLines] = useState<FinCashVoucherLineInput[]>([
    { account_id: 0, foreign_amount: 0, event_code: '', memo: '' },
  ]);
  const [formErr, setFormErr] = useState('');

  const positionsQ = useQuery({
    queryKey: ['fin-cash-positions', entityId, asOfDate],
    queryFn: () => backofficeApi.getFinCashPositions({ entity_id: entityId || undefined, as_of_date: asOfDate }),
  });

  const currenciesQ = useQuery({
    queryKey: ['fin-currencies', false],
    queryFn: () => backofficeApi.listFinCurrencies(false),
    staleTime: 60_000,
  });

  const vouchersQ = useQuery({
    queryKey: ['fin-vouchers', entityId, typeFilter, statusFilter, startDate, endDate, search],
    queryFn: () =>
      backofficeApi.listFinCashVouchers({
        entity_id: entityId || undefined,
        voucher_type: typeFilter || undefined,
        status: statusFilter || undefined,
        tgl_awal: startDate,
        tgl_akhir: endDate,
        q: search.trim() || undefined,
        limit: 150,
      }),
  });

  const postedAdvancesQ = useQuery({
    queryKey: ['fin-vouchers-advances-posted', entityId],
    queryFn: () =>
      backofficeApi.listFinCashVouchers({
        entity_id: entityId || undefined,
        voucher_type: 'CASH_ADVANCE',
        status: 'POSTED',
        limit: 100,
      }),
    enabled: createOpen && vType === 'ADVANCE_SETTLEMENT',
  });

  const invalidateAll = () => {
    void qc.invalidateQueries({ queryKey: ['fin-cash-positions'] });
    void qc.invalidateQueries({ queryKey: ['fin-vouchers'] });
    void qc.invalidateQueries({ queryKey: ['acc-journals'] });
    void qc.invalidateQueries({ queryKey: ['acc-pending-cutoff'] });
  };

  const fetchRateMut = useMutation({
    mutationFn: () =>
      backofficeApi.resolveFinExchangeRate({
        entity_id: entityId || undefined,
        from_currency: currencyCode,
        rate_type: 'TRANSACTION',
        date: vDate,
      }),
    onSuccess: (r) => {
      setExchangeRate(r.rate);
      setFormErr('');
    },
    onError: (e: Error) => setFormErr(`Kurs ${currencyCode} tidak ditemukan: ${e.message}`),
  });

  const createMut = useMutation({
    mutationFn: () => {
      const effectiveRate = currencyCode === 'IDR' ? 1 : Number(exchangeRate) || 0;
      const needsLines = vType === 'CASH_IN' || vType === 'CASH_OUT' || vType === 'ADVANCE_SETTLEMENT';
      return backofficeApi.createFinCashVoucher({
        entity_id: entityId || undefined,
        outlet_id: outletId ? Number(outletId) : null,
        voucher_type: vType,
        voucher_date: vDate,
        cash_account_id: cashAccId,
        target_cash_account_id: vType === 'BANK_TRANSFER' ? targetCashAccId || null : null,
        advance_voucher_id: vType === 'ADVANCE_SETTLEMENT' ? advVoucherId || null : null,
        currency_code: currencyCode,
        exchange_rate: effectiveRate,
        foreign_total_amount: needsLines ? 0 : Number(singleAmount) || 0,
        admin_fee_amount: vType === 'BANK_TRANSFER' ? Number(adminFee) || 0 : 0,
        partner_type: partnerType,
        partner_id: partnerId.trim(),
        partner_name: partnerName.trim(),
        reference_no: referenceNo.trim(),
        description: description.trim(),
        post_immediate: postImmediate,
        lines: needsLines
          ? lines.filter((l) => l.account_id > 0 && Number(l.foreign_amount) > 0).map((l) => ({
              ...l,
              foreign_amount: Number(l.foreign_amount) || 0,
            }))
          : [],
      });
    },
    onSuccess: (doc) => {
      setCreateOpen(false);
      setFormErr('');
      setBanner({
        type: 'ok',
        text: `Voucher ${doc.voucher_no} berhasil dibuat (${doc.status}${doc.journal_no ? ` · Jurnal ${doc.journal_no}` : ''}).`,
      });
      invalidateAll();
    },
    onError: (e: Error) => setFormErr(e.message),
  });

  const postMut = useMutation({
    mutationFn: (id: number) => backofficeApi.postFinCashVoucher(id),
    onSuccess: (doc) => {
      setDetailDoc(doc);
      setBanner({
        type: 'ok',
        text: `Voucher ${doc.voucher_no} berhasil diposting ke Buku Besar (${doc.journal_no || 'POSTED'}).`,
      });
      invalidateAll();
    },
    onError: (e: Error) => setBanner({ type: 'err', text: `Gagal posting voucher: ${e.message}` }),
  });

  const voidMut = useMutation({
    mutationFn: (p: { id: number; reason: string }) =>
      backofficeApi.voidFinCashVoucher(p.id, { reason: p.reason }),
    onSuccess: (doc) => {
      setVoidTarget(null);
      setVoidReason('');
      setDetailDoc(doc);
      setBanner({
        type: 'ok',
        text: `Voucher ${doc.voucher_no} dibatalkan (VOIDED) dan jurnal pembalik otomatis dibuat di Buku Besar.`,
      });
      invalidateAll();
    },
    onError: (e: Error) => setBanner({ type: 'err', text: `Gagal membatalkan voucher: ${e.message}` }),
  });

  const openCreateModal = (initialType: FinVoucherType) => {
    setVType(initialType);
    setVDate(getAppTodayIso());
    setOutletId('');
    setCashAccId(cashBankCOAs[0]?.account_id ?? 0);
    setTargetCashAccId(cashBankCOAs[1]?.account_id ?? cashBankCOAs[0]?.account_id ?? 0);
    setAdvVoucherId(0);
    setCurrencyCode('IDR');
    setExchangeRate(1);
    setSingleAmount(0);
    setAdminFee(0);
    setPartnerType(initialType === 'CASH_ADVANCE' || initialType === 'ADVANCE_SETTLEMENT' ? 'EMPLOYEE' : 'VENDOR');
    setPartnerId('');
    setPartnerName('');
    setReferenceNo('');
    setDescription('');
    setPostImmediate(true);
    setLines([{ account_id: 0, foreign_amount: 0, event_code: '', memo: '' }]);
    setFormErr('');
    setCreateOpen(true);
  };

  const inspectVoucher = async (id: number) => {
    try {
      const full = await backofficeApi.getFinCashVoucher(id);
      setDetailDoc(full);
    } catch (e) {
      setBanner({ type: 'err', text: e instanceof Error ? e.message : 'Gagal memuat detail voucher.' });
    }
  };

  const handlePrintVoucher = async (id: number) => {
    try {
      const full = await backofficeApi.getFinCashVoucher(id);
      setPrintDoc(buildCashVoucherPrintableDoc(full, { entityName }));
    } catch (e) {
      setBanner({ type: 'err', text: e instanceof Error ? e.message : 'Gagal menyiapkan cetak voucher.' });
    }
  };

  const needsLines = vType === 'CASH_IN' || vType === 'CASH_OUT' || vType === 'ADVANCE_SETTLEMENT';
  const effectiveRate = currencyCode === 'IDR' ? 1 : Number(exchangeRate) || 0;
  const formForeignTotal = needsLines
    ? lines.reduce((s, l) => s + (Number(l.foreign_amount) || 0), 0)
    : Number(singleAmount) || 0;
  const formBaseTotal = Math.round(formForeignTotal * effectiveRate * 100) / 100;

  const selectedAdvance = (postedAdvancesQ.data?.items ?? []).find((a) => a.voucher_id === advVoucherId);
  const advanceDiff = selectedAdvance ? Math.round((selectedAdvance.base_total_amount - formBaseTotal) * 100) / 100 : 0;

  const positions = positionsQ.data?.items ?? [];
  const totalLiquidity = positionsQ.data?.total_balance ?? 0;
  const vouchers = vouchersQ.data?.items ?? [];
  const activeCurrencies = currenciesQ.data?.items ?? [];

  return (
    <div className="space-y-5">
      {banner && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 ${
            banner.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Bagian 1: Posisi Saldo Kas & Bank Real-Time */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-indigo-600" />
            <h2 className="text-xs font-extrabold text-slate-900 dark:text-white">
              Posisi Saldo Kas &amp; Bank (Per Tanggal)
            </h2>
            <AppDateInput
              value={asOfDate}
              onChange={setAsOfDate}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs w-32"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => openCreateModal('CASH_IN')}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-bold"
            >
              <ArrowDownCircle className="h-3.5 w-3.5" /> + BKM (Masuk)
            </button>
            <button
              type="button"
              onClick={() => openCreateModal('CASH_OUT')}
              className="inline-flex items-center gap-1 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 text-xs font-bold"
            >
              <ArrowUpCircle className="h-3.5 w-3.5" /> + BKK (Keluar)
            </button>
            <button
              type="button"
              onClick={() => openCreateModal('BANK_TRANSFER')}
              className="inline-flex items-center gap-1 rounded-xl bg-sky-600 hover:bg-sky-700 text-white px-3 py-1.5 text-xs font-bold"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" /> Transfer
            </button>
            <button
              type="button"
              onClick={() => openCreateModal('CASH_ADVANCE')}
              className="inline-flex items-center gap-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 text-xs font-bold"
            >
              <Plus className="h-3.5 w-3.5" /> Kasbon
            </button>
            <button
              type="button"
              onClick={() => openCreateModal('ADVANCE_SETTLEMENT')}
              className="inline-flex items-center gap-1 rounded-xl bg-violet-600 hover:bg-violet-700 text-white px-3 py-1.5 text-xs font-bold"
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> PJK Kasbon
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/60 dark:bg-indigo-950/30 p-3.5">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
              Total Likuiditas Kas &amp; Bank
            </div>
            <div className="mt-1 text-lg font-black tabular-nums text-indigo-950 dark:text-white">
              {formatCurrency(totalLiquidity)}
            </div>
            <div className="mt-1 text-[10px] text-indigo-700/80 dark:text-indigo-300/80">
              {positions.length} rekening aktif s/d {formatAppDate(asOfDate)}
            </div>
          </div>

          {positions.map((pos) => (
            <div
              key={pos.account_id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5"
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-mono font-bold text-slate-500">
                <span>{pos.account_code}</span>
                <span className="truncate">{pos.report_group}</span>
              </div>
              <div className="mt-0.5 text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                {pos.account_name}
              </div>
              <div className="mt-1 text-base font-black tabular-nums text-slate-900 dark:text-white">
                {formatCurrency(pos.balance)}
              </div>
              <div className="mt-1 flex items-center justify-between text-[10px] tabular-nums text-slate-500">
                <span className="text-emerald-600 dark:text-emerald-400">+{formatCurrency(pos.total_in)}</span>
                <span className="text-rose-600 dark:text-rose-400">-{formatCurrency(pos.total_out)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Bagian 2: Filter & Daftar Voucher Kas / Bank */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-950/50">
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
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold"
            >
              <option value="">Semua Tipe Voucher</option>
              <option value="CASH_IN">BKM — Kas/Bank Masuk</option>
              <option value="CASH_OUT">BKK — Kas/Bank Keluar</option>
              <option value="BANK_TRANSFER">TRF — Transfer Rekening</option>
              <option value="CASH_ADVANCE">KSB — Kasbon</option>
              <option value="ADVANCE_SETTLEMENT">PJK — Pertanggungjawaban</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold"
            >
              <option value="">Semua Status</option>
              <option value="POSTED">POSTED</option>
              <option value="DRAFT">DRAFT</option>
              <option value="VOIDED">VOIDED</option>
            </select>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari BKM/BKK/partner/uraian..."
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

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4">No. Voucher / GL</th>
                <th className="py-2.5 px-3">Tanggal</th>
                <th className="py-2.5 px-3">Tipe</th>
                <th className="py-2.5 px-3">Rekening Kas/Bank</th>
                <th className="py-2.5 px-3">Pihak &amp; Uraian</th>
                <th className="py-2.5 px-3 text-right">Nilai (IDR)</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {vouchers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Belum ada transaksi voucher kas/bank pada rentang tanggal ini.
                  </td>
                </tr>
              ) : (
                vouchers.map((v) => {
                  const meta = VOUCHER_META[v.voucher_type] ?? {
                    label: v.voucher_type,
                    short: v.voucher_type,
                    cls: 'bg-slate-100 text-slate-700',
                  };
                  return (
                    <tr key={v.voucher_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2 px-4">
                        <div className="font-mono font-extrabold text-slate-900 dark:text-white">{v.voucher_no}</div>
                        {v.journal_no && (
                          <div className="font-mono text-[10px] text-indigo-600 dark:text-indigo-400">{v.journal_no}</div>
                        )}
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px]">{formatAppDate(v.voucher_date)}</td>
                      <td className="py-2 px-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${meta.cls}`}>
                          {meta.short}
                        </span>
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-semibold text-slate-800 dark:text-slate-100">
                          {v.cash_account_code} — {v.cash_account_name}
                        </div>
                        {v.target_cash_account_code && (
                          <div className="text-[10px] text-sky-600 dark:text-sky-400">
                            → {v.target_cash_account_code} {v.target_cash_account_name}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3 max-w-xs">
                        <div className="font-semibold text-slate-900 dark:text-white truncate">{v.description}</div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {v.partner_name || v.partner_id || '-'}
                          {v.advance_voucher_no ? ` · Ref: ${v.advance_voucher_no}` : ''}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        <div className="font-extrabold text-slate-900 dark:text-white">
                          {formatCurrency(v.base_total_amount)}
                        </div>
                        {v.currency_code !== 'IDR' && (
                          <div className="text-[10px] text-indigo-600 dark:text-indigo-400">
                            {v.currency_code} {v.foreign_total_amount.toLocaleString('id-ID')} @ {v.exchange_rate.toLocaleString('id-ID')}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            v.status === 'POSTED'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : v.status === 'VOIDED'
                                ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {v.status}
                        </span>
                      </td>
                      <td className="py-2 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void inspectVoucher(v.voucher_id)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Lihat Detail"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handlePrintVoucher(v.voucher_id)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-indigo-50 text-indigo-600 dark:text-indigo-400"
                            title="Cetak / PDF Voucher"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                          {v.status === 'DRAFT' && (
                            <button
                              type="button"
                              disabled={postMut.isPending}
                              onClick={() => postMut.mutate(v.voucher_id)}
                              className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold"
                            >
                              Post
                            </button>
                          )}
                          {v.status !== 'VOIDED' && (
                            <button
                              type="button"
                              onClick={() => {
                                setVoidTarget(v);
                                setVoidReason('');
                              }}
                              className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 hover:bg-rose-50 text-rose-600"
                              title="Void / Batalkan Voucher"
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          )}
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

      {/* Modal Buat Voucher Baru (5 Tipe Adaptif) */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-4">
            <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 text-white">
              <div>
                <h3 className="text-sm font-extrabold">
                  Buat Voucher Kas &amp; Bank — {VOUCHER_META[vType]?.label}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Otomatis membentuk jurnal GL berpasangan (IDR) dan melacak sub-ledger kasbon.
                </p>
              </div>
              <button type="button" onClick={() => setCreateOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs max-h-[82vh] overflow-y-auto">
              {/* Switcher 5 Tipe */}
              <div className="flex flex-wrap gap-1.5">
                {(['CASH_IN', 'CASH_OUT', 'BANK_TRANSFER', 'CASH_ADVANCE', 'ADVANCE_SETTLEMENT'] as FinVoucherType[]).map(
                  (t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setVType(t)}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition ${
                        vType === t
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {VOUCHER_META[t].short}
                    </button>
                  ),
                )}
              </div>

              {formErr && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40 px-3 py-2 text-rose-700 dark:text-rose-300 font-semibold">
                  {formErr}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="font-bold">Tanggal Transaksi</span>
                  <AppDateInput
                    value={vDate}
                    onChange={setVDate}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-bold">
                    {vType === 'BANK_TRANSFER'
                      ? 'Rekening Sumber'
                      : vType === 'ADVANCE_SETTLEMENT'
                        ? 'Rekening Kas/Bank Selisih'
                        : 'Rekening Kas / Bank'}
                  </span>
                  <select
                    value={cashAccId}
                    onChange={(e) => setCashAccId(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-semibold"
                  >
                    <option value={0}>-- Pilih Akun Kas/Bank --</option>
                    {cashBankCOAs.map((a) => (
                      <option key={a.account_id} value={a.account_id}>
                        {a.account_code} — {a.account_name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-bold">Outlet / Cabang (Opsional)</span>
                  <select
                    value={outletId}
                    onChange={(e) => setOutletId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                  >
                    <option value="">-- Kantor Pusat / Entitas --</option>
                    {outlets.map((o) => (
                      <option key={o.outlet_id} value={o.outlet_id}>
                        {o.outlet_code} — {o.outlet_name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Khusus Transfer: Rekening Tujuan & Admin */}
              {vType === 'BANK_TRANSFER' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl bg-sky-50/60 dark:bg-sky-950/20 border border-sky-200 dark:border-sky-900/50 p-3">
                  <label className="space-y-1">
                    <span className="font-bold">Rekening Tujuan</span>
                    <select
                      value={targetCashAccId}
                      onChange={(e) => setTargetCashAccId(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-semibold"
                    >
                      <option value={0}>-- Pilih Rekening Tujuan --</option>
                      {cashBankCOAs.map((a) => (
                        <option key={a.account_id} value={a.account_id}>
                          {a.account_code} — {a.account_name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-bold">Nominal Transfer ({currencyCode})</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={singleAmount || ''}
                      onChange={(e) => setSingleAmount(Number(e.target.value) || 0)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono font-bold text-right"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-bold">Biaya Admin Bank (Opsional)</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={adminFee || ''}
                      onChange={(e) => setAdminFee(Number(e.target.value) || 0)}
                      placeholder="0"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-right"
                    />
                  </label>
                </div>
              )}

              {/* Khusus Kasbon */}
              {vType === 'CASH_ADVANCE' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 p-3">
                  <label className="space-y-1">
                    <span className="font-bold">Nominal Kasbon ({currencyCode})</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={singleAmount || ''}
                      onChange={(e) => setSingleAmount(Number(e.target.value) || 0)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono font-bold text-right"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-bold">NIK / ID Penerima *</span>
                    <input
                      value={partnerId}
                      onChange={(e) => setPartnerId(e.target.value)}
                      placeholder="NIK-001"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-bold">Nama Penerima Kasbon *</span>
                    <input
                      value={partnerName}
                      onChange={(e) => setPartnerName(e.target.value)}
                      placeholder="Nama Karyawan / PIC"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                    />
                  </label>
                </div>
              )}

              {/* Khusus Pertanggungjawaban Kasbon */}
              {vType === 'ADVANCE_SETTLEMENT' && (
                <div className="rounded-xl bg-violet-50/60 dark:bg-violet-950/20 border border-violet-200 dark:border-violet-900/50 p-3 space-y-2">
                  <label className="block space-y-1">
                    <span className="font-bold">Pilih Dokumen Kasbon (KSB) Asal *</span>
                    <select
                      value={advVoucherId}
                      onChange={(e) => {
                        const id = Number(e.target.value);
                        setAdvVoucherId(id);
                        const found = (postedAdvancesQ.data?.items ?? []).find((x) => x.voucher_id === id);
                        if (found) {
                          setPartnerId(found.partner_id || '');
                          setPartnerName(found.partner_name || '');
                          setCurrencyCode(found.currency_code || 'IDR');
                          setExchangeRate(found.exchange_rate || 1);
                        }
                      }}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-semibold"
                    >
                      <option value={0}>-- Pilih Dokumen Kasbon POSTED --</option>
                      {(postedAdvancesQ.data?.items ?? []).map((a) => (
                        <option key={a.voucher_id} value={a.voucher_id}>
                          {a.voucher_no} · {formatAppDate(a.voucher_date)} · {a.partner_name || a.partner_id} ·{' '}
                          {formatCurrency(a.base_total_amount)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {selectedAdvance && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
                      <span>Kasbon Dicairkan: {formatCurrency(selectedAdvance.base_total_amount)}</span>
                      <span>Realisasi Nota: {formatCurrency(formBaseTotal)}</span>
                      <span
                        className={
                          advanceDiff > 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : advanceDiff < 0
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-indigo-700 dark:text-indigo-400'
                        }
                      >
                        {advanceDiff > 0
                          ? `Pengembalian Sisa ke Kas/Bank: ${formatCurrency(advanceDiff)}`
                          : advanceDiff < 0
                            ? `Reimbursement ke Karyawan: ${formatCurrency(-advanceDiff)}`
                            : 'Pas (Selisih Rp 0)'}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Mata Uang & Kurs */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="font-bold">Mata Uang</span>
                  <select
                    value={currencyCode}
                    onChange={(e) => {
                      const next = e.target.value;
                      setCurrencyCode(next);
                      if (next === 'IDR') setExchangeRate(1);
                    }}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono font-bold"
                  >
                    {activeCurrencies.length === 0 && <option value="IDR">IDR — Rupiah</option>}
                    {activeCurrencies.map((c) => (
                      <option key={c.currency_code} value={c.currency_code}>
                        {c.currency_code} — {c.currency_name}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="space-y-1">
                  <span className="font-bold block">Kurs ke IDR</span>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      step="0.01"
                      disabled={currencyCode === 'IDR'}
                      value={currencyCode === 'IDR' ? 1 : exchangeRate}
                      onChange={(e) => setExchangeRate(Number(e.target.value) || 0)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60 px-3 py-2 font-mono font-bold text-right"
                    />
                    {currencyCode !== 'IDR' && (
                      <button
                        type="button"
                        disabled={fetchRateMut.isPending}
                        onClick={() => fetchRateMut.mutate()}
                        className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 text-[11px] font-bold shrink-0"
                      >
                        Ambil Kurs
                      </button>
                    )}
                  </div>
                </div>

                <label className="space-y-1">
                  <span className="font-bold">No. Referensi / Bukti Bank</span>
                  <input
                    value={referenceNo}
                    onChange={(e) => setReferenceNo(e.target.value)}
                    placeholder="No. transfer / kuitansi"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
                  />
                </label>
              </div>

              {/* Pihak & Uraian */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {vType !== 'CASH_ADVANCE' && (
                  <label className="space-y-1">
                    <span className="font-bold">Nama Pihak / Vendor / Penerima</span>
                    <input
                      value={partnerName}
                      onChange={(e) => setPartnerName(e.target.value)}
                      placeholder="Opsional"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                    />
                  </label>
                )}
                <label className={`space-y-1 ${vType === 'CASH_ADVANCE' ? 'sm:col-span-3' : 'sm:col-span-2'}`}>
                  <span className="font-bold">Uraian Transaksi *</span>
                  <input
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Contoh: Pembayaran listrik & internet toko bulan Desember 2026"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                  />
                </label>
              </div>

              {/* Tabel Rincian Akun (untuk BKM, BKK, PJK) */}
              {needsLines && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-slate-800 dark:text-slate-200">
                      Rincian Akun Lawan ({vType === 'CASH_IN' ? 'Kredit' : 'Debit'})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setLines([...lines, { account_id: 0, foreign_amount: 0, event_code: '', memo: '' }])
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-bold"
                    >
                      <Plus className="h-3 w-3" /> Tambah Baris
                    </button>
                  </div>

                  <div className="space-y-2">
                    {lines.map((l, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                        <select
                          value={l.account_id}
                          onChange={(e) => {
                            const next = [...lines];
                            next[idx] = { ...next[idx], account_id: Number(e.target.value) };
                            setLines(next);
                          }}
                          className="col-span-5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                        >
                          <option value={0}>-- Pilih Akun COA --</option>
                          {postableCOAs.map((a) => (
                            <option key={a.account_id} value={a.account_id}>
                              {a.account_code} — {a.account_name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={l.foreign_amount || ''}
                          onChange={(e) => {
                            const next = [...lines];
                            next[idx] = { ...next[idx], foreign_amount: Number(e.target.value) || 0 };
                            setLines(next);
                          }}
                          placeholder={`Nominal (${currencyCode})`}
                          className="col-span-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono font-bold text-right"
                        />
                        <input
                          value={l.memo || ''}
                          onChange={(e) => {
                            const next = [...lines];
                            next[idx] = { ...next[idx], memo: e.target.value };
                            setLines(next);
                          }}
                          placeholder="Memo / nota..."
                          className="col-span-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                        />
                        <button
                          type="button"
                          disabled={lines.length <= 1}
                          onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                          className="col-span-1 p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 disabled:opacity-30 flex justify-center"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Footer Total & Submit */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <div className="space-y-1">
                  <label className="inline-flex items-center gap-2 font-bold">
                    <input
                      type="checkbox"
                      checked={postImmediate}
                      onChange={(e) => setPostImmediate(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    Langsung Post ke Buku Besar (GL)
                  </label>
                  <div className="text-[11px] font-mono font-extrabold text-indigo-700 dark:text-indigo-400">
                    Total Ekuivalen IDR: {formatCurrency(formBaseTotal)}
                    {currencyCode !== 'IDR' && ` (${currencyCode} ${formForeignTotal.toLocaleString('id-ID')})`}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCreateOpen(false)}
                    className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={createMut.isPending}
                    onClick={() => createMut.mutate()}
                    className="rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 font-bold"
                  >
                    {createMut.isPending ? 'Menyimpan...' : postImmediate ? 'Simpan & Post GL' : 'Simpan Draft'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Detail Voucher */}
      {detailDoc && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 text-white">
              <div>
                <h3 className="text-sm font-extrabold">
                  {detailDoc.voucher_no} — {VOUCHER_META[detailDoc.voucher_type]?.label}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Tgl: {formatAppDate(detailDoc.voucher_date)} · Status: {detailDoc.status}
                  {detailDoc.journal_no ? ` · Jurnal GL: ${detailDoc.journal_no}` : ''}
                </p>
              </div>
              <button type="button" onClick={() => setDetailDoc(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 dark:bg-slate-950 p-3 border border-slate-200 dark:border-slate-800">
                <div>
                  <span className="text-slate-500">Rekening Kas/Bank:</span>
                  <div className="font-bold">
                    {detailDoc.cash_account_code} — {detailDoc.cash_account_name}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Total (IDR):</span>
                  <div className="font-mono font-extrabold text-indigo-700 dark:text-indigo-400">
                    {formatCurrency(detailDoc.base_total_amount)}
                    {detailDoc.currency_code !== 'IDR' &&
                      ` (${detailDoc.currency_code} ${detailDoc.foreign_total_amount.toLocaleString('id-ID')})`}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Pihak / Partner:</span>
                  <div className="font-semibold">{detailDoc.partner_name || detailDoc.partner_id || '-'}</div>
                </div>
                <div>
                  <span className="text-slate-500">Waktu Posting / Dibuat:</span>
                  <div className="font-mono">
                    {formatAppDateTimeSeconds(detailDoc.posted_at || detailDoc.created_at)}
                  </div>
                </div>
              </div>

              {(detailDoc.lines ?? []).length > 0 && (
                <table className="w-full text-left border-collapse text-xs border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b">
                    <tr>
                      <th className="py-2 px-3">Akun COA</th>
                      <th className="py-2 px-3">Memo</th>
                      <th className="py-2 px-3 text-right">Nominal (IDR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(detailDoc.lines ?? []).map((l) => (
                      <tr key={l.line_id}>
                        <td className="py-2 px-3 font-semibold">
                          <span className="font-mono font-bold text-indigo-600">{l.account_code}</span> — {l.account_name}
                        </td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{l.memo || '-'}</td>
                        <td className="py-2 px-3 text-right font-mono font-bold">{formatCurrency(l.base_amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setPrintDoc(buildCashVoucherPrintableDoc(detailDoc, { entityName }))}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 font-bold"
                >
                  <Printer className="h-4 w-4" /> Cetak / Export PDF
                </button>
                <button
                  type="button"
                  onClick={() => setDetailDoc(null)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Void Voucher (Wajib Alasan Audit) */}
      {voidTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-rose-700 text-white">
              <h3 className="text-sm font-extrabold">Batalkan Voucher {voidTarget.voucher_no}</h3>
              <button type="button" onClick={() => setVoidTarget(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600 dark:text-slate-300">
                Voucher berstatus <strong>POSTED</strong> tidak akan dihapus; sistem akan membuat{' '}
                <strong>Jurnal Pembalik (Reversal)</strong> otomatis di Buku Besar sesuai standar audit PSAK.
              </p>
              <label className="block space-y-1">
                <span className="font-bold">Alasan Pembatalan (Wajib) *</span>
                <input
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="Contoh: Salah pilih rekening bank / nominal"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setVoidTarget(null)} className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold">
                  Batal
                </button>
                <button
                  type="button"
                  disabled={voidMut.isPending || !voidReason.trim()}
                  onClick={() => voidMut.mutate({ id: voidTarget.voucher_id, reason: voidReason.trim() })}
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