import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Boxes, CalendarClock, History, Plus, Printer, RefreshCw, Trash2, X } from 'lucide-react';
import { backofficeApi, type AccCOA, type AccFixedAsset } from '../../../lib/backofficeApi';
import type { PrintableDocument } from '../../../lib/documentPrintStandard';
import { formatCurrency } from '../../../lib/format';
import { formatAppDate } from '../../../lib/regional';
import type { OrgScopeSelection } from '../../common/OrgScopeBar';
import { PrintDocumentViewer } from '../../common/PrintDocumentViewer';
import { CreateFixedAssetModal, DisposeFixedAssetModal, RunDepreciationModal } from './FinanceFixedAssetModals';
import { buildFixedAssetRegisterPrintableDoc } from './financePhase3PrintDocs';

export function FinanceFixedAssetsTab({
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
  const [subTab, setSubTab] = useState<'register' | 'history'>('register');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [search, setSearch] = useState('');
  const [histYear, setHistYear] = useState<number>(new Date().getFullYear());
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [deprOpen, setDeprOpen] = useState(false);
  const [disposeTarget, setDisposeTarget] = useState<AccFixedAsset | null>(null);
  const [printDoc, setPrintDoc] = useState<PrintableDocument | null>(null);

  const assetsQ = useQuery({
    queryKey: ['fin-fixed-assets', entityId, scope.branchId, scope.outletId, statusFilter, categoryFilter, search],
    queryFn: () =>
      backofficeApi.listFixedAssets({
        entity_id: entityId || undefined,
        branch_id: scope.branchId,
        outlet_id: scope.outletId,
        status: statusFilter || undefined,
        category: categoryFilter || undefined,
        q: search.trim() || undefined,
      }),
  });

  const historyQ = useQuery({
    queryKey: ['fin-depr-history', entityId, histYear],
    queryFn: () => backofficeApi.listDepreciationHistory({ entity_id: entityId || undefined, year: histYear }),
    enabled: subTab === 'history',
  });

  const invalidateAll = () => {
    void qc.invalidateQueries({ queryKey: ['fin-fixed-assets'] });
    void qc.invalidateQueries({ queryKey: ['fin-depr-history'] });
    void qc.invalidateQueries({ queryKey: ['fin-fa-depr-preview'] });
    void qc.invalidateQueries({ queryKey: ['acc-journals'] });
    void qc.invalidateQueries({ queryKey: ['acc-pending-cutoff'] });
  };

  const assets = assetsQ.data?.items ?? [];
  const historyRows = historyQ.data?.items ?? [];

  const totals = useMemo(() => {
    const nonDisposed = assets.filter((a) => a.status !== 'DISPOSED');
    return {
      count: nonDisposed.length,
      cost: nonDisposed.reduce((s, a) => s + a.acquisition_cost, 0),
      accum: nonDisposed.reduce((s, a) => s + a.accumulated_depreciation, 0),
      book: nonDisposed.reduce((s, a) => s + a.book_value, 0),
      monthly: nonDisposed.reduce((s, a) => s + a.monthly_depr_estimate, 0),
    };
  }, [assets]);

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

      {/* 4 Kartu KPI Aset Tetap */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="text-[10px] font-extrabold uppercase text-slate-500">Harga Perolehan ({totals.count} Aset)</div>
          <div className="mt-1 text-base font-black font-mono tabular-nums text-slate-900 dark:text-white">
            {formatCurrency(totals.cost)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="text-[10px] font-extrabold uppercase text-slate-500">Akumulasi Penyusutan (1509.01)</div>
          <div className="mt-1 text-base font-black font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {formatCurrency(totals.accum)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="text-[10px] font-extrabold uppercase text-slate-500">Nilai Buku Bersih</div>
          <div className="mt-1 text-base font-black font-mono tabular-nums text-indigo-700 dark:text-indigo-400">
            {formatCurrency(totals.book)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="text-[10px] font-extrabold uppercase text-slate-500">Estimasi Penyusutan / Bulan</div>
          <div className="mt-1 text-base font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatCurrency(totals.monthly)}
          </div>
        </div>
      </div>

      {/* Sub-Tab & Toolbar Aksi */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('register')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ${
              subTab === 'register'
                ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Boxes className="h-3.5 w-3.5" /> Daftar Aset Tetap
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ${
              subTab === 'history'
                ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <History className="h-3.5 w-3.5" /> Riwayat Penyusutan
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 text-xs font-bold"
          >
            <Plus className="h-3.5 w-3.5" /> Registrasi Aset
          </button>
          <button
            type="button"
            onClick={() => setDeprOpen(true)}
            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-bold"
          >
            <CalendarClock className="h-3.5 w-3.5" /> Penyusutan Bulanan
          </button>
          <button
            type="button"
            disabled={assets.length === 0}
            onClick={() =>
              setPrintDoc(
                buildFixedAssetRegisterPrintableDoc(assets, {
                  entityName,
                  scopeLabel: scope.outletId
                    ? `Toko #${scope.outletId}`
                    : scope.branchId
                      ? `Cabang #${scope.branchId}`
                      : 'Semua Cabang & Toko',
                  statusFilter: statusFilter || 'Semua Status',
                }),
              )
            }
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40 px-3 py-1.5 text-xs font-bold"
          >
            <Printer className="h-3.5 w-3.5 text-indigo-600" /> Cetak Daftar Aset (PDF)
          </button>
        </div>
      </div>

      {subTab === 'register' && (
        <>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold"
              >
                <option value="">Semua Status</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="FULLY_DEPRECIATED">FULLY_DEPRECIATED</option>
                <option value="DISPOSED">DISPOSED</option>
              </select>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold"
              >
                <option value="">Semua Kategori</option>
                <option value="EQUIPMENT">EQUIPMENT</option>
                <option value="IT_HARDWARE">IT_HARDWARE</option>
                <option value="FURNITURE">FURNITURE</option>
                <option value="VEHICLE">VEHICLE</option>
                <option value="LEASEHOLD">LEASEHOLD</option>
                <option value="BUILDING">BUILDING</option>
              </select>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari kode / nama / lokasi aset..."
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs w-56"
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

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-4">Kode &amp; Nama Aset</th>
                  <th className="py-2.5 px-3">Tgl / Metode</th>
                  <th className="py-2.5 px-3 text-right">Harga Perolehan</th>
                  <th className="py-2.5 px-3 text-right">Akum. Penyusutan</th>
                  <th className="py-2.5 px-3 text-right">Nilai Buku</th>
                  <th className="py-2.5 px-3 text-right">Penyusutan / Bln</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {assets.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      Belum ada Aset Tetap terdaftar pada lingkup ini. Klik <strong>Registrasi Aset</strong> untuk menambahkan.
                    </td>
                  </tr>
                ) : (
                  assets.map((a) => (
                    <tr key={a.asset_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2 px-4">
                        <div className="font-mono font-extrabold text-slate-900 dark:text-white">{a.asset_code}</div>
                        <div className="font-bold text-slate-800 dark:text-slate-200">{a.asset_name}</div>
                        <div className="text-[10px] text-slate-500">
                          {a.category}
                          {a.location_note ? ` · ${a.location_note}` : ''} · {a.asset_account_code}
                        </div>
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px]">
                        <div>{formatAppDate(a.acquisition_date)}</div>
                        <div className="text-[10px] text-slate-500">
                          {a.depreciation_method === 'DECLINING_BALANCE' ? 'DDB' : 'SL'} · {a.useful_life_months} bln
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{formatCurrency(a.acquisition_cost)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                        {formatCurrency(a.accumulated_depreciation)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-extrabold tabular-nums text-indigo-700 dark:text-indigo-400">
                        {formatCurrency(a.book_value)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {a.monthly_depr_estimate > 0 ? formatCurrency(a.monthly_depr_estimate) : '-'}
                      </td>
                      <td className="py-2 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            a.status === 'ACTIVE'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : a.status === 'FULLY_DEPRECIATED'
                                ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                                : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                          }`}
                        >
                          {a.status}
                        </span>
                      </td>
                      <td className="py-2 px-4 text-right">
                        {a.status !== 'DISPOSED' ? (
                          <button
                            type="button"
                            onClick={() => setDisposeTarget(a)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 px-2 py-1 text-[10px] font-bold"
                            title="Pelepasan / Penjualan Aset"
                          >
                            <Trash2 className="h-3 w-3" /> Lepas
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-400 font-mono">
                            {a.disposal_journal_no || 'DISPOSED'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {subTab === 'history' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-extrabold">Riwayat Posting Penyusutan Tahun:</span>
              <input
                type="number"
                min={2020}
                max={2099}
                value={histYear}
                onChange={(e) => setHistYear(Number(e.target.value) || new Date().getFullYear())}
                className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-mono font-bold"
              />
            </div>
            <button
              type="button"
              onClick={() => void historyQ.refetch()}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-bold"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-950 text-[10px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-4">Periode / Tgl</th>
                  <th className="py-2.5 px-3">Aset Tetap</th>
                  <th className="py-2.5 px-3">Jurnal GL</th>
                  <th className="py-2.5 px-3 text-right">Beban Penyusutan</th>
                  <th className="py-2.5 px-3 text-right">Akumulasi Akhir</th>
                  <th className="py-2.5 px-4 text-right">Nilai Buku Akhir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {historyRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      Belum ada riwayat penyusutan pada tahun {histYear}.
                    </td>
                  </tr>
                ) : (
                  historyRows.map((h) => (
                    <tr key={h.schedule_id}>
                      <td className="py-2 px-4 font-mono text-[11px]">
                        <div className="font-bold">
                          {h.period_year}-{String(h.period_month).padStart(2, '0')}
                        </div>
                        <div className="text-[10px] text-slate-500">{formatAppDate(h.depreciation_date)}</div>
                      </td>
                      <td className="py-2 px-3">
                        <span className="font-mono font-bold">{h.asset_code}</span> — {h.asset_name}
                      </td>
                      <td className="py-2 px-3 font-mono text-indigo-600">{h.journal_no || '-'}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold tabular-nums">
                        {formatCurrency(h.depreciation_amount)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{formatCurrency(h.accum_after)}</td>
                      <td className="py-2 px-4 text-right font-mono font-bold tabular-nums">
                        {formatCurrency(h.book_value_after)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {createOpen && (
        <CreateFixedAssetModal
          entityId={entityId}
          branchId={scope.branchId}
          outletId={scope.outletId}
          coaList={coaList}
          onClose={() => setCreateOpen(false)}
          onCreated={(doc) => {
            setCreateOpen(false);
            setBanner({
              type: 'ok',
              text: `Aset tetap ${doc.asset_code} (${doc.asset_name}) berhasil didaftarkan.`,
            });
            invalidateAll();
          }}
        />
      )}

      {deprOpen && (
        <RunDepreciationModal
          entityId={entityId}
          onClose={() => setDeprOpen(false)}
          onExecuted={(res) => {
            setDeprOpen(false);
            setBanner({
              type: 'ok',
              text: `Penyusutan ${res.period_year}-${String(res.period_month).padStart(2, '0')} selesai: ${res.assets_posted} aset sebesar ${formatCurrency(res.total_amount)} (${res.journal_no}).`,
            });
            invalidateAll();
          }}
        />
      )}

      {disposeTarget && (
        <DisposeFixedAssetModal
          asset={disposeTarget}
          coaList={coaList}
          onClose={() => setDisposeTarget(null)}
          onDisposed={(doc) => {
            setDisposeTarget(null);
            setBanner({
              type: 'ok',
              text: `Aset ${doc.asset_code} berhasil dilepas (${doc.disposal_journal_no || 'DISPOSED'}).`,
            });
            invalidateAll();
          }}
        />
      )}

      {printDoc && <PrintDocumentViewer open={Boolean(printDoc)} documents={[printDoc]} onClose={() => setPrintDoc(null)} />}
    </div>
  );
}