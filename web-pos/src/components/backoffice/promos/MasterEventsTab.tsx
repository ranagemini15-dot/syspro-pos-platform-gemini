import { useMemo, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
    AlertTriangle,
    Check,
    CheckCircle2,
    Clock,
    Crown,
    Eye,
    Globe2,
    MapPin,
    Monitor,
    Plus,
    Printer,
    Users,
} from 'lucide-react';
import { backofficeApi, type EventCategory, type EventItem, type PromotionProgramRow } from '../../../lib/backofficeApi';
import { notifyCFDSignageUpdated } from '../../../lib/cfdMedia';
import { APIError } from '../../../lib/api';
import { DataGridTable } from '../../common/DataGridTable';
import {
    EditModeBanner,
    SystemAutoCodeField,
    editModeFormCardClass,
    editModeSubmitButtonClass,
} from '../../common/EditModeBanner';
import { formatCurrency } from '../../../lib/format';
import { type DataGridColumn, useDataGrid } from '../../../hooks/useDataGrid';
import { useDocumentPrintStudio } from '../../../hooks/useDocumentPrintStudio';
import { useAuthStore } from '../../../store/authStore';
import { useBrandingStore } from '../../../store/brandingStore';
import {
    EVENT_CATEGORY_OPTIONS,
    categoryBadgeStyle,
    isVisitEventCategory,
} from '../../events/EventCalendarGrid';
import { buildEventGASecurityScheduleDoc } from '../../events/eventPrintDocs';
import {
    VehicleMixInput,
    parseVehicleMixFromLegacy,
    summarizeVehicleMix,
    type EventVehicleItem,
} from '../../events/VehicleMixInput';
import { EventDetailModal } from './EventDetailModal';
import { OmnichannelPublishBox } from './OmnichannelPublishBox';
import {
    EVENT_TIME_PRESETS,
    dateOnly,
    isEventOngoing,
    timeHHMM,
    todayStr,
    type ExtendedPICOption,
    type TabKey,
} from './promoHelpers';

interface MasterEventsTabProps {
    eventsList: EventItem[];
    promoPrograms: PromotionProgramRow[];
    picOptions: ExtendedPICOption[];
    onSwitchTab: (tab: TabKey) => void;
    onSaved: () => void;
    onFeedback: (err: string | null, ok: string | null) => void;
}

const createInitialEventForm = () => ({
    event_id: 0,
    kode_event: '',
    nama_event: '',
    event_category: 'PAMERAN' as EventCategory,
    booking_tier: 'REGULAR' as 'REGULAR' | 'VIP',
    slot_code: '',
    location_name: '',
    event_desc: '',
    event_start_date: todayStr(),
    event_end_date: todayStr(),
    is_all_day: true,
    event_start_time: '09:00',
    event_end_time: '11:30',
    event_sls_id: '',
    is_active: true,
    is_current_event: true,
    event_sls_comm_prctg: '0',
    promotion_ids: [] as number[],
    visitor_category_id: '',
    visitor_org_name: '',
    visitor_origin_city: '',
    visitor_contact_name: '',
    visitor_phone: '',
    visitor_email: '',
    visitor_count: '30',
    vehicle_breakdown: [{ type: 'Bus Pariwisata', count: 1 }] as EventVehicleItem[],
    package_code: '',
    is_public_published: false,
    show_on_cfd: false,
    public_badge: '',
    public_summary: '',
    public_banner_url: '',
});

