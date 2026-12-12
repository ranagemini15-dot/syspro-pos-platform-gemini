import { AppDateInput } from '../../components/ui/AppDateInput';
import { getAppTodayIso } from '../../lib/regional';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Calendar,
  CalendarOff,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  ExternalLink,
  Gift,
  Globe2,
  Hourglass,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Tag,
  Wallet,
  X,
} from 'lucide-react';
import { APIError } from '../../lib/api';
import {
  backofficeApi,
  type EventCalendarItem,
  type EventCategory,
  type EventPackageItem,
  type EventSlotTemplate,
} from '../../lib/backofficeApi';
import { formatCurrency } from '../../lib/format';
import { useDocumentPrintStudio } from '../../hooks/useDocumentPrintStudio';
import {
  EVENT_CATEGORY_OPTIONS,
  EventCalendarGrid,
  isVisitEventCategory,
} from '../../components/events/EventCalendarGrid';
import { buildMonthlyEventScheduleDoc } from '../../components/events/eventPrintDocs';
import { EventBookingApprovalModal } from '../../components/events/EventBookingApprovalModal';
import { EventRescheduleModal } from '../../components/events/EventRescheduleModal';
import { EventBlackoutsPanel } from '../../components/events/EventBlackoutsPanel';
import { EventFinancePaymentQueueTab } from '../../components/events/EventFinancePaymentQueueTab';
import { EventPackageSKUPicker, type PackageSKUFormRow } from '../../components/events/EventPackageSKUPicker';
import { WisataQuranCMSTab } from '../../components/events/WisataQuranCMSTab';
import { VisitorCategoriesManager } from '../../components/events/VisitorCategoriesManager';
import { SchedulePolicyPanel, WEEKDAY_OPTIONS } from '../../components/events/SchedulePolicyPanel';
import { formatMonthLabel } from '../../components/events/PublicWisataQuranCalendar';
import {
  VehicleMixInput,
  summarizeVehicleMix,
  type EventVehicleItem,
} from '../../components/events/VehicleMixInput';
import {
  EditModeBanner,
  SystemAutoCodeField,
  editModeFormCardClass,
  editModeRowHighlightClass,
  editModeSubmitButtonClass,
} from '../../components/common/EditModeBanner';
import { useAuthStore } from '../../store/authStore';
import { useBrandingStore } from '../../store/brandingStore';

function currentMonthWIB(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 7);
  }
}

function todayWIB(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return getAppTodayIso();
  }
}

