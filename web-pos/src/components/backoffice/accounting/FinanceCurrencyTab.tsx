import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Coins, Plus, RefreshCw, Search, X } from 'lucide-react';
import {
  backofficeApi,
  type FinCurrency,
  type FinExchangeRate,
} from '../../../lib/backofficeApi';
import { formatAppDate, formatAppDateTimeSeconds, getAppTodayIso } from '../../../lib/regional';
import { AppDateInput } from '../../ui/AppDateInput';

export function FinanceCurrencyTab({ entityId }: { entityId: number }) {
  const qc = useQueryClient();
  const today = getAppTodayIso();

  const [showInactive, setShowInactive] = useState(false);
  const [filterCurrency, setFilterCurrency] = useState('');
  const [filterRateType, setFilterRateType] = useState('');
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Modal Mata Uang
  const [curModalOpen, setCurModalOpen] = useState(false);
  const [curForm, setCurForm] = useState({
    currency_code: '',
    currency_name: '',
    symbol: '',
    decimal_places: 2,
    is_active: true,
  });

  // Modal Kurs Harian
  const [rateModalOpen, setRateModalOpen] = useState(false);
  const [rateForm, setRateForm] = useState({
    from_currency: 'USD',
    rate_type: 'TRANSACTION' as 'TRANSACTION' | 'BI_MIDDLE' | 'TAX_KMK',
    effective_date: today,
    rate: '',
    source_note: '',
  });

  // Cek Kurs Efektif
  const [checkCur, setCheckCur] = useState('USD');
  const [checkType, setCheckType] = useState('TRANSACTION');
  const [checkDate, setCheckDate] = useState(today);
  const [resolvedText, setResolvedText] = useState<string | null>(null);

  const curQ = useQuery({
    queryKey: ['fin-currencies', showInactive],
    queryFn: () => backofficeApi.listFinCurrencies(showInactive),
  });

  const ratesQ = useQuery({
    queryKey: ['fin-exchange-rates', entityId, filterCurrency, filterRateType],
    queryFn: () =>
      backofficeApi.listFinExchangeRates({
        entity_id: entityId || undefined,
        from_currency: filterCurrency || undefined,
        rate_type: filterRateType || undefined,
        limit: 150,
      }),
  });

  const saveCurMut = useMutation({
    mutationFn: () =>
      backofficeApi.upsertFinCurrency({
        currency_code: curForm.currency_code.trim().toUpperCase(),
        currency_name: curForm.currency_name.trim(),
        symbol: curForm.symbol.trim(),
        decimal_places: Number(curForm.decimal_places) || 0,
        is_active: curForm.is_active,
      }),
    onSuccess: (saved) => {
      setCurModalOpen(false);
      setBanner({ type: 'ok', text: `Mata uang ${saved.currency_code} (${saved.currency_name}) berhasil disimpan.` });
      void qc.invalidateQueries({ queryKey: ['fin-currencies'] });
    },
    onError: (e: Error) => setBanner({ type: 'err', text: `Gagal simpan mata uang: ${e.message}` }),
  });

  const saveRateMut = useMutation({
    mutationFn: () =>
      backofficeApi.upsertFinExchangeRate({
        entity_id: entityId || undefined,
        from_currency: rateForm.from_currency,
        to_currency: 'IDR',
        rate_type: rateForm.rate_type,
        effective_date: rateForm.effective_date,
        rate: Number(rateForm.rate) || 0,
        source_note: rateForm.source_note.trim(),
      }),
    onSuccess: (saved) => {
      setRateModalOpen(false);
      setBanner({
        type: 'ok',
        text: `Kurs 1 ${saved.from_currency} = Rp ${saved.rate.toLocaleString('id-ID')} (${saved.rate_type}, berlaku ${formatAppDate(saved.effective_date)}) disimpan.`,
      });
      void qc.invalidateQueries({ queryKey: ['fin-exchange-rates'] });
    },
    onError: (e: Error) => setBanner({ type: 'err', text: `Gagal simpan kurs: ${e.message}` }),
  });

  const resolveMut = useMutation({
    mutationFn: () =>
      backofficeApi.resolveFinExchangeRate({
        entity_id: entityId || undefined,
        from_currency: checkCur,
        rate_type: checkType,
        date: checkDate,
      }),
    onSuccess: (r) =>
      setResolvedText(
        `1 ${r.from_currency} = Rp ${r.rate.toLocaleString('id-ID', { maximumFractionDigits: 4 })} (${r.rate_type} · efektif ${formatAppDate(r.effective_date)})`,
      ),
    onError: (e: Error) => setResolvedText(`Belum ada kurs: ${e.message}`),
  });

  const currencies: FinCurrency[] = curQ.data?.items ?? [];
  const foreignCurrencies = currencies.filter((c) => !c.is_base_currency && c.is_active);
  const rates: FinExchangeRate[] = ratesQ.data?.items ?? [];

  const openEditCurrency = (c: FinCurrency) => {
    setCurForm({
      currency_code: c.currency_code,
      currency_name: c.currency_name,
      symbol: c.symbol,
      decimal_places: c.decimal_places,
      is_active: c.is_active,
    });
    setCurModalOpen(true);
  };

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

      {/* Bagian 1: Master Mata Uang */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
          <div className="flex items-center gap-2">
            <Coins className="h-4 w-4 text-indigo-600" />
            <div>
              <h2 className="text-xs font-extrabold text-slate-900 dark:text-white">
                Master Mata Uang (Multi-Currency PSAK 221)
              </h2>
              <p className="text-[11px] text-slate-500">
                Mata uang dasar pelaporan terkunci pada IDR; transaksi valas otomatis dikonversi ke nilai IDR.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
                className="rounded border-slate-300"
              />
              Tampilkan Nonaktif
            </label>
            <button
              type="button"
              onClick={() => {
                setCurForm({ currency_code: '', currency_name: '', symbol: '', decimal_places: 2, is_active: true });
                setCurModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 text-xs font-bold"
            >
              <Plus className="h-3.5 w-3.5" /> Tambah Mata Uang
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4">Kode ISO</th>
                <th className="py-2.5 px-3">Nama Mata Uang</th>
                <th className="py-2.5 px-3">Simbol</th>
                <th className="py-2.5 px-3 text-center">Desimal</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {currencies.map((c) => (
                <tr key={c.currency_code} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2 px-4 font-mono font-extrabold text-indigo-700 dark:text-indigo-400">
                    {c.currency_code}
                    {c.is_base_currency && (
                      <span className="ml-1.5 px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[9px] font-bold">
                        BASE
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white">{c.currency_name}</td>
                  <td className="py-2 px-3 font-mono font-bold">{c.symbol}</td>
                  <td className="py-2 px-3 text-center font-mono">{c.decimal_places}</td>
                  <td className="py-2 px-3 text-center">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        c.is_active
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {c.is_active ? 'AKTIF' : 'NONAKTIF'}
                    </span>
                  </td>
                  <td className="py-2 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => openEditCurrency(c)}
                      className="text-indigo-600 dark:text-indigo-400 hover:underline text-[11px] font-bold"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bagian 2: Riwayat Kurs Harian & Uji Kurs Efektif */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
          <div>
            <h2 className="text-xs font-extrabold text-slate-900 dark:text-white">
              Tabel Kurs Harian Entitas (Transaksi / Kurs Tengah BI / Kurs Pajak KMK)
            </h2>
            <p className="text-[11px] text-slate-500">
              Kurs otomatis ditarik saat membuat voucher kas/bank dalam mata uang asing.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterCurrency}
              onChange={(e) => setFilterCurrency(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold"
            >
              <option value="">Semua Valas</option>
              {foreignCurrencies.map((c) => (
                <option key={c.currency_code} value={c.currency_code}>
                  {c.currency_code}
                </option>
              ))}
            </select>
            <select
              value={filterRateType}
              onChange={(e) => setFilterRateType(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold"
            >
              <option value="">Semua Jenis Kurs</option>
              <option value="TRANSACTION">TRANSACTION (Kurs Transaksi)</option>
              <option value="BI_MIDDLE">BI_MIDDLE (Kurs Tengah BI)</option>
              <option value="TAX_KMK">TAX_KMK (Kurs Pajak KMK)</option>
            </select>
            <button
              type="button"
              onClick={() => void ratesQ.refetch()}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-bold"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setRateForm({
                  from_currency: foreignCurrencies[0]?.currency_code || 'USD',
                  rate_type: 'TRANSACTION',
                  effective_date: getAppTodayIso(),
                  rate: '',
                  source_note: '',
                });
                setRateModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-bold"
            >
              <Plus className="h-3.5 w-3.5" /> Input Kurs Harian
            </button>
          </div>
        </div>

        {/* Bar Uji Kurs Efektif */}
        <div className="px-4 py-2.5 bg-indigo-50/40 dark:bg-indigo-950/20 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-indigo-900 dark:text-indigo-200">Cek Kurs Efektif:</span>
          <select
            value={checkCur}
            onChange={(e) => setCheckCur(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-mono font-bold"
          >
            {foreignCurrencies.map((c) => (
              <option key={c.currency_code} value={c.currency_code}>
                {c.currency_code}
              </option>
            ))}
          </select>
          <select
            value={checkType}
            onChange={(e) => setCheckType(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-semibold"
          >
            <option value="TRANSACTION">TRANSACTION</option>
            <option value="BI_MIDDLE">BI_MIDDLE</option>
            <option value="TAX_KMK">TAX_KMK</option>
          </select>
          <AppDateInput value={checkDate} onChange={setCheckDate} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs w-32" />
          <button
            type="button"
            disabled={resolveMut.isPending}
            onClick={() => resolveMut.mutate()}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1 text-[11px] font-bold"
          >
            <Search className="h-3 w-3" /> Cek
          </button>
          {resolvedText && (
            <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300">{resolvedText}</span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4">Tanggal Efektif</th>
                <th className="py-2.5 px-3">Pasangan</th>
                <th className="py-2.5 px-3">Jenis Kurs</th>
                <th className="py-2.5 px-3 text-right">Nilai Kurs (IDR)</th>
                <th className="py-2.5 px-3">Sumber / Catatan</th>
                <th className="py-2.5 px-4 text-right">Diperbarui</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rates.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Belum ada riwayat kurs harian untuk entitas ini. Klik <strong>Input Kurs Harian</strong> untuk mulai mencatat kurs USD/SGD/MYR.
                  </td>
                </tr>
              ) : (
                rates.map((r) => (
                  <tr key={r.rate_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-4 font-mono font-bold">{formatAppDate(r.effective_date)}</td>
                    <td className="py-2 px-3 font-mono font-extrabold text-indigo-700 dark:text-indigo-400">
                      1 {r.from_currency} → {r.to_currency}
                    </td>
                    <td className="py-2 px-3">
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">
                        {r.rate_type}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400">
                      Rp {r.rate.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                    </td>
                    <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{r.source_note || '-'}</td>
                    <td className="py-2 px-4 text-right font-mono text-[11px] text-slate-500">
                      {formatAppDateTimeSeconds(r.updated_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Tambah/Edit Mata Uang */}
      {curModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 text-white">
              <h3 className="text-sm font-extrabold">Master Mata Uang</h3>
              <button type="button" onClick={() => setCurModalOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-bold">Kode ISO (3 Huruf)</span>
                  <input
                    value={curForm.currency_code}
                    maxLength={3}
                    onChange={(e) => setCurForm({ ...curForm, currency_code: e.target.value.toUpperCase() })}
                    placeholder="USD"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono font-bold uppercase"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-bold">Simbol</span>
                  <input
                    value={curForm.symbol}
                    onChange={(e) => setCurForm({ ...curForm, symbol: e.target.value })}
                    placeholder="$"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono font-bold"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-bold">Nama Mata Uang</span>
                <input
                  value={curForm.currency_name}
                  onChange={(e) => setCurForm({ ...curForm, currency_name: e.target.value })}
                  placeholder="US Dollar"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                />
              </label>
              <div className="grid grid-cols-2 gap-3 items-center">
                <label className="space-y-1">
                  <span className="font-bold">Digit Desimal (0–4)</span>
                  <input
                    type="number"
                    min={0}
                    max={4}
                    value={curForm.decimal_places}
                    onChange={(e) => setCurForm({ ...curForm, decimal_places: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
                  />
                </label>
                <label className="inline-flex items-center gap-2 pt-4 font-bold">
                  <input
                    type="checkbox"
                    checked={curForm.is_active}
                    onChange={(e) => setCurForm({ ...curForm, is_active: e.target.checked })}
                    className="rounded border-slate-300"
                  />
                  Aktif Digunakan
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setCurModalOpen(false)} className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold">
                  Batal
                </button>
                <button
                  type="button"
                  disabled={saveCurMut.isPending}
                  onClick={() => saveCurMut.mutate()}
                  className="rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 font-bold"
                >
                  {saveCurMut.isPending ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Input Kurs Harian */}
      {rateModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 text-white">
              <h3 className="text-sm font-extrabold">Input / Update Kurs Harian (ke IDR)</h3>
              <button type="button" onClick={() => setRateModalOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-bold">Mata Uang Asal</span>
                  <select
                    value={rateForm.from_currency}
                    onChange={(e) => setRateForm({ ...rateForm, from_currency: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono font-bold"
                  >
                    {foreignCurrencies.map((c) => (
                      <option key={c.currency_code} value={c.currency_code}>
                        {c.currency_code} — {c.currency_name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-bold">Jenis Kurs</span>
                  <select
                    value={rateForm.rate_type}
                    onChange={(e) =>
                      setRateForm({ ...rateForm, rate_type: e.target.value as 'TRANSACTION' | 'BI_MIDDLE' | 'TAX_KMK' })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-semibold"
                  >
                    <option value="TRANSACTION">TRANSACTION (Bank/Transaksi)</option>
                    <option value="BI_MIDDLE">BI_MIDDLE (Kurs Tengah BI)</option>
                    <option value="TAX_KMK">TAX_KMK (Kurs Pajak KMK)</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-bold">Tanggal Berlaku</span>
                  <AppDateInput
                    value={rateForm.effective_date}
                    onChange={(val) => setRateForm({ ...rateForm, effective_date: val })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-bold">Nilai 1 {rateForm.from_currency} (IDR)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={rateForm.rate}
                    onChange={(e) => setRateForm({ ...rateForm, rate: e.target.value })}
                    placeholder="16250"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono font-bold text-right"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-bold">Sumber / Keterangan (Opsional)</span>
                <input
                  value={rateForm.source_note}
                  onChange={(e) => setRateForm({ ...rateForm, source_note: e.target.value })}
                  placeholder="Kurs Jual BCA / JISDOR BI / KMK Minggu II"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setRateModalOpen(false)} className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold">
                  Batal
                </button>
                <button
                  type="button"
                  disabled={saveRateMut.isPending || !(Number(rateForm.rate) > 0)}
                  onClick={() => saveRateMut.mutate()}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-4 py-2 font-bold"
                >
                  {saveRateMut.isPending ? 'Menyimpan...' : 'Simpan Kurs'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}