export function MasterEventsTab({
    eventsList,
    promoPrograms,
    picOptions,
    onSwitchTab,
    onSaved,
    onFeedback,
}: MasterEventsTabProps) {
    const user = useAuthStore((s) => s.user);
    const branding = useBrandingStore((s) => s.branding);
    const { openPrintStudio, PrintStudioPortal } = useDocumentPrintStudio();
    const [eventForm, setEventForm] = useState(createInitialEventForm);
    const [categoryFilter, setCategoryFilter] = useState<'ALL' | EventCategory>('ALL');
    const [tierFilter, setTierFilter] = useState<'ALL' | 'REGULAR' | 'VIP'>('ALL');
    const [detailEvent, setDetailEvent] = useState<EventItem | null>(null);

    const visitorCategoriesQ = useQuery({
        queryKey: ['bo-visitor-categories'],
        queryFn: backofficeApi.listVisitorCategories,
        staleTime: 60_000,
    });
    const visitorCategories = useMemo(
        () => (visitorCategoriesQ.data?.items ?? []).filter((c) => c.is_active),
        [visitorCategoriesQ.data],
    );

    const slotTemplatesQ = useQuery({
        queryKey: ['bo-event-slots', 'WISATA_QURAN'],
        queryFn: () => backofficeApi.listEventSlots('WISATA_QURAN'),
        staleTime: 60_000,
    });
    const slotTemplates = useMemo(
        () => (slotTemplatesQ.data?.items ?? []).filter((s) => s.is_active),
        [slotTemplatesQ.data],
    );

    const eventPackagesQ = useQuery({
        queryKey: ['bo-event-packages', 'WISATA_QURAN'],
        queryFn: () => backofficeApi.listEventPackages('WISATA_QURAN'),
        staleTime: 60_000,
    });
    const eventPackages = useMemo(
        () => (eventPackagesQ.data?.items ?? []).filter((p) => p.is_active && p.is_available),
        [eventPackagesQ.data],
    );
    const selectedEventPackage = useMemo(
        () => eventPackages.find((p) => p.package_code === eventForm.package_code) ?? null,
        [eventPackages, eventForm.package_code],
    );

    const selectedCategoryMeta = useMemo(
        () =>
            EVENT_CATEGORY_OPTIONS.find((opt) => opt.value === eventForm.event_category) ??
            EVENT_CATEGORY_OPTIONS[0],
        [eventForm.event_category],
    );
    const isVisitForm = isVisitEventCategory(eventForm.event_category);
    const isVIPTier = eventForm.booking_tier === 'VIP';
    const paxNumber = Math.max(0, Math.floor(Number(eventForm.visitor_count) || 0));
    const minPaxViolation = isVisitForm && !isVIPTier && paxNumber > 0 && paxNumber < 30;

    // Live double-booking detector against existing visit events on overlapping date & session/time
    const scheduleConflicts = useMemo(() => {
        if (!isVisitForm || !eventForm.is_active || !eventForm.event_start_date) return [];
        const newStart = eventForm.event_start_date;
        const newEnd = eventForm.event_end_date || newStart;
        const newSlot = eventForm.slot_code.trim().toUpperCase();
        const newST = eventForm.is_all_day ? '' : eventForm.event_start_time;
        const newET = eventForm.is_all_day ? '' : eventForm.event_end_time;

        return eventsList.filter((ev) => {
            if (ev.event_id === eventForm.event_id) return false;
            if (!isVisitEventCategory(ev.event_category)) return false;
            const st = (ev.approval_status ?? 'APPROVED').toUpperCase();
            if (st === 'REJECTED' || st === 'CANCELLED') return false;
            const activeApproved = st === 'APPROVED' && ev.is_active !== false && !ev.event_closed_at;
            const activePending = st === 'PENDING_CONFIRMATION';
            if (!activeApproved && !activePending) return false;

            const evStart = dateOnly(ev.event_start_date);
            const evEnd = dateOnly(ev.event_end_date) || evStart;
            if (!evStart || evStart > newEnd || evEnd < newStart) return false;

            if (eventForm.is_all_day || ev.is_all_day !== false) return true;
            const evSlot = (ev.slot_code ?? '').trim().toUpperCase();
            if (newSlot && evSlot && newSlot === evSlot) return true;
            const evST = timeHHMM(ev.event_start_time);
            const evET = timeHHMM(ev.event_end_time);
            if (newST && newET && evST && evET && evST < newET && evET > newST) return true;
            return false;
        });
    }, [
        eventsList,
        isVisitForm,
        eventForm.is_active,
        eventForm.event_id,
        eventForm.event_start_date,
        eventForm.event_end_date,
        eventForm.is_all_day,
        eventForm.slot_code,
        eventForm.event_start_time,
        eventForm.event_end_time,
    ]);

    const categoryCounts = useMemo(() => {
        const counts: Record<string, number> = { ALL: eventsList.length };
        for (const opt of EVENT_CATEGORY_OPTIONS) counts[opt.value] = 0;
        for (const ev of eventsList) {
            const c = (ev.event_category || 'KUNJUNGAN').toUpperCase();
            counts[c] = (counts[c] ?? 0) + 1;
        }
        return counts;
    }, [eventsList]);

    const categoryFilteredEvents = useMemo(() => {
        if (categoryFilter === 'ALL') return eventsList;
        return eventsList.filter((ev) => (ev.event_category || 'KUNJUNGAN').toUpperCase() === categoryFilter);
    }, [eventsList, categoryFilter]);

    const tierCounts = useMemo(() => {
        let regular = 0;
        let vip = 0;
        for (const ev of categoryFilteredEvents) {
            if ((ev.booking_tier || 'REGULAR').toUpperCase() === 'VIP') vip++;
            else regular++;
        }
        return { all: categoryFilteredEvents.length, regular, vip };
    }, [categoryFilteredEvents]);

    const filteredEvents = useMemo(() => {
        if (tierFilter === 'ALL') return categoryFilteredEvents;
        return categoryFilteredEvents.filter((ev) => {
            const t = (ev.booking_tier || 'REGULAR').toUpperCase();
            return tierFilter === 'VIP' ? t === 'VIP' : t !== 'VIP';
        });
    }, [categoryFilteredEvents, tierFilter]);

    const promoNameById = useMemo(() => {
        const m = new Map<number, string>();
        for (const p of promoPrograms) {
            m.set(p.promotion_id, p.promotion_name);
        }
        return m;
    }, [promoPrograms]);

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
        onFeedback(null, null);
        const normalizedCat = (
            EVENT_CATEGORY_OPTIONS.some((o) => o.value === (ev.event_category || '').toUpperCase())
                ? (ev.event_category || '').toUpperCase()
                : 'KUNJUNGAN'
        ) as EventCategory;
        setEventForm({
            event_id: ev.event_id,
            kode_event: ev.kode_event,
            nama_event: ev.nama_event,
            event_category: normalizedCat,
            booking_tier: (ev.booking_tier ?? '').toUpperCase() === 'VIP' ? 'VIP' : 'REGULAR',
            slot_code: ev.slot_code ?? '',
            location_name: ev.location_name ?? '',
            event_desc: ev.event_desc ?? '',
            event_start_date: dateOnly(ev.event_start_date) || todayStr(),
            event_end_date: dateOnly(ev.event_end_date) || dateOnly(ev.event_start_date) || todayStr(),
            is_all_day: ev.is_all_day !== false,
            event_start_time: timeHHMM(ev.event_start_time) || '09:00',
            event_end_time: timeHHMM(ev.event_end_time) || '11:30',
            event_sls_id: ev.event_sls_id ? String(ev.event_sls_id) : '',
            is_active: ev.is_active !== false && !ev.event_closed_at,
            is_current_event: ev.is_current_event,
            event_sls_comm_prctg: String(ev.event_sls_comm_prctg ?? 0),
            promotion_ids: ev.promotion_ids ?? [],
            visitor_category_id: ev.visitor_category_id ? String(ev.visitor_category_id) : '',
            visitor_org_name: ev.visitor_org_name ?? '',
            visitor_origin_city: ev.visitor_origin_city ?? '',
            visitor_contact_name: ev.visitor_contact_name ?? '',
            visitor_phone: ev.visitor_phone ?? '',
            visitor_email: ev.visitor_email ?? '',
            visitor_count: String(ev.visitor_count ?? 0),
            vehicle_breakdown: parseVehicleMixFromLegacy(ev.vehicle_type, ev.vehicle_count, ev.vehicle_breakdown),
            package_code: ev.package_code ?? '',
            is_public_published: Boolean(ev.is_public_published),
            show_on_cfd: Boolean(ev.show_on_cfd),
            public_badge: ev.public_badge ?? '',
            public_summary: ev.public_summary ?? '',
            public_banner_url: ev.public_banner_url ?? '',
        });
    };

    const handleToggleEventActive = async (ev: EventItem) => {
        onFeedback(null, null);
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
            notifyCFDSignageUpdated();
            onFeedback(
                null,
                !currentlyActive
                    ? `Event "${ev.nama_event}" berhasil diaktifkan kembali.`
                    : `Event "${ev.nama_event}" dibatalkan/dinonaktifkan — seluruh promo di dalamnya ikut berhenti.`,
            );
            onSaved();
        } catch (err) {
            onFeedback(err instanceof APIError ? err.message : 'Gagal mengubah status event.', null);
        }
    };

    const handleCreateEvent = async (e: FormEvent) => {
        e.preventDefault();
        onFeedback(null, null);

        if (!eventForm.event_start_date || !eventForm.event_end_date) {
            onFeedback('Tanggal mulai dan tanggal berakhir Event wajib diisi (batas jadwal mutlak).', null);
            return;
        }
        if (eventForm.event_end_date < eventForm.event_start_date) {
            onFeedback('Tanggal berakhir Event tidak boleh sebelum tanggal mulai.', null);
            return;
        }
        if (!eventForm.is_all_day && eventForm.event_end_time <= eventForm.event_start_time) {
            onFeedback('Jam selesai sesi harus lebih besar dari jam mulai.', null);
            return;
        }
        if (minPaxViolation) {
            onFeedback('Jumlah peserta kunjungan minimal 30 orang (kecuali memilih tipe layanan VIP).', null);
            return;
        }
        if (scheduleConflicts.length > 0) {
            const first = scheduleConflicts[0];
            onFeedback(
                `Jadwal bentrok dengan "${first.nama_event}" (${first.kode_event}). Silakan ubah tanggal atau sesi jam agar tidak terjadi double booking.`,
                null,
            );
            return;
        }

        const vehSummary = isVisitForm
            ? summarizeVehicleMix(eventForm.vehicle_breakdown)
            : { summary: '', totalCount: 0 };

        try {
            const isEdit = eventForm.event_id > 0;
            await backofficeApi.createEvent({
                event_id: eventForm.event_id || undefined,
                kode_event: eventForm.kode_event.trim(),
                nama_event: eventForm.nama_event.trim(),
                event_category: eventForm.event_category,
                booking_tier: isVisitForm ? eventForm.booking_tier : 'REGULAR',
                slot_code: !eventForm.is_all_day ? eventForm.slot_code.trim() : '',
                location_name: eventForm.location_name.trim(),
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
                visitor_category_id:
                    isVisitForm && Number(eventForm.visitor_category_id) > 0
                        ? Number(eventForm.visitor_category_id)
                        : null,
                visitor_org_name: isVisitForm ? eventForm.visitor_org_name.trim() : '',
                visitor_origin_city: isVisitForm ? eventForm.visitor_origin_city.trim() : '',
                visitor_contact_name: isVisitForm ? eventForm.visitor_contact_name.trim() : '',
                visitor_phone: isVisitForm ? eventForm.visitor_phone.trim() : '',
                visitor_email: isVisitForm ? eventForm.visitor_email.trim() : '',
                visitor_count: isVisitForm ? paxNumber : 0,
                vehicle_type: vehSummary.summary,
                vehicle_count: vehSummary.totalCount,
                vehicle_breakdown: isVisitForm
                    ? eventForm.vehicle_breakdown.filter((v) => v.type.trim() && v.count > 0)
                    : [],
                package_code: isVisitForm ? eventForm.package_code : '',
                package_name: isVisitForm && selectedEventPackage ? selectedEventPackage.package_name : '',
                package_price_per_pax: isVisitForm && selectedEventPackage ? selectedEventPackage.price_per_pax : 0,
                is_public_published: eventForm.is_public_published,
                show_on_cfd: eventForm.show_on_cfd,
                public_badge: eventForm.public_badge.trim(),
                public_summary: eventForm.public_summary.trim(),
                public_banner_url: eventForm.public_banner_url.trim(),
            });
            notifyCFDSignageUpdated();
            setEventForm(createInitialEventForm());
            onFeedback(
                null,
                isEdit
                    ? 'Perubahan Master Event berhasil disimpan.'
                    : 'Master Event berhasil dibuat dan ditautkan ke promo terpilih.',
            );
            onSaved();
        } catch (err) {
            onFeedback(err instanceof APIError ? err.message : 'Gagal menyimpan event.', null);
        }
    };

    const eventColumns = useMemo<DataGridColumn<EventItem>[]>(
        () => [
            {
                key: 'nama_event',
                header: 'Event, Tipe & PIC',
                accessor: (ev) =>
                    `${ev.nama_event} ${ev.kode_event} ${ev.event_category ?? ''} ${ev.booking_tier ?? ''} ${ev.visitor_category_name ?? ''} ${ev.source_channel ?? ''} ${ev.location_name ?? ''} ${ev.pic_name ?? ''}`,
                render: (ev) => {
                    const activeFlag = ev.is_active !== false && !ev.event_closed_at;
                    const catBadge = categoryBadgeStyle(ev.event_category);
                    const isLP = (ev.source_channel ?? '').toUpperCase() === 'PUBLIC_LP';
                    const isVisitRow = isVisitEventCategory(ev.event_category);
                    const isVipRow = (ev.booking_tier ?? '').toUpperCase() === 'VIP';
                    return (
                        <div>
                            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                                <span>{ev.nama_event}</span>
                                <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-extrabold border ${catBadge.cls}`}>
                                    {catBadge.label}
                                </span>
                                {isVisitRow && (
                                    isVipRow ? (
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-black bg-amber-400 text-slate-950">
                                            <Crown className="w-2.5 h-2.5" /> VIP
                                        </span>
                                    ) : (
                                        <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                            Reguler
                                        </span>
                                    )
                                )}
                                {ev.visitor_category_name && (
                                    <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-sky-100 dark:bg-sky-950/70 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                                        {ev.visitor_category_name}
                                    </span>
                                )}
                                {isLP && (
                                    <span
                                        title="Dibuat dari Kalender Publik (/wisata-quran)"
                                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800"
                                    >
                                        <Globe2 className="w-2.5 h-2.5" /> LP Publik
                                    </span>
                                )}
                                {ev.is_live_now && (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-extrabold">
                                        LIVE
                                    </span>
                                )}
                                {ev.is_public_published && !isLP && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-300">
                                        <Globe2 className="w-2.5 h-2.5" /> LP
                                    </span>
                                )}
                                {ev.show_on_cfd && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                                        <Monitor className="w-2.5 h-2.5" /> CFD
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
                                {ev.location_name && (
                                    <span className="font-sans text-slate-500 dark:text-slate-400">
                                        {' '}
                                        • {ev.location_name}
                                    </span>
                                )}
                            </div>
                            {!activeFlag && ev.cancel_reason && (
                                <div className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5">
                                    Alasan: {ev.cancel_reason}
                                </div>
                            )}
                        </div>
                    );
                },
            },
            {
                key: 'event_start_date',
                header: 'Tanggal & Jam Sesi',
                accessor: (ev) => {
                    const start = dateOnly(ev.event_start_date) || '-';
                    const end = dateOnly(ev.event_end_date) || '-';
                    return start === end ? start : `${start} s/d ${end}`;
                },
                render: (ev) => {
                    const start = dateOnly(ev.event_start_date) || '-';
                    const end = dateOnly(ev.event_end_date) || '-';
                    const sTime = timeHHMM(ev.event_start_time);
                    const eTime = timeHHMM(ev.event_end_time);
                    return (
                        <div className="font-mono text-[11px] text-slate-500 whitespace-nowrap">
                            <div>{start === end ? start : `${start} s/d ${end}`}</div>
                            <div className="text-[10px] font-sans font-semibold text-amber-700 dark:text-amber-400">
                                {ev.is_all_day === false && sTime && eTime ? `Jam ${sTime}–${eTime}` : 'All Day'}
                            </div>
                        </div>
                    );
                },
            },
            {
                key: 'promotion_ids',
                header: 'Promo Terikat',
                accessor: (ev) =>
                    (ev.promotion_ids ?? []).map((pid) => promoNameById.get(pid) ?? `Promo #${pid}`).join(', '),
                render: (ev) => {
                    const linkedIds = ev.promotion_ids ?? [];
                    return linkedIds.length === 0 ? (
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
                    );
                },
            },
            {
                key: 'event_sls_comm_prctg',
                header: 'Komisi',
                align: 'right',
                accessor: (ev) => ev.event_sls_comm_prctg ?? 0,
                render: (ev) => <span className="font-semibold tabular-nums">{ev.event_sls_comm_prctg ?? 0}%</span>,
            },
            {
                key: '_actions',
                header: 'Status & Aksi',
                align: 'right',
                sortable: false,
                filterable: false,
                render: (ev) => {
                    const activeFlag = ev.is_active !== false && !ev.event_closed_at;
                    const ongoing = isEventOngoing(ev) && activeFlag;
                    return (
                        <div className="inline-flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                            <button
                                type="button"
                                onClick={() => setDetailEvent(ev)}
                                title="Lihat detail lengkap event"
                                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 px-2 py-1 text-[10px] font-bold hover:bg-indigo-100 dark:hover:bg-indigo-900"
                            >
                                <Eye className="h-3 w-3" /> Detail
                            </button>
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
                                    activeFlag ? 'Klik untuk nonaktifkan / batalkan event' : 'Klik untuk aktifkan kembali'
                                }
                                className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition ${
                                    !activeFlag
                                        ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 hover:bg-emerald-100'
                                        : ongoing
                                            ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 hover:bg-rose-100 hover:text-rose-700'
                                            : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                                }`}
                            >
                                {!activeFlag ? 'Nonaktif / Batal' : ongoing ? 'Aktif' : 'Berakhir'}
                            </button>
                        </div>
                    );
                },
            },
        ],
        [promoNameById],
    );

    const eventGrid = useDataGrid({
        rows: filteredEvents,
        columns: eventColumns,
        getRowId: (ev) => ev.event_id,
        pageSize: 50,
    });

    return (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <form
                onSubmit={handleCreateEvent}
                className={editModeFormCardClass(eventForm.event_id > 0, 'xl:col-span-5 text-xs h-fit')}
            >
                <EditModeBanner
                    isEditing={eventForm.event_id > 0}
                    itemLabel={
                        eventForm.event_id > 0
                            ? `${eventForm.kode_event} — ${eventForm.nama_event || `#${eventForm.event_id}`}`
                            : undefined
                    }
                    createTitle="Level 3: Buat Event Baru (Jadwal & Sesi Jam)"
                    createIcon={<Plus className="h-4 w-4 text-indigo-600 shrink-0" />}
                    onCancelEdit={() => setEventForm(createInitialEventForm())}
                />

                <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300">
                    <b>1 Form Adaptif (SSOT):</b> Mendukung Pameran, Bazaar, Kunjungan Wisata Qur&apos;an, Kunjungan Umum/VIP,
                    &amp; Event lainnya dalam satu jadwal terpadu. Booking dari Kalender Publik (LP) otomatis bertipe{' '}
                    <b>Wisata Qur&apos;an</b>.
                </div>

                {/* Tipe / Kategori Event Adaptif */}
                <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-300">Tipe Event *</label>
                    <select
                        value={eventForm.event_category}
                        onChange={(e) => {
                            const nextCat = e.target.value as EventCategory;
                            const meta = EVENT_CATEGORY_OPTIONS.find((o) => o.value === nextCat);
                            setEventForm((prev) => ({
                                ...prev,
                                event_category: nextCat,
                                is_all_day: prev.event_id === 0 && meta ? meta.defaultAllDay : prev.is_all_day,
                            }));
                        }}
                        className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-bold"
                    >
                        {EVENT_CATEGORY_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                                {opt.label}
                            </option>
                        ))}
                    </select>
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">{selectedCategoryMeta.hint}</p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                    <SystemAutoCodeField
                        label="Kode Event"
                        code={eventForm.kode_event}
                        isEditing={eventForm.event_id > 0}
                        formatExample={`${selectedCategoryMeta.codePrefix}-${(eventForm.event_start_date || todayStr()).replace(/-/g, '')}-XXXXXX`}
                    />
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
                    <label className="font-semibold text-slate-600 dark:text-slate-300">
                        {isVisitForm ? 'Nama Event / Rombongan Kunjungan *' : 'Nama Event / Pameran / Bazaar *'}
                    </label>
                    <input
                        required
                        value={eventForm.nama_event}
                        onChange={(e) => setEventForm({ ...eventForm, nama_event: e.target.value })}
                        placeholder={
                            isVisitForm
                                ? 'Wisata Quran SD Islam A (Sesi 1)'
                                : eventForm.event_category === 'PAMERAN'
                                    ? 'Pameran Islamic Book Fair Bandung 2026'
                                    : 'Bazaar Ramadhan Masjid Salman'
                        }
                        className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                    />
                </div>

                <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-rose-500" /> Lokasi / Venue
                    </label>
                    <input
                        value={eventForm.location_name}
                        onChange={(e) => setEventForm({ ...eventForm, location_name: e.target.value })}
                        placeholder={
                            isVisitForm
                                ? 'Galeri & Percetakan Syaamil Quran'
                                : 'Hall Expo / Mall / Booth Pameran / Lokasi Bazaar'
                        }
                        className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                    />
                </div>

                {/* Bagian Adaptif Khusus Kunjungan / Wisata Quran */}
                {isVisitForm && (
                    <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/50 dark:bg-emerald-950/20 p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="font-bold text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                                <Users className="h-3.5 w-3.5" /> Detail Rombongan Kunjungan
                            </div>
                            <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-[10px] font-bold">
                                <button
                                    type="button"
                                    onClick={() =>
                                        setEventForm((p) => ({
                                            ...p,
                                            booking_tier: 'REGULAR',
                                            visitor_count:
                                                Number(p.visitor_count) > 0 && Number(p.visitor_count) < 30
                                                    ? '30'
                                                    : p.visitor_count,
                                        }))
                                    }
                                    className={`px-2 py-0.5 rounded-md transition ${
                                        !isVIPTier ? 'bg-emerald-600 text-white' : 'text-slate-500'
                                    }`}
                                >
                                    Reguler (Min. 30)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setEventForm((p) => ({ ...p, booking_tier: 'VIP' }))}
                                    className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md transition ${
                                        isVIPTier ? 'bg-amber-500 text-slate-950' : 'text-slate-500'
                                    }`}
                                >
                                    <Crown className="h-3 w-3" /> VIP (Fleksibel)
                                </button>
                            </div>
                        </div>

                        {/* Kategori Rombongan / Komunitas (Master t_visitor_group_category) */}
                        <div>
                            <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
                                Kategori Rombongan / Komunitas
                            </label>
                            <select
                                value={eventForm.visitor_category_id}
                                onChange={(e) => setEventForm({ ...eventForm, visitor_category_id: e.target.value })}
                                className="mt-0.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-semibold"
                            >
                                <option value="">-- Pilih Kategori Rombongan (PAUD/TK, SD, MTs, Majelis, dll.) --</option>
                                {(['PENDIDIKAN', 'KEAGAMAAN', 'KOMUNITAS_INSTANSI'] as const).map((grp) => {
                                    const list = visitorCategories.filter((c) => c.category_group === grp);
                                    if (list.length === 0) return null;
                                    const grpTitle =
                                        grp === 'PENDIDIKAN'
                                            ? 'Pendidikan Formal'
                                            : grp === 'KEAGAMAAN'
                                              ? 'Pendidikan Islam & Keagamaan'
                                              : 'Komunitas, Instansi & Umum';
                                    return (
                                        <optgroup key={grp} label={grpTitle}>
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

                        <div className="grid grid-cols-2 gap-2">
                            <input
                                value={eventForm.visitor_org_name}
                                onChange={(e) => setEventForm({ ...eventForm, visitor_org_name: e.target.value })}
                                placeholder="Nama Sekolah / Lembaga"
                                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                            />
                            <input
                                value={eventForm.visitor_origin_city}
                                onChange={(e) => setEventForm({ ...eventForm, visitor_origin_city: e.target.value })}
                                placeholder="Kota Asal"
                                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                            />
                            <input
                                value={eventForm.visitor_contact_name}
                                onChange={(e) => setEventForm({ ...eventForm, visitor_contact_name: e.target.value })}
                                placeholder="Nama PIC Rombongan"
                                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                            />
                            <input
                                value={eventForm.visitor_phone}
                                onChange={(e) => setEventForm({ ...eventForm, visitor_phone: e.target.value })}
                                placeholder="No. WhatsApp (08...)"
                                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                            />
                        </div>

                        {/* Jumlah Peserta (Min 30 kecuali VIP) */}
                        <div>
                            <div className="flex items-center justify-between gap-2">
                                <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
                                    Jumlah Peserta ({isVIPTier ? 'VIP: bebas / < 30 org' : 'Minimal 30 orang'})
                                </label>
                                {minPaxViolation && (
                                    <span className="text-[10px] font-extrabold text-rose-600">
                                        Min. 30 org (atau pilih VIP)
                                    </span>
                                )}
                            </div>
                            <input
                                type="number"
                                min={isVIPTier ? 0 : 30}
                                value={eventForm.visitor_count}
                                onChange={(e) => setEventForm({ ...eventForm, visitor_count: e.target.value })}
                                className={`mt-0.5 w-full rounded-lg border bg-white dark:bg-slate-800 px-2.5 py-1.5 font-bold tabular-nums ${
                                    minPaxViolation
                                        ? 'border-rose-500 text-rose-700 dark:text-rose-300'
                                        : 'border-slate-300 dark:border-slate-700'
                                }`}
                            />
                        </div>

                        {/* Multi-Kendaraan (mis. 1 Bus Pariwisata + 3 Angkot) */}
                        <VehicleMixInput
                            compact
                            value={eventForm.vehicle_breakdown}
                            onChange={(next) => setEventForm((p) => ({ ...p, vehicle_breakdown: next }))}
                        />

                        {/* Email & Paket Mushaf Wisata Quran (sinkron dengan Kalender LP) */}
                        <div className="grid grid-cols-2 gap-2">
                            <input
                                type="email"
                                value={eventForm.visitor_email}
                                onChange={(e) => setEventForm({ ...eventForm, visitor_email: e.target.value })}
                                placeholder="Email Lembaga (opsional)"
                                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                            />
                            <select
                                value={eventForm.package_code}
                                onChange={(e) => setEventForm({ ...eventForm, package_code: e.target.value })}
                                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 font-semibold"
                            >
                                <option value="">-- Paket Mushaf (Opsional) --</option>
                                {eventPackages.map((pkg) => (
                                    <option key={pkg.package_code} value={pkg.package_code}>
                                        {pkg.package_name}
                                        {pkg.price_per_pax > 0 ? ` (${formatCurrency(pkg.price_per_pax)}/pax)` : ''}
                                    </option>
                                ))}
                            </select>
                        </div>
                        {selectedEventPackage && selectedEventPackage.price_per_pax > 0 && paxNumber > 0 && (
                            <div className="text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300">
                                Estimasi Total Paket: {formatCurrency(selectedEventPackage.price_per_pax * paxNumber)}
                            </div>
                        )}
                    </div>
                )}

                <div>
                    <div className="flex items-center justify-between gap-2">
                        <label className="font-semibold text-slate-600 dark:text-slate-300">
                            PIC Event Default (<span className="font-mono">t_sales</span> — Karyawan / Pembawa Rombongan)
                        </label>
                        <button
                            type="button"
                            onClick={() => onSwitchTab('pics')}
                            className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0"
                        >
                            + Kelola / Tambah PIC
                        </button>
                    </div>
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
                                {pic.organization_name ? ` — ${pic.organization_name}` : pic.assigned_area ? ` — ${pic.assigned_area}` : ''}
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
                            {slotTemplates.length > 0 && (
                                <div className="space-y-1">
                                    <label className="text-[10px] font-bold text-slate-500">
                                        Pilih Sesi Resmi (Otomatis Cek Ketersediaan)
                                    </label>
                                    <div className="flex flex-wrap gap-1.5">
                                        {slotTemplates.map((sl) => {
                                            const active = eventForm.slot_code === sl.slot_code;
                                            return (
                                                <button
                                                    key={sl.slot_code}
                                                    type="button"
                                                    onClick={() =>
                                                        setEventForm((p) => ({
                                                            ...p,
                                                            slot_code: sl.slot_code,
                                                            event_start_time: sl.start_time.slice(0, 5),
                                                            event_end_time: sl.end_time.slice(0, 5),
                                                        }))
                                                    }
                                                    className={`px-2 py-1 rounded-lg border text-[10px] font-bold transition ${
                                                        active
                                                            ? 'bg-emerald-600 text-white border-emerald-600'
                                                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-emerald-400'
                                                    }`}
                                                >
                                                    {sl.slot_code} ({sl.start_time.slice(0, 5)}–{sl.end_time.slice(0, 5)})
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            <div className="flex flex-wrap gap-1.5">
                                {EVENT_TIME_PRESETS.map((slot) => (
                                    <button
                                        key={slot.label}
                                        type="button"
                                        onClick={() =>
                                            setEventForm((p) => ({
                                                ...p,
                                                slot_code: '',
                                                event_start_time: slot.start,
                                                event_end_time: slot.end,
                                            }))
                                        }
                                        className={`px-2 py-1 rounded-lg border text-[10px] font-bold transition ${eventForm.event_start_time === slot.start && eventForm.event_end_time === slot.end && !eventForm.slot_code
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

                    {/* Live Availability Status Indicator (Anti Double-Booking) */}
                    {isVisitForm && eventForm.is_active && eventForm.event_start_date && (
                        scheduleConflicts.length > 0 ? (
                            <div className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-[11px] text-rose-800 dark:text-rose-200 space-y-1">
                                <div className="font-extrabold flex items-center gap-1.5">
                                    <AlertTriangle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                                    Bentrok Jadwal ({scheduleConflicts.length} event terdeteksi)!
                                </div>
                                {scheduleConflicts.slice(0, 3).map((cf) => (
                                    <div key={cf.event_id} className="text-[10.5px]">
                                        • <strong>{cf.nama_event}</strong> ({cf.kode_event}) —{' '}
                                        {dateOnly(cf.event_start_date)}{' '}
                                        {cf.is_all_day === false && cf.event_start_time
                                            ? `(${cf.slot_code ? `${cf.slot_code} ` : ''}${timeHHMM(cf.event_start_time)}–${timeHHMM(cf.event_end_time)})`
                                            : '(All Day)'}
                                    </div>
                                ))}
                                <div className="text-[10px] font-semibold">
                                    Pilih tanggal atau sesi jam lain agar tidak terjadi double booking.
                                </div>
                            </div>
                        ) : (
                            <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-1.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                Tanggal &amp; Sesi tersedia — belum ada jadwal bentrok.
                            </div>
                        )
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
                            onClick={() => onSwitchTab('programs')}
                            className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                            + Kelola Promo
                        </button>
                    </div>
                    {promoPrograms.length === 0 ? (
                        <div className="text-[11px] text-slate-400">Belum ada Program Promo di Level 2 untuk ditautkan.</div>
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

                <OmnichannelPublishBox
                    entityLabel="Event"
                    isPublicPublished={eventForm.is_public_published}
                    showOnCFD={eventForm.show_on_cfd}
                    publicBadge={eventForm.public_badge}
                    publicSummary={eventForm.public_summary}
                    publicBannerUrl={eventForm.public_banner_url}
                    badgePlaceholder="Mis. EVENT PAMERAN / BAZAAR SPESIAL"
                    summaryPlaceholder="Kosongkan untuk memakai deskripsi event. Tampil di LP Publik & layar Customer Display."
                    isItemActive={eventForm.is_active}
                    onChange={(patch) => setEventForm((prev) => ({ ...prev, ...patch }))}
                    onFeedback={onFeedback}
                />

                <button
                    type="submit"
                    disabled={scheduleConflicts.length > 0 || minPaxViolation}
                    className={`w-full rounded-xl disabled:opacity-50 disabled:cursor-not-allowed py-2.5 font-extrabold shadow-sm transition ${editModeSubmitButtonClass(
                        eventForm.event_id > 0,
                        'bg-indigo-600 hover:bg-indigo-700 text-white',
                    )}`}
                >
                    {scheduleConflicts.length > 0
                        ? 'Tidak Bisa Simpan — Jadwal Bentrok'
                        : minPaxViolation
                          ? 'Jumlah Peserta Minimal 30 (atau pilih VIP)'
                          : eventForm.event_id > 0
                            ? 'Simpan Perubahan Event'
                            : 'Simpan Master Event Baru'}
                </button>
            </form>

            {/* List Master Event (Standardized DataGridTable + Tab Reguler/VIP + Filter Chip Tipe Event) */}
            <div className="xl:col-span-7 min-w-0 space-y-3">
                {/* Tab Layanan: Semua / Reguler / VIP */}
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
                            Semua Layanan ({tierCounts.all})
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
                            Reguler ({tierCounts.regular})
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
                            <Crown className="h-3.5 w-3.5" /> VIP ({tierCounts.vip})
                        </button>
                    </div>
                    <span className="text-[10.5px] text-slate-500 dark:text-slate-400 px-2 hidden sm:inline">
                        Filter cepat kunjungan Reguler vs VIP
                    </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <button
                            type="button"
                            onClick={() => setCategoryFilter('ALL')}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                                categoryFilter === 'ALL'
                                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                            }`}
                        >
                            Semua ({categoryCounts.ALL ?? 0})
                        </button>
                        {EVENT_CATEGORY_OPTIONS.map((opt) => (
                            <button
                                key={opt.value}
                                type="button"
                                onClick={() => setCategoryFilter(opt.value)}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                                    categoryFilter === opt.value
                                        ? 'bg-indigo-600 text-white border-indigo-600'
                                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                                }`}
                            >
                                {opt.shortLabel} ({categoryCounts[opt.value] ?? 0})
                            </button>
                        ))}
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                const doc = buildEventGASecurityScheduleDoc(filteredEvents, {
                                    periodLabel:
                                        categoryFilter === 'ALL'
                                            ? 'Seluruh Jadwal Event Aktif'
                                            : `Event ${categoryBadgeStyle(categoryFilter).label}`,
                                    periodCode: todayStr(),
                                    categoryFilter,
                                    branding,
                                    actorName: user?.user_name || 'Admin Backoffice',
                                    mode: 'GA_PARKING',
                                });
                                openPrintStudio(doc, { defaultPaper: 'A4_LANDSCAPE' });
                            }}
                            title="Cetak Rekap Jadwal & Kebutuhan Area Parkir untuk GA / Security"
                            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 hover:bg-amber-100 px-2.5 py-1 text-[11px] font-bold"
                        >
                            <Printer className="h-3.5 w-3.5" /> Cetak Parkir GA / Security
                        </button>
                        <span className="text-[10px] text-slate-400 hidden sm:inline">Klik baris untuk detail</span>
                    </div>
                </div>

                <DataGridTable
                    rows={eventGrid.visibleRows}
                    exportRows={eventGrid.sortedRows}
                    columns={eventColumns}
                    getRowId={(ev) => ev.event_id}
                    sortKey={eventGrid.sortKey}
                    sortDir={eventGrid.sortDir}
                    onSort={eventGrid.toggleSort}
                    showInlineFilter
                    columnFilters={eventGrid.columnFilters}
                    onColumnFilterChange={eventGrid.setColumnFilter}
                    activeRowId={eventForm.event_id > 0 ? eventForm.event_id : null}
                    onRowClick={(ev) => setDetailEvent(ev)}
                    onRowDoubleClick={handleEditEvent}
                    hasMore={eventGrid.hasMore}
                    onLoadMore={eventGrid.loadMore}
                    emptyText="Belum ada event pada kategori ini."
                    hideFooterExport
                />
            </div>

            {detailEvent && (
                <EventDetailModal
                    event={detailEvent}
                    promoPrograms={promoPrograms}
                    onEdit={handleEditEvent}
                    onToggleActive={(ev) => void handleToggleEventActive(ev)}
                    onClose={() => setDetailEvent(null)}
                />
            )}
            {PrintStudioPortal}
        </div>
    );
}