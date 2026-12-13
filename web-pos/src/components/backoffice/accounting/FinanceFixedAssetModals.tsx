import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Play, X } from 'lucide-react';
import {
  backofficeApi,
  type AccCOA,
  type AccDepreciationMethod,
  type AccFixedAsset,
  type AccFixedAssetCategory,
  type AccRunDepreciationResult,
} from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import { formatAppDate, getAppTodayIso } from '../../../lib/regional';
import { AppDateInput } from '../../ui/AppDateInput';

export function CreateFixedAssetModal({
  entityId,
  branchId,
  outletId,
  coaList,
  onClose,
  onCreated,
}: {
  entityId: number;
  branchId: number | null;
  outletId: number | null;
  coaList: AccCOA[];
  onClose: () => void;
  onCreated: (doc: AccFixedAsset) => void;
}) {
  const postable = useMemo(() => coaList.filter((a) => !a.is_header && a.is_active), [coaList]);
  const defaultAssetAcc = useMemo(
    () => postable.find((a) => a.account_code === '1501.01')?.account_id ?? postable.find((a) => a.account_code.startsWith('15'))?.account_id ?? 0,
    [postable],
  );
  const defaultAccumAcc = useMemo(
    () => postable.find((a) => a.account_code === '1509.01')?.account_id ?? 0,
    [postable],
  );
  const defaultExpAcc = useMemo(
    () => postable.find((a) => a.account_code === '6201.01')?.account_id ?? 0,
    [postable],
  );
  const defaultOffsetAcc = useMemo(
    () => postable.find((a) => a.is_cash_bank)?.account_id ?? postable.find((a) => a.account_code === '3101.01')?.account_id ?? 0,
    [postable],
  );

  const [assetCode, setAssetCode] = useState('');
  const [assetName, setAssetName] = useState('');
  const [category, setCategory] = useState<AccFixedAssetCategory>('EQUIPMENT');
  const [acqDate, setAcqDate] = useState(() => getAppTodayIso());
  const [cost, setCost] = useState<number>(0);
  const [salvage, setSalvage] = useState<number>(0);
  const [lifeMonths, setLifeMonths] = useState<number>(48);
  const [method, setMethod] = useState<AccDepreciationMethod>('STRAIGHT_LINE');
  const [initAccum, setInitAccum] = useState<number>(0);
  const [assetAccId, setAssetAccId] = useState<number>(defaultAssetAcc);
  const [accumAccId, setAccumAccId] = useState<number>(defaultAccumAcc);
  const [expAccId, setExpAccId] = useState<number>(defaultExpAcc);
  const [postAcqJournal, setPostAcqJournal] = useState(false);
  const [offsetAccId, setOffsetAccId] = useState<number>(defaultOffsetAcc);
  const [sourceDocNo, setSourceDocNo] = useState('');
  const [locationNote, setLocationNote] = useState('');
  const [notes, setNotes] = useState('');
  const [errMsg, setErrMsg] = useState('');

  useEffect(() => {
    if (assetAccId === 0 && defaultAssetAcc > 0) setAssetAccId(defaultAssetAcc);
    if (accumAccId === 0 && defaultAccumAcc > 0) setAccumAccId(defaultAccumAcc);
    if (expAccId === 0 && defaultExpAcc > 0) setExpAccId(defaultExpAcc);
    if (offsetAccId === 0 && defaultOffsetAcc > 0) setOffsetAccId(defaultOffsetAcc);
  }, [assetAccId, accumAccId, expAccId, offsetAccId, defaultAssetAcc, defaultAccumAcc, defaultExpAcc, defaultOffsetAcc]);

  const estMonthly = useMemo(() => {
    const c = Number(cost) || 0;
    const s = Number(salvage) || 0;
    const life = Number(lifeMonths) || 0;
    if (c <= 0 || life <= 0 || s > c) return 0;
    if (method === 'DECLINING_BALANCE') {
      const book = Math.max(0, c - (Number(initAccum) || 0));
      const years = life / 12;
      return Math.round(((book * Math.min(1, 2 / Math.max(1, years))) / 12) * 100) / 100;
    }
    return Math.round(((c - s) / life) * 100) / 100;
  }, [cost, salvage, lifeMonths, method, initAccum]);

  const saveMut = useMutation({
    mutationFn: () =>
      backofficeApi.createFixedAsset({
        entity_id: entityId || undefined,
        branch_id: branchId,
        outlet_id: outletId,
        asset_code: assetCode.trim() || undefined,
        asset_name: assetName.trim(),
        category,
        acquisition_date: acqDate,
        acquisition_cost: Number(cost) || 0,
        salvage_value: Number(salvage) || 0,
        useful_life_months: Number(lifeMonths) || 48,
        depreciation_method: method,
        initial_accum_depr: Number(initAccum) || 0,
        asset_account_id: assetAccId || undefined,
        accum_depr_account_id: accumAccId || undefined,
        depr_expense_account_id: expAccId || undefined,
        post_acquisition_journal: postAcqJournal,
        offset_account_id: postAcqJournal ? offsetAccId : undefined,
        source_doc_no: sourceDocNo.trim(),
        location_note: locationNote.trim(),
        notes: notes.trim(),
      }),
    onSuccess: (doc) => onCreated(doc),
    onError: (e: Error) => setErrMsg(e.message),
  });

  const handleSave = () => {
    if (!assetName.trim()) {
      setErrMsg('Nama aset wajib diisi.');
      return;
    }
    if ((Number(cost) || 0) <= 0) {
      setErrMsg('Harga perolehan wajib lebih besar dari 0.');
      return;
    }
    if ((Number(lifeMonths) || 0) <= 0) {
      setErrMsg('Masa manfaat (bulan) wajib lebih besar dari 0.');
      return;
    }
    if (postAcqJournal && offsetAccId <= 0) {
      setErrMsg('Pilih akun lawan (Kas/Bank/Modal/AP) untuk jurnal kapitalisasi perolehan.');
      return;
    }
    setErrMsg('');
    saveMut.mutate();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-4">
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 text-white">
          <div>
            <h3 className="text-sm font-extrabold">Registrasi Aset Tetap Baru (PSAK 216)</h3>
            <p className="text-[11px] text-slate-400">
              Terikat otomatis ke lingkup Entity / Cabang / Toko aktif sebagai cost center beban penyusutan.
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

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <label className="space-y-1">
              <span className="font-bold">Kode Aset (Auto)</span>
              <input
                value={assetCode}
                onChange={(e) => setAssetCode(e.target.value)}
                placeholder="Kosong = FA-YYMM-..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="font-bold">Nama Aset Tetap *</span>
              <input
                value={assetName}
                onChange={(e) => setAssetName(e.target.value)}
                placeholder="Contoh: Mesin Kasir POS All-in-One / Rak Display"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Kategori</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AccFixedAssetCategory)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-semibold"
              >
                <option value="EQUIPMENT">Peralatan Toko</option>
                <option value="IT_HARDWARE">Perangkat IT / POS</option>
                <option value="FURNITURE">Furnitur &amp; Rak</option>
                <option value="VEHICLE">Kendaraan</option>
                <option value="LEASEHOLD">Renovasi / Leasehold</option>
                <option value="BUILDING">Bangunan</option>
                <option value="OTHER">Lainnya</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <label className="space-y-1">
              <span className="font-bold">Tgl Perolehan</span>
              <AppDateInput
                value={acqDate}
                onChange={setAcqDate}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Harga Perolehan *</span>
              <input
                type="number"
                min={0}
                value={cost || ''}
                onChange={(e) => setCost(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-mono text-right"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Nilai Residu</span>
              <input
                type="number"
                min={0}
                value={salvage || ''}
                onChange={(e) => setSalvage(Number(e.target.value) || 0)}
                placeholder="0"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-mono text-right"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Umur (Bulan) *</span>
              <input
                type="number"
                min={1}
                value={lifeMonths}
                onChange={(e) => setLifeMonths(Number(e.target.value) || 48)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-mono text-right"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Akumulasi Awal</span>
              <input
                type="number"
                min={0}
                value={initAccum || ''}
                onChange={(e) => setInitAccum(Number(e.target.value) || 0)}
                placeholder="0"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-mono text-right"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="font-bold">Metode Penyusutan</span>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as AccDepreciationMethod)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-semibold"
              >
                <option value="STRAIGHT_LINE">Garis Lurus (Straight Line)</option>
                <option value="DECLINING_BALANCE">Saldo Menurun Ganda (DDB)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-bold">Lokasi / PIC Fisik</span>
              <input
                value={locationNote}
                onChange={(e) => setLocationNote(e.target.value)}
                placeholder="Contoh: Toko Bandung / Ruang Kasir"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold">No. Faktur / Ref</span>
              <input
                value={sourceDocNo}
                onChange={(e) => setSourceDocNo(e.target.value)}
                placeholder="BILL-... / PO-..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="font-bold">Akun Aset Tetap</span>
              <select
                value={assetAccId}
                onChange={(e) => setAssetAccId(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2"
              >
                <option value={0}>Default (1501.01)</option>
                {postable.map((a) => (
                  <option key={a.account_id} value={a.account_id}>
                    {a.account_code} — {a.account_name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-bold">Akun Akumulasi Penyusutan</span>
              <select
                value={accumAccId}
                onChange={(e) => setAccumAccId(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2"
              >
                <option value={0}>Default (1509.01)</option>
                {postable.map((a) => (
                  <option key={a.account_id} value={a.account_id}>
                    {a.account_code} — {a.account_name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-bold">Akun Beban Penyusutan</span>
              <select
                value={expAccId}
                onChange={(e) => setExpAccId(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2"
              >
                <option value={0}>Default (6201.01)</option>
                {postable.map((a) => (
                  <option key={a.account_id} value={a.account_id}>
                    {a.account_code} — {a.account_name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 p-3 space-y-2">
            <label className="inline-flex items-center gap-2 font-bold text-indigo-900 dark:text-indigo-200 cursor-pointer">
              <input
                type="checkbox"
                checked={postAcqJournal}
                onChange={(e) => setPostAcqJournal(e.target.checked)}
                className="rounded border-slate-300"
              />
              Posting Jurnal Kapitalisasi Perolehan ke GL (matikan jika sudah dijurnal lewat AP Bill / Saldo Awal)
            </label>
            {postAcqJournal && (
              <label className="block space-y-1">
                <span className="font-bold">Akun Lawan Kredit (Kas / Bank / Utang / Modal)</span>
                <select
                  value={offsetAccId}
                  onChange={(e) => setOffsetAccId(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                >
                  <option value={0}>-- Pilih Akun Lawan --</option>
                  {postable.map((a) => (
                    <option key={a.account_id} value={a.account_id}>
                      {a.account_code} — {a.account_name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <label className="block space-y-1">
            <span className="font-bold">Catatan (Opsional)</span>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Nomor seri / garansi / keterangan tambahan"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="font-mono font-extrabold text-indigo-700 dark:text-indigo-400">
              Estimasi Penyusutan / Bulan: {formatCurrency(estMonthly)}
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
                onClick={handleSave}
                className="rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 font-bold"
              >
                {saveMut.isPending ? 'Menyimpan...' : 'Simpan Aset Tetap'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function RunDepreciationModal({
  entityId,
  onClose,
  onExecuted,
}: {
  entityId: number;
  onClose: () => void;
  onExecuted: (res: AccRunDepreciationResult) => void;
}) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [errMsg, setErrMsg] = useState('');

  const previewQ = useQuery({
    queryKey: ['fin-fa-depr-preview', entityId, year, month],
    queryFn: () => backofficeApi.previewMonthlyDepreciation({ entity_id: entityId || undefined, year, month }),
  });

  const runMut = useMutation({
    mutationFn: () =>
      backofficeApi.runMonthlyDepreciation({
        entity_id: entityId || undefined,
        period_year: year,
        period_month: month,
      }),
    onSuccess: (res) => onExecuted(res),
    onError: (e: Error) => setErrMsg(e.message),
  });

  const prev = previewQ.data;
  const items = prev?.items ?? [];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-4">
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-900 text-white">
          <div>
            <h3 className="text-sm font-extrabold">Jalankan Penyusutan Bulanan Otomatis (PSAK 216)</h3>
            <p className="text-[11px] text-slate-400">
              Idempoten per aset dan bulan: Dr 6201.01 Beban Penyusutan / Cr 1509.01 Akumulasi Penyusutan.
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

          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1">
              <span className="font-bold">Tahun Fiskal</span>
              <input
                type="number"
                min={2020}
                max={2099}
                value={year}
                onChange={(e) => setYear(Number(e.target.value) || now.getFullYear())}
                className="w-28 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono font-bold"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Bulan Periode</span>
              <select
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                className="w-40 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-bold"
              >
                {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                  <option key={m} value={m}>
                    Bulan {String(m).padStart(2, '0')}
                  </option>
                ))}
              </select>
            </label>
            {prev && (
              <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 px-3.5 py-2 font-mono text-[11px]">
                Tgl Jurnal: <strong>{formatAppDate(prev.depreciation_date)}</strong> ·{' '}
                <strong>{prev.eligible_count} aset</strong> · Total:{' '}
                <strong className="text-indigo-700 dark:text-indigo-300">{formatCurrency(prev.total_amount)}</strong>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 px-3">Kode &amp; Nama Aset</th>
                  <th className="py-2 px-3">Metode</th>
                  <th className="py-2 px-3 text-right">Nilai Buku Awal</th>
                  <th className="py-2 px-3 text-right">Beban Penyusutan</th>
                  <th className="py-2 px-3 text-right">Nilai Buku Akhir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {previewQ.isLoading ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">
                      Menghitung jadwal penyusutan...
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">
                      Tidak ada aset aktif yang belum disusutkan untuk periode {year}-{String(month).padStart(2, '0')}.
                    </td>
                  </tr>
                ) : (
                  items.map((it) => (
                    <tr key={it.asset_id}>
                      <td className="py-2 px-3">
                        <div className="font-mono font-bold text-slate-900 dark:text-white">{it.asset_code}</div>
                        <div className="text-[11px] text-slate-500">{it.asset_name}</div>
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px]">{it.depreciation_method}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{formatCurrency(it.book_value_before)}</td>
                      <td className="py-2 px-3 text-right font-mono font-extrabold tabular-nums text-indigo-700 dark:text-indigo-400">
                        {formatCurrency(it.depreciation_amount)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{formatCurrency(it.book_value_after)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold"
            >
              Tutup
            </button>
            <button
              type="button"
              disabled={runMut.isPending || items.length === 0}
              onClick={() => runMut.mutate()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-4 py-2 font-bold"
            >
              <Play className="h-3.5 w-3.5" />
              {runMut.isPending ? 'Memposting Jurnal...' : `Posting Penyusutan (${items.length} Aset)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function DisposeFixedAssetModal({
  asset,
  coaList,
  onClose,
  onDisposed,
}: {
  asset: AccFixedAsset;
  coaList: AccCOA[];
  onClose: () => void;
  onDisposed: (doc: AccFixedAsset) => void;
}) {
  const cashCOAs = useMemo(() => coaList.filter((a) => !a.is_header && a.is_active && a.is_cash_bank), [coaList]);
  const [dispDate, setDispDate] = useState(() => getAppTodayIso());
  const [proceeds, setProceeds] = useState<number>(0);
  const [cashAccId, setCashAccId] = useState<number>(cashCOAs[0]?.account_id ?? 0);
  const [reason, setReason] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const gainLoss = Math.round(((Number(proceeds) || 0) - asset.book_value) * 100) / 100;

  const disposeMut = useMutation({
    mutationFn: () =>
      backofficeApi.disposeFixedAsset(asset.asset_id, {
        disposal_date: dispDate,
        disposal_proceeds: Number(proceeds) || 0,
        cash_account_id: (Number(proceeds) || 0) > 0 ? cashAccId : undefined,
        reason: reason.trim(),
      }),
    onSuccess: (doc) => onDisposed(doc),
    onError: (e: Error) => setErrMsg(e.message),
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 bg-rose-700 text-white">
          <h3 className="text-sm font-extrabold">Pelepasan / Penjualan Aset {asset.asset_code}</h3>
          <button type="button" onClick={onClose}>
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 text-xs">
          {errMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700 font-semibold flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{errMsg}</span>
            </div>
          )}

          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-1 font-mono text-[11px]">
            <div className="font-sans font-bold text-slate-900 dark:text-white">{asset.asset_name}</div>
            <div>Harga Perolehan: {formatCurrency(asset.acquisition_cost)}</div>
            <div>Akum. Penyusutan: {formatCurrency(asset.accumulated_depreciation)}</div>
            <div className="font-extrabold text-indigo-700 dark:text-indigo-400">
              Nilai Buku Saat Ini: {formatCurrency(asset.book_value)}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-bold">Tgl Pelepasan</span>
              <AppDateInput
                value={dispDate}
                onChange={setDispDate}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Harga Jual (IDR)</span>
              <input
                type="number"
                min={0}
                value={proceeds || ''}
                onChange={(e) => setProceeds(Number(e.target.value) || 0)}
                placeholder="0 = Dihapusbukukan"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-right"
              />
            </label>
          </div>

          {(Number(proceeds) || 0) > 0 && (
            <label className="block space-y-1">
              <span className="font-bold">Rekening Kas/Bank Penerima *</span>
              <select
                value={cashAccId}
                onChange={(e) => setCashAccId(Number(e.target.value))}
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
          )}

          <div
            className={`rounded-xl px-3 py-2 font-mono font-bold text-[11px] flex items-center gap-1.5 ${
              gainLoss >= 0
                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>
              {gainLoss >= 0 ? 'Estimasi Laba Pelepasan (7203.01): ' : 'Estimasi Rugi Pelepasan (7104.01): '}
              {formatCurrency(Math.abs(gainLoss))}
            </span>
          </div>

          <label className="block space-y-1">
            <span className="font-bold">Alasan Pelepasan / Penjualan *</span>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Contoh: Rusak total / dijual ke pihak ketiga"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={disposeMut.isPending || !reason.trim()}
              onClick={() => disposeMut.mutate()}
              className="rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white px-4 py-2 font-bold"
            >
              {disposeMut.isPending ? 'Memproses...' : 'Konfirmasi Pelepasan Aset'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}