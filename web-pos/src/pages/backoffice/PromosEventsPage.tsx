import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, BadgePercent, BarChart3, Calendar, FlaskConical, Sparkles, Ticket, Users } from 'lucide-react';
import { backofficeApi } from '../../lib/backofficeApi';
import { posApi } from '../../lib/api';
import { exportToExcel, exportToPDF } from '../../lib/exportUtils';
import { ExportButtons } from '../../components/common/ExportButtons';
import {
  dateOnly,
  isEventOngoing,
  timeHHMM,
  type ExtendedPICOption,
  type TabKey,
} from '../../components/backoffice/promos/promoHelpers';

const DiscountRulesTab = lazy(() =>
  import('../../components/backoffice/promos/DiscountRulesTab').then((m) => ({ default: m.DiscountRulesTab })),
);
const PromotionProgramsTab = lazy(() =>
  import('../../components/backoffice/promos/PromotionProgramsTab').then((m) => ({
    default: m.PromotionProgramsTab,
  })),
);
const MasterEventsTab = lazy(() =>
  import('../../components/backoffice/promos/MasterEventsTab').then((m) => ({ default: m.MasterEventsTab })),
);
const MasterPICsTab = lazy(() =>
  import('../../components/backoffice/promos/MasterPICsTab').then((m) => ({ default: m.MasterPICsTab })),
);
const PromoVouchersTab = lazy(() =>
  import('../../components/backoffice/promos/PromoVouchersTab').then((m) => ({ default: m.PromoVouchersTab })),
);
const PromoRepricingSimulator = lazy(() =>
  import('../../components/backoffice/promos/PromoRepricingSimulator').then((m) => ({
    default: m.PromoRepricingSimulator,
  })),
);
const PromoEventAnalyticsTab = lazy(() =>
  import('../../components/backoffice/promos/PromoEventAnalyticsTab').then((m) => ({
    default: m.PromoEventAnalyticsTab,
  })),
);

function resolveTab(q: string | null): TabKey {
  if (
    q === 'events' ||
    q === 'programs' ||
    q === 'promos' ||
    q === 'pics' ||
    q === 'vouchers' ||
    q === 'simulator' ||
    q === 'analytics'
  ) {
    return q;
  }
  return 'promos';
}

