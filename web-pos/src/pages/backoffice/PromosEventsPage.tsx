import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  Award,
  BadgePercent,
  Calendar,
  Check,
  Clock,
  Gift,
  Layers,
  Plus,
  Sparkles,
} from 'lucide-react';
import {
  backofficeApi,
  type DiscountRuleItem,
  type EventItem,
  type PromotionProgramRow,
} from '../../lib/backofficeApi';
import { APIError, posApi } from '../../lib/api';
import { exportToExcel, exportToPDF } from '../../lib/exportUtils';
import { ExportButtons } from '../../components/common/ExportButtons';

type TabKey = 'promos' | 'programs' | 'events';

interface ExtendedPICOption {
  sales_id: number;
  customer_id: number;
  kode_customer: string;
  nama_pic: string;
  pic_type?: string;
  default_commission_pct?: number;
  assigned_area?: string | null;
}

const ALL_DAYS = [
  { code: 'MON', label: 'Sen' },
  { code: 'TUE', label: 'Sel' },
  { code: 'WED', label: 'Rab' },
  { code: 'THU', label: 'Kam' },
  { code: 'FRI', label: 'Jum' },
  { code: 'SAT', label: 'Sab' },
  { code: 'SUN', label: 'Min' },
] as const;

const ALL_DAY_CODES = ALL_DAYS.map((d) => d.code);

const EVENT_TIME_PRESETS = [
  { label: 'Sesi 1 (10:00–13:00)', start: '10:00', end: '13:00' },
  { label: 'Sesi 2 (13:00–15:00)', start: '13:00', end: '15:00' },
  { label: 'Sesi 3 (15:00–17:00)', start: '15:00', end: '17:00' },
] as const;

const todayStr = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function dateOnly(val?: string | null): string {
  if (!val) return '';
  return val.slice(0, 10);
}

function timeHHMM(val?: string | null): string {
  if (!val) return '';
  return val.slice(0, 5);
}

const CLOSED_EVENT_STATUSES = new Set(['closed', 'selesai', 'batal', 'cancelled', 'nonaktif']);

function isEventOngoing(ev: EventItem): boolean {
  if (ev.is_active === false) return false;
  if (typeof ev.is_ongoing === 'boolean') return ev.is_ongoing;
  if (ev.event_closed_at) return false;
  const st = (ev.event_status || 'aktif').trim().toLowerCase();
  if (CLOSED_EVENT_STATUSES.has(st)) return false;
  const endDate = dateOnly(ev.event_end_date) || dateOnly(ev.event_start_date);
  if (!endDate) return Boolean(ev.is_current_event);
  return endDate >= todayStr();
}

function formatRuleValue(r: DiscountRuleItem): string {
  switch ((r.discount_type || '').toLowerCase()) {
    case 'percentage':
    case 'bulk_discount':
      return `${r.discount_value}%`;
    case 'fixed':
      return `Rp ${Number(r.discount_value || 0).toLocaleString('id-ID')}`;
    case 'buy_x_get_y':
      return `Beli ${r.min_quantity || r.discount_value || 1} Gratis ${r.secondary_discount_value || 1}`;
    default:
      return String(r.discount_value);
  }
}