export function EventCalendarPage() {
  const user = useAuthStore((s) => s.user);
  const branding = useBrandingStore((s) => s.branding);
  const [searchParams, setSearchParams] = useSearchParams();

  const resolveTabFromParam = (raw: string | null): 'calendar' | 'approvals' | 'payments' | 'slots' | 'cms' => {
    if (raw === 'approvals' || raw === 'payments' || raw === 'slots' || raw === 'cms') return raw;
    return 'calendar';
  };

  const [tab, setTabState] = useState<'calendar' | 'approvals' | 'payments' | 'slots' | 'cms'>(() =>
    resolveTabFromParam(searchParams.get('tab')),
  );

  useEffect(() => {
    const next = resolveTabFromParam(searchParams.get('tab'));
    setTabState(next);
  }, [searchParams]);

  const setTab = useCallback(
    (next: 'calendar' | 'approvals' | 'payments' | 'slots' | 'cms') => {
      setTabState(next);
      if (next === 'calendar') {
        setSearchParams({}, { replace: true });
      } else {
        setSearchParams({ tab: next }, { replace: true });
      }
    },
    [setSearchParams],
  );
  const [month, setMonth] = useState(currentMonthWIB);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [tierFilter, setTierFilter] = useState<'ALL' | 'REGULAR' | 'VIP'>('ALL');
  const [showPromoLayer, setShowPromoLayer] = useState(true);
  const [showBlackoutLayer, setShowBlackoutLayer] = useState(true);
  const [selectedEvent, setSelectedEvent] = useState<EventCalendarItem | null>(null);
  const [rescheduleEvent, setRescheduleEvent] = useState<EventCalendarItem | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const { openPrintStudio, PrintStudioPortal } = useDocumentPrintStudio();

  const handlePanelFeedback = useCallback((err: string | null, ok: string | null) => {
    if (err) setFeedback({ type: 'err', text: err });
    else if (ok) setFeedback({ type: 'ok', text: ok });
    else setFeedback(null);
  }, []);

  // Create manual event modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [evCategory, setEvCategory] = useState<EventCategory>('WISATA_QURAN');
  const [evBookingTier, setEvBookingTier] = useState<'REGULAR' | 'VIP'>('REGULAR');
  const [evName, setEvName] = useState('');
  const [evStartDate, setEvStartDate] = useState(todayWIB);
  const [evEndDate, setEvEndDate] = useState(todayWIB);
  const [evAllDay, setEvAllDay] = useState(false);
  const [evSlotCode, setEvSlotCode] = useState('SESI_1');
  const [evStartTime, setEvStartTime] = useState('08:30');
  const [evEndTime, setEvEndTime] = useState('11:00');
  const [evLocation, setEvLocation] = useState('Galeri & Percetakan Syaamil Quran');
  const [evVisitorCategoryId, setEvVisitorCategoryId] = useState('');
  const [evOrg, setEvOrg] = useState('');
  const [evOriginCity, setEvOriginCity] = useState('');
  const [evEmail, setEvEmail] = useState('');
  const [evContact, setEvContact] = useState('');
  const [evPhone, setEvPhone] = useState('');
  const [evCount, setEvCount] = useState('40');
  const [evVehicleBreakdown, setEvVehicleBreakdown] = useState<EventVehicleItem[]>([
    { type: 'Bus Pariwisata', count: 1 },
  ]);
  const [evPackageCode, setEvPackageCode] = useState('');
  const [evPicId, setEvPicId] = useState('');
  const [evPromoIds, setEvPromoIds] = useState<number[]>([]);
  const [evDesc, setEvDesc] = useState('');
  const [evSaving, setEvSaving] = useState(false);

  // Slot template editor state
  const [slotForm, setSlotForm] = useState({
    slot_id: 0,
    slot_code: '',
    slot_label: '',
    slot_type: 'REGULAR' as 'REGULAR' | 'NIGHT',
    start_time: '09:00',
    end_time: '11:30',
    min_participants: '30',
    max_participants: '150',
    active_days: [] as string[],
    sort_order: '1',
    is_active: true,
  });
  const [slotSaving, setSlotSaving] = useState(false);

  // Package editor state
  const [pkgForm, setPkgForm] = useState({
    package_id: 0,
    package_code: '',
    package_name: '',
    description: '',
    price_per_pax: '0',
    package_tier: 'REGULAR' as 'REGULAR' | 'VIP' | 'ALL',
    sort_order: '1',
    is_available: true,
    kode_paket: '',
    items: [] as PackageSKUFormRow[],
  });
  const [pkgSaving, setPkgSaving] = useState(false);

  const pendingPaymentsQ = useQuery({
    queryKey: ['bo-event-payments-pending-badge'],
    queryFn: () => backofficeApi.listEventPayments({ status: 'PENDING_FINANCE' }),
    refetchInterval: 30_000,
  });
  const pendingFinanceCount = pendingPaymentsQ.data?.count ?? 0;

  const calQ = useQuery({
    queryKey: ['bo-event-calendar', month, categoryFilter, statusFilter],
    queryFn: () =>
      backofficeApi.listEventCalendar({
        month,
        category: categoryFilter,
        approval_status: statusFilter,
      }),
    refetchInterval: 30_000,
  });

  const pendingQ = useQuery({
    queryKey: ['bo-event-calendar-pending'],
    queryFn: () =>
      backofficeApi.listEventCalendar({
        approval_status: 'PENDING_CONFIRMATION',
      }),
    refetchInterval: 20_000,
  });

  const slotsQ = useQuery({
    queryKey: ['bo-event-slots', 'WISATA_QURAN'],
    queryFn: () => backofficeApi.listEventSlots('WISATA_QURAN'),
  });

  const packagesQ = useQuery({
    queryKey: ['bo-event-packages', 'WISATA_QURAN'],
    queryFn: () => backofficeApi.listEventPackages('WISATA_QURAN'),
  });

  const picsQ = useQuery({
    queryKey: ['bo-event-calendar-pics'],
    queryFn: () => backofficeApi.listPICs(),
    staleTime: 60_000,
  });

  const promosCalQ = useQuery({
    queryKey: ['bo-event-calendar-promos', month],
    queryFn: () => backofficeApi.listPromoCalendar(month),
    staleTime: 30_000,
  });

  const promoProgramsQ = useQuery({
    queryKey: ['bo-event-calendar-promo-programs'],
    queryFn: () => backofficeApi.listPromotionPrograms(),
    staleTime: 60_000,
  });

  const blackoutsQ = useQuery({
    queryKey: ['bo-event-calendar-blackouts', month],
    queryFn: () => backofficeApi.listBlackouts({ month }),
    staleTime: 30_000,
  });

  const allBlackoutsQ = useQuery({
    queryKey: ['bo-event-calendar-blackouts-all'],
    queryFn: () => backofficeApi.listBlackouts(),
    staleTime: 30_000,
  });

  const visitorCategoriesQ = useQuery({
    queryKey: ['bo-visitor-categories'],
    queryFn: backofficeApi.listVisitorCategories,
    staleTime: 60_000,
  });

  const events = calQ.data?.items ?? [];
  const pendingItems = pendingQ.data?.items ?? [];
  const slots = slotsQ.data?.items ?? [];
  const packages = packagesQ.data?.items ?? [];
  const visitorCategories = useMemo(
    () => (visitorCategoriesQ.data?.items ?? []).filter((c) => c.is_active),
    [visitorCategoriesQ.data],
  );
  const pics = picsQ.data?.items ?? [];
  const promoCalItems = promosCalQ.data?.items ?? [];
  const promoPrograms = promoProgramsQ.data?.items ?? [];
  const monthBlackouts = blackoutsQ.data?.items ?? [];
  const allBlackouts = allBlackoutsQ.data?.items ?? [];

  const evIsVisit = isVisitEventCategory(evCategory);
  const evPaxNum = Math.max(0, Math.floor(Number(evCount) || 0));
  const evMinPaxViolation = evIsVisit && evBookingTier !== 'VIP' && evPaxNum > 0 && evPaxNum < 30;
  const evSelectedPkg = useMemo(
    () => packages.find((p) => p.package_code === evPackageCode) ?? null,
    [packages, evPackageCode],
  );
  const evScheduleConflicts = useMemo(() => {
    if (!createOpen || !evIsVisit || !evStartDate) return [];
    const newStart = evStartDate;
    const newEnd = evEndDate || newStart;
    const newSlot = evAllDay ? '' : evSlotCode.trim().toUpperCase();
    const newST = evAllDay ? '' : evStartTime;
    const newET = evAllDay ? '' : evEndTime;
    const pool = [...events, ...pendingItems];
    const seen = new Set<number>();
    return pool.filter((ev) => {
      if (seen.has(ev.event_id)) return false;
      seen.add(ev.event_id);
      if (!isVisitEventCategory(ev.event_category)) return false;
      const st = (ev.approval_status ?? 'APPROVED').toUpperCase();
      if (st === 'REJECTED' || st === 'CANCELLED') return false;
      if (st === 'APPROVED' && !ev.is_active) return false;
      const sDate = (ev.event_start_date || '').slice(0, 10);
      const eDate = (ev.event_end_date || sDate).slice(0, 10);
      if (!sDate || sDate > newEnd || eDate < newStart) return false;
      if (evAllDay || ev.is_all_day) return true;
      const exSlot = (ev.slot_code || '').trim().toUpperCase();
      if (newSlot && exSlot && newSlot === exSlot) return true;
      const exST = (ev.event_start_time || '').slice(0, 5);
      const exET = (ev.event_end_time || '').slice(0, 5);
      if (newST && newET && exST && exET && exST < newET && exET > newST) return true;
      return false;
    });
  }, [createOpen, evIsVisit, evStartDate, evEndDate, evAllDay, evSlotCode, evStartTime, evEndTime, events, pendingItems]);

  const summaryCounts = useMemo(() => {
    let wq = 0;
    let wqRegular = 0;
    let wqVip = 0;
    let kunj = 0;
    let bazaar = 0;
    let locked = 0;
    for (const e of events) {
      if (e.event_category === 'WISATA_QURAN') {
        wq++;
        if ((e.booking_tier || 'REGULAR').toUpperCase() === 'VIP') wqVip++;
        else wqRegular++;
      } else if (e.event_category === 'BAZAAR' || e.event_category === 'PAMERAN') bazaar++;
      else if (e.event_category === 'KUNJUNGAN') {
        kunj++;
        if ((e.booking_tier || 'REGULAR').toUpperCase() === 'VIP') wqVip++;
        else wqRegular++;
      }
      if (e.approval_status === 'APPROVED' && e.is_active) locked++;
    }
    return { wq, wqRegular, wqVip, kunj, bazaar, locked };
  }, [events]);

  const filteredCalendarEvents = useMemo(() => {
    if (tierFilter === 'ALL') return events;
    return events.filter((ev) => {
      const t = (ev.booking_tier || 'REGULAR').toUpperCase();
      return tierFilter === 'VIP' ? t === 'VIP' : t !== 'VIP';
    });
  }, [events, tierFilter]);

  const pendingTierCounts = useMemo(() => {
    let reg = 0;
    let vip = 0;
    for (const ev of pendingItems) {
      if ((ev.booking_tier || 'REGULAR').toUpperCase() === 'VIP') vip++;
      else reg++;
    }
    return { all: pendingItems.length, reg, vip };
  }, [pendingItems]);

  const filteredPendingItems = useMemo(() => {
    if (tierFilter === 'ALL') return pendingItems;
    return pendingItems.filter((ev) => {
      const t = (ev.booking_tier || 'REGULAR').toUpperCase();
      return tierFilter === 'VIP' ? t === 'VIP' : t !== 'VIP';
    });
  }, [pendingItems, tierFilter]);

  const publicLPUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/wisata-quran` : '/wisata-quran';

  const handleCopyLPLink = async () => {
    try {
      await navigator.clipboard.writeText(publicLPUrl);
      setFeedback({ type: 'ok', text: `Link Landing Page Wisata Quran disalin: ${publicLPUrl}` });
    } catch {
      setFeedback({ type: 'ok', text: `URL Landing Page Wisata Quran: ${publicLPUrl}` });
    }
  };

  const openCreateModal = (dateStr?: string) => {
    const d = dateStr || todayWIB();
    setEvBookingTier('REGULAR');
    setEvStartDate(d);
    setEvEndDate(d);
    setEvName('');
    setEvVisitorCategoryId('');
    setEvOrg('');
    setEvOriginCity('');
    setEvEmail('');
    setEvContact('');
    setEvPhone('');
    setEvCount('40');
    setEvVehicleBreakdown([{ type: 'Bus Pariwisata', count: 1 }]);
    setEvPackageCode('');
    setEvPromoIds([]);
    setEvDesc('');
    setFeedback(null);
    setCreateOpen(true);
  };

  const handleCreateManualEvent = async (e: FormEvent) => {
    e.preventDefault();
    const isVisit = isVisitEventCategory(evCategory);
    if (evMinPaxViolation) {
      setFeedback({
        type: 'err',
        text: 'Jumlah peserta kunjungan minimal 30 orang (atau pilih tipe layanan VIP).',
      });
      return;
    }
    if (evScheduleConflicts.length > 0) {
      const first = evScheduleConflicts[0];
      setFeedback({
        type: 'err',
        text: `Jadwal bentrok dengan "${first.nama_event}" (${first.kode_event}). Pilih tanggal atau sesi lain.`,
      });
      return;
    }
    setEvSaving(true);
    setFeedback(null);
    const veh = isVisit ? summarizeVehicleMix(evVehicleBreakdown) : { summary: '', totalCount: 0 };
    try {
      await backofficeApi.upsertEventCalendarItem({
        nama_event: evName.trim(),
        event_category: evCategory,
        booking_tier: isVisit ? evBookingTier : 'REGULAR',
        event_desc: evDesc.trim(),
        event_start_date: evStartDate,
        event_end_date: evEndDate || evStartDate,
        is_all_day: evAllDay,
        slot_code: evCategory === 'WISATA_QURAN' && !evAllDay ? evSlotCode : '',
        event_start_time: evAllDay ? '' : evStartTime,
        event_end_time: evAllDay ? '' : evEndTime,
        location_name: evLocation.trim(),
        visitor_category_id: isVisit && Number(evVisitorCategoryId) > 0 ? Number(evVisitorCategoryId) : null,
        visitor_org_name: isVisit ? evOrg.trim() : '',
        visitor_origin_city: isVisit ? evOriginCity.trim() : '',
        visitor_email: isVisit ? evEmail.trim() : '',
        visitor_contact_name: isVisit ? evContact.trim() : '',
        visitor_phone: isVisit ? evPhone.trim() : '',
        visitor_count: isVisit ? evPaxNum : 0,
        vehicle_type: veh.summary,
        vehicle_count: veh.totalCount,
        vehicle_breakdown: isVisit ? evVehicleBreakdown.filter((v) => v.type.trim() && v.count > 0) : [],
        package_code: isVisit && evPackageCode ? evPackageCode : '',
        package_name: isVisit && evSelectedPkg ? evSelectedPkg.package_name : '',
        package_price_per_pax: isVisit && evSelectedPkg ? evSelectedPkg.price_per_pax : 0,
        event_sls_id: Number(evPicId) > 0 ? Number(evPicId) : null,
        approval_status: 'APPROVED',
        is_public_published: evCategory === 'WISATA_QURAN',
        promotion_ids: evPromoIds,
      });
      setCreateOpen(false);
      setFeedback({
        type: 'ok',
        text: `Jadwal ${evCategory} "${evName.trim()}" berhasil ditambahkan dengan kode otomatis & dikunci di kalender.`,
      });
      void calQ.refetch();
      void pendingQ.refetch();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal menyimpan jadwal event.',
      });
    } finally {
      setEvSaving(false);
    }
  };

  const handleSaveSlot = async (e: FormEvent) => {
    e.preventDefault();
    setSlotSaving(true);
    setFeedback(null);
    try {
      await backofficeApi.upsertEventSlot({
        slot_id: slotForm.slot_id || undefined,
        event_category: 'WISATA_QURAN',
        slot_code: slotForm.slot_code.trim().toUpperCase(),
        slot_label: slotForm.slot_label.trim(),
        slot_type: slotForm.slot_type,
        start_time: slotForm.start_time,
        end_time: slotForm.end_time,
        min_participants: Number(slotForm.min_participants) || 30,
        max_participants: Number(slotForm.max_participants) || 150,
        active_days: slotForm.active_days,
        sort_order: Number(slotForm.sort_order) || 1,
        is_active: slotForm.is_active,
      });
      setSlotForm({
        slot_id: 0,
        slot_code: '',
        slot_label: '',
        slot_type: 'REGULAR',
        start_time: '09:00',
        end_time: '11:30',
        min_participants: '30',
        max_participants: '150',
        active_days: [],
        sort_order: String(slots.length + 1),
        is_active: true,
      });
      setFeedback({ type: 'ok', text: 'Template sesi Wisata Quran berhasil disimpan.' });
      void slotsQ.refetch();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal menyimpan template sesi.',
      });
    } finally {
      setSlotSaving(false);
    }
  };

  const handleToggleSlotActive = async (sl: EventSlotTemplate) => {
    try {
      await backofficeApi.upsertEventSlot({
        slot_id: sl.slot_id,
        event_category: 'WISATA_QURAN',
        slot_code: sl.slot_code,
        slot_label: sl.slot_label,
        slot_type: sl.slot_type || 'REGULAR',
        start_time: sl.start_time,
        end_time: sl.end_time,
        min_participants: sl.min_participants || 30,
        max_participants: sl.max_participants,
        active_days: sl.active_days ?? [],
        sort_order: sl.sort_order,
        is_active: !sl.is_active,
      });
      setFeedback({
        type: 'ok',
        text: `Sesi ${sl.slot_code} ${!sl.is_active ? 'diaktifkan' : 'dinonaktifkan'} di Landing Page.`,
      });
      void slotsQ.refetch();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal mengubah status sesi.',
      });
    }
  };

  const handleSavePackage = async (e: FormEvent) => {
    e.preventDefault();
    setPkgSaving(true);
    setFeedback(null);
    try {
      await backofficeApi.upsertEventPackage({
        package_id: pkgForm.package_id || undefined,
        event_category: 'WISATA_QURAN',
        package_code: pkgForm.package_code.trim().toUpperCase(),
        package_name: pkgForm.package_name.trim(),
        description: pkgForm.description.trim(),
        price_per_pax: Number(pkgForm.price_per_pax) || 0,
        package_tier: pkgForm.package_tier,
        sort_order: Number(pkgForm.sort_order) || 1,
        is_available: pkgForm.is_available,
        is_active: true,
        kode_paket: pkgForm.kode_paket.trim(),
        items: pkgForm.items.map((it) => ({
          kode_produk: it.kode_produk,
          qty_per_pax: it.qty_per_pax,
        })),
      });
      setPkgForm({
        package_id: 0,
        package_code: '',
        package_name: '',
        description: '',
        price_per_pax: '0',
        package_tier: 'REGULAR',
        sort_order: String(packages.length + 1),
        is_available: true,
        kode_paket: '',
        items: [],
      });
      setFeedback({ type: 'ok', text: 'Paket Wisata Quran berhasil disimpan.' });
      void packagesQ.refetch();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal menyimpan paket Wisata Quran.',
      });
    } finally {
      setPkgSaving(false);
    }
  };

  const handleTogglePackageAvail = async (pkg: EventPackageItem) => {
    try {
      await backofficeApi.upsertEventPackage({
        package_id: pkg.package_id,
        event_category: 'WISATA_QURAN',
        package_code: pkg.package_code,
        package_name: pkg.package_name,
        description: pkg.description ?? '',
        price_per_pax: pkg.price_per_pax,
        package_tier: pkg.package_tier || 'REGULAR',
        sort_order: pkg.sort_order,
        is_available: !pkg.is_available,
        is_active: pkg.is_active,
      });
      setFeedback({
        type: 'ok',
        text: `Paket ${pkg.package_code} ditandai ${!pkg.is_available ? 'TERSEDIA' : 'HABIS'} di Landing Page.`,
      });
      void packagesQ.refetch();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal mengubah ketersediaan paket.',
      });
    }
  };

  const handleEditSlot = (sl: EventSlotTemplate) => {
    setSlotForm({
      slot_id: sl.slot_id,
      slot_code: sl.slot_code,
      slot_label: sl.slot_label,
      slot_type: sl.slot_type === 'NIGHT' ? 'NIGHT' : 'REGULAR',
      start_time: sl.start_time,
      end_time: sl.end_time,
      min_participants: String(sl.min_participants || 30),
      max_participants: String(sl.max_participants),
      active_days: sl.active_days ?? [],
      sort_order: String(sl.sort_order),
      is_active: sl.is_active,
    });
  };

  const handlePrintCalendar = () => {
    const doc = buildMonthlyEventScheduleDoc(month, events, {
      categoryFilter,
      branding,
      actorName: user?.user_name || 'SPV Acara / Event',
      mode: 'FULL_CALENDAR',
      publicLPUrl,
    });
    openPrintStudio(doc, { defaultPaper: 'A4_LANDSCAPE' });
  };

  const handlePrintGAParkingSchedule = () => {
    const doc = buildMonthlyEventScheduleDoc(month, events, {
      categoryFilter,
      branding,
      actorName: user?.user_name || 'SPV Acara / Event',
      mode: 'GA_PARKING',
      publicLPUrl,
    });
    openPrintStudio(doc, { defaultPaper: 'A4_LANDSCAPE' });
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Calendar className="h-5 w-5 text-emerald-600" />
            Kalender Event &amp; Reservasi Wisata Quran (SPV Acara / PIC)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kelola jadwal <strong>Wisata Quran</strong>, <strong>Kunjungan</strong>, &amp; <strong>Bazaar</strong>,
            konfirmasi antrean PIC dari Landing Page publik, kunci slot kalender, dan kirim notifikasi WhatsApp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => void handleCopyLPLink()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 px-3 py-2 font-bold"
          >
            <Copy className="h-3.5 w-3.5" /> Salin Link LP Wisata Quran
          </button>
          <a
            href="/wisata-quran"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-3 py-2 font-bold"
          >
            <ExternalLink className="h-3.5 w-3.5 text-indigo-500" /> Buka Landing Page
          </a>
          <button
            type="button"
            onClick={handlePrintGAParkingSchedule}
            title="Cetak Rekap Jadwal & Kebutuhan Area Parkir untuk GA / Security"
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 hover:bg-amber-100 px-3 py-2 font-bold"
          >
            <ShieldCheck className="h-3.5 w-3.5" /> Cetak Parkir GA / Security
          </button>
          <button
            type="button"
            onClick={handlePrintCalendar}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-3 py-2 font-bold"
          >
            <Printer className="h-3.5 w-3.5 text-emerald-600" /> Cetak Jadwal A4
          </button>
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 font-extrabold shadow-sm"
          >
            <Plus className="h-4 w-4" /> Tambah Event
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <button
          type="button"
          onClick={() => setTab('approvals')}
          className="text-left rounded-xl border-2 border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 hover:border-amber-500 transition"
        >
          <div className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
            <Hourglass className="h-4 w-4" /> Menunggu Konfirmasi PIC/SPV
          </div>
          <div className="text-2xl font-black text-amber-900 dark:text-amber-200 mt-1 tabular-nums">
            {pendingItems.length}
          </div>
        </button>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="font-bold text-slate-500">Wisata Quran ({formatMonthLabel(month)})</div>
          <div className="text-2xl font-black text-emerald-600 mt-1 tabular-nums flex items-baseline gap-2">
            <span>{summaryCounts.wq}</span>
            <span className="text-[11px] font-bold text-slate-500">
              Reguler {summaryCounts.wqRegular} · <span className="text-amber-600">VIP {summaryCounts.wqVip}</span>
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="font-bold text-slate-500">Kunjungan / Bazaar</div>
          <div className="text-2xl font-black text-indigo-600 mt-1 tabular-nums">
            {summaryCounts.kunj} <span className="text-slate-400 text-sm">/</span> {summaryCounts.bazaar}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
          <div className="font-bold text-slate-500 flex items-center gap-1">
            <Lock className="h-3.5 w-3.5 text-emerald-600" /> Slot Terkunci (Disetujui)
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
            {summaryCounts.locked}
          </div>
        </div>
      </div>

      {/* Navigation Tabs + Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-800 text-xs">
          <button
            type="button"
            onClick={() => setTab('calendar')}
            className={`px-3.5 py-2 rounded-lg font-bold flex items-center gap-1.5 transition ${
              tab === 'calendar'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
            }`}
          >
            <Calendar className="h-3.5 w-3.5" /> 1. Kalender Event
          </button>
          <button
            type="button"
            onClick={() => setTab('approvals')}
            className={`px-3.5 py-2 rounded-lg font-bold flex items-center gap-1.5 transition ${
              tab === 'approvals'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" /> 2. Antrean PIC &amp; Approval SPV
            {pendingItems.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black">
                {pendingItems.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('payments')}
            className={`px-3.5 py-2 rounded-lg font-bold flex items-center gap-1.5 transition ${
              tab === 'payments'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
            }`}
          >
            <Wallet className="h-3.5 w-3.5" /> 3. Verifikasi Pembayaran
            {pendingFinanceCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black">
                {pendingFinanceCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('slots')}
            className={`px-3.5 py-2 rounded-lg font-bold flex items-center gap-1.5 transition ${
              tab === 'slots'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
            }`}
          >
            <Settings2 className="h-3.5 w-3.5" /> 4. Sesi, Paket &amp; Hari Tutup
          </button>
          <button
            type="button"
            onClick={() => setTab('cms')}
            className={`px-3.5 py-2 rounded-lg font-bold flex items-center gap-1.5 transition ${
              tab === 'cms'
                ? 'bg-teal-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
            }`}
          >
            <Globe2 className="h-3.5 w-3.5" /> 5. CMS Konten LP
          </button>
        </div>

        {tab === 'calendar' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-orange-300 dark:border-orange-800 bg-orange-50/70 dark:bg-orange-950/30 px-2.5 py-1.5 font-bold text-orange-800 dark:text-orange-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showPromoLayer}
                onChange={(e) => setShowPromoLayer(e.target.checked)}
              />
              <Tag className="h-3.5 w-3.5" /> Layer Promo ({promoCalItems.length})
            </label>
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 px-2.5 py-1.5 font-bold text-rose-800 dark:text-rose-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showBlackoutLayer}
                onChange={(e) => setShowBlackoutLayer(e.target.checked)}
              />
              <CalendarOff className="h-3.5 w-3.5" /> Hari Tutup ({monthBlackouts.length})
            </label>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-semibold"
            >
              <option value="ALL">Semua Kategori</option>
              {EVENT_CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.shortLabel}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-semibold"
            >
              <option value="ALL">Semua Status</option>
              <option value="PENDING_CONFIRMATION">Sedang Dikonfirmasi</option>
              <option value="APPROVED">Disetujui / Terkunci</option>
              <option value="REJECTED">Ditolak</option>
              <option value="CANCELLED">Dibatalkan</option>
            </select>
            <button
              type="button"
              onClick={() => {
                void calQ.refetch();
                void pendingQ.refetch();
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${calQ.isFetching ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-bold flex items-center justify-between gap-2 border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* TAB 1: Monthly Unified Event & Promo Calendar */}
      {tab === 'calendar' && (
        <div className="space-y-4">
          {/* Tab Sub-Filter Layanan: Semua / Reguler / VIP */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1.5 text-xs">
            <div className="inline-flex items-center gap-1 flex-wrap">
              <button
                type="button"
                onClick={() => setTierFilter('ALL')}
                className={`px-3 py-1.5 rounded-lg font-extrabold transition ${
                  tierFilter === 'ALL'
                    ? 'bg-slate-900 dark:bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                }`}
              >
                Semua Layanan ({events.length})
              </button>
              <button
                type="button"
                onClick={() => setTierFilter('REGULAR')}
                className={`px-3 py-1.5 rounded-lg font-extrabold transition ${
                  tierFilter === 'REGULAR'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                }`}
              >
                Reguler ({events.filter((e) => (e.booking_tier || 'REGULAR').toUpperCase() !== 'VIP').length})
              </button>
              <button
                type="button"
                onClick={() => setTierFilter('VIP')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-extrabold transition ${
                  tierFilter === 'VIP'
                    ? 'bg-amber-500 text-slate-950 shadow-xs'
                    : 'text-amber-700 dark:text-amber-300 hover:bg-white dark:hover:bg-slate-800'
                }`}
              >
                <Crown className="h-3.5 w-3.5" /> VIP (
                {events.filter((e) => (e.booking_tier || 'REGULAR').toUpperCase() === 'VIP').length})
              </button>
            </div>
            <span className="text-[11px] text-slate-500 px-2">
              Menampilkan {filteredCalendarEvents.length} jadwal pada bulan {formatMonthLabel(month)}
            </span>
          </div>

          <EventCalendarGrid
            month={month}
            events={filteredCalendarEvents}
            promos={promoCalItems}
            showPromos={showPromoLayer}
            blackouts={monthBlackouts}
            showBlackouts={showBlackoutLayer}
            onChangeMonth={setMonth}
            onSelectEvent={setSelectedEvent}
            onCreateOnDate={(d) => openCreateModal(d)}
          />

          {/* Ringkasan Kalender Promosi Bulan Ini */}
          {showPromoLayer && (
            <div className="rounded-2xl border border-orange-200 dark:border-orange-900/60 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Tag className="h-4 w-4 text-orange-600" />
                  <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
                    Kalender Promosi Aktif — {formatMonthLabel(month)} ({promoCalItems.length} Program)
                  </h3>
                </div>
                <Link
                  to="/backoffice/promos"
                  className="text-xs font-bold text-indigo-600 hover:underline"
                >
                  Kelola &amp; Publish Promo di Master Promosi →
                </Link>
              </div>
              {promoCalItems.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Belum ada program promosi pada bulan ini. Tambahkan di Master Promosi (t_promotion) untuk menampilkannya di kalender.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 text-xs">
                  {promoCalItems.map((p) => (
                    <div
                      key={p.promotion_id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-1 bg-slate-50/60 dark:bg-slate-800/40"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-white truncate">{p.promotion_name}</span>
                        {p.is_public_published && !p.is_employee_only ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-300 shrink-0">
                            <Globe2 className="w-3 h-3" /> LP Publik
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 shrink-0">
                            <Lock className="w-2.5 h-2.5" /> {p.is_employee_only ? 'Karyawan' : 'Internal'}
                          </span>
                        )}
                      </div>
                      <div className="font-semibold text-orange-700 dark:text-orange-300">{p.benefit_summary}</div>
                      <div className="text-[11px] text-slate-500">
                        Periode: {p.start_date} s/d {p.end_date || 'Evergreen'}
                        {p.discount_code ? ` · Kode: ${p.discount_code}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PIC & SPV Approval Queue */}
      {tab === 'approvals' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-x-auto">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <div className="font-extrabold text-sm text-slate-900 dark:text-white">
                Antrean Pengajuan Jadwal (Status: Sedang Dikonfirmasi)
              </div>
              <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setTierFilter('ALL')}
                  className={`px-2.5 py-1 rounded-md font-bold transition ${
                    tierFilter === 'ALL'
                      ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Semua ({pendingTierCounts.all})
                </button>
                <button
                  type="button"
                  onClick={() => setTierFilter('REGULAR')}
                  className={`px-2.5 py-1 rounded-md font-bold transition ${
                    tierFilter === 'REGULAR'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Reguler ({pendingTierCounts.reg})
                </button>
                <button
                  type="button"
                  onClick={() => setTierFilter('VIP')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-bold transition ${
                    tierFilter === 'VIP'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  <Crown className="h-3 w-3" /> VIP ({pendingTierCounts.vip})
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void pendingQ.refetch()}
              className="text-xs font-bold text-indigo-600 hover:underline flex items-center gap-1"
            >
              <RefreshCw className="h-3 w-3" /> Muat Ulang
            </button>
          </div>
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Kode &amp; Tanggal</th>
                <th className="px-4 py-3">Rombongan / Instansi</th>
                <th className="px-4 py-3">Koordinator &amp; WhatsApp</th>
                <th className="px-4 py-3 text-right">Peserta</th>
                <th className="px-4 py-3">PIC Pendamping</th>
                <th className="px-4 py-3 text-right">Aksi PIC / SPV</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredPendingItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    <CheckCircle2 className="h-6 w-6 mx-auto mb-1 text-emerald-500" />
                    {tierFilter === 'ALL'
                      ? 'Semua pengajuan jadwal Wisata Quran sudah dikonfirmasi!'
                      : `Tidak ada antrean pengajuan bertipe ${tierFilter === 'VIP' ? 'VIP' : 'Reguler'}.`}
                  </td>
                </tr>
              ) : (
                filteredPendingItems.map((ev) => (
                  <tr key={ev.event_id} className="hover:bg-amber-50/40 dark:hover:bg-amber-950/20">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                        <span>{ev.booking_code || ev.kode_event}</span>
                        {ev.booking_tier === 'VIP' && (
                          <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black">
                            ⭐ VIP
                          </span>
                        )}
                      </div>
                      <div className="font-semibold">{ev.event_start_date}</div>
                      <div className="text-[11px] text-amber-700 dark:text-amber-400 font-bold">
                        {ev.slot_code} ({ev.event_start_time}–{ev.event_end_time} WIB)
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {ev.visitor_org_name || ev.nama_event}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {ev.visitor_origin_city ? `${ev.visitor_origin_city}` : ''}
                        {ev.vehicle_type ? ` • ${ev.vehicle_type} (${ev.vehicle_count} unit)` : ''}
                      </div>
                      {ev.package_name && (
                        <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                          {ev.package_name}
                          {ev.estimated_package_total > 0 ? ` (${formatCurrency(ev.estimated_package_total)})` : ''}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{ev.visitor_contact_name || '-'}</div>
                      <div className="font-mono text-emerald-700 dark:text-emerald-400 font-bold">
                        {ev.visitor_phone || '-'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-extrabold tabular-nums">{ev.visitor_count} org</td>
                    <td className="px-4 py-3">
                      {ev.pic_name ? (
                        <span className="font-semibold text-indigo-700 dark:text-indigo-300">{ev.pic_name}</span>
                      ) : (
                        <span className="text-slate-400 italic">Belum ditugaskan</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedEvent(ev)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 px-3.5 py-2 font-extrabold shadow-xs"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" /> Tinjau &amp; Setujui SPV
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: Finance Payment Verification Queue */}
      {tab === 'payments' && (
        <EventFinancePaymentQueueTab
          onFeedback={handlePanelFeedback}
          onUpdated={() => {
            void calQ.refetch();
            void pendingQ.refetch();
            void pendingPaymentsQ.refetch();
            void packagesQ.refetch();
          }}
        />
      )}

      {/* TAB 4: Operational Days, Slot Templates, Paket (Reguler/VIP) & Blackout */}
      {tab === 'slots' && (
        <div className="space-y-6 text-xs">
          <SchedulePolicyPanel onFeedback={handlePanelFeedback} />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={handleSaveSlot}
              className={editModeFormCardClass(slotForm.slot_id > 0, 'lg:col-span-5 h-fit')}
            >
              <EditModeBanner
                isEditing={slotForm.slot_id > 0}
                itemLabel={slotForm.slot_id > 0 ? `${slotForm.slot_code} — ${slotForm.slot_label}` : undefined}
                createTitle="Tambah Template Sesi Wisata Quran"
                createIcon={<Clock className="h-4 w-4 text-emerald-600 shrink-0" />}
                onCancelEdit={() =>
                  setSlotForm({
                    slot_id: 0,
                    slot_code: '',
                    slot_label: '',
                    slot_type: 'REGULAR',
                    start_time: '09:00',
                    end_time: '11:30',
                    min_participants: '30',
                    max_participants: '150',
                    active_days: [],
                    sort_order: String(slots.length + 1),
                    is_active: true,
                  })
                }
              />
              <div className="grid grid-cols-3 gap-2">
                <SystemAutoCodeField
                  label="Kode Sesi"
                  code={slotForm.slot_code}
                  isEditing={slotForm.slot_id > 0}
                  formatExample={slotForm.slot_type === 'NIGHT' ? 'SESI_MLM_1' : 'SESI_1'}
                />
                <div>
                  <label className="font-bold text-slate-600 dark:text-slate-300">Min. Pax</label>
                  <input
                    type="number"
                    min={1}
                    value={slotForm.min_participants}
                    onChange={(e) => setSlotForm((p) => ({ ...p, min_participants: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-bold text-right"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 dark:text-slate-300">Maks. Pax</label>
                  <input
                    type="number"
                    min={1}
                    value={slotForm.max_participants}
                    onChange={(e) => setSlotForm((p) => ({ ...p, max_participants: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-bold text-right"
                  />
                </div>
              </div>
              <div>
                <label className="font-bold text-slate-600 dark:text-slate-300">Label Tampil di Landing Page *</label>
                <input
                  required
                  value={slotForm.slot_label}
                  onChange={(e) => setSlotForm((p) => ({ ...p, slot_label: e.target.value }))}
                  placeholder="Sesi 1 — Pagi (08:30 - 11:00 WIB)"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="font-bold text-slate-600 dark:text-slate-300">Jam Mulai *</label>
                  <input
                    type="time"
                    required
                    value={slotForm.start_time}
                    onChange={(e) => setSlotForm((p) => ({ ...p, start_time: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 dark:text-slate-300">Jam Selesai *</label>
                  <input
                    type="time"
                    required
                    value={slotForm.end_time}
                    onChange={(e) => setSlotForm((p) => ({ ...p, end_time: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 dark:text-slate-300">Urutan</label>
                  <input
                    type="number"
                    min={1}
                    value={slotForm.sort_order}
                    onChange={(e) => setSlotForm((p) => ({ ...p, sort_order: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold text-slate-600 dark:text-slate-300">Jenis Sesi</label>
                  <select
                    value={slotForm.slot_type}
                    onChange={(e) => setSlotForm((p) => ({ ...p, slot_type: e.target.value as 'REGULAR' | 'NIGHT' }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-semibold"
                  >
                    <option value="REGULAR">Reguler (Pagi / Siang / Sore)</option>
                    <option value="NIGHT">Sesi Malam (Night Tour)</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-600 dark:text-slate-300">Hari Khusus Sesi (opsional)</label>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {WEEKDAY_OPTIONS.map((w) => {
                      const on = slotForm.active_days.includes(w.code);
                      return (
                        <button
                          key={`sl-day-${w.code}`}
                          type="button"
                          onClick={() =>
                            setSlotForm((p) => ({
                              ...p,
                              active_days: on ? p.active_days.filter((x) => x !== w.code) : [...p.active_days, w.code],
                            }))
                          }
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                            on
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-500'
                          }`}
                        >
                          {w.short}
                        </button>
                      );
                    })}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Kosong = otomatis ikuti Hari Operasional Global di atas.
                  </div>
                </div>
              </div>
              <EventPackageSKUPicker
                kodePaket={pkgForm.kode_paket}
                onKodePaketChange={(val) => setPkgForm((p) => ({ ...p, kode_paket: val }))}
                items={pkgForm.items}
                onItemsChange={(rows) => setPkgForm((p) => ({ ...p, items: rows }))}
              />
              <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={slotForm.is_active}
                  onChange={(e) => setSlotForm((p) => ({ ...p, is_active: e.target.checked }))}
                />
                Aktif &amp; Tampilkan di Landing Page Publik
              </label>
              <button
                type="submit"
                disabled={slotSaving}
                className={`w-full rounded-xl disabled:opacity-50 py-2.5 font-extrabold transition ${editModeSubmitButtonClass(
                  slotForm.slot_id > 0,
                  'bg-emerald-600 hover:bg-emerald-700 text-white',
                )}`}
              >
                {slotSaving
                  ? 'Menyimpan...'
                  : slotForm.slot_id > 0
                    ? 'Simpan Perubahan Sesi'
                    : 'Simpan Template Sesi Baru'}
              </button>
            </form>

            <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-extrabold text-sm">
                Daftar Sesi Wisata Quran Terpublikasi ({slots.length})
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {slots.map((sl) => {
                  const isEditingThisSlot = slotForm.slot_id === sl.slot_id;
                  return (
                  <div
                    key={sl.slot_id}
                    className={editModeRowHighlightClass(
                      isEditingThisSlot,
                      'px-4 py-3 flex items-center justify-between gap-3 transition',
                    )}
                  >
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                          {sl.slot_code}
                        </span>
                        {sl.slot_type === 'NIGHT' && (
                          <span className="px-1.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-black">
                            MALAM
                          </span>
                        )}
                        <span className={!sl.is_active ? 'line-through text-slate-400' : ''}>{sl.slot_label}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {sl.start_time} – {sl.end_time} WIB • Min {sl.min_participants || 30} – Maks {sl.max_participants} peserta •{' '}
                        {sl.active_days && sl.active_days.length > 0
                          ? `Khusus: ${sl.active_days.join(', ')}`
                          : 'Ikuti Hari Operasional'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleSlotActive(sl)}
                        className={`rounded-full px-2.5 py-1 text-[10px] font-extrabold ${
                          sl.is_active
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-slate-200'
                            : 'bg-slate-200 text-slate-600 hover:bg-emerald-100 hover:text-emerald-800'
                        }`}
                      >
                        {sl.is_active ? 'AKTIF' : 'NONAKTIF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEditSlot(sl)}
                        className={`rounded-lg border px-3 py-1.5 font-bold transition ${
                          isEditingThisSlot
                            ? 'border-amber-500 bg-amber-500 text-slate-950 shadow-xs'
                            : 'border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {isEditingThisSlot ? 'Sedang Diedit' : 'Edit'}
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Master Paket Mushaf Wisata Quran */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={handleSavePackage}
              className={editModeFormCardClass(pkgForm.package_id > 0, 'lg:col-span-5 h-fit')}
            >
              <EditModeBanner
                isEditing={pkgForm.package_id > 0}
                itemLabel={pkgForm.package_id > 0 ? `${pkgForm.package_code} — ${pkgForm.package_name}` : undefined}
                createTitle="Tambah Paket Mushaf Wisata Quran"
                createIcon={<Gift className="h-4 w-4 text-indigo-600 shrink-0" />}
                onCancelEdit={() =>
                  setPkgForm({
                    package_id: 0,
                    package_code: '',
                    package_name: '',
                    description: '',
                    price_per_pax: '0',
                    package_tier: 'REGULAR',
                    sort_order: String(packages.length + 1),
                    is_available: true,
                    kode_paket: '',
                    items: [],
                  })
                }
              />
              <div className="grid grid-cols-3 gap-2">
                <SystemAutoCodeField
                  label="Kode Paket"
                  code={pkgForm.package_code}
                  isEditing={pkgForm.package_id > 0}
                  formatExample={
                    pkgForm.package_tier === 'VIP'
                      ? 'PKT-VIP-001'
                      : pkgForm.package_tier === 'ALL'
                        ? 'PKT-ALL-001'
                        : 'PKT-REG-001'
                  }
                />
                <div>
                  <label className="font-bold text-slate-600 dark:text-slate-300">Tier Paket</label>
                  <select
                    value={pkgForm.package_tier}
                    onChange={(e) =>
                      setPkgForm((p) => ({ ...p, package_tier: e.target.value as 'REGULAR' | 'VIP' | 'ALL' }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-2 font-bold"
                  >
                    <option value="REGULAR">Reguler</option>
                    <option value="VIP">Khusus VIP</option>
                    <option value="ALL">Reguler &amp; VIP</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-600 dark:text-slate-300">Harga / Pax (Rp)</label>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={pkgForm.price_per_pax}
                    onChange={(e) => setPkgForm((p) => ({ ...p, price_per_pax: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-bold text-right"
                  />
                </div>
              </div>
              <div>
                <label className="font-bold text-slate-600 dark:text-slate-300">Nama Paket *</label>
                <input
                  required
                  value={pkgForm.package_name}
                  onChange={(e) => setPkgForm((p) => ({ ...p, package_name: e.target.value }))}
                  placeholder="Paket 100K/pax (Mushaf Tikrar/Al-Hifz A5)"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-12 gap-2.5">
                <div className="col-span-9">
                  <label className="font-bold text-slate-600 dark:text-slate-300">Keterangan Paket</label>
                  <input
                    value={pkgForm.description}
                    onChange={(e) => setPkgForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Rincian mushaf / bonus dalam paket..."
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  />
                </div>
                <div className="col-span-3">
                  <label className="font-bold text-slate-600 dark:text-slate-300">Urutan</label>
                  <input
                    type="number"
                    min={1}
                    value={pkgForm.sort_order}
                    onChange={(e) => setPkgForm((p) => ({ ...p, sort_order: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-right font-bold"
                  />
                </div>
              </div>
              <EventPackageSKUPicker
                kodePaket={pkgForm.kode_paket}
                onKodePaketChange={(val) => setPkgForm((p) => ({ ...p, kode_paket: val }))}
                items={pkgForm.items}
                onItemsChange={(rows) => setPkgForm((p) => ({ ...p, items: rows }))}
              />
              <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={pkgForm.is_available}
                  onChange={(e) => setPkgForm((p) => ({ ...p, is_available: e.target.checked }))}
                />
                Stok Tersedia (hilangkan centang untuk menandai HABIS di Landing Page)
              </label>
              <button
                type="submit"
                disabled={pkgSaving}
                className={`w-full rounded-xl disabled:opacity-50 py-2.5 font-extrabold transition ${editModeSubmitButtonClass(
                  pkgForm.package_id > 0,
                  'bg-indigo-600 hover:bg-indigo-700 text-white',
                )}`}
              >
                {pkgSaving
                  ? 'Menyimpan...'
                  : pkgForm.package_id > 0
                    ? 'Simpan Perubahan Paket'
                    : 'Simpan Paket Wisata Quran Baru'}
              </button>
            </form>

            <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 font-extrabold text-sm">
                Daftar Paket Mushaf Wisata Quran ({packages.length})
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {packages.map((pkg) => {
                  const isEditingThisPkg = pkgForm.package_id === pkg.package_id;
                  return (
                  <div
                    key={pkg.package_id}
                    className={editModeRowHighlightClass(
                      isEditingThisPkg,
                      'px-4 py-3 flex items-center justify-between gap-3 transition',
                    )}
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                          {pkg.package_code}
                        </span>
                        {pkg.package_tier === 'VIP' ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black">
                            ⭐ VIP
                          </span>
                        ) : pkg.package_tier === 'ALL' ? (
                          <span className="px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 text-[10px] font-bold">
                            REGULER + VIP
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold">
                            REGULER
                          </span>
                        )}
                        <span className={!pkg.is_available ? 'line-through text-slate-400' : ''}>
                          {pkg.package_name}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                        <span>
                          {pkg.price_per_pax > 0 ? `${formatCurrency(pkg.price_per_pax)} / pax` : 'Tanpa biaya paket'}
                        </span>
                        {pkg.available_pax_capacity != null && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              pkg.available_pax_capacity > 0
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                          >
                            Kapasitas Stok: {pkg.available_pax_capacity} pax
                          </span>
                        )}
                        {(pkg.items?.length ?? 0) > 0 && (
                          <span className="text-[10px] text-indigo-600 font-semibold">
                            {pkg.items?.length} SKU terhubung
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleTogglePackageAvail(pkg)}
                        className={`rounded-full px-2.5 py-1 text-[10px] font-extrabold ${
                          pkg.is_available
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-rose-100 hover:text-rose-700'
                            : 'bg-rose-100 text-rose-700 hover:bg-emerald-100 hover:text-emerald-800'
                        }`}
                      >
                        {pkg.is_available ? 'TERSEDIA' : 'HABIS'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPkgForm({
                            package_id: pkg.package_id,
                            package_code: pkg.package_code,
                            package_name: pkg.package_name,
                            description: pkg.description ?? '',
                            price_per_pax: String(pkg.price_per_pax),
                            package_tier: (pkg.package_tier === 'VIP' || pkg.package_tier === 'ALL' ? pkg.package_tier : 'REGULAR'),
                            sort_order: String(pkg.sort_order),
                            is_available: pkg.is_available,
                            kode_paket: pkg.kode_paket ?? '',
                            items: (pkg.items ?? []).map((it) => ({
                              kode_produk: it.kode_produk,
                              nama_produk: it.nama_produk,
                              qty_per_pax: it.qty_per_pax,
                            })),
                          })
                        }
                        className={`rounded-lg border px-2.5 py-1 font-bold transition ${
                          isEditingThisPkg
                            ? 'border-amber-500 bg-amber-500 text-slate-950 shadow-xs'
                            : 'border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {isEditingThisPkg ? 'Sedang Diedit' : 'Edit'}
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Master Kategori Rombongan / Komunitas */}
          <VisitorCategoriesManager onFeedback={handlePanelFeedback} />

          {/* Blackout Dates Panel */}
          <EventBlackoutsPanel
            blackouts={allBlackouts}
            slots={slots}
            onChanged={() => {
              void blackoutsQ.refetch();
              void allBlackoutsQ.refetch();
            }}
            onFeedback={handlePanelFeedback}
          />
        </div>
      )}

      {/* TAB 4: CMS Konten Landing Page Wisata Quran */}
      {tab === 'cms' && (
        <WisataQuranCMSTab promos={promoCalItems} onFeedback={handlePanelFeedback} />
      )}

      {/* Modal Tambah Event Manual (Wisata Quran / Kunjungan / Bazaar) */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <div className="font-extrabold text-sm flex items-center gap-2">
                <Plus className="h-4 w-4 text-emerald-400" /> Tambah Jadwal Event ke Kalender
              </div>
              <button type="button" onClick={() => setCreateOpen(false)} className="p-1 hover:bg-slate-800 rounded">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateManualEvent} className="p-5 overflow-y-auto space-y-3 text-xs">
              <SystemAutoCodeField
                label="Kode Event / Reservasi"
                isEditing={false}
                formatExample={`${
                  EVENT_CATEGORY_OPTIONS.find((o) => o.value === evCategory)?.codePrefix || 'EVT'
                }-${(evStartDate || todayWIB()).replace(/-/g, '')}-XXXXXX`}
              />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-600 dark:text-slate-300">Tipe / Kategori Event *</label>
                  <select
                    value={evCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value as EventCategory;
                      const meta = EVENT_CATEGORY_OPTIONS.find((o) => o.value === nextCat);
                      setEvCategory(nextCat);
                      setEvAllDay(meta ? meta.defaultAllDay : false);
                      if (meta && !meta.isVisit && evLocation === 'Galeri & Percetakan Syaamil Quran') {
                        setEvLocation('');
                      } else if (meta?.isVisit && !evLocation) {
                        setEvLocation('Galeri & Percetakan Syaamil Quran');
                      }
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-bold"
                  >
                    {EVENT_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-600 dark:text-slate-300">PIC Pendamping</label>
                  <select
                    value={evPicId}
                    onChange={(e) => setEvPicId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  >
                    <option value="">-- Opsional --</option>
                    {pics.map((p) => (
                      <option key={p.sales_id} value={p.sales_id}>
                        {p.nama_pic} ({p.pic_type})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-600 dark:text-slate-300">Nama Event / Acara *</label>
                <input
                  required
                  value={evName}
                  onChange={(e) => setEvName(e.target.value)}
                  placeholder="Contoh: Bazaar Ramadhan Masjid Al-Jabbar / Wisata Quran SMPIT X"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-600 dark:text-slate-300">Tanggal Mulai *</label>
                  <AppDateInput
                    required
                    value={evStartDate}
                    onChange={(val) => {
                      setEvStartDate(val);
                      if (!evEndDate || evEndDate < val) setEvEndDate(val);
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 dark:text-slate-300">Tanggal Selesai *</label>
                  <AppDateInput
                    required
                    value={evEndDate}
                    onChange={(val) => setEvEndDate(val)}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  />
                </div>
              </div>

              {evCategory === 'WISATA_QURAN' && slots.length > 0 && (
                <div>
                  <label className="font-bold text-slate-600 dark:text-slate-300">Pilih Sesi Wisata Quran</label>
                  <select
                    value={evSlotCode}
                    onChange={(e) => {
                      const code = e.target.value;
                      setEvSlotCode(code);
                      const found = slots.find((s) => s.slot_code === code);
                      if (found) {
                        setEvStartTime(found.start_time);
                        setEvEndTime(found.end_time);
                        setEvAllDay(false);
                      }
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-semibold"
                  >
                    {slots.map((s) => (
                      <option key={s.slot_id} value={s.slot_code}>
                        {s.slot_label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2.5">
                <EventPackageSKUPicker
                kodePaket={pkgForm.kode_paket}
                onKodePaketChange={(val) => setPkgForm((p) => ({ ...p, kode_paket: val }))}
                items={pkgForm.items}
                onItemsChange={(rows) => setPkgForm((p) => ({ ...p, items: rows }))}
              />
              <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                  <input type="checkbox" checked={evAllDay} onChange={(e) => setEvAllDay(e.target.checked)} />
                  Sepanjang Hari (All Day)
                </label>
                {!evAllDay && (
                  <div className="flex items-center gap-2">
                    <input
                      type="time"
                      value={evStartTime}
                      onChange={(e) => setEvStartTime(e.target.value)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                    />
                    <span>s/d</span>
                    <input
                      type="time"
                      value={evEndTime}
                      onChange={(e) => setEvEndTime(e.target.value)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                    />
                  </div>
                )}
              </div>

              {evIsVisit && (
                <div
                  className={`rounded-xl border px-3 py-2 text-[11px] flex items-start gap-2 ${
                    evScheduleConflicts.length > 0
                      ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
                      : 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                  }`}
                >
                  {evScheduleConflicts.length > 0 ? (
                    <>
                      <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-extrabold">Bentrok Jadwal / Double Booking Terdeteksi!</div>
                        <ul className="list-disc pl-4 mt-0.5 space-y-0.5">
                          {evScheduleConflicts.slice(0, 3).map((c) => (
                            <li key={c.event_id}>
                              <strong>{c.nama_event}</strong> ({c.kode_event}) — {c.event_start_date}{' '}
                              {c.is_all_day ? '(All Day)' : `${c.slot_code || ''} ${c.event_start_time}–${c.event_end_time}`}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                      <div>
                        <strong>Jadwal &amp; Sesi Tersedia</strong> — Tanggal{' '}
                        <b>{evStartDate}</b>
                        {evEndDate && evEndDate !== evStartDate ? ` s/d ${evEndDate}` : ''} (
                        {evAllDay ? 'All Day' : `${evSlotCode ? `${evSlotCode} ` : ''}${evStartTime}–${evEndTime} WIB`})
                        bebas bentrok.
                      </div>
                    </>
                  )}
                </div>
              )}

              <div>
                <label className="font-bold text-slate-600 dark:text-slate-300">Lokasi / Venue Acara</label>
                <input
                  value={evLocation}
                  onChange={(e) => setEvLocation(e.target.value)}
                  placeholder={
                    evIsVisit
                      ? 'Galeri & Percetakan Syaamil Quran'
                      : 'Hall Expo / Mall / Booth Pameran / Lokasi Bazaar'
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>

              {evIsVisit && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/40 dark:bg-emerald-950/20 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-[11px] text-emerald-800 dark:text-emerald-300">
                      Detail Rombongan Kunjungan
                    </div>
                    <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => {
                          setEvBookingTier('REGULAR');
                          if (Number(evCount) > 0 && Number(evCount) < 30) setEvCount('30');
                        }}
                        className={`px-2 py-0.5 rounded-md transition ${
                          evBookingTier !== 'VIP'
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                        }`}
                      >
                        Reguler (Min. 30)
                      </button>
                      <button
                        type="button"
                        onClick={() => setEvBookingTier('VIP')}
                        className={`px-2 py-0.5 rounded-md inline-flex items-center gap-0.5 transition ${
                          evBookingTier === 'VIP'
                            ? 'bg-amber-500 text-slate-950 font-black'
                            : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                        }`}
                      >
                        <Crown className="h-2.5 w-2.5" /> VIP (Fleksibel)
                      </button>
                    </div>
                  </div>

                  {visitorCategories.length > 0 && (
                    <div>
                      <label className="font-bold text-slate-600 dark:text-slate-300">
                        Kategori Rombongan / Komunitas
                      </label>
                      <select
                        value={evVisitorCategoryId}
                        onChange={(e) => setEvVisitorCategoryId(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-semibold"
                      >
                        <option value="">-- Pilih Kategori Rombongan / Komunitas --</option>
                        {(['PENDIDIKAN', 'KEAGAMAAN', 'KOMUNITAS_INSTANSI'] as const).map((grp) => {
                          const list = visitorCategories.filter((c) => c.category_group === grp);
                          if (list.length === 0) return null;
                          const grpLabel =
                            grp === 'PENDIDIKAN'
                              ? 'Pendidikan Formal'
                              : grp === 'KEAGAMAAN'
                                ? 'Pendidikan Islam & Keagamaan'
                                : 'Komunitas, Instansi & Umum';
                          return (
                            <optgroup key={grp} label={grpLabel}>
                              {list.map((c) => (
                                <option key={c.category_id} value={String(c.category_id)}>
                                  {c.category_name}
                                </option>
                              ))}
                            </optgroup>
                          );
                        })}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="font-bold text-slate-600 dark:text-slate-300">Instansi / Rombongan</label>
                      <input
                        value={evOrg}
                        onChange={(e) => setEvOrg(e.target.value)}
                        placeholder="Nama Sekolah / Lembaga / Mitra"
                        className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600 dark:text-slate-300">Asal Daerah</label>
                      <input
                        value={evOriginCity}
                        onChange={(e) => setEvOriginCity(e.target.value)}
                        placeholder="Kota Bandung / Kab. Garut"
                        className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="font-bold text-slate-600 dark:text-slate-300">Nama Koordinator</label>
                      <input
                        value={evContact}
                        onChange={(e) => setEvContact(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600 dark:text-slate-300">No. WhatsApp</label>
                      <input
                        value={evPhone}
                        onChange={(e) => setEvPhone(e.target.value)}
                        placeholder="0812xxx"
                        className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600 dark:text-slate-300">
                        Jml Peserta {evBookingTier !== 'VIP' && <span className="text-emerald-700">(Min. 30)</span>}
                      </label>
                      <input
                        type="number"
                        min={evBookingTier === 'VIP' ? 1 : 30}
                        value={evCount}
                        onChange={(e) => setEvCount(e.target.value)}
                        className={`mt-1 w-full rounded-xl border bg-white dark:bg-slate-800 px-3 py-2 text-right font-bold ${
                          evMinPaxViolation
                            ? 'border-rose-500 text-rose-700 dark:text-rose-300'
                            : 'border-slate-300 dark:border-slate-700'
                        }`}
                      />
                    </div>
                  </div>
                  {evMinPaxViolation && (
                    <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-2.5 py-1.5 text-[10.5px] font-bold text-rose-700 dark:text-rose-300">
                      Kunjungan Reguler minimal 30 peserta. Ubah ke mode <b>VIP (Fleksibel)</b> jika peserta kurang dari 30 orang.
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="font-bold text-slate-600 dark:text-slate-300">Email Lembaga (Opsional)</label>
                      <input
                        type="email"
                        value={evEmail}
                        onChange={(e) => setEvEmail(e.target.value)}
                        placeholder="humas@sekolah.sch.id"
                        className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600 dark:text-slate-300">Paket Mushaf Wisata Quran</label>
                      <select
                        value={evPackageCode}
                        onChange={(e) => setEvPackageCode(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-semibold"
                      >
                        <option value="">-- Tanpa Paket / Pilih Paket --</option>
                        {packages
                          .filter((p) => p.is_active && p.is_available)
                          .map((p) => (
                            <option key={p.package_code} value={p.package_code}>
                              [{p.package_code}] {p.package_name}
                              {p.price_per_pax > 0 ? ` (${formatCurrency(p.price_per_pax)}/pax)` : ''}
                            </option>
                          ))}
                      </select>
                      {evSelectedPkg && evSelectedPkg.price_per_pax > 0 && evPaxNum > 0 && (
                        <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                          Est. Paket: {formatCurrency(evSelectedPkg.price_per_pax * evPaxNum)}
                        </div>
                      )}
                    </div>
                  </div>

                  <VehicleMixInput
                    compact
                    value={evVehicleBreakdown}
                    onChange={setEvVehicleBreakdown}
                  />
                </div>
              )}

              {promoPrograms.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2">
                  <div className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Tag className="h-3.5 w-3.5 text-indigo-500" /> Tautkan Promo ke Event ({evPromoIds.length} dipilih)
                  </div>
                  <div className="max-h-28 overflow-y-auto flex flex-wrap gap-1.5">
                    {promoPrograms.map((p) => {
                      const checked = evPromoIds.includes(p.promotion_id);
                      return (
                        <button
                          key={p.promotion_id}
                          type="button"
                          onClick={() =>
                            setEvPromoIds((prev) =>
                              prev.includes(p.promotion_id)
                                ? prev.filter((id) => id !== p.promotion_id)
                                : [...prev, p.promotion_id],
                            )
                          }
                          className={`rounded-lg px-2.5 py-1 border text-[11px] font-bold transition ${
                            checked
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                          }`}
                        >
                          {checked ? '✓ ' : ''}#{p.promotion_id} {p.promotion_name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="font-bold text-slate-600 dark:text-slate-300">Catatan / Deskripsi</label>
                <textarea
                  rows={2}
                  value={evDesc}
                  onChange={(e) => setEvDesc(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-bold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={evSaving || evMinPaxViolation || evScheduleConflicts.length > 0}
                  className="rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-5 py-2 font-extrabold"
                >
                  {evSaving
                    ? 'Menyimpan...'
                    : evScheduleConflicts.length > 0
                      ? 'Jadwal Bentrok — Ubah Tanggal/Sesi'
                      : 'Simpan & Kunci di Kalender'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Approval & Penugasan PIC / SPV Event */}
      {selectedEvent && (
        <EventBookingApprovalModal
          event={selectedEvent}
          pics={pics}
          promoPrograms={promoPrograms}
          onOpenReschedule={() => {
            const ev = selectedEvent;
            setSelectedEvent(null);
            setRescheduleEvent(ev);
          }}
          onUpdated={() => {
            void calQ.refetch();
            void pendingQ.refetch();
          }}
          onClose={() => setSelectedEvent(null)}
        />
      )}

      {/* Modal Reschedule Event SPV */}
      {rescheduleEvent && (
        <EventRescheduleModal
          event={rescheduleEvent}
          slots={slots}
          onDone={() => {
            void calQ.refetch();
            void pendingQ.refetch();
          }}
          onClose={() => setRescheduleEvent(null)}
        />
      )}

      {/* Unified SYSPro Document Print Studio */}
      {PrintStudioPortal}
    </div>
  );
}
