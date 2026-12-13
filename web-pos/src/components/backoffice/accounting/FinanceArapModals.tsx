import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertTriangle, CalendarCheck, CheckCircle2, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import {
  backofficeApi,
  type AccCOA,
  type FinAPBill,
  type FinAPBillCategory,
  type FinARInvoice,
  type FinBillingLineInput,
  type FinCurrency,
  type FinEventBillingCandidate,
  type FinThreeWayMatchPreview,
  type FinWHTCode,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { formatAppDate, getAppTodayIso } from '../../../lib/regional';
import { AppDateInput } from '../../ui/AppDateInput';

export function CreateARInvoiceModal({
  entityId,
  branchId,
  outletId,
  coaList,
  currencies,
  onClose,
  onCreated,
}: {
  entityId: number;
  branchId: number | null;
  outletId: number | null;
  coaList: AccCOA[];
  currencies: FinCurrency[];
  onClose: () => void;
  onCreated: (doc: FinARInvoice) => void;
}) {
  const revCOAs = useMemo(
    () =>
      coaList.filter(
        (a) =>
          !a.is_header &&
          a.is_active &&
          (a.account_type === 'REVENUE' || a.account_type === 'OTHER_INCOME' || a.account_type === 'LIABILITY'),
      ),
    [coaList],
  );
  const allPostable = useMemo(() => coaList.filter((a) => !a.is_header && a.is_active), [coaList]);
  const lineAccounts = revCOAs.length > 0 ? revCOAs : allPostable;

  // Lookup Master Pelanggan & Master Event
  const [custSearch, setCustSearch] = useState('');
  const [eventSearch, setEventSearch] = useState('');

  const customersQ = useQuery({
    queryKey: ['fin-ar-customers-lookup'],
    queryFn: () => backofficeApi.listCustomers(''),
    staleTime: 60_000,
  });

  const eventsQ = useQuery({
    queryKey: ['fin-ar-events-lookup'],
    queryFn: () => backofficeApi.listEvents({ ongoing: true }),
    staleTime: 60_000,
  });
  const eventCandidatesQ = useQuery({
    queryKey: ['fin-ar-event-candidates', entityId],
    queryFn: () => backofficeApi.listFinEventBillingCandidates({ entity_id: entityId || undefined, limit: 100 }),
    staleTime: 30_000,
  });

  const [selectedEventId, setSelectedEventId] = useState<number>(0);
  const [bookingCode, setBookingCode] = useState('');
  const [dpAppliedForeign, setDpAppliedForeign] = useState<number>(0);
  const [pulledEvent, setPulledEvent] = useState<FinEventBillingCandidate | null>(null);
  const [eventCandSearch, setEventCandSearch] = useState('');

  const filteredCustomers = useMemo(() => {
    const items = customersQ.data?.items ?? [];
    const q = custSearch.trim().toLowerCase();
    const matched = q
      ? items.filter(
          (c) =>
            (c.kode_customer || '').toLowerCase().includes(q) ||
            (c.nama_customer || '').toLowerCase().includes(q),
        )
      : items;
    // Prioritaskan pelanggan Institusi (B2B) di atas
    return [...matched]
      .sort((a, b) => Number(Boolean(b.is_institution)) - Number(Boolean(a.is_institution)))
      .slice(0, 120);
  }, [customersQ.data?.items, custSearch]);

  const filteredEvents = useMemo(() => {
    const items = eventsQ.data?.items ?? [];
    const q = eventSearch.trim().toLowerCase();
    const matched = q
      ? items.filter(
          (ev) =>
            (ev.kode_event || '').toLowerCase().includes(q) ||
            (ev.nama_event || '').toLowerCase().includes(q) ||
            (ev.pic_name || '').toLowerCase().includes(q),
        )
      : items;
    return matched.slice(0, 120);
  }, [eventsQ.data?.items, eventSearch]);

  const [customerCode, setCustomerCode] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(() => getAppTodayIso());
  const [termDays, setTermDays] = useState(30);
  const [currencyCode, setCurrencyCode] = useState('IDR');
  const [exchangeRate, setExchangeRate] = useState(1);
  const [taxRate, setTaxRate] = useState(11);
  const [eventCode, setEventCode] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [description, setDescription] = useState('');
  const [postImmediate, setPostImmediate] = useState(true);
  const [lines, setLines] = useState<FinBillingLineInput[]>([
    { account_id: lineAccounts[0]?.account_id ?? 0, item_desc: '', qty: 1, unit_price: 0 },
  ]);
  const [errMsg, setErrMsg] = useState('');

  // Pastikan default account_id otomatis terisi bila coaList baru selesai dimuat
  useEffect(() => {
    const firstAcc = lineAccounts[0]?.account_id ?? 0;
    if (firstAcc <= 0) return;
    setLines((prev) =>
      prev.some((l) => l.account_id === 0)
        ? prev.map((l) => (l.account_id === 0 ? { ...l, account_id: firstAcc } : l))
        : prev,
    );
  }, [lineAccounts]);

  const rateMut = useMutation({
    mutationFn: () =>
      backofficeApi.resolveFinExchangeRate({
        entity_id: entityId || undefined,
        from_currency: currencyCode,
        rate_type: 'TRANSACTION',
        date: invoiceDate,
      }),
    onSuccess: (r) => {
      setExchangeRate(r.rate);
      setErrMsg('');
    },
    onError: (e: Error) => setErrMsg(e.message),
  });

  const saveMut = useMutation({
    mutationFn: (validLines: FinBillingLineInput[]) =>
      backofficeApi.createFinARInvoice({
        entity_id: entityId || undefined,
        branch_id: branchId,
        outlet_id: outletId,
        customer_code: customerCode.trim(),
        customer_name: customerName.trim(),
        invoice_date: invoiceDate,
        payment_term_days: Number(termDays) || 30,
        currency_code: currencyCode,
        exchange_rate: currencyCode === 'IDR' ? 1 : Number(exchangeRate) || 0,
        tax_rate: Number(taxRate) || 0,
        event_id: selectedEventId > 0 ? selectedEventId : null,
        booking_code: bookingCode.trim(),
        dp_applied_foreign: Number(dpAppliedForeign) || 0,
        event_code: eventCode.trim(),
        reference_no: referenceNo.trim(),
        description: description.trim(),
        post_immediate: postImmediate,
        lines: validLines,
      }),
    onSuccess: (doc) => onCreated(doc),
    onError: (e: Error) => setErrMsg(e.message),
  });

  const handleSubmit = () => {
    if (!customerCode.trim() || !customerName.trim()) {
      setErrMsg('Kode dan Nama Pelanggan / Institusi wajib diisi (pilih dari Lookup atau ketik manual).');
      return;
    }
    if (!description.trim()) {
      setErrMsg('Uraian Faktur wajib diisi.');
      return;
    }
    const prepared = lines
      .map((l) => ({
        ...l,
        account_id: Number(l.account_id) || 0,
        item_desc: l.item_desc.trim() || description.trim(),
        qty: Number(l.qty) > 0 ? Number(l.qty) : 1,
        unit_price: Number(l.unit_price) || 0,
      }))
      .filter((l) => l.account_id > 0 && l.unit_price > 0);

    if (prepared.length === 0) {
      setErrMsg(
        'Minimal 1 baris rincian pendapatan wajib memiliki Akun COA terpilih dan Harga Satuan lebih besar dari 0.',
      );
      return;
    }
    setErrMsg('');
    saveMut.mutate(prepared);
  };

  const effRate = currencyCode === 'IDR' ? 1 : Number(exchangeRate) || 0;
  const subForeign = lines.reduce((s, l) => s + (Number(l.qty) || 1) * (Number(l.unit_price) || 0), 0);
  const taxForeign = Math.round(subForeign * (Number(taxRate) || 0)) / 100;
  const grossForeign = Math.round((subForeign + taxForeign) * 100) / 100;
  const totalBase = Math.round(grossForeign * effRate * 100) / 100;
  const dpAppliedClamped = Math.min(grossForeign, Math.max(0, Number(dpAppliedForeign) || 0));
  const dpAppliedBase = Math.round(dpAppliedClamped * effRate * 100) / 100;
  const netARBase = Math.max(0, Math.round((totalBase - dpAppliedBase) * 100) / 100);

  const eventCandidates: FinEventBillingCandidate[] = useMemo(
    () => eventCandidatesQ.data?.items ?? [],
    [eventCandidatesQ.data?.items],
  );
  const filteredEventCandidates = useMemo(() => {
    const q = eventCandSearch.trim().toLowerCase();
    const cCode = customerCode.trim().toLowerCase();
    const cName = customerName.trim().toLowerCase();
    const list = q
      ? eventCandidates.filter(
          (ev) =>
            (ev.booking_code || '').toLowerCase().includes(q) ||
            (ev.kode_event || '').toLowerCase().includes(q) ||
            (ev.nama_event || '').toLowerCase().includes(q) ||
            (ev.customer_name || '').toLowerCase().includes(q),
        )
      : eventCandidates;
    if (!cCode && !cName) return list;
    const isMatchCust = (ev: FinEventBillingCandidate) =>
      (cCode && (ev.customer_code || '').toLowerCase() === cCode) ||
      (cName && (ev.customer_name || '').toLowerCase().includes(cName));
    return [...list].sort((a, b) => Number(isMatchCust(b)) - Number(isMatchCust(a)));
  }, [eventCandidates, eventCandSearch, customerCode, customerName]);
  const selectedEventCandidate = eventCandidates.find((x) => x.event_id === selectedEventId) ?? null;

  const pullFromEventBooking = (ev: FinEventBillingCandidate) => {
    const defaultRevAcc =
      lineAccounts.find((a) => a.account_code === '4101.01')?.account_id ?? lineAccounts[0]?.account_id ?? 0;

    setSelectedEventId(ev.event_id);
    setBookingCode(ev.booking_code || '');
    setEventCode(ev.kode_event || '');
    setCustomerCode(ev.customer_code || ev.booking_code || ev.kode_event);
    setCustomerName(ev.customer_name || ev.nama_event);
    setReferenceNo(ev.booking_code || ev.kode_event);
    setDescription(
      `Tagihan Paket Event ${ev.nama_event}${ev.visitor_count > 0 ? ` (${ev.visitor_count} pax)` : ''}`,
    );
    setCurrencyCode('IDR');
    setExchangeRate(1);
    setTaxRate(0);

    if (ev.suggested_lines && ev.suggested_lines.length > 0) {
      setLines(
        ev.suggested_lines.map((sl) => ({
          account_id: defaultRevAcc,
          item_desc: sl.item_desc,
          qty: sl.qty > 0 ? sl.qty : 1,
          unit_price: sl.unit_price,
          event_code: ev.kode_event,
        })),
      );
      const grossEst = ev.suggested_lines.reduce((s, sl) => s + sl.qty * sl.unit_price, 0);
      const bestDP = ev.gl_open_dp_amount > 0 ? ev.gl_open_dp_amount : ev.verified_dp_amount;
      setDpAppliedForeign(Math.min(grossEst, bestDP));
    } else {
      const bestDP = ev.gl_open_dp_amount > 0 ? ev.gl_open_dp_amount : ev.verified_dp_amount;
      setDpAppliedForeign(bestDP);
    }
    setPulledEvent(ev);
    setErrMsg('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-4">
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 text-white">
          <div>
            <h3 className="text-sm font-extrabold">Buat Faktur Piutang B2B (AR Invoice)</h3>
            <p className="text-[11px] text-slate-400">
              Posting otomatis: Dr 1201.02 Piutang Usaha B2B / Cr Pendapatan + Cr 2201.01 PPN Keluaran.
            </p>
          </div>
          <button type="button" onClick={onClose}>
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs max-h-[82vh] overflow-y-auto">
          {errMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40 px-3 py-2 text-rose-700 dark:text-rose-300 font-semibold">
              {errMsg}
            </div>
          )}

          {/* Integrasi Penjualan Event: Tarik Booking, Paket & Auto-Offset DP 2202.01 */}
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-extrabold text-emerald-900 dark:text-emerald-200">
                <CalendarCheck className="h-4 w-4 text-emerald-600"/>
                <span>Tarik dari Booking Event (Otomatis Paket &amp; Potong DP 2202.01)</span>
              </div>
              {pulledEvent && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedEventId(0);
                    setBookingCode('');
                    setDpAppliedForeign(0);
                    setPulledEvent(null);
                  }}
                  className="text-[10px] font-bold text-rose-600 hover:underline"
                >
                  Lepas Tautan Event
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2 items-center">
              <input
                value={eventCandSearch}
                onChange={(e) => setEventCandSearch(e.target.value)}
                placeholder="Cari kode booking / event / instansi..."
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] w-48"
              />
              <select
                value={selectedEventId}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  setSelectedEventId(id);
                  if (id <= 0) {
                    setBookingCode('');
                    setDpAppliedForeign(0);
                    setPulledEvent(null);
                    return;
                  }
                  const found = eventCandidates.find((x) => x.event_id === id);
                  if (found) pullFromEventBooking(found);
                }}
                className="flex-1 min-w-[240px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-semibold"
              >
                <option value={0}>
                  {eventCandidatesQ.isLoading
                    ? '-- Memuat Booking Event... --'
                    : `-- Pilih Booking Event (${filteredEventCandidates.length} aktif/akan datang) --`}
                </option>
                {filteredEventCandidates.map((ev) => (
                  <option key={ev.event_id} value={ev.event_id}>
                    {ev.booking_code || ev.kode_event} — {ev.customer_name} · {ev.nama_event} (
                    {formatAppDate(ev.event_start_date)})
                    {ev.estimated_package_total > 0 ? ` · Paket ${formatCurrency(ev.estimated_package_total)}` : ''}
                    {ev.verified_dp_amount > 0 ? ` · DP ${formatCurrency(ev.verified_dp_amount)}` : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!selectedEventCandidate}
                onClick={() => {
                  if (selectedEventCandidate) pullFromEventBooking(selectedEventCandidate);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white px-3.5 py-1.5 text-xs font-bold shrink-0"
              >
                <Sparkles className="h-3.5 w-3.5"/> Tarik dari Booking Event
              </button>
            </div>

            {pulledEvent && (
              <div className="rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 p-2.5 space-y-2 text-[11px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-800 dark:text-slate-100">
                    Terhubung:{' '}
                    <span className="font-mono text-emerald-700 dark:text-emerald-400">
                      {pulledEvent.booking_code || pulledEvent.kode_event}
                    </span>{' '}
                    · {pulledEvent.visitor_count} pax · Status Bayar: {pulledEvent.payment_status}
                  </span>
                  {pulledEvent.already_billed_base > 0 && (
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">
                      Sudah pernah ditagih: {formatCurrency(pulledEvent.already_billed_base)}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-2">
                    <div className="text-[10px] text-slate-500">DP Terverifikasi / Saldo GL 2202.01</div>
                    <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(pulledEvent.verified_dp_amount)} / {formatCurrency(pulledEvent.gl_open_dp_amount)}
                    </div>
                  </div>
                  <label className="space-y-0.5 sm:col-span-2">
                    <span className="font-bold text-slate-700 dark:text-slate-300">
                      Potongan Down Payment (Dr 2202.01 EVENT_DP_LIABILITY) [{currencyCode}]
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={grossForeign}
                      step="0.01"
                      value={dpAppliedForeign || ''}
                      onChange={(e) => setDpAppliedForeign(Number(e.target.value) || 0)}
                      placeholder="0"
                      className="w-full rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono font-bold text-right text-emerald-700 dark:text-emerald-300"
                    />
                  </label>
                </div>

                {pulledEvent.pending_gl_dp_amount > 0.01 && (
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0"/>
                    <span>
                      Terdapat DP terverifikasi sebesar {formatCurrency(pulledEvent.pending_gl_dp_amount)} yang belum di-Auto-Post ke GL (2202.01). Jalankan Auto-Post Unposted agar saldo 2202.01 menutup bersih ke Rp 0.
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Lookup Master Pelanggan / Institusi */}
          <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-extrabold text-indigo-900 dark:text-indigo-200">
                1. Pilih dari Master Pelanggan / Institusi
              </span>
              <input
                value={custSearch}
                onChange={(e) => setCustSearch(e.target.value)}
                placeholder="Cari kode / nama pelanggan..."
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] w-56"
              />
            </div>
            <select
              value={customerCode}
              onChange={(e) => {
                const kode = e.target.value;
                const found = (customersQ.data?.items ?? []).find((c) => c.kode_customer === kode);
                if (found) {
                  setCustomerCode(found.kode_customer);
                  setCustomerName(found.nama_customer);
                }
              }}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-semibold"
            >
              <option value="">
                {customersQ.isLoading
                  ? '-- Memuat Master Pelanggan... --'
                  : `-- Pilih Pelanggan (${filteredCustomers.length} tersedia) atau isi manual di bawah --`}
              </option>
              {filteredCustomers.map((c) => (
                <option key={`${c.customer_id ?? c.kode_customer}`} value={c.kode_customer}>
                  {c.kode_customer} — {c.nama_customer}
                  {c.is_institution ? ' [Institusi]' : c.is_employee ? ' [Karyawan]' : c.is_member ? ' [Member]' : ''}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="font-bold">Kode Pelanggan *</span>
                <input
                  value={customerCode}
                  onChange={(e) => setCustomerCode(e.target.value)}
                  placeholder="B2B-001"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-mono"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="font-bold">Nama Pelanggan / Institusi *</span>
                <input
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Yayasan / PT / Sekolah Mitra"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="space-y-1">
              <span className="font-bold">Tanggal Faktur</span>
              <AppDateInput
                value={invoiceDate}
                onChange={setInvoiceDate}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Termin (Hari)</span>
              <input
                type="number"
                min={1}
                value={termDays}
                onChange={(e) => setTermDays(Number(e.target.value) || 30)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold">PPN Keluaran (%)</span>
              <input
                type="number"
                min={0}
                max={30}
                step="0.5"
                value={taxRate}
                onChange={(e) => setTaxRate(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-right"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold">No. PO / Ref</span>
              <input
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="Opsional"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
              />
            </label>
          </div>

          {/* Mata Uang, Kurs & Lookup Event */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                {currencies.length === 0 && <option value="IDR">IDR — Rupiah</option>}
                {currencies.map((c) => (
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
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60 px-3 py-2 font-mono text-right"
                />
                {currencyCode !== 'IDR' && (
                  <button
                    type="button"
                    disabled={rateMut.isPending}
                    onClick={() => rateMut.mutate()}
                    className="rounded-xl bg-indigo-600 text-white px-2.5 text-[11px] font-bold shrink-0"
                  >
                    Ambil Kurs
                  </button>
                )}
              </div>
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="font-bold">Kode Event (Opsional)</span>
                <input
                  value={eventSearch}
                  onChange={(e) => setEventSearch(e.target.value)}
                  placeholder="Filter event..."
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[10px] w-24"
                />
              </div>
              <select
                value={eventCode}
                onChange={(e) => {
                  const code = e.target.value;
                  setEventCode(code);
                  const ev = (eventsQ.data?.items ?? []).find((x) => x.kode_event === code);
                  if (ev && !description.trim()) {
                    setDescription(`Tagihan Event ${ev.kode_event} — ${ev.nama_event}`);
                  }
                }}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-semibold"
              >
                <option value="">-- Tanpa Event / Pilih dari Master Event --</option>
                {filteredEvents.map((ev) => (
                  <option key={ev.event_id} value={ev.kode_event}>
                    {ev.kode_event} — {ev.nama_event}
                    {ev.event_start_date ? ` (${formatAppDate(ev.event_start_date)})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="block space-y-1">
            <span className="font-bold">Uraian Faktur *</span>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: Pengadaan Al-Qur'an Wakaf 200 eks termin NET 30"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
            />
          </label>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-extrabold">Rincian Baris Pendapatan (Wajib min. 1 baris dengan Harga &gt; 0)</span>
              <button
                type="button"
                onClick={() =>
                  setLines([
                    ...lines,
                    { account_id: lineAccounts[0]?.account_id ?? 0, item_desc: '', qty: 1, unit_price: 0 },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-bold"
              >
                <Plus className="h-3 w-3" /> Baris
              </button>
            </div>
            {lines.map((l, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={l.account_id}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...next[idx], account_id: Number(e.target.value) };
                    setLines(next);
                  }}
                  className="col-span-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                >
                  <option value={0}>-- Akun Pendapatan --</option>
                  {lineAccounts.map((a) => (
                    <option key={a.account_id} value={a.account_id}>
                      {a.account_code} — {a.account_name}
                    </option>
                  ))}
                </select>
                <input
                  value={l.item_desc}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...next[idx], item_desc: e.target.value };
                    setLines(next);
                  }}
                  placeholder="Deskripsi item (default: Uraian Faktur)"
                  className="col-span-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                />
                <input
                  type="number"
                  min={1}
                  value={l.qty || 1}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...next[idx], qty: Number(e.target.value) || 1 };
                    setLines(next);
                  }}
                  className="col-span-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1.5 font-mono text-right"
                />
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={l.unit_price || ''}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...next[idx], unit_price: Number(e.target.value) || 0 };
                    setLines(next);
                  }}
                  placeholder="Harga"
                  className="col-span-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 font-mono text-right"
                />
                <button
                  type="button"
                  disabled={lines.length <= 1}
                  onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                  className="col-span-1 p-1.5 text-rose-500 disabled:opacity-30 flex justify-center"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <label className="inline-flex items-center gap-2 font-bold">
                <input
                  type="checkbox"
                  checked={postImmediate}
                  onChange={(e) => setPostImmediate(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Langsung Post ke GL &amp; Sub-Ledger Piutang
              </label>
              <div className="font-mono text-[11px] space-y-0.5">
                <div className="font-bold text-slate-700 dark:text-slate-300">
                  Total Tagihan Bruto (IDR): {formatCurrency(totalBase)}
                  {dpAppliedBase > 0 && (
                    <span className="ml-2 text-emerald-700 dark:text-emerald-400">
                      − DP (2202.01): {formatCurrency(dpAppliedBase)}
                    </span>
                  )}
                </div>
                <div className="font-extrabold text-indigo-700 dark:text-indigo-400">
                  Sisa Piutang AR (1201.02): {formatCurrency(netARBase)}
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saveMut.isPending}
                onClick={handleSubmit}
                className="rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 font-bold"
              >
                {saveMut.isPending ? 'Menyimpan...' : postImmediate ? 'Simpan & Post AR' : 'Simpan Draft'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CreateAPBillModal({
  entityId,
  branchId,
  outletId,
  coaList,
  currencies,
  onClose,
  onCreated,
}: {
  entityId: number;
  branchId: number | null;
  outletId: number | null;
  coaList: AccCOA[];
  currencies: FinCurrency[];
  onClose: () => void;
  onCreated: (doc: FinAPBill) => void;
}) {
  const postableCOAs = useMemo(() => coaList.filter((a) => !a.is_header && a.is_active), [coaList]);
  const defaultExpenseAcc = useMemo(
    () =>
      postableCOAs.find((a) => a.account_type === 'EXPENSE')?.account_id ??
      postableCOAs.find((a) => !a.is_cash_bank)?.account_id ??
      postableCOAs[0]?.account_id ??
      0,
    [postableCOAs],
  );
  const defaultInventoryAcc = useMemo(
    () =>
      postableCOAs.find((a) => a.account_code === '1301.01')?.account_id ??
      postableCOAs.find((a) => a.account_code.startsWith('13'))?.account_id ??
      defaultExpenseAcc,
    [postableCOAs, defaultExpenseAcc],
  );

  // Lookup Master Supplier & Kandidat PO / PO Receipt (GRN)
  const [supSearch, setSupSearch] = useState('');
  const [receiptSearch, setReceiptSearch] = useState('');

  const suppliersQ = useQuery({
    queryKey: ['fin-ap-suppliers-lookup'],
    queryFn: () => backofficeApi.listSuppliers(),
    staleTime: 60_000,
  });

  const receiptsQ = useQuery({
    queryKey: ['fin-ap-receipt-candidates', entityId],
    queryFn: () => backofficeApi.listFinAPReceiptCandidates({ entity_id: entityId || undefined, limit: 150 }),
    staleTime: 30_000,
  });

  const [category, setCategory] = useState<FinAPBillCategory>('OPEX');
  const [poIdRaw, setPoIdRaw] = useState('');
  const [grnIdRaw, setGrnIdRaw] = useState('');
  const [matchPreview, setMatchPreview] = useState<FinThreeWayMatchPreview | null>(null);
  const [vendorCode, setVendorCode] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [vendorInvNo, setVendorInvNo] = useState('');
  const [billDate, setBillDate] = useState(() => getAppTodayIso());
  const [termDays, setTermDays] = useState(30);
  const [currencyCode, setCurrencyCode] = useState('IDR');
  const [exchangeRate, setExchangeRate] = useState(1);
  const [taxRate, setTaxRate] = useState(0);
  const [whtCode, setWhtCode] = useState<FinWHTCode>('NONE');
  const [whtRate, setWhtRate] = useState(0);
  const [description, setDescription] = useState('');
  const [postImmediate, setPostImmediate] = useState(true);
  const [lines, setLines] = useState<FinBillingLineInput[]>([
    { account_id: defaultExpenseAcc, item_desc: '', qty: 1, unit_price: 0 },
  ]);
  const [errMsg, setErrMsg] = useState('');

  const preferredLineAcc = category === 'OPEX' ? defaultExpenseAcc : defaultInventoryAcc;

  useEffect(() => {
    if (preferredLineAcc <= 0) return;
    setLines((prev) =>
      prev.some((l) => l.account_id === 0)
        ? prev.map((l) => (l.account_id === 0 ? { ...l, account_id: preferredLineAcc } : l))
        : prev,
    );
  }, [preferredLineAcc]);

  const allSuppliers = useMemo(
    () => (suppliersQ.data?.items ?? []).filter((s) => s.is_active !== false),
    [suppliersQ.data?.items],
  );

  const filteredSuppliers = useMemo(() => {
    const q = supSearch.trim().toLowerCase();
    if (!q) return allSuppliers.slice(0, 150);
    return allSuppliers
      .filter(
        (s) =>
          (s.kode_suplier || '').toLowerCase().includes(q) ||
          (s.nama_suplier || '').toLowerCase().includes(q) ||
          (s.kota_suplier || '').toLowerCase().includes(q),
      )
      .slice(0, 150);
  }, [allSuppliers, supSearch]);

  const allPOs = useMemo(() => receiptsQ.data?.pos ?? [], [receiptsQ.data?.pos]);
  const allGRNs = useMemo(() => receiptsQ.data?.grns ?? [], [receiptsQ.data?.grns]);

  const filteredPOs = useMemo(() => {
    const v = vendorCode.trim().toLowerCase();
    const q = receiptSearch.trim().toLowerCase();
    return allPOs.filter((p) => {
      if (v && (p.kode_suplier || '').toLowerCase() !== v) return false;
      if (!q) return true;
      return (
        (p.po_no || '').toLowerCase().includes(q) ||
        (p.kode_suplier || '').toLowerCase().includes(q) ||
        (p.supplier_name || '').toLowerCase().includes(q)
      );
    });
  }, [allPOs, vendorCode, receiptSearch]);

  const filteredGRNs = useMemo(() => {
    const v = vendorCode.trim().toLowerCase();
    const selPo = Number(poIdRaw) || 0;
    const q = receiptSearch.trim().toLowerCase();
    return allGRNs.filter((g) => {
      if (selPo > 0 && g.po_id !== selPo) return false;
      if (selPo === 0 && v && (g.kode_suplier || '').toLowerCase() !== v) return false;
      if (!q) return true;
      return (
        (g.grn_no || '').toLowerCase().includes(q) ||
        (g.po_no || '').toLowerCase().includes(q) ||
        (g.supplier_doc_no || '').toLowerCase().includes(q) ||
        (g.kode_suplier || '').toLowerCase().includes(q) ||
        (g.supplier_name || '').toLowerCase().includes(q)
      );
    });
  }, [allGRNs, vendorCode, poIdRaw, receiptSearch]);

  const effRate = currencyCode === 'IDR' ? 1 : Number(exchangeRate) || 0;
  const subForeign = lines.reduce((s, l) => s + (Number(l.qty) || 1) * (Number(l.unit_price) || 0), 0);
  const taxForeign = Math.round(subForeign * (Number(taxRate) || 0)) / 100;
  const whtForeign = whtCode === 'NONE' ? 0 : Math.round(subForeign * (Number(whtRate) || 0)) / 100;
  const netBase = Math.round((subForeign + taxForeign - whtForeign) * effRate * 100) / 100;

  const matchMut = useMutation({
    mutationFn: (opts?: { poId?: number | null; grnId?: number | null; billAmount?: number }) => {
      const effPo = opts !== undefined ? opts.poId : Number(poIdRaw) > 0 ? Number(poIdRaw) : null;
      const effGrn = opts !== undefined ? opts.grnId : Number(grnIdRaw) > 0 ? Number(grnIdRaw) : null;
      const effAmt =
        opts?.billAmount !== undefined
          ? opts.billAmount
          : Math.round((subForeign + taxForeign) * (effRate || 1) * 100) / 100 || undefined;
      return backofficeApi.previewFinAPThreeWayMatch({
        entity_id: entityId || undefined,
        po_id: effPo && effPo > 0 ? effPo : undefined,
        grn_id: effGrn && effGrn > 0 ? effGrn : undefined,
        bill_amount: effAmt,
      });
    },
    onSuccess: (m) => {
      setMatchPreview(m);
      setErrMsg('');
      if (m.vendor_code && !vendorCode) setVendorCode(m.vendor_code);
      if (m.vendor_name && !vendorName) setVendorName(m.vendor_name);
      if (m.currency_code) setCurrencyCode(m.currency_code);
      if (category === 'OPEX' && (m.po_id || m.grn_id)) setCategory('SUPPLIER_PO');
    },
    onError: (e: Error) => setErrMsg(`Gagal cek 3-Way Match: ${e.message}`),
  });

  const handleSelectGRN = (grnId: number) => {
    if (grnId <= 0) {
      setGrnIdRaw('');
      setMatchPreview(null);
      return;
    }
    const found = allGRNs.find((g) => g.grn_id === grnId);
    setGrnIdRaw(String(grnId));
    if (!found) return;

    if (found.po_id && found.po_id > 0) setPoIdRaw(String(found.po_id));
    if (category === 'OPEX') setCategory('SUPPLIER_PO');
    if (found.kode_suplier) setVendorCode(found.kode_suplier);
    if (found.supplier_name) setVendorName(found.supplier_name);
    if (found.supplier_doc_no) setVendorInvNo(found.supplier_doc_no);
    if (found.payment_term_day > 0) setTermDays(found.payment_term_day);
    if (found.currency_code) {
      setCurrencyCode(found.currency_code);
      if (found.currency_code === 'IDR') setExchangeRate(1);
    }
    const targetAmt = found.remaining_to_bill > 0 ? found.remaining_to_bill : found.grn_total_amount;
    const descAuto = `Tagihan Penerimaan Barang ${found.grn_no}${found.po_no ? ` (PO ${found.po_no})` : ''}`;
    setDescription(descAuto);
    if (targetAmt > 0) {
      setLines([
        {
          account_id: defaultInventoryAcc,
          item_desc: `PO Receipt ${found.grn_no} (${found.total_qty} qty)`,
          qty: 1,
          unit_price: targetAmt,
        },
      ]);
    }
    matchMut.mutate({ poId: found.po_id ?? null, grnId: found.grn_id, billAmount: targetAmt });
  };

  const handleSelectPO = (poId: number) => {
    if (poId <= 0) {
      setPoIdRaw('');
      return;
    }
    const found = allPOs.find((p) => p.po_id === poId);
    setPoIdRaw(String(poId));
    if (!found) return;

    const currentGrn = allGRNs.find((g) => g.grn_id === Number(grnIdRaw));
    if (currentGrn && currentGrn.po_id !== poId) {
      setGrnIdRaw('');
    }
    if (category === 'OPEX') setCategory('SUPPLIER_PO');
    if (found.kode_suplier) setVendorCode(found.kode_suplier);
    if (found.supplier_name) setVendorName(found.supplier_name);
    if (found.payment_term_day > 0) setTermDays(found.payment_term_day);
    if (found.currency_code) {
      setCurrencyCode(found.currency_code);
      if (found.currency_code === 'IDR') setExchangeRate(1);
    }

    // Jika PO tepat memiliki 1 GRN, otomatis pilih GRN tersebut; jika belum, cek 3-Way Match berdasarkan PO
    const linkedGrns = allGRNs.filter((g) => g.po_id === poId);
    if (linkedGrns.length === 1) {
      handleSelectGRN(linkedGrns[0].grn_id);
      return;
    }
    const targetAmt = found.remaining_to_bill > 0 ? found.remaining_to_bill : found.grand_total;
    setDescription(`Tagihan Purchase Order ${found.po_no}`);
    if (targetAmt > 0) {
      setLines([
        {
          account_id: defaultInventoryAcc,
          item_desc: `Purchase Order ${found.po_no}`,
          qty: 1,
          unit_price: targetAmt,
        },
      ]);
    }
    matchMut.mutate({ poId: found.po_id, grnId: null, billAmount: targetAmt });
  };

  const rateMut = useMutation({
    mutationFn: () =>
      backofficeApi.resolveFinExchangeRate({
        entity_id: entityId || undefined,
        from_currency: currencyCode,
        rate_type: 'TRANSACTION',
        date: billDate,
      }),
    onSuccess: (r) => {
      setExchangeRate(r.rate);
      setErrMsg('');
    },
    onError: (e: Error) => setErrMsg(e.message),
  });

  const saveMut = useMutation({
    mutationFn: (validLines: FinBillingLineInput[]) =>
      backofficeApi.createFinAPBill({
        entity_id: entityId || undefined,
        branch_id: branchId,
        outlet_id: outletId,
        bill_category: category,
        vendor_code: vendorCode.trim(),
        vendor_name: vendorName.trim(),
        vendor_invoice_no: vendorInvNo.trim(),
        po_id: Number(poIdRaw) > 0 ? Number(poIdRaw) : null,
        grn_id: Number(grnIdRaw) > 0 ? Number(grnIdRaw) : null,
        bill_date: billDate,
        payment_term_days: Number(termDays) || 30,
        currency_code: currencyCode,
        exchange_rate: currencyCode === 'IDR' ? 1 : Number(exchangeRate) || 0,
        tax_rate: Number(taxRate) || 0,
        wht_code: whtCode,
        wht_rate: whtCode === 'NONE' ? 0 : Number(whtRate) || 0,
        description: description.trim(),
        post_immediate: postImmediate,
        lines: validLines,
      }),
    onSuccess: (doc) => onCreated(doc),
    onError: (e: Error) => setErrMsg(e.message),
  });

  const handleSubmit = () => {
    if (!vendorCode.trim() || !vendorName.trim()) {
      setErrMsg('Kode dan Nama Vendor / Supplier wajib diisi (pilih dari Master Supplier atau ketik manual).');
      return;
    }
    if (!description.trim()) {
      setErrMsg('Uraian Tagihan wajib diisi.');
      return;
    }
    const prepared = lines
      .map((l) => ({
        ...l,
        account_id: Number(l.account_id) || 0,
        item_desc: l.item_desc.trim() || description.trim(),
        qty: Number(l.qty) > 0 ? Number(l.qty) : 1,
        unit_price: Number(l.unit_price) || 0,
      }))
      .filter((l) => l.account_id > 0 && l.unit_price > 0);

    if (prepared.length === 0) {
      setErrMsg('Minimal 1 baris rincian wajib memiliki Akun COA terpilih dan Harga Satuan lebih besar dari 0.');
      return;
    }
    setErrMsg('');
    saveMut.mutate(prepared);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-4">
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 text-white">
          <div>
            <h3 className="text-sm font-extrabold">Catat Tagihan Vendor (AP Vendor Bill &amp; 3-Way Match)</h3>
            <p className="text-[11px] text-slate-400">
              Terhubung ke Master Supplier, Purchase Order (PO), &amp; PO Receipt (GRN) dengan proteksi anti-double persediaan.
            </p>
          </div>
          <button type="button" onClick={onClose}>
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs max-h-[82vh] overflow-y-auto">
          {errMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40 px-3 py-2 text-rose-700 dark:text-rose-300 font-semibold">
              {errMsg}
            </div>
          )}

          {/* 1. Lookup Master Supplier (t_suplier) */}
          <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-extrabold text-indigo-900 dark:text-indigo-200">
                1. Pilih dari Master Supplier (Menyaring Daftar PO &amp; PO Receipt)
              </span>
              <input
                value={supSearch}
                onChange={(e) => setSupSearch(e.target.value)}
                placeholder="Cari kode / nama / kota supplier..."
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] w-56"
              />
            </div>
            <select
              value={vendorCode}
              onChange={(e) => {
                const kode = e.target.value;
                if (!kode) {
                  setVendorCode('');
                  setVendorName('');
                  return;
                }
                const found = allSuppliers.find((s) => s.kode_suplier === kode);
                if (found) {
                  setVendorCode(found.kode_suplier);
                  setVendorName(found.nama_suplier);
                  // Reset pilihan PO/GRN jika tidak cocok dengan supplier baru
                  const curGrn = allGRNs.find((g) => g.grn_id === Number(grnIdRaw));
                  if (curGrn && curGrn.kode_suplier.toUpperCase() !== found.kode_suplier.toUpperCase()) {
                    setGrnIdRaw('');
                    setPoIdRaw('');
                    setMatchPreview(null);
                  }
                }
              }}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-semibold"
            >
              <option value="">
                {suppliersQ.isLoading
                  ? '-- Memuat Master Supplier... --'
                  : `-- Pilih Master Supplier (${filteredSuppliers.length} aktif) atau ketik vendor manual --`}
              </option>
              {filteredSuppliers.map((s) => (
                <option key={s.kode_suplier} value={s.kode_suplier}>
                  {s.kode_suplier} — {s.nama_suplier}
                  {s.kota_suplier ? ` (${s.kota_suplier})` : ''}
                </option>
              ))}
            </select>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="font-bold">Kode Vendor / Supplier *</span>
                <input
                  value={vendorCode}
                  onChange={(e) => setVendorCode(e.target.value)}
                  placeholder="SUP-001"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Nama Vendor / Supplier *</span>
                <input
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="PT Percetakan / Vendor"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold">No. Faktur / Surat Jalan Vendor</span>
                <input
                  value={vendorInvNo}
                  onChange={(e) => setVendorInvNo(e.target.value)}
                  placeholder="INV-VND-... / SJ-..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-mono"
                />
              </label>
            </div>
          </div>

          {/* 2. Tautan Purchase Order (PO) & PO Receipt (GRN) + 3-Way Match */}
          <div className="rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/50 dark:bg-sky-950/20 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-extrabold text-sky-900 dark:text-sky-200">
                2. Tautan PO &amp; PO Receipt / GRN (3-Way Match Otomatis)
              </span>
              <input
                value={receiptSearch}
                onChange={(e) => setReceiptSearch(e.target.value)}
                placeholder="Filter nomor PO / GRN / SJ..."
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] w-48"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <label className="space-y-1 sm:col-span-3">
                <span className="font-bold">Kategori AP</span>
                <select
                  value={category}
                  onChange={(e) => {
                    const nextCat = e.target.value as FinAPBillCategory;
                    setCategory(nextCat);
                    const nextAcc = nextCat === 'OPEX' ? defaultExpenseAcc : defaultInventoryAcc;
                    if (nextAcc > 0) {
                      setLines((prev) =>
                        prev.length === 1 && prev[0].unit_price === 0
                          ? [{ ...prev[0], account_id: nextAcc }]
                          : prev,
                      );
                    }
                  }}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-semibold"
                >
                  <option value="SUPPLIER_PO">SUPPLIER PO / GRN</option>
                  <option value="OPEX">OPEX / Jasa Non-PO</option>
                  <option value="CONSIGNMENT">KONSINYASI</option>
                </select>
              </label>

              <label className="space-y-1 sm:col-span-4">
                <span className="font-bold">Purchase Order (PO)</span>
                <select
                  value={Number(poIdRaw) || 0}
                  onChange={(e) => handleSelectPO(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-semibold"
                >
                  <option value={0}>
                    {receiptsQ.isLoading
                      ? '-- Memuat PO... --'
                      : `-- Tanpa PO / Pilih PO (${filteredPOs.length}) --`}
                  </option>
                  {filteredPOs.map((p) => (
                    <option key={p.po_id} value={p.po_id}>
                      {p.po_no} · {p.supplier_name || p.kode_suplier} ({formatAppDate(p.po_date)}) ·{' '}
                      {formatCurrency(p.grand_total)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 sm:col-span-5">
                <span className="font-bold">PO Receipt / GRN (Penerimaan Barang)</span>
                <select
                  value={Number(grnIdRaw) || 0}
                  onChange={(e) => handleSelectGRN(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-semibold"
                >
                  <option value={0}>
                    {receiptsQ.isLoading
                      ? '-- Memuat PO Receipt (GRN)... --'
                      : `-- Pilih PO Receipt / GRN (${filteredGRNs.length} tersedia) --`}
                  </option>
                  {filteredGRNs.map((g) => (
                    <option key={g.grn_id} value={g.grn_id}>
                      {g.grn_no}
                      {g.po_no ? ` [PO ${g.po_no}]` : ''} · {g.supplier_name || g.kode_suplier} (
                      {formatAppDate(g.grn_date)}) · Sisa {formatCurrency(g.remaining_to_bill)}
                      {g.grn_already_accrued ? ' · GL Accrue' : ''}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] text-slate-500">
                Memilih PO Receipt (GRN) otomatis mengisi Supplier, No. SJ/Faktur, Nominal Sisa, dan hasil 3-Way Match.
              </span>
              <button
                type="button"
                disabled={matchMut.isPending || (!Number(poIdRaw) && !Number(grnIdRaw))}
                onClick={() => matchMut.mutate(undefined)}
                className="inline-flex items-center gap-1 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-45 text-white px-3 py-1.5 text-[11px] font-bold"
              >
                <Search className="h-3.5 w-3.5" /> Hitung Ulang 3-Way Match
              </button>
            </div>

            {matchPreview && (
              <div className="rounded-lg bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800 p-2.5 space-y-1 text-[11px]">
                <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                  <span>
                    Status 3-Way Match:{' '}
                    <span className="text-indigo-600 dark:text-indigo-400">{matchPreview.match_status}</span>
                    {matchPreview.grn_already_accrued && ' · GRN Sudah Ter-Accrue (Anti Double Persediaan)'}
                  </span>
                  {matchPreview.remaining_to_bill > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setLines([
                          {
                            account_id: defaultInventoryAcc,
                            item_desc: `Tagihan ${matchPreview.grn_no || matchPreview.po_no || 'Supplier'}`,
                            qty: 1,
                            unit_price: matchPreview.remaining_to_bill,
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 underline font-extrabold"
                    >
                      <CheckCircle2 className="h-3 w-3" /> Isi Sisa {formatCurrency(matchPreview.remaining_to_bill)}
                    </button>
                  )}
                </div>
                <div className="text-slate-600 dark:text-slate-300 font-mono">
                  PO: {formatCurrency(matchPreview.po_amount_total)} · GRN: {formatCurrency(matchPreview.grn_amount_total)} ·
                  Sudah Ditagih: {formatCurrency(matchPreview.already_billed_amount)} · Selisih:{' '}
                  {formatCurrency(matchPreview.variance_amount)}
                </div>
                {matchPreview.notes && <div className="text-slate-500">{matchPreview.notes}</div>}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <label className="space-y-1">
              <span className="font-bold">Tgl Tagihan</span>
              <AppDateInput
                value={billDate}
                onChange={setBillDate}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Termin (Hari)</span>
              <input
                type="number"
                min={1}
                value={termDays}
                onChange={(e) => setTermDays(Number(e.target.value) || 30)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold">PPN Masukan %</span>
              <input
                type="number"
                min={0}
                max={30}
                step="0.5"
                value={taxRate}
                onChange={(e) => setTaxRate(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-mono text-right"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Potong PPh</span>
              <select
                value={whtCode}
                onChange={(e) => {
                  const v = e.target.value as FinWHTCode;
                  setWhtCode(v);
                  if (v === 'NONE') setWhtRate(0);
                  else if (v === 'PPH23' && whtRate === 0) setWhtRate(2);
                  else if (v === 'PPH4_2' && whtRate === 0) setWhtRate(10);
                }}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-2 font-semibold"
              >
                <option value="NONE">Tanpa PPh</option>
                <option value="PPH23">PPh 23 (Jasa)</option>
                <option value="PPH4_2">PPh 4(2) (Sewa)</option>
                <option value="PPH21">PPh 21</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-bold">Tarif PPh %</span>
              <input
                type="number"
                min={0}
                max={25}
                step="0.5"
                disabled={whtCode === 'NONE'}
                value={whtCode === 'NONE' ? 0 : whtRate}
                onChange={(e) => setWhtRate(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-50 px-2.5 py-2 font-mono text-right"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                {currencies.length === 0 && <option value="IDR">IDR — Rupiah</option>}
                {currencies.map((c) => (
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
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-60 px-3 py-2 font-mono text-right"
                />
                {currencyCode !== 'IDR' && (
                  <button
                    type="button"
                    disabled={rateMut.isPending}
                    onClick={() => rateMut.mutate()}
                    className="rounded-xl bg-indigo-600 text-white px-2.5 text-[11px] font-bold shrink-0"
                  >
                    Ambil Kurs
                  </button>
                )}
              </div>
            </div>
            <label className="space-y-1">
              <span className="font-bold">Uraian Tagihan *</span>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Sewa booth pameran / penerimaan barang"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-extrabold">Rincian Akun Beban / Persediaan</span>
              <button
                type="button"
                onClick={() =>
                  setLines([...lines, { account_id: preferredLineAcc, item_desc: '', qty: 1, unit_price: 0 }])
                }
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-bold"
              >
                <Plus className="h-3 w-3" /> Baris
              </button>
            </div>
            {lines.map((l, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={l.account_id}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...next[idx], account_id: Number(e.target.value) };
                    setLines(next);
                  }}
                  className="col-span-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                >
                  <option value={0}>-- Akun COA --</option>
                  {postableCOAs.map((a) => (
                    <option key={a.account_id} value={a.account_id}>
                      {a.account_code} — {a.account_name}
                    </option>
                  ))}
                </select>
                <input
                  value={l.item_desc}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...next[idx], item_desc: e.target.value };
                    setLines(next);
                  }}
                  placeholder="Deskripsi item (default: Uraian Tagihan)"
                  className="col-span-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                />
                <input
                  type="number"
                  min={1}
                  value={l.qty || 1}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...next[idx], qty: Number(e.target.value) || 1 };
                    setLines(next);
                  }}
                  className="col-span-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1.5 font-mono text-right"
                />
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={l.unit_price || ''}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx] = { ...next[idx], unit_price: Number(e.target.value) || 0 };
                    setLines(next);
                  }}
                  placeholder="Harga"
                  className="col-span-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 font-mono text-right"
                />
                <button
                  type="button"
                  disabled={lines.length <= 1}
                  onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                  className="col-span-1 p-1.5 text-rose-500 disabled:opacity-30 flex justify-center"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <label className="inline-flex items-center gap-2 font-bold">
                <input
                  type="checkbox"
                  checked={postImmediate}
                  onChange={(e) => setPostImmediate(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Langsung Post ke GL &amp; Sub-Ledger Utang
              </label>
              <div className="font-mono font-extrabold text-rose-700 dark:text-rose-400">
                Utang Bersih (IDR): {formatCurrency(netBase)}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saveMut.isPending}
                onClick={handleSubmit}
                className="rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white px-4 py-2 font-bold"
              >
                {saveMut.isPending ? 'Menyimpan...' : postImmediate ? 'Simpan & Post AP' : 'Simpan Draft'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
