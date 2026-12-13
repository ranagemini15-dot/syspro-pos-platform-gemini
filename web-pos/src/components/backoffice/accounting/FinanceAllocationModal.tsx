import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import {
  backofficeApi,
  type AccCOA,
  type AccOpenItem,
  type FinCurrency,
  type FinPaymentAllocation,
  type FinWHTCode,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { formatAppDate, getAppTodayIso } from '../../../lib/regional';
import { AppDateInput } from '../../ui/AppDateInput';

interface AllocRowDraft {
  checked: boolean;
  amount: number;
  whtCode: FinWHTCode;
  whtAmount: number;
  memo: string;
}

const AR_CATEGORIES = new Set(['AR_TRADE', 'AR_EMPLOYEE_DEDUCTION', 'CASH_ADVANCE']);

export function FinanceAllocationModal({
  mode,
  entityId,
  branchId,
  outletId,
  coaList,
  currencies,
  initialDocNo,
  onClose,
  onSuccess,
}: {
  mode: 'AR_RECEIPT' | 'AP_PAYMENT';
  entityId: number;
  branchId: number | null;
  outletId: number | null;
  coaList: AccCOA[];
  currencies: FinCurrency[];
  initialDocNo?: string;
  onClose: () => void;
  onSuccess: (doc: FinPaymentAllocation) => void;
}) {
  const cashCOAs = useMemo(
    () => coaList.filter((a) => !a.is_header && a.is_active && a.is_cash_bank),
    [coaList],
  );

  const [paymentDate, setPaymentDate] = useState(() => getAppTodayIso());
  const [cashAccountId, setCashAccountId] = useState<number>(cashCOAs[0]?.account_id ?? 0);
  const [currencyCode, setCurrencyCode] = useState('IDR');
  const [exchangeRate, setExchangeRate] = useState(1);
  const [bankAdminFee, setBankAdminFee] = useState(0);
  const [referenceNo, setReferenceNo] = useState('');
  const [description, setDescription] = useState(
    mode === 'AR_RECEIPT' ? 'Penerimaan pelunasan piutang' : 'Pembayaran tagihan utang vendor',
  );
  const [supplierFilter, setSupplierFilter] = useState('');
  const [docSearch, setDocSearch] = useState('');
  const [drafts, setDrafts] = useState<Record<number, AllocRowDraft>>({});

  const suppliersQ = useQuery({
    queryKey: ['fin-alloc-suppliers-lookup'],
    queryFn: () => backofficeApi.listSuppliers(),
    enabled: mode === 'AP_PAYMENT',
    staleTime: 60_000,
  });

  const customersQ = useQuery({
    queryKey: ['fin-alloc-customers-lookup'],
    queryFn: () => backofficeApi.listCustomers(''),
    enabled: mode === 'AR_RECEIPT',
    staleTime: 60_000,
  });
  const [errMsg, setErrMsg] = useState('');

  const openItemsQ = useQuery({
    queryKey: ['fin-open-items-alloc', entityId],
    queryFn: () => backofficeApi.listAccOpenItems({ entity_id: entityId || undefined }),
  });

  const eligibleItems: AccOpenItem[] = useMemo(() => {
    const all = openItemsQ.data?.items ?? [];
    const sup = supplierFilter.trim().toLowerCase();
    const q = docSearch.trim().toLowerCase();
    return all.filter((it) => {
      if (it.status !== 'OPEN' && it.status !== 'PARTIAL') return false;
      if (it.remaining_amount <= 0.005) return false;
      const isAR = AR_CATEGORIES.has(it.item_category);
      if (mode === 'AR_RECEIPT' ? !isAR : isAR) return false;
      if (sup && (it.partner_id || '').toLowerCase() !== sup) return false;
      if (q) {
        const hay = `${it.source_doc_no} ${it.partner_id} ${it.partner_name || ''} ${it.item_category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [openItemsQ.data?.items, mode, supplierFilter, docSearch]);

  useEffect(() => {
    if (!initialDocNo || eligibleItems.length === 0) return;
    const found = eligibleItems.find((it) => it.source_doc_no === initialDocNo);
    if (!found) return;
    setDrafts((prev) => {
      if (prev[found.open_item_id]) return prev;
      return {
        ...prev,
        [found.open_item_id]: {
          checked: true,
          amount: found.remaining_amount,
          whtCode: 'NONE',
          whtAmount: 0,
          memo: '',
        },
      };
    });
  }, [initialDocNo, eligibleItems]);

  const rateMut = useMutation({
    mutationFn: () =>
      backofficeApi.resolveFinExchangeRate({
        entity_id: entityId || undefined,
        from_currency: currencyCode,
        rate_type: 'TRANSACTION',
        date: paymentDate,
      }),
    onSuccess: (r) => {
      setExchangeRate(r.rate);
      setErrMsg('');
    },
    onError: (e: Error) => setErrMsg(e.message),
  });

  const selectedLines = useMemo(() => {
    return eligibleItems
      .map((it) => ({ item: it, d: drafts[it.open_item_id] }))
      .filter((x) => x.d?.checked && x.d.amount > 0);
  }, [eligibleItems, drafts]);

  const effRate = currencyCode === 'IDR' ? 1 : Number(exchangeRate) || 0;
  const totalAllocForeign = selectedLines.reduce((s, x) => s + (x.d?.amount || 0), 0);
  const totalWhtForeign = selectedLines.reduce((s, x) => s + (x.d?.whtAmount || 0), 0);
  const totalSettledBase = Math.round(totalAllocForeign * effRate * 100) / 100;
  const totalWhtBase = Math.round(totalWhtForeign * effRate * 100) / 100;
  const netCashBase =
    mode === 'AP_PAYMENT'
      ? Math.round((totalSettledBase - totalWhtBase + (Number(bankAdminFee) || 0)) * 100) / 100
      : Math.round((totalSettledBase - totalWhtBase - (Number(bankAdminFee) || 0)) * 100) / 100;

  const submitMut = useMutation({
    mutationFn: () =>
      backofficeApi.createFinPaymentAllocation({
        entity_id: entityId || undefined,
        branch_id: branchId,
        outlet_id: outletId,
        allocation_type: mode,
        payment_date: paymentDate,
        cash_account_id: cashAccountId,
        currency_code: currencyCode,
        exchange_rate: currencyCode === 'IDR' ? 1 : Number(exchangeRate) || 0,
        bank_admin_fee_base: Number(bankAdminFee) || 0,
        reference_no: referenceNo.trim(),
        description: description.trim(),
        lines: selectedLines.map((x) => ({
          open_item_id: x.item.open_item_id,
          allocated_foreign_amount: x.d.amount,
          wht_code: x.d.whtCode,
          wht_foreign_amount: x.d.whtCode === 'NONE' ? 0 : x.d.whtAmount,
          memo: x.d.memo.trim(),
        })),
      }),
    onSuccess: (doc) => onSuccess(doc),
    onError: (e: Error) => setErrMsg(e.message),
  });

  const toggleItem = (it: AccOpenItem, checked: boolean) => {
    setDrafts((prev) => ({
      ...prev,
      [it.open_item_id]: prev[it.open_item_id]
        ? { ...prev[it.open_item_id], checked }
        : { checked, amount: it.remaining_amount, whtCode: 'NONE', whtAmount: 0, memo: '' },
    }));
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-4">
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 text-white">
          <div>
            <h3 className="text-sm font-extrabold">
              {mode === 'AR_RECEIPT'
                ? 'Alokasi Penerimaan Piutang Parsial / Penuh (AR Receipt)'
                : 'Alokasi Pembayaran Utang Parsial / Penuh (AP Payment)'}
            </h3>
            <p className="text-[11px] text-slate-400">
              1 transfer dapat melunasi sebagian/penuh beberapa tagihan, otomatis menghitung PPh &amp; selisih kurs PSAK 221.
            </p>
          </div>
          <button type="button" onClick={onClose}>
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs max-h-[82vh] overflow-y-auto">
          {errMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40 px-3 py-2 text-rose-700 dark:text-rose-300 font-semibold flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <label className="space-y-1">
              <span className="font-bold">Tanggal Bayar</span>
              <AppDateInput
                value={paymentDate}
                onChange={setPaymentDate}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="font-bold">Rekening Kas / Bank *</span>
              <select
                value={cashAccountId}
                onChange={(e) => setCashAccountId(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-semibold"
              >
                <option value={0}>-- Pilih Rekening Kas/Bank --</option>
                {cashCOAs.map((a) => (
                  <option key={a.account_id} value={a.account_id}>
                    {a.account_code} — {a.account_name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-bold">Biaya Admin Bank (IDR)</span>
              <input
                type="number"
                min={0}
                value={bankAdminFee || ''}
                onChange={(e) => setBankAdminFee(Number(e.target.value) || 0)}
                placeholder="0"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-right"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <label className="space-y-1">
              <span className="font-bold">Mata Uang</span>
              <select
                value={currencyCode}
                onChange={(e) => {
                  setCurrencyCode(e.target.value);
                  if (e.target.value === 'IDR') setExchangeRate(1);
                }}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono font-bold"
              >
                {currencies.length === 0 && <option value="IDR">IDR</option>}
                {currencies.map((c) => (
                  <option key={c.currency_code} value={c.currency_code}>
                    {c.currency_code}
                  </option>
                ))}
              </select>
            </label>
            <div className="space-y-1">
              <span className="font-bold block">Kurs Bayar (IDR)</span>
              <div className="flex gap-1">
                <input
                  type="number"
                  step="0.01"
                  disabled={currencyCode === 'IDR'}
                  value={currencyCode === 'IDR' ? 1 : exchangeRate}
                  onChange={(e) => setExchangeRate(Number(e.target.value) || 0)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60 px-2.5 py-2 font-mono text-right"
                />
                {currencyCode !== 'IDR' && (
                  <button
                    type="button"
                    disabled={rateMut.isPending}
                    onClick={() => rateMut.mutate()}
                    className="rounded-xl bg-indigo-600 text-white px-2 text-[10px] font-bold shrink-0"
                  >
                    Kurs
                  </button>
                )}
              </div>
            </div>
            <label className="space-y-1">
              <span className="font-bold">Ref. Bukti Transfer</span>
              <input
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="No. transfer bank"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Uraian *</span>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mode === 'AP_PAYMENT' ? (
              <select
                value={supplierFilter}
                onChange={(e) => setSupplierFilter(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold min-w-[220px]"
              >
                <option value="">-- Filter Semua Supplier Master --</option>
                {(suppliersQ.data?.items ?? [])
                  .filter((s) => s.is_active !== false)
                  .map((s) => (
                    <option key={s.kode_suplier} value={s.kode_suplier}>
                      {s.kode_suplier} — {s.nama_suplier}
                    </option>
                  ))}
              </select>
            ) : (
              <select
                value={supplierFilter}
                onChange={(e) => setSupplierFilter(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold min-w-[220px]"
              >
                <option value="">-- Filter Semua Pelanggan / Institusi --</option>
                {[...(customersQ.data?.items ?? [])]
                  .sort((a, b) => Number(Boolean(b.is_institution)) - Number(Boolean(a.is_institution)))
                  .slice(0, 200)
                  .map((c) => (
                    <option key={`${c.customer_id ?? c.kode_customer}`} value={c.kode_customer}>
                      {c.kode_customer} — {c.nama_customer}
                      {c.is_institution ? ' [Institusi]' : ''}
                    </option>
                  ))}
              </select>
            )}
            <input
              value={docSearch}
              onChange={(e) => setDocSearch(e.target.value)}
              placeholder="Cari nomor BILL / GRN / INV / nama pihak..."
              className="flex-1 min-w-[200px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
            />
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 px-2.5 text-center">Pilih</th>
                  <th className="py-2 px-2.5">Dokumen &amp; Pihak</th>
                  <th className="py-2 px-2.5">Jatuh Tempo</th>
                  <th className="py-2 px-2.5 text-right">Sisa Terbuka</th>
                  <th className="py-2 px-2.5 text-right">Nominal Alokasi ({currencyCode})</th>
                  <th className="py-2 px-2.5">Potong PPh</th>
                  <th className="py-2 px-2.5 text-right">Nilai PPh</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {openItemsQ.isLoading ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-400">
                      Memuat daftar open items...
                    </td>
                  </tr>
                ) : eligibleItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-400">
                      Tidak ada saldo {mode === 'AR_RECEIPT' ? 'Piutang (AR)' : 'Utang (AP)'} terbuka pada entitas ini.
                    </td>
                  </tr>
                ) : (
                  eligibleItems.map((it) => {
                    const d = drafts[it.open_item_id] ?? {
                      checked: false,
                      amount: it.remaining_amount,
                      whtCode: 'NONE' as FinWHTCode,
                      whtAmount: 0,
                      memo: '',
                    };
                    return (
                      <tr key={it.open_item_id} className={d.checked ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : ''}>
                        <td className="py-2 px-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={d.checked}
                            onChange={(e) => toggleItem(it, e.target.checked)}
                            className="rounded border-slate-300"
                          />
                        </td>
                        <td className="py-2 px-2.5">
                          <div className="font-mono font-bold text-slate-900 dark:text-white">{it.source_doc_no}</div>
                          <div className="text-[10px] text-slate-500">
                            {it.item_category} · {it.partner_name || it.partner_id}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 font-mono text-[11px]">{formatAppDate(it.due_date)}</td>
                        <td className="py-2 px-2.5 text-right font-mono font-bold text-rose-600 dark:text-rose-400">
                          {formatCurrency(it.remaining_amount)}
                        </td>
                        <td className="py-2 px-2.5 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            disabled={!d.checked}
                            value={d.checked ? d.amount : ''}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [it.open_item_id]: { ...d, amount: Number(e.target.value) || 0 },
                              }))
                            }
                            className="w-32 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40 px-2 py-1 font-mono font-bold text-right"
                          />
                        </td>
                        <td className="py-2 px-2.5">
                          <select
                            disabled={!d.checked}
                            value={d.whtCode}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [it.open_item_id]: {
                                  ...d,
                                  whtCode: e.target.value as FinWHTCode,
                                  whtAmount: e.target.value === 'NONE' ? 0 : d.whtAmount,
                                },
                              }))
                            }
                            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40 px-2 py-1 text-[11px]"
                          >
                            <option value="NONE">Tidak Ada</option>
                            <option value="PPH23">PPh 23</option>
                            <option value="PPH4_2">PPh 4(2)</option>
                            <option value="PPH21">PPh 21</option>
                          </select>
                        </td>
                        <td className="py-2 px-2.5 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            disabled={!d.checked || d.whtCode === 'NONE'}
                            value={d.checked && d.whtCode !== 'NONE' ? d.whtAmount || '' : ''}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [it.open_item_id]: { ...d, whtAmount: Number(e.target.value) || 0 },
                              }))
                            }
                            className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40 px-2 py-1 font-mono text-right"
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="space-y-0.5 font-mono text-[11px]">
              <div>
                Item Dipilih: <strong>{selectedLines.length}</strong> · Pokok:{' '}
                <strong>{formatCurrency(totalSettledBase)}</strong> · PPh:{' '}
                <strong>{formatCurrency(totalWhtBase)}</strong>
              </div>
              <div className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                Kas / Bank Neto (IDR): {formatCurrency(netCashBase)}
              </div>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold">
                Batal
              </button>
              <button
                type="button"
                disabled={submitMut.isPending || selectedLines.length === 0 || cashAccountId <= 0}
                onClick={() => submitMut.mutate()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-4 py-2 font-bold"
              >
                <CheckCircle2 className="h-4 w-4" />
                {submitMut.isPending ? 'Memproses...' : 'Post Alokasi Pembayaran'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}