export function PromosEventsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<TabKey>(() => resolveTab(searchParams.get('tab')));
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    const qTab = searchParams.get('tab');
    if (
      qTab === 'events' ||
      qTab === 'promos' ||
      qTab === 'programs' ||
      qTab === 'pics' ||
      qTab === 'vouchers' ||
      qTab === 'simulator' ||
      qTab === 'analytics'
    ) {
      setTab(qTab);
    }
  }, [searchParams]);

  const handleTabChange = useCallback(
    (nextTab: TabKey) => {
      setTab(nextTab);
      setError(null);
      setSuccess(null);
      const next = new URLSearchParams(searchParams);
      next.set('tab', nextTab);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const handleFeedback = useCallback((err: string | null, ok: string | null) => {
    setError(err);
    setSuccess(ok);
  }, []);

  const { data: promosData, refetch: refetchPromos } = useQuery({
    queryKey: ['bo-promos'],
    queryFn: backofficeApi.listPromos,
  });

  const { data: programsData, refetch: refetchPrograms } = useQuery({
    queryKey: ['bo-promotion-programs'],
    queryFn: backofficeApi.listPromotionPrograms,
  });

  const { data: eventsData, refetch: refetchEvents } = useQuery({
    queryKey: ['bo-events'],
    queryFn: () => backofficeApi.listEvents(),
  });

  const { data: ongoingEventsData, refetch: refetchOngoingEvents } = useQuery({
    queryKey: ['bo-events-ongoing'],
    queryFn: () => backofficeApi.listEvents({ ongoing: true }),
  });

  const { data: productsData } = useQuery({
    queryKey: ['bo-products-promo-picker'],
    queryFn: () => backofficeApi.listProducts({ status_aktif: 'Y', limit: 2000 }),
    staleTime: 60_000,
  });

  const { data: salesContextData, refetch: refetchSalesContext } = useQuery({
    queryKey: ['bo-event-pics-context'],
    queryFn: posApi.getSalesContext,
    staleTime: 60_000,
  });

  const { data: picsData, refetch: refetchPics } = useQuery({
    queryKey: ['bo-pics-master'],
    queryFn: () => backofficeApi.listPICs(),
  });

  const { data: customersData } = useQuery({
    queryKey: ['bo-hris-employees-lookup'],
    queryFn: () => backofficeApi.listCustomers(''),
    staleTime: 60_000,
  });

  const { data: orgHierarchyData } = useQuery({
    queryKey: ['bo-org-hierarchy-promo-outlets'],
    queryFn: backofficeApi.orgHierarchy,
    staleTime: 120_000,
  });

  const discountRules = promosData?.items ?? [];
  const promoPrograms = programsData?.items ?? [];
  const eventsList = eventsData?.items ?? [];
  const picsList = picsData?.items ?? [];
  const activeEmployees = useMemo(
    () => (customersData?.items ?? []).filter((c) => c.is_employee),
    [customersData?.items],
  );
  const activeProducts = productsData?.items ?? [];
  const productPickerOptions = useMemo(
    () =>
      activeProducts.map((p) => ({
        kode_produk: p.kode_produk,
        nama_produk: p.nama_produk,
        category: p.category,
        harga: p.harga,
      })),
    [activeProducts],
  );
  const outletPickerOptions = useMemo(
    () =>
      (orgHierarchyData?.outlets ?? [])
        .filter((o) => o.is_active !== false && Boolean(o.outlet_code))
        .map((o) => ({
          outlet_code: o.outlet_code,
          outlet_name: o.outlet_name,
        })),
    [orgHierarchyData?.outlets],
  );
  const picOptions = (salesContextData?.pics ?? []) as ExtendedPICOption[];

  const ongoingEvents = useMemo(() => {
    const source = ongoingEventsData?.items ?? eventsList;
    return source.filter(isEventOngoing);
  }, [ongoingEventsData?.items, eventsList]);

  const promoTypes = programsData?.types ?? [
    { promotion_type_id: 1, promotion_type_name: 'Promo Produk' },
    { promotion_type_id: 2, promotion_type_name: 'Benefit Member' },
    { promotion_type_id: 3, promotion_type_name: 'Promo Event' },
    { promotion_type_id: 4, promotion_type_name: 'Cross-Sell / Bundle' },
  ];

  const buildPromoExportCfg = () => {
    if (tab === 'promos') {
      return {
        title: 'Level 1 — Aturan Diskon (t_discount_rules)',
        fileName: 'aturan-diskon',
        rows: discountRules.map((r) => ({
          ...r,
          periode:
            r.discount_start_date || r.discount_end_date
              ? `${dateOnly(r.discount_start_date) || '*'} s/d ${dateOnly(r.discount_end_date) || '*'}`
              : 'Reusable (Ikut Jadwal Promo)',
        })),
        columns: [
          { key: 'priority', header: 'Prio', isNumber: true, align: 'right' as const },
          { key: 'discount_name', header: 'Nama Diskon' },
          { key: 'discount_type', header: 'Tipe' },
          { key: 'discount_value', header: 'Nilai', isNumber: true, align: 'right' as const },
          { key: 'applies_to', header: 'Target Level' },
          { key: 'customer_group', header: 'Segmen' },
          { key: 'is_stackable', header: 'Bertingkat' },
          { key: 'periode', header: 'Jadwal' },
        ],
      };
    }
    if (tab === 'programs') {
      return {
        title: 'Level 2 — Program Promo (t_promotion)',
        fileName: 'program-promosi',
        rows: promoPrograms.map((p) => ({
          ...p,
          end_date_label: p.end_date ? dateOnly(p.end_date) : 'Evergreen',
          days_label: p.active_days && p.active_days.length > 0 ? p.active_days.join(', ') : 'Setiap Hari',
        })),
        columns: [
          { key: 'promotion_id', header: 'ID' },
          { key: 'promotion_name', header: 'Nama Program' },
          { key: 'promotion_type_name', header: 'Tipe Promo' },
          { key: 'benefit_type', header: 'Jenis Benefit' },
          { key: 'start_date', header: 'Mulai' },
          { key: 'end_date_label', header: 'Berakhir' },
          { key: 'days_label', header: 'Hari Aktif' },
          { key: 'is_active', header: 'Aktif' },
        ],
      };
    }
    return {
      title: 'Level 3 — Master Event (t_event)',
      fileName: 'master-event',
      rows: eventsList.map((ev) => {
        const sTime = timeHHMM(ev.event_start_time);
        const eTime = timeHHMM(ev.event_end_time);
        const activeFlag = ev.is_active !== false && !ev.event_closed_at;
        return {
          ...ev,
          event_start_date: dateOnly(ev.event_start_date),
          event_end_date: dateOnly(ev.event_end_date),
          jam_sesi: ev.is_all_day === false && sTime && eTime ? `${sTime}–${eTime}` : 'All Day',
          pic_label: ev.pic_name || '-',
          status_label: !activeFlag ? 'Nonaktif / Batal' : isEventOngoing(ev) ? 'Aktif' : 'Berakhir',
        };
      }),
      columns: [
        { key: 'kode_event', header: 'Kode Event' },
        { key: 'nama_event', header: 'Nama Event' },
        { key: 'pic_label', header: 'PIC Event' },
        { key: 'event_start_date', header: 'Tgl Mulai' },
        { key: 'event_end_date', header: 'Tgl Selesai' },
        { key: 'jam_sesi', header: 'Jam Sesi' },
        { key: 'event_sls_comm_prctg', header: 'Komisi %', isNumber: true, align: 'right' as const },
        { key: 'status_label', header: 'Status' },
      ],
    };
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Manajemen Diskon, Promo &amp; Event</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Arsitektur <strong>Bottom-Up Modular</strong>: buat rumus potongan di <b>Level 1</b>, bungkus jadwal &amp;
            benefit di <b>Level 2</b>, lalu kumpulkan ke momentum kampanye di <b>Level 3</b>.
          </p>
        </div>
        <ExportButtons
          onExportExcel={() => exportToExcel(buildPromoExportCfg() as Parameters<typeof exportToExcel>[0])}
          onExportPdf={() => exportToPDF(buildPromoExportCfg() as Parameters<typeof exportToPDF>[0])}
        />
      </div>

      {/* Bottom-Up 3-Level Stepper Tabs + Master PIC */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
        <button
          type="button"
          onClick={() => handleTabChange('promos')}
          className={`text-left rounded-2xl p-3.5 border transition flex items-start gap-3 ${tab === 'promos'
              ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
            }`}
        >
          <div
            className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${tab === 'promos'
                ? 'bg-white/20 text-white'
                : 'bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400'
              }`}
          >
            <BadgePercent className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-80">
              Level 1 • Mesin Kalkulasi
            </div>
            <div className="text-xs font-extrabold mt-0.5">
              Aturan Diskon ({promosData?.count ?? discountRules.length})
            </div>
            <div className="text-[11px] opacity-75 truncate">Reusable • Item vs Invoice Member • Priority</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('programs')}
          className={`text-left rounded-2xl p-3.5 border transition flex items-start gap-3 ${tab === 'programs'
              ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
            }`}
        >
          <div
            className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${tab === 'programs'
                ? 'bg-white/20 text-white'
                : 'bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-400'
              }`}
          >
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-80">
              Level 2 • Wadah &amp; Jadwal
            </div>
            <div className="text-xs font-extrabold mt-0.5">
              Program Promo ({programsData?.count ?? promoPrograms.length})
            </div>
            <div className="text-[11px] opacity-75 truncate">Evergreen • Hari Berulang • Flash Sale • Cross-Sell</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('events')}
          className={`text-left rounded-2xl p-3.5 border transition flex items-start gap-3 ${tab === 'events'
              ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
            }`}
        >
          <div
            className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${tab === 'events'
                ? 'bg-white/20 text-white'
                : 'bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400'
              }`}
          >
            <Calendar className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-80">
              Level 3 • Momentum Acara
            </div>
            <div className="text-xs font-extrabold mt-0.5">
              Master Event ({eventsData?.count ?? eventsList.length})
            </div>
            <div className="text-[11px] opacity-75 truncate">Sesi Jam Harian • PIC &amp; Komisi • Aktif/Batal</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('pics')}
          className={`text-left rounded-2xl p-3.5 border transition flex items-start gap-3 ${tab === 'pics'
              ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
            }`}
        >
          <div
            className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${tab === 'pics'
                ? 'bg-white/20 text-white'
                : 'bg-sky-50 dark:bg-sky-950 text-sky-600 dark:text-sky-400'
              }`}
          >
            <Users className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-80">
              Mitra &amp; Atribusi Komisi
            </div>
            <div className="text-xs font-extrabold mt-0.5">
              Master PIC &amp; Rombongan ({picsData?.count ?? picsList.length})
            </div>
            <div className="text-[11px] opacity-75 truncate">Karyawan HRIS • Tour Leader • Mitra Eksternal</div>
          </div>
        </button>
      </div>

      {/* Optimization Suite Strip: Batch Vouchers, Repricing & HPP Margin Simulator, ROI & Payment Analytics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => handleTabChange('vouchers')}
          className={`text-left rounded-2xl p-3 border transition flex items-center gap-3 ${tab === 'vouchers'
              ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-violet-400'
            }`}
        >
          <div
            className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${tab === 'vouchers'
                ? 'bg-white/20 text-white'
                : 'bg-violet-50 dark:bg-violet-950 text-violet-600 dark:text-violet-400'
              }`}
          >
            <Ticket className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-80">
              Batch Voucher Unik
            </div>
            <div className="text-xs font-extrabold mt-0.5">Voucher Single-Use &amp; Kupon Event</div>
            <div className="text-[11px] opacity-75 truncate">Generate 1–500 kode unik • Export CSV • Anti-Reuse</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('simulator')}
          className={`text-left rounded-2xl p-3 border transition flex items-center gap-3 ${tab === 'simulator'
              ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-amber-400'
            }`}
        >
          <div
            className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${tab === 'simulator'
                ? 'bg-white/20 text-white'
                : 'bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-400'
              }`}
          >
            <FlaskConical className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-80">
              Uji Promo &amp; Proteksi HPP
            </div>
            <div className="text-xs font-extrabold mt-0.5">Simulator Repricing &amp; Audit Margin</div>
            <div className="text-[11px] opacity-75 truncate">Dry-Run Mesin POS • Cek Rugi Bawah HPP &amp; Stacking</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('analytics')}
          className={`text-left rounded-2xl p-3 border transition flex items-center gap-3 ${tab === 'analytics'
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-emerald-400'
            }`}
        >
          <div
            className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${tab === 'analytics'
                ? 'bg-white/20 text-white'
                : 'bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400'
              }`}
          >
            <BarChart3 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-80">
              Performa &amp; Piutang Event
            </div>
            <div className="text-xs font-extrabold mt-0.5">Analitik ROI, Reguler vs VIP &amp; DP/Lunas</div>
            <div className="text-[11px] opacity-75 truncate">Pengingat H-1/H-3 WA • 13 Kategori • Burn-Rate Budget</div>
          </div>
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300 font-semibold flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
          {success}
        </div>
      )}

      {/* Shared product datalist */}
      <datalist id="bo-promo-products-list">
        {activeProducts.map((p) => (
          <option key={p.kode_produk} value={p.kode_produk}>
            {p.nama_produk} ({p.kode_barcode || p.kode_produk})
          </option>
        ))}
      </datalist>

      <Suspense fallback={<div className="py-12 text-center text-xs text-slate-400">Memuat modul promo...</div>}>
        {tab === 'promos' ? (
          <DiscountRulesTab
            discountRules={discountRules}
            products={productPickerOptions}
            outlets={outletPickerOptions}
            onSaved={() => void refetchPromos()}
            onFeedback={handleFeedback}
          />
        ) : tab === 'programs' ? (
          <PromotionProgramsTab
            discountRules={discountRules}
            promoPrograms={promoPrograms}
            promoTypes={promoTypes}
            ongoingEvents={ongoingEvents}
            products={productPickerOptions}
            outlets={outletPickerOptions}
            onSwitchTab={handleTabChange}
            onSaved={() => {
              void refetchPrograms();
              void refetchPromos();
            }}
            onFeedback={handleFeedback}
          />
        ) : tab === 'pics' ? (
          <MasterPICsTab
            picsList={picsList}
            activeEmployees={activeEmployees}
            onSaved={() => {
              void refetchPics();
              void refetchSalesContext();
            }}
            onFeedback={handleFeedback}
          />
        ) : tab === 'vouchers' ? (
          <PromoVouchersTab
            events={eventsList}
            onFeedback={handleFeedback}
          />
        ) : tab === 'simulator' ? (
          <PromoRepricingSimulator
            products={productPickerOptions}
            outlets={outletPickerOptions}
            events={eventsList}
          />
        ) : tab === 'analytics' ? (
          <PromoEventAnalyticsTab onFeedback={handleFeedback} />
        ) : (
          <MasterEventsTab
            eventsList={eventsList}
            promoPrograms={promoPrograms}
            picOptions={picOptions}
            onSwitchTab={handleTabChange}
            onSaved={() => {
              void refetchEvents();
              void refetchOngoingEvents();
              void refetchPrograms();
            }}
            onFeedback={handleFeedback}
          />
        )}
      </Suspense>
    </div>
  );
}