export function PromosEventsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const resolveTab = (q: string | null): TabKey => {
    if (q === 'events' || q === 'programs' || q === 'promos') return q;
    return 'promos'; // Default ke Level 1 (Bottom-Up Flow)
  };

  const [tab, setTab] = useState<TabKey>(() => resolveTab(searchParams.get('tab')));
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    const qTab = searchParams.get('tab');
    if (qTab === 'events' || qTab === 'promos' || qTab === 'programs') {
      setTab(qTab);
    }
  }, [searchParams]);

  const handleTabChange = (nextTab: TabKey) => {
    setTab(nextTab);
    setError(null);
    setSuccess(null);
    const next = new URLSearchParams(searchParams);
    next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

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
    queryFn: () => backofficeApi.listProducts({ status_aktif: 'Y', limit: 250 }),
    staleTime: 60_000,
  });

  const { data: salesContextData } = useQuery({
    queryKey: ['bo-event-pics-context'],
    queryFn: posApi.getSalesContext,
    staleTime: 60_000,
  });

  const discountRules = promosData?.items ?? [];
  const promoPrograms = programsData?.items ?? [];
  const eventsList = eventsData?.items ?? [];
  const activeProducts = productsData?.items ?? [];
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

  // ============================================================================
  // LEVEL 1 STATE: Aturan Diskon (t_discount_rules)
  // ============================================================================
  const initialRuleForm = {
    discount_id: 0,
    discount_name: '',
    discount_type: 'percentage',
    discount_value: '10',
    secondary_discount_value: '0',
    max_discount_amount: '0',
    min_purchase_amount: '0',
    min_quantity: '1',
    applies_to: 'all', // all, product, category, invoice
    target_id: '',
    customer_group: 'all', // all, member, silver, gold, platinum, employee, institution
    is_employee_only: false,
    is_first_purchase: false,
    is_stackable: true,
    priority: '1',
    discount_code: '',
    discount_start_date: '', // opsional / nullable
    discount_end_date: '',
    discount_start_time: '',
    discount_end_time: '',
    excluded_targets_csv: '',
    is_active: true,
  };
  const [ruleForm, setRuleForm] = useState(initialRuleForm);

  // ============================================================================
  // LEVEL 2 STATE: Program Promo (t_promotion + t_promotion_benefits)
  // ============================================================================
  const initialProgramForm = {
    promotion_id: 0,
    promotion_name: '',
    description: '',
    promotion_type_id: 1,
    start_date: todayStr(),
    end_date: '', // kosong saat evergreen
    is_evergreen: false,
    active_days: [...ALL_DAY_CODES] as string[],
    start_time: '',
    end_time: '',
    is_active: true,
    print_di_nota: true,
    benefit_type: 'discount', // discount, bogo, cashback, voucher, free_shipping
    discount_id: '', // stringified ID dari Level 1 (kosong = manual/legacy atau non-diskon)
    discount_percentage: '0',
    discount_fixed_amount: '0',
    cashback_amount: '0',
    bogo_product_id: '',
    min_purchase_amount: '0',
    max_discount_amount: '0',
    trigger_products_csv: '',
    customer_target_mode: 'ALL' as 'ALL' | 'MEMBER' | 'CUSTOM',
    custom_customers_csv: '',
    event_code: '',
    location_code: '',
  };
  const [programForm, setProgramForm] = useState(initialProgramForm);

  // ============================================================================
  // LEVEL 3 STATE: Master Event (t_event + t_event_promotion)
  // ============================================================================
  const initialEventForm = {
    event_id: 0,
    kode_event: '',
    nama_event: '',
    event_desc: '',
    event_start_date: todayStr(),
    event_end_date: todayStr(),
    is_all_day: true,
    event_start_time: '10:00',
    event_end_time: '13:00',
    event_sls_id: '',
    is_active: true,
    is_current_event: true,
    event_sls_comm_prctg: '0',
    promotion_ids: [] as number[],
  };
  const [eventForm, setEventForm] = useState(initialEventForm);

  const selectedLinkedRule = useMemo(() => {
    const id = Number(programForm.discount_id);
    if (!id) return null;
    return discountRules.find((r) => r.discount_id === id) ?? null;
  }, [programForm.discount_id, discountRules]);

  const promoNameById = useMemo(() => {
    const m = new Map<number, string>();
    for (const p of promoPrograms) {
      m.set(p.promotion_id, p.promotion_name);
    }
    return m;
  }, [promoPrograms]);

  // ============================================================================
  // HANDLERS — LEVEL 1: Aturan Diskon
  // ============================================================================
  const handleSaveRule = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (
      ruleForm.discount_start_date &&
      ruleForm.discount_end_date &&
      ruleForm.discount_end_date < ruleForm.discount_start_date
    ) {
      setError('Tanggal berakhir aturan diskon tidak boleh sebelum tanggal mulai.');
      return;
    }

    try {
      const excludedTargets = ruleForm.excluded_targets_csv
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      await backofficeApi.createPromo({
        discount_id: ruleForm.discount_id || undefined,
        discount_name: ruleForm.discount_name.trim(),
        discount_type: ruleForm.discount_type,
        discount_value: Number(ruleForm.discount_value) || 0,
        secondary_discount_value: Number(ruleForm.secondary_discount_value) || 0,
        max_discount_amount: Number(ruleForm.max_discount_amount) || 0,
        min_purchase_amount: Number(ruleForm.min_purchase_amount) || 0,
        min_quantity: Math.max(1, Number(ruleForm.min_quantity) || 1),
        applies_to: ruleForm.applies_to,
        target_id: ruleForm.applies_to === 'invoice' || ruleForm.applies_to === 'all' ? '' : ruleForm.target_id.trim(),
        is_employee_only: ruleForm.is_employee_only || ruleForm.customer_group === 'employee',
        is_first_purchase: ruleForm.is_first_purchase,
        discount_code: ruleForm.discount_code.trim(),
        customer_group: ruleForm.customer_group,
        is_stackable: ruleForm.is_stackable,
        priority: Math.max(1, Number(ruleForm.priority) || (ruleForm.applies_to === 'invoice' ? 2 : 1)),
        discount_start_date: ruleForm.discount_start_date || undefined,
        discount_end_date: ruleForm.discount_end_date || undefined,
        discount_start_time: ruleForm.discount_start_time || undefined,
        discount_end_time: ruleForm.discount_end_time || undefined,
        excluded_targets: excludedTargets,
        is_active: ruleForm.is_active,
      });

      setSuccess(
        ruleForm.discount_id > 0
          ? `Aturan diskon "${ruleForm.discount_name}" berhasil diperbarui.`
          : `Aturan diskon "${ruleForm.discount_name}" berhasil disimpan dan siap dipakai ulang di Level 2 (Promo).`,
      );
      setRuleForm(initialRuleForm);
      void refetchPromos();
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal menyimpan aturan diskon.');
    }
  };

  const handleEditRule = (r: DiscountRuleItem) => {
    setError(null);
    setSuccess(null);
    setRuleForm({
      discount_id: r.discount_id,
      discount_name: r.discount_name,
      discount_type: r.discount_type || 'percentage',
      discount_value: String(r.discount_value ?? 0),
      secondary_discount_value: String(r.secondary_discount_value ?? 0),
      max_discount_amount: String(r.max_discount_amount ?? 0),
      min_purchase_amount: String(r.min_purchase_amount ?? 0),
      min_quantity: String(r.min_quantity ?? 1),
      applies_to: r.applies_to || 'all',
      target_id: r.target_id ?? '',
      customer_group: r.customer_group || 'all',
      is_employee_only: Boolean(r.is_employee_only),
      is_first_purchase: Boolean(r.is_first_purchase),
      is_stackable: r.is_stackable !== false,
      priority: String(r.priority ?? (r.applies_to === 'invoice' ? 2 : 1)),
      discount_code: r.discount_code ?? '',
      discount_start_date: dateOnly(r.discount_start_date),
      discount_end_date: dateOnly(r.discount_end_date),
      discount_start_time: timeHHMM(r.discount_start_time),
      discount_end_time: timeHHMM(r.discount_end_time),
      excluded_targets_csv: (r.excluded_targets ?? []).join(', '),
      is_active: r.is_active !== false,
    });
  };

  const handleToggleRule = async (r: DiscountRuleItem) => {
    setError(null);
    const nextActive = !(r.is_active !== false);
    try {
      await backofficeApi.togglePromo(r.discount_id, nextActive);
      setSuccess(`Aturan diskon "${r.discount_name}" ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}.`);
      void refetchPromos();
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal mengubah status aturan diskon.');
    }
  };

  // ============================================================================
  // HANDLERS — LEVEL 2: Program Promo
  // ============================================================================
  const toggleActiveDay = (code: string) => {
    setProgramForm((prev) => {
      const exists = prev.active_days.includes(code);
      const nextDays = exists ? prev.active_days.filter((d) => d !== code) : [...prev.active_days, code];
      return { ...prev, active_days: nextDays };
    });
  };

  const handleSaveProgram = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const endDateValue = programForm.is_evergreen ? '' : programForm.end_date.trim();
    if (!programForm.is_evergreen && endDateValue && endDateValue < programForm.start_date) {
      setError('Tanggal berakhir promo tidak boleh sebelum tanggal mulai.');
      return;
    }

    try {
      const productIds = programForm.trigger_products_csv
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      let customerTargets: string[] = [];
      if (programForm.customer_target_mode === 'MEMBER' || programForm.promotion_type_id === 2) {
        customerTargets = ['MEMBER'];
      } else if (programForm.customer_target_mode === 'CUSTOM') {
        customerTargets = programForm.custom_customers_csv
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }

      const eventCodes = programForm.event_code.trim() ? [programForm.event_code.trim()] : [];
      const locationCodes = programForm.location_code.trim() ? [programForm.location_code.trim()] : [];

      const supportsRuleLink = programForm.benefit_type === 'discount' || programForm.benefit_type === 'bogo';
      const parsedDiscountId =
        supportsRuleLink && Number(programForm.discount_id) > 0 ? Number(programForm.discount_id) : null;

      await backofficeApi.upsertPromotionProgram({
        promotion_id: programForm.promotion_id || undefined,
        promotion_name: programForm.promotion_name.trim(),
        description: programForm.description.trim(),
        promotion_type_id: Number(programForm.promotion_type_id) || 1,
        start_date: programForm.start_date,
        end_date: endDateValue,
        active_days: programForm.active_days.length > 0 ? programForm.active_days : [...ALL_DAY_CODES],
        start_time: programForm.start_time.trim() || undefined,
        end_time: programForm.end_time.trim() || undefined,
        is_active: programForm.is_active,
        print_di_nota: programForm.print_di_nota,
        benefit_type: programForm.benefit_type,
        discount_id: parsedDiscountId,
        discount_percentage: parsedDiscountId ? 0 : Number(programForm.discount_percentage) || 0,
        discount_fixed_amount: parsedDiscountId ? 0 : Number(programForm.discount_fixed_amount) || 0,
        cashback_amount: Number(programForm.cashback_amount) || 0,
        bogo_product_id: programForm.bogo_product_id.trim(),
        min_purchase_amount: Number(programForm.min_purchase_amount) || 0,
        max_discount_amount: Number(programForm.max_discount_amount) || 0,
        product_ids: productIds,
        customer_targets: customerTargets,
        location_codes: locationCodes,
        event_codes: eventCodes,
      });

      setSuccess(`Program Promo "${programForm.promotion_name}" berhasil disimpan!`);
      setProgramForm({ ...initialProgramForm, start_date: todayStr() });
      void refetchPrograms();
      void refetchPromos();
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal menyimpan program promo.');
    }
  };

  const handleToggleProgram = async (row: PromotionProgramRow) => {
    setError(null);
    try {
      await backofficeApi.setPromotionProgramStatus(row.promotion_id, !row.is_active);
      setSuccess(`Promo "${row.promotion_name}" ${!row.is_active ? 'diaktifkan' : 'dinonaktifkan'}.`);
      void refetchPrograms();
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal mengubah status promo.');
    }
  };

  const handleEditProgram = (row: PromotionProgramRow) => {
    setError(null);
    setSuccess(null);
    const hasMember = row.customer_targets.some((c) => c.toUpperCase() === 'MEMBER');
    const isCustom = row.customer_targets.length > 0 && !hasMember;
    const isEvergreen = !row.end_date;
    setProgramForm({
      promotion_id: row.promotion_id,
      promotion_name: row.promotion_name,
      description: row.description ?? '',
      promotion_type_id: row.promotion_type_id,
      start_date: dateOnly(row.start_date) || todayStr(),
      end_date: dateOnly(row.end_date),
      is_evergreen: isEvergreen,
      active_days: row.active_days && row.active_days.length > 0 ? row.active_days : [...ALL_DAY_CODES],
      start_time: timeHHMM(row.start_time),
      end_time: timeHHMM(row.end_time),
      is_active: row.is_active,
      print_di_nota: row.print_di_nota,
      benefit_type: row.benefit_type || 'discount',
      discount_id: row.discount_id ? String(row.discount_id) : '',
      discount_percentage: String(row.discount_percentage ?? 0),
      discount_fixed_amount: String(row.discount_fixed_amount ?? 0),
      cashback_amount: String(row.cashback_amount ?? 0),
      bogo_product_id: row.bogo_product_id ?? '',
      min_purchase_amount: String(row.min_purchase_amount ?? 0),
      max_discount_amount: String(row.max_discount_amount ?? 0),
      trigger_products_csv: row.product_ids.join(', '),
      customer_target_mode: hasMember ? 'MEMBER' : isCustom ? 'CUSTOM' : 'ALL',
      custom_customers_csv: isCustom ? row.customer_targets.join(', ') : '',
      event_code: row.event_codes[0] ?? '',
      location_code: row.location_codes[0] ?? '',
    });
  };

  // ============================================================================
  // HANDLERS — LEVEL 3: Master Event
  // ============================================================================
  const toggleEventPromotion = (promoId: number) => {
    setEventForm((prev) => {
      const exists = prev.promotion_ids.includes(promoId);
      return {
        ...prev,
        promotion_ids: exists ? prev.promotion_ids.filter((id) => id !== promoId) : [...prev.promotion_ids, promoId],
      };
    });
  };

  const handleEditEvent = (ev: EventItem) => {
    setError(null);
    setSuccess(null);
    setEventForm({
      event_id: ev.event_id,
      kode_event: ev.kode_event,
      nama_event: ev.nama_event,
      event_desc: ev.event_desc ?? '',
      event_start_date: dateOnly(ev.event_start_date) || todayStr(),
      event_end_date: dateOnly(ev.event_end_date) || dateOnly(ev.event_start_date) || todayStr(),
      is_all_day: ev.is_all_day !== false,
      event_start_time: timeHHMM(ev.event_start_time) || '10:00',
      event_end_time: timeHHMM(ev.event_end_time) || '13:00',
      event_sls_id: ev.event_sls_id ? String(ev.event_sls_id) : '',
      is_active: ev.is_active !== false && !ev.event_closed_at,
      is_current_event: ev.is_current_event,
      event_sls_comm_prctg: String(ev.event_sls_comm_prctg ?? 0),
      promotion_ids: ev.promotion_ids ?? [],
    });
  };

  const handleToggleEventActive = async (ev: EventItem) => {
    setError(null);
    setSuccess(null);
    const currentlyActive = ev.is_active !== false && !ev.event_closed_at;
    let cancelReason = '';
    if (currentlyActive) {
      const input = window.prompt(
        `Nonaktifkan / batalkan event "${ev.nama_event}" sebelum waktu berakhir?\nAlasan pembatalan (opsional):`,
        ev.cancel_reason ?? '',
      );
      if (input === null) return;
      cancelReason = input.trim();
    }
    try {
      await backofficeApi.setEventStatus(ev.event_id, {
        is_active: !currentlyActive,
        cancel_reason: cancelReason,
      });
      setSuccess(
        !currentlyActive
          ? `Event "${ev.nama_event}" berhasil diaktifkan kembali.`
          : `Event "${ev.nama_event}" dibatalkan/dinonaktifkan — seluruh promo di dalamnya ikut berhenti.`,
      );
      void refetchEvents();
      void refetchOngoingEvents();
      void refetchPrograms();
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal mengubah status event.');
    }
  };

  const handleCreateEvent = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!eventForm.event_start_date || !eventForm.event_end_date) {
      setError('Tanggal mulai dan tanggal berakhir Event wajib diisi (batas jadwal mutlak).');
      return;
    }
    if (eventForm.event_end_date < eventForm.event_start_date) {
      setError('Tanggal berakhir Event tidak boleh sebelum tanggal mulai.');
      return;
    }
    if (!eventForm.is_all_day && eventForm.event_end_time <= eventForm.event_start_time) {
      setError('Jam selesai sesi harus lebih besar dari jam mulai.');
      return;
    }

    try {
      const isEdit = eventForm.event_id > 0;
      await backofficeApi.createEvent({
        event_id: eventForm.event_id || undefined,
        kode_event: eventForm.kode_event.trim(),
        nama_event: eventForm.nama_event.trim(),
        event_desc: eventForm.event_desc.trim(),
        event_start_date: eventForm.event_start_date,
        event_end_date: eventForm.event_end_date,
        is_all_day: eventForm.is_all_day,
        event_start_time: eventForm.is_all_day ? '' : eventForm.event_start_time,
        event_end_time: eventForm.is_all_day ? '' : eventForm.event_end_time,
        event_sls_id: Number(eventForm.event_sls_id) > 0 ? Number(eventForm.event_sls_id) : null,
        is_active: eventForm.is_active,
        is_current_event: eventForm.is_current_event,
        event_sls_comm_prctg: Number(eventForm.event_sls_comm_prctg) || 0,
        promotion_ids: eventForm.promotion_ids,
      });
      setEventForm({ ...initialEventForm, event_start_date: todayStr(), event_end_date: todayStr() });
      setSuccess(
        isEdit
          ? 'Perubahan Master Event berhasil disimpan.'
          : 'Master Event berhasil dibuat dan ditautkan ke promo terpilih.',
      );
      void refetchEvents();
      void refetchOngoingEvents();
      void refetchPrograms();
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Gagal menyimpan event.');
    }
  };

  // ============================================================================
  // EXPORT CONFIG
  // ============================================================================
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
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Manajemen Diskon, Promo &amp; Event
          </h1>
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

      {/* Bottom-Up 3-Level Stepper Tabs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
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
            <div className="text-[11px] opacity-75 truncate">
              Reusable • Item vs Invoice Member • Priority
            </div>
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
            <div className="text-[11px] opacity-75 truncate">
              Evergreen • Hari Berulang • Flash Sale • Cross-Sell
            </div>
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
            <div className="text-[11px] opacity-75 truncate">
              Sesi Jam Harian • PIC &amp; Komisi • Aktif/Batal
            </div>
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

      {/* ========================================================================
          TAB 1 (LEVEL 1): ATURAN DISKON (t_discount_rules)
         ======================================================================== */}
      {tab === 'promos' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <form
            onSubmit={handleSaveRule}
            className="xl:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 text-xs shadow-sm h-fit"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                <Plus className="h-4 w-4 text-indigo-600" />
                {ruleForm.discount_id > 0
                  ? `Edit Aturan Diskon #${ruleForm.discount_id}`
                  : 'Level 1: Buat Aturan Diskon (Reusable)'}
              </h2>
              {ruleForm.discount_id > 0 && (
                <button
                  type="button"
                  onClick={() => setRuleForm(initialRuleForm)}
                  className="text-[11px] font-bold text-rose-600 hover:underline"
                >
                  Reset Baru
                </button>
              )}
            </div>

            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Nama Aturan Diskon *</label>
              <input
                required
                value={ruleForm.discount_name}
                onChange={(e) => setRuleForm({ ...ruleForm, discount_name: e.target.value })}
                placeholder="Contoh: Tambahan Member 5% (Invoice) / Diskon Produk 10%"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Target Aplikasi (applies_to)</label>
                <select
                  value={ruleForm.applies_to}
                  onChange={(e) => {
                    const nextApplies = e.target.value;
                    setRuleForm((prev) => ({
                      ...prev,
                      applies_to: nextApplies,
                      priority: nextApplies === 'invoice' ? '2' : '1',
                    }));
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-semibold"
                >
                  <option value="all">Tahap 1 — Semua Produk (Item-Level)</option>
                  <option value="product">Tahap 1 — Produk Tertentu</option>
                  <option value="category">Tahap 1 — Kategori Produk</option>
                  <option value="invoice">Tahap 2 — Total Invoice (Rekomendasi Member)</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Segmen Pelanggan</label>
                <select
                  value={ruleForm.customer_group}
                  onChange={(e) => setRuleForm({ ...ruleForm, customer_group: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                >
                  <option value="all">Semua Pelanggan</option>
                  <option value="member">Semua Member</option>
                  <option value="silver">Tier Silver</option>
                  <option value="gold">Tier Gold</option>
                  <option value="platinum">Tier Platinum</option>
                  <option value="employee">Khusus Karyawan (40%/30%)</option>
                  <option value="institution">Instansi / B2B</option>
                </select>
              </div>
            </div>

            {ruleForm.applies_to === 'invoice' && (
              <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 px-3 py-2 text-[11px] text-emerald-800 dark:text-emerald-300">
                <b>Mode Bertingkat (Compounding):</b> Potongan dihitung dari total subtotal keranjang{' '}
                <b>setelah</b> diskon per produk (Tahap 1) selesai diterapkan.
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Tipe Potongan</label>
                <select
                  value={ruleForm.discount_type}
                  onChange={(e) => setRuleForm({ ...ruleForm, discount_type: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-2"
                >
                  <option value="percentage">Persen (%)</option>
                  <option value="fixed">Nominal (Rp)</option>
                  <option value="buy_x_get_y">BOGO (X+Y)</option>
                  <option value="bulk_discount">Grosir (%)</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  {ruleForm.discount_type === 'buy_x_get_y' ? 'Beli X' : 'Nilai Utama'}
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={ruleForm.discount_value}
                  onChange={(e) => setRuleForm({ ...ruleForm, discount_value: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right font-bold"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  {ruleForm.discount_type === 'buy_x_get_y' ? 'Gratis Y' : 'Tier 2 (%)'}
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={ruleForm.secondary_discount_value}
                  onChange={(e) => setRuleForm({ ...ruleForm, secondary_discount_value: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Min Belanja (Rp)</label>
                <input
                  type="number"
                  min="0"
                  value={ruleForm.min_purchase_amount}
                  onChange={(e) => setRuleForm({ ...ruleForm, min_purchase_amount: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Maks Diskon (Rp)</label>
                <input
                  type="number"
                  min="0"
                  value={ruleForm.max_discount_amount}
                  onChange={(e) => setRuleForm({ ...ruleForm, max_discount_amount: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Min Qty</label>
                <input
                  type="number"
                  min="1"
                  value={ruleForm.min_quantity}
                  onChange={(e) => setRuleForm({ ...ruleForm, min_quantity: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right"
                />
              </div>
            </div>

            {(ruleForm.applies_to === 'product' || ruleForm.applies_to === 'category') && (
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  {ruleForm.applies_to === 'product' ? 'Kode Produk Target' : 'Nama Kategori Target'}
                </label>
                <input
                  list={ruleForm.applies_to === 'product' ? 'bo-promo-products-list' : undefined}
                  value={ruleForm.target_id}
                  onChange={(e) => setRuleForm({ ...ruleForm, target_id: e.target.value })}
                  placeholder={ruleForm.applies_to === 'product' ? 'Pilih kode produk...' : 'Contoh: Al-Quran'}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                />
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Priority (Urutan)</label>
                <input
                  type="number"
                  min="1"
                  max="99"
                  value={ruleForm.priority}
                  onChange={(e) => setRuleForm({ ...ruleForm, priority: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right font-bold"
                />
              </div>
              <div className="col-span-2">
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  Kode Voucher Diskon (Opsional)
                </label>
                <input
                  value={ruleForm.discount_code}
                  onChange={(e) => setRuleForm({ ...ruleForm, discount_code: e.target.value.toUpperCase() })}
                  placeholder="Kosong = otomatis tanpa kode"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono uppercase"
                />
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">
                Pengecualian / Exclusion (Kode Produk atau Kategori margin tipis, pisah koma)
              </label>
              <input
                list="bo-promo-products-list"
                value={ruleForm.excluded_targets_csv}
                onChange={(e) => setRuleForm({ ...ruleForm, excluded_targets_csv: e.target.value })}
                placeholder="Opsional, mis: BRG-0099, Buku Paket"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
              />
            </div>

            {/* Jadwal Opsional untuk Diskon Mandiri */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-indigo-500" />
                  Jadwal Diskon Mandiri (Opsional / Nullable)
                </span>
                {(ruleForm.discount_start_date || ruleForm.discount_end_date || ruleForm.discount_start_time) && (
                  <button
                    type="button"
                    onClick={() =>
                      setRuleForm((p) => ({
                        ...p,
                        discount_start_date: '',
                        discount_end_date: '',
                        discount_start_time: '',
                        discount_end_time: '',
                      }))
                    }
                    className="text-[10px] font-bold text-slate-500 hover:text-rose-600"
                  >
                    Kosongkan (Reusable)
                  </button>
                )}
              </div>
              <p className="text-[10px] text-slate-500">
                Biarkan kosong jika aturan ini akan dibungkus jadwal di <b>Level 2 (Program Promo)</b>. Isi tanggal/jam
                hanya bila berjalan mandiri tanpa wadah Promo.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-semibold text-slate-500">Tgl Mulai</label>
                  <input
                    type="date"
                    value={ruleForm.discount_start_date}
                    onChange={(e) => setRuleForm({ ...ruleForm, discount_start_date: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-500">Tgl Berakhir</label>
                  <input
                    type="date"
                    value={ruleForm.discount_end_date}
                    onChange={(e) => setRuleForm({ ...ruleForm, discount_end_date: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-500">Jam Mulai</label>
                  <input
                    type="time"
                    value={ruleForm.discount_start_time}
                    onChange={(e) => setRuleForm({ ...ruleForm, discount_start_time: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-500">Jam Berakhir</label>
                  <input
                    type="time"
                    value={ruleForm.discount_end_time}
                    onChange={(e) => setRuleForm({ ...ruleForm, discount_end_time: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1">
              <label className="inline-flex items-center gap-1.5 font-semibold">
                <input
                  type="checkbox"
                  checked={ruleForm.is_stackable}
                  onChange={(e) => setRuleForm({ ...ruleForm, is_stackable: e.target.checked })}
                />
                Bisa Digabung (Stackable)
              </label>
              <label className="inline-flex items-center gap-1.5 font-semibold">
                <input
                  type="checkbox"
                  checked={ruleForm.is_first_purchase}
                  onChange={(e) => setRuleForm({ ...ruleForm, is_first_purchase: e.target.checked })}
                />
                Pembelian Pertama
              </label>
              <label className="inline-flex items-center gap-1.5 font-semibold">
                <input
                  type="checkbox"
                  checked={ruleForm.is_active}
                  onChange={(e) => setRuleForm({ ...ruleForm, is_active: e.target.checked })}
                />
                Aktif
              </label>
            </div>

            <button
              type="submit"
              className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 font-bold shadow-sm transition"
            >
              {ruleForm.discount_id > 0 ? 'Simpan Perubahan Aturan Diskon' : 'Simpan Aturan Diskon'}
            </button>
          </form>

          {/* List Level 1 Rules */}
          <div className="xl:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Daftar Aturan Diskon Modular (public.t_discount_rules)
              </h3>
              <span className="text-[10px] text-slate-400">Urutan eksekusi: Priority kecil → besar</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-[11px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 pl-4 text-left">Aturan &amp; Priority</th>
                    <th className="py-2.5 text-right">Potongan</th>
                    <th className="py-2.5 pl-3 text-left">Level / Segmen</th>
                    <th className="py-2.5 text-left">Jadwal</th>
                    <th className="py-2.5 pr-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {discountRules.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400">
                        Belum ada aturan diskon. Buat aturan diskon pertama di form sebelah kiri.
                      </td>
                    </tr>
                  ) : (
                    discountRules.map((r) => {
                      const isInvoice = (r.applies_to || '').toLowerCase() === 'invoice';
                      const active = r.is_active !== false;
                      const startD = dateOnly(r.discount_start_date);
                      const endD = dateOnly(r.discount_end_date);
                      const startT = timeHHMM(r.discount_start_time);
                      const endT = timeHHMM(r.discount_end_time);
                      return (
                        <tr key={r.discount_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 pl-4">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono text-[10px] font-bold">
                                P{r.priority ?? 1}
                              </span>
                              <span className="font-bold text-slate-900 dark:text-white">{r.discount_name}</span>
                              {r.is_stackable !== false && (
                                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300">
                                  Stackable
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                              #{r.discount_id}
                              {r.discount_code ? ` • Kode: ${r.discount_code}` : ''}
                              {r.excluded_targets && r.excluded_targets.length > 0
                                ? ` • Kecuali: ${r.excluded_targets.join(', ')}`
                                : ''}
                            </div>
                          </td>
                          <td className="py-2.5 text-right font-extrabold text-indigo-700 dark:text-indigo-400 whitespace-nowrap tabular-nums">
                            {formatRuleValue(r)}
                            {r.min_purchase_amount > 0 && (
                              <div className="text-[10px] font-normal text-slate-400">
                                Min Rp {r.min_purchase_amount.toLocaleString('id-ID')}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 pl-3">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${isInvoice
                                  ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                                }`}
                            >
                              {isInvoice ? 'INVOICE (Tahap 2)' : (r.applies_to || 'all').toUpperCase()}
                            </span>
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              {r.customer_group || 'all'}
                              {r.target_id ? ` • ${r.target_id}` : ''}
                            </div>
                          </td>
                          <td className="py-2.5 font-mono text-[10px] text-slate-500 whitespace-nowrap">
                            {startD || endD ? (
                              <div>
                                {startD || '*'} s/d {endD || '*'}
                              </div>
                            ) : (
                              <span className="font-sans font-semibold text-indigo-600 dark:text-indigo-400">
                                Reusable / Tanpa Batas
                              </span>
                            )}
                            {(startT || endT) && (
                              <div className="text-amber-600 dark:text-amber-400">
                                {startT || '00:00'}–{endT || '23:59'}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 pr-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleEditRule(r)}
                                className="rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-1 text-[10px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleRule(r)}
                                className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${active
                                    ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                                  }`}
                              >
                                {active ? 'Aktif' : 'Nonaktif'}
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
        </div>
      )}

      {/* ========================================================================
          TAB 2 (LEVEL 2): PROGRAM PROMO (t_promotion + t_promotion_benefits)
         ======================================================================== */}
      {tab === 'programs' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <form
            onSubmit={handleSaveProgram}
            className="xl:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 text-xs shadow-sm h-fit"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                <Gift className="h-4 w-4 text-amber-500" />
                {programForm.promotion_id > 0
                  ? `Edit Program Promo #${programForm.promotion_id}`
                  : 'Level 2: Buat Program Promo (Wadah & Jadwal)'}
              </h2>
              {programForm.promotion_id > 0 && (
                <button
                  type="button"
                  onClick={() => setProgramForm({ ...initialProgramForm, start_date: todayStr() })}
                  className="text-[11px] text-rose-600 hover:underline font-semibold"
                >
                  Reset Baru
                </button>
              )}
            </div>

            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Nama Program Promo *</label>
              <input
                required
                value={programForm.promotion_name}
                onChange={(e) => setProgramForm({ ...programForm, promotion_name: e.target.value })}
                placeholder="Contoh: Jumat Berkah Flash Sale / Promo Member Evergreen"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Tipe Promo</label>
                <select
                  value={programForm.promotion_type_id}
                  onChange={(e) => {
                    const tid = Number(e.target.value);
                    setProgramForm((prev) => ({
                      ...prev,
                      promotion_type_id: tid,
                      customer_target_mode: tid === 2 ? 'MEMBER' : prev.customer_target_mode,
                    }));
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                >
                  {promoTypes.map((pt) => (
                    <option key={pt.promotion_type_id} value={pt.promotion_type_id}>
                      {pt.promotion_type_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Jenis Benefit</label>
                <select
                  value={programForm.benefit_type}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    setProgramForm((prev) => ({
                      ...prev,
                      benefit_type: nextType,
                      discount_id: nextType === 'discount' || nextType === 'bogo' ? prev.discount_id : '',
                    }));
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                >
                  <option value="discount">Diskon (Tautkan Rule Level 1 / Langsung)</option>
                  <option value="bogo">BOGO / Gratis Produk B</option>
                  <option value="cashback">Cashback (Non-Rule)</option>
                  <option value="voucher">Voucher (Non-Rule)</option>
                  <option value="free_shipping">Gratis Ongkir (Non-Rule)</option>
                </select>
              </div>
            </div>

            {/* Jembatan Modular: Pilih Aturan Diskon dari Level 1 */}
            {(programForm.benefit_type === 'discount' || programForm.benefit_type === 'bogo') && (
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/25 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1">
                    <Layers className="h-3.5 w-3.5" />
                    Gunakan Aturan Diskon Level 1 (Reusable)
                  </label>
                  <button
                    type="button"
                    onClick={() => handleTabChange('promos')}
                    className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    + Buat Rule Baru
                  </button>
                </div>
                <select
                  value={programForm.discount_id}
                  onChange={(e) => setProgramForm({ ...programForm, discount_id: e.target.value })}
                  className="w-full rounded-lg border border-indigo-300 dark:border-indigo-800 bg-white dark:bg-slate-900 px-2.5 py-2 font-semibold"
                >
                  <option value="">-- Input Nilai Benefit Langsung (Cross-Sell / Legacy) --</option>
                  {discountRules.map((r) => (
                    <option key={r.discount_id} value={r.discount_id}>
                      #{r.discount_id} • {r.discount_name} ({formatRuleValue(r)} • {(r.applies_to || 'all').toUpperCase()} • P
                      {r.priority ?? 1})
                    </option>
                  ))}
                </select>
                {selectedLinkedRule && (
                  <div className="rounded-lg bg-white/80 dark:bg-slate-900/80 border border-indigo-200/70 dark:border-indigo-900 px-2.5 py-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                    Mesin hitung merujuk ke <b>{selectedLinkedRule.discount_name}</b> ({formatRuleValue(selectedLinkedRule)} ·
                    Target: <b>{selectedLinkedRule.applies_to.toUpperCase()}</b> · Segmen:{' '}
                    <b>{selectedLinkedRule.customer_group}</b>). Jadwal &amp; lokasi mengikuti wadah Promo ini.
                  </div>
                )}
              </div>
            )}

            {/* Input nilai langsung bila tidak memakai discount_id atau tipe cashback/voucher */}
            {!programForm.discount_id && (
              <div className="grid grid-cols-3 gap-2">
                {programForm.benefit_type === 'cashback' ? (
                  <div className="col-span-2">
                    <label className="font-semibold text-slate-600 dark:text-slate-300">Nominal Cashback (Rp)</label>
                    <input
                      type="number"
                      min="0"
                      value={programForm.cashback_amount}
                      onChange={(e) => setProgramForm({ ...programForm, cashback_amount: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right font-bold"
                    />
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="font-semibold text-slate-600 dark:text-slate-300">Diskon (%)</label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={programForm.discount_percentage}
                        onChange={(e) => setProgramForm({ ...programForm, discount_percentage: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right font-bold"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 dark:text-slate-300">Potongan (Rp)</label>
                      <input
                        type="number"
                        min="0"
                        value={programForm.discount_fixed_amount}
                        onChange={(e) => setProgramForm({ ...programForm, discount_fixed_amount: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right"
                      />
                    </div>
                  </>
                )}
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Maks Diskon (Rp)</label>
                  <input
                    type="number"
                    min="0"
                    value={programForm.max_discount_amount}
                    onChange={(e) => setProgramForm({ ...programForm, max_discount_amount: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right"
                  />
                </div>
              </div>
            )}

            {/* Pengaitan Produk A & Produk B */}
            <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/50 dark:bg-amber-950/20 p-3 space-y-2">
              <div className="font-bold text-amber-800 dark:text-amber-300">
                Pengaitan Produk (<span className="font-mono">t_promotion_products</span> &amp;{' '}
                <span className="font-mono">bogo_product_id</span>)
              </div>
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Produk Pemicu / Target A (pisah koma, kosong = ikut target rule / semua produk)
                </label>
                <input
                  list="bo-promo-products-list"
                  value={programForm.trigger_products_csv}
                  onChange={(e) => setProgramForm({ ...programForm, trigger_products_csv: e.target.value })}
                  placeholder="Pilih / ketik kode produk A..."
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Produk Pendamping / Hadiah B (Opsional — untuk BOGO atau Cross-Sell A → B)
                </label>
                <input
                  list="bo-promo-products-list"
                  value={programForm.bogo_product_id}
                  onChange={(e) => setProgramForm({ ...programForm, bogo_product_id: e.target.value })}
                  placeholder="Kosongkan jika diskon langsung pada Produk A"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-mono"
                />
              </div>
            </div>

            {/* Jadwal Promo: Evergreen, Active Days & Jam Flash Sale */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-indigo-500" /> Jadwal Promo (Evergreen, Hari &amp; Flash Sale)
                </span>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={programForm.is_evergreen}
                    onChange={(e) =>
                      setProgramForm((p) => ({
                        ...p,
                        is_evergreen: e.target.checked,
                        end_date: e.target.checked ? '' : p.end_date || todayStr(),
                      }))
                    }
                  />
                  Promo Evergreen (Tanpa Tgl Akhir)
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-semibold text-slate-500">Tanggal Mulai *</label>
                  <input
                    type="date"
                    required
                    value={programForm.start_date}
                    onChange={(e) => setProgramForm({ ...programForm, start_date: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-500">
                    Tanggal Berakhir {programForm.is_evergreen ? '(Evergreen / NULL)' : '*'}
                  </label>
                  <input
                    type="date"
                    required={!programForm.is_evergreen}
                    disabled={programForm.is_evergreen}
                    value={programForm.is_evergreen ? '' : programForm.end_date}
                    onChange={(e) => setProgramForm({ ...programForm, end_date: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-40 px-2.5 py-1.5"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-semibold text-slate-500">Hari Aktif Berulang (active_days)</span>
                  <div className="flex gap-1.5 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => setProgramForm((p) => ({ ...p, active_days: [...ALL_DAY_CODES] }))}
                      className="text-indigo-600 hover:underline"
                    >
                      Semua
                    </button>
                    <button
                      type="button"
                      onClick={() => setProgramForm((p) => ({ ...p, active_days: ['FRI'] }))}
                      className="text-emerald-600 hover:underline"
                    >
                      Jumat
                    </button>
                    <button
                      type="button"
                      onClick={() => setProgramForm((p) => ({ ...p, active_days: ['SAT', 'SUN'] }))}
                      className="text-amber-600 hover:underline"
                    >
                      Weekend
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {ALL_DAYS.map((d) => {
                    const active = programForm.active_days.includes(d.code);
                    return (
                      <button
                        key={d.code}
                        type="button"
                        onClick={() => toggleActiveDay(d.code)}
                        className={`py-1.5 rounded-lg text-[10px] font-bold border transition ${active
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white dark:bg-slate-900 text-slate-500 border-slate-200 dark:border-slate-700'
                          }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-semibold text-slate-500">Jam Mulai Flash Sale (Opsional)</label>
                  <input
                    type="time"
                    value={programForm.start_time}
                    onChange={(e) => setProgramForm({ ...programForm, start_time: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-500">Jam Selesai Flash Sale (Opsional)</label>
                  <input
                    type="time"
                    value={programForm.end_time}
                    onChange={(e) => setProgramForm({ ...programForm, end_time: e.target.value })}
                    className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                </div>
              </div>
            </div>

            {/* Target Member & Event */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Target Member</label>
                <select
                  value={programForm.customer_target_mode}
                  onChange={(e) =>
                    setProgramForm({
                      ...programForm,
                      customer_target_mode: e.target.value as 'ALL' | 'MEMBER' | 'CUSTOM',
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                >
                  <option value="ALL">Semua Pelanggan</option>
                  <option value="MEMBER">Khusus Member</option>
                  <option value="CUSTOM">Kode Member / Tier Tertentu</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  Kaitkan ke Event (Opsional)
                </label>
                <select
                  value={programForm.event_code}
                  onChange={(e) => setProgramForm({ ...programForm, event_code: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                >
                  <option value="">Mandiri (Berlaku di Store)</option>
                  {programForm.event_code &&
                    !ongoingEvents.some((ev) => ev.kode_event === programForm.event_code) && (
                      <option value={programForm.event_code} disabled>
                        {programForm.event_code} (Event Berakhir / Nonaktif)
                      </option>
                    )}
                  {ongoingEvents.map((ev) => {
                    const start = dateOnly(ev.event_start_date);
                    const end = dateOnly(ev.event_end_date) || start;
                    const sTime = timeHHMM(ev.event_start_time);
                    const eTime = timeHHMM(ev.event_end_time);
                    const timeSlot = ev.is_all_day === false && sTime && eTime ? ` · ${sTime}–${eTime}` : '';
                    const periodLabel = start ? ` (${start}${end && end !== start ? ` s/d ${end}` : ''}${timeSlot})` : '';
                    return (
                      <option key={ev.event_id} value={ev.kode_event}>
                        {ev.kode_event} — {ev.nama_event}
                        {periodLabel}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {programForm.customer_target_mode === 'CUSTOM' && (
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  Kode Member / Tier (pisah koma, mis. SILVER, GOLD, CST-261100001)
                </label>
                <input
                  value={programForm.custom_customers_csv}
                  onChange={(e) => setProgramForm({ ...programForm, custom_customers_csv: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                />
              </div>
            )}

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={programForm.is_active}
                  onChange={(e) => setProgramForm({ ...programForm, is_active: e.target.checked })}
                />
                Aktif di Kasir POS
              </label>
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={programForm.print_di_nota}
                  onChange={(e) => setProgramForm({ ...programForm, print_di_nota: e.target.checked })}
                />
                Cetak di Struk
              </label>
            </div>

            <button
              type="submit"
              className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 font-bold shadow-sm transition"
            >
              Simpan Program Promo
            </button>
          </form>

          {/* List of Level 2 Programs */}
          <div className="xl:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Daftar Program Promo (public.t_promotion + t_promotion_benefits)
              </h3>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {promoPrograms.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  Belum ada program promo. Buat promo baru di sebelah kiri dan hubungkan dengan Aturan Diskon Level 1.
                </div>
              ) : (
                promoPrograms.map((row) => {
                  const days = row.active_days ?? [];
                  const isPartialDays = days.length > 0 && days.length < 7;
                  const sTime = timeHHMM(row.start_time);
                  const eTime = timeHHMM(row.end_time);
                  return (
                    <div
                      key={row.promotion_id}
                      className="p-4 flex items-start justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-sm text-slate-900 dark:text-white">{row.promotion_name}</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                            {row.promotion_type_name}
                          </span>
                          {row.discount_id && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300">
                              Rule #{row.discount_id}
                              {row.discount_name ? `: ${row.discount_name}` : ''}
                            </span>
                          )}
                          {!row.end_date && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                              Evergreen
                            </span>
                          )}
                          {row.customer_targets.length > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                              <Award className="w-3 h-3" /> {row.customer_targets.join(', ')}
                            </span>
                          )}
                          {row.event_codes.length > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-mono">
                              Event: {row.event_codes.join(', ')}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300">
                          Benefit:{' '}
                          <strong className="text-emerald-700 dark:text-emerald-400">
                            {row.discount_id
                              ? `Ikut Rule #${row.discount_id}`
                              : row.discount_percentage > 0
                                ? `Diskon ${row.discount_percentage}%`
                                : row.discount_fixed_amount > 0
                                  ? `Potongan Rp ${row.discount_fixed_amount.toLocaleString('id-ID')}`
                                  : row.cashback_amount > 0
                                    ? `Cashback Rp ${row.cashback_amount.toLocaleString('id-ID')}`
                                    : row.benefit_type.toUpperCase()}
                          </strong>
                          {row.product_ids.length > 0 && (
                            <span>
                              {' '}
                              • Produk A: <span className="font-mono font-semibold">{row.product_ids.join(', ')}</span>
                            </span>
                          )}
                          {row.bogo_product_id && (
                            <span>
                              {' '}
                              → Produk B:{' '}
                              <span className="font-mono font-semibold text-amber-700 dark:text-amber-400">
                                {row.bogo_product_name || row.bogo_product_id}
                              </span>
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 flex flex-wrap items-center gap-2">
                          <span>
                            Periode: {dateOnly(row.start_date)} s/d {row.end_date ? dateOnly(row.end_date) : '∞ Evergreen'}
                          </span>
                          {isPartialDays && (
                            <span className="font-sans text-indigo-600 dark:text-indigo-400 font-semibold">
                              • Hari: {days.join(', ')}
                            </span>
                          )}
                          {(sTime || eTime) && (
                            <span className="text-amber-600 dark:text-amber-400 font-semibold">
                              • Jam {sTime || '00:00'}–{eTime || '23:59'}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEditProgram(row)}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleProgram(row)}
                          className={`rounded-full px-3 py-1 text-[11px] font-bold ${row.is_active
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                            }`}
                        >
                          {row.is_active ? 'Aktif' : 'Nonaktif'}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
          TAB 3 (LEVEL 3): MASTER EVENT (t_event + t_event_promotion)
         ======================================================================== */}
      {tab === 'events' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <form
            onSubmit={handleCreateEvent}
            className="xl:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 text-xs shadow-sm h-fit"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                <Plus className="h-4 w-4 text-indigo-600" />
                {eventForm.event_id > 0
                  ? `Edit Event #${eventForm.event_id}`
                  : 'Level 3: Buat Event Baru (Jadwal & Sesi Jam)'}
              </h2>
              {eventForm.event_id > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setEventForm({ ...initialEventForm, event_start_date: todayStr(), event_end_date: todayStr() })
                  }
                  className="text-[11px] font-bold text-rose-600 hover:underline"
                >
                  Reset Baru
                </button>
              )}
            </div>

            <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300">
              <b>Multi-Sesi &amp; Pembatalan Dini:</b> Mendukung &gt;3 sesi per hari (mis. Wisata Quran 10–13, 13–15,
              15–17). Jika dinonaktifkan/dibatalkan, event langsung hilang dari kasir &amp; semua promo di dalamnya
              otomatis berhenti.
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Kode Event *</label>
                <input
                  required
                  value={eventForm.kode_event}
                  onChange={(e) => setEventForm({ ...eventForm, kode_event: e.target.value })}
                  placeholder="WQ-261130-S1"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Komisi PIC Event (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={eventForm.event_sls_comm_prctg}
                  onChange={(e) => setEventForm({ ...eventForm, event_sls_comm_prctg: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right font-bold"
                />
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Nama Event / Rombongan *</label>
              <input
                required
                value={eventForm.nama_event}
                onChange={(e) => setEventForm({ ...eventForm, nama_event: e.target.value })}
                placeholder="Wisata Quran SD Islam A (Sesi 1)"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">
                PIC Event Default (<span className="font-mono">t_sales</span> — Karyawan / Member / Mitra)
              </label>
              <select
                value={eventForm.event_sls_id}
                onChange={(e) => {
                  const val = e.target.value;
                  const picked = picOptions.find((p) => String(p.sales_id) === val);
                  setEventForm((prev) => ({
                    ...prev,
                    event_sls_id: val,
                    event_sls_comm_prctg:
                      Number(prev.event_sls_comm_prctg) === 0 && picked?.default_commission_pct
                        ? String(picked.default_commission_pct)
                        : prev.event_sls_comm_prctg,
                  }));
                }}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-semibold"
              >
                <option value="">-- Pilih PIC Default (bisa dipilih ulang di Kasir) --</option>
                {picOptions.map((pic) => (
                  <option key={pic.sales_id} value={pic.sales_id}>
                    {pic.nama_pic} ({pic.kode_customer})
                    {pic.pic_type ? ` • ${pic.pic_type}` : ''}
                    {pic.assigned_area ? ` — ${pic.assigned_area}` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-semibold text-slate-600 dark:text-slate-300">Deskripsi / Catatan Rombongan</label>
              <input
                value={eventForm.event_desc}
                onChange={(e) => setEventForm({ ...eventForm, event_desc: e.target.value })}
                placeholder="Lokasi, jumlah peserta, atau tema acara..."
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Tanggal Mulai *</label>
                <input
                  type="date"
                  required
                  value={eventForm.event_start_date}
                  onChange={(e) => setEventForm({ ...eventForm, event_start_date: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Tanggal Berakhir *</label>
                <input
                  type="date"
                  required
                  value={eventForm.event_end_date}
                  onChange={(e) => setEventForm({ ...eventForm, event_end_date: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                />
              </div>
            </div>

            {/* Waktu Pelaksanaan: All Day vs Slot Jam Sesi */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-indigo-500" /> Waktu / Jam Sesi Event
                </span>
                <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setEventForm((p) => ({ ...p, is_all_day: true }))}
                    className={`px-2.5 py-1 rounded-md transition ${eventForm.is_all_day ? 'bg-indigo-600 text-white' : 'text-slate-500'
                      }`}
                  >
                    All Day
                  </button>
                  <button
                    type="button"
                    onClick={() => setEventForm((p) => ({ ...p, is_all_day: false }))}
                    className={`px-2.5 py-1 rounded-md transition ${!eventForm.is_all_day ? 'bg-indigo-600 text-white' : 'text-slate-500'
                      }`}
                  >
                    Jam Tertentu
                  </button>
                </div>
              </div>

              {!eventForm.is_all_day && (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {EVENT_TIME_PRESETS.map((slot) => (
                      <button
                        key={slot.label}
                        type="button"
                        onClick={() =>
                          setEventForm((p) => ({
                            ...p,
                            event_start_time: slot.start,
                            event_end_time: slot.end,
                          }))
                        }
                        className={`px-2 py-1 rounded-lg border text-[10px] font-bold transition ${eventForm.event_start_time === slot.start && eventForm.event_end_time === slot.end
                            ? 'bg-amber-500 text-slate-950 border-amber-500'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
                          }`}
                      >
                        {slot.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] font-semibold text-slate-500">Jam Mulai *</label>
                      <input
                        type="time"
                        required
                        value={eventForm.event_start_time}
                        onChange={(e) => setEventForm({ ...eventForm, event_start_time: e.target.value })}
                        className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-slate-500">Jam Selesai *</label>
                      <input
                        type="time"
                        required
                        value={eventForm.event_end_time}
                        onChange={(e) => setEventForm({ ...eventForm, event_end_time: e.target.value })}
                        className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                      />
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Multi-select Promo dari Level 2 (t_event_promotion) */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  Kumpulan Promo dalam Event ({eventForm.promotion_ids.length} dipilih)
                </span>
                <button
                  type="button"
                  onClick={() => handleTabChange('programs')}
                  className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  + Kelola Promo
                </button>
              </div>
              {promoPrograms.length === 0 ? (
                <div className="text-[11px] text-slate-400">
                  Belum ada Program Promo di Level 2 untuk ditautkan.
                </div>
              ) : (
                <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                  {promoPrograms.map((p) => {
                    const checked = eventForm.promotion_ids.includes(p.promotion_id);
                    return (
                      <button
                        key={p.promotion_id}
                        type="button"
                        onClick={() => toggleEventPromotion(p.promotion_id)}
                        className={`w-full text-left rounded-lg px-2.5 py-1.5 border text-[11px] flex items-center justify-between gap-2 transition ${checked
                            ? 'bg-indigo-600 text-white border-indigo-600 font-bold'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                          }`}
                      >
                        <span className="truncate">
                          #{p.promotion_id} — {p.promotion_name}
                        </span>
                        {checked && <Check className="h-3.5 w-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={eventForm.is_active}
                  onChange={(e) => setEventForm({ ...eventForm, is_active: e.target.checked })}
                />
                Event Aktif
              </label>
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={eventForm.is_current_event}
                  onChange={(e) => setEventForm({ ...eventForm, is_current_event: e.target.checked })}
                />
                Tampilkan di Quick Bar Kasir
              </label>
            </div>

            <button
              type="submit"
              className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 font-bold shadow-sm transition"
            >
              {eventForm.event_id > 0 ? 'Simpan Perubahan Event' : 'Simpan Master Event'}
            </button>
          </form>

          {/* List Master Event */}
          <div className="xl:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto">
            <table className="w-full min-w-[680px] text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-[11px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 pl-4 text-left">Event &amp; PIC</th>
                  <th className="py-2.5 text-left">Tanggal &amp; Jam Sesi</th>
                  <th className="py-2.5 text-left">Promo Terikat</th>
                  <th className="py-2.5 text-right">Komisi</th>
                  <th className="py-2.5 pr-4 text-right">Status &amp; Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {eventsList.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      Belum ada master event.
                    </td>
                  </tr>
                ) : (
                  eventsList.map((ev) => {
                    const activeFlag = ev.is_active !== false && !ev.event_closed_at;
                    const ongoing = isEventOngoing(ev) && activeFlag;
                    const start = dateOnly(ev.event_start_date) || '-';
                    const end = dateOnly(ev.event_end_date) || '-';
                    const sTime = timeHHMM(ev.event_start_time);
                    const eTime = timeHHMM(ev.event_end_time);
                    const linkedIds = ev.promotion_ids ?? [];
                    return (
                      <tr key={ev.event_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 pl-4">
                          <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                            <span>{ev.nama_event}</span>
                            {ev.is_live_now && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-extrabold">
                                LIVE
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400">
                            {ev.kode_event}
                            {ev.pic_name && (
                              <span className="font-sans text-slate-500 dark:text-slate-400">
                                {' '}
                                • PIC: <b>{ev.pic_name}</b>
                              </span>
                            )}
                          </div>
                          {!activeFlag && ev.cancel_reason && (
                            <div className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5">
                              Alasan: {ev.cancel_reason}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          <div>{start === end ? start : `${start} s/d ${end}`}</div>
                          <div className="text-[10px] font-sans font-semibold text-amber-700 dark:text-amber-400">
                            {ev.is_all_day === false && sTime && eTime ? `Jam ${sTime}–${eTime}` : 'All Day'}
                          </div>
                        </td>
                        <td className="py-2.5">
                          {linkedIds.length === 0 ? (
                            <span className="text-[10px] text-slate-400">Belum ada promo</span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {linkedIds.map((pid) => (
                                <span
                                  key={pid}
                                  className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold"
                                >
                                  {promoNameById.get(pid) ?? `Promo #${pid}`}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 text-right font-semibold tabular-nums">
                          {ev.event_sls_comm_prctg ?? 0}%
                        </td>
                        <td className="py-2.5 pr-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleEditEvent(ev)}
                              className="rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-1 text-[10px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleEventActive(ev)}
                              title={
                                activeFlag
                                  ? 'Klik untuk nonaktifkan / batalkan event'
                                  : 'Klik untuk aktifkan kembali'
                              }
                              className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition ${!activeFlag
                                  ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 hover:bg-emerald-100'
                                  : ongoing
                                    ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 hover:bg-rose-100 hover:text-rose-700'
                                    : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                                }`}
                            >
                              {!activeFlag ? 'Nonaktif / Batal' : ongoing ? 'Aktif' : 'Berakhir'}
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
      )}
    </div>
  );
}