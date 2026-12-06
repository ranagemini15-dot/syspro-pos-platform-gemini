import { useMemo, useState, type FormEvent } from 'react';
import { Check, Clock, Globe2, Monitor, Plus } from 'lucide-react';
import { backofficeApi, type EventItem, type PromotionProgramRow } from '../../../lib/backofficeApi';
import { notifyCFDSignageUpdated } from '../../../lib/cfdMedia';
import { APIError } from '../../../lib/api';
import { DataGridTable } from '../../common/DataGridTable';
import { type DataGridColumn, useDataGrid } from '../../../hooks/useDataGrid';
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
    const [eventForm, setEventForm] = useState(createInitialEventForm);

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
                header: 'Event & PIC',
                accessor: (ev) => `${ev.nama_event} ${ev.kode_event} ${ev.pic_name ?? ''}`,
                render: (ev) => {
                    const activeFlag = ev.is_active !== false && !ev.event_closed_at;
                    return (
                        <div>
                            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                                <span>{ev.nama_event}</span>
                                {ev.is_live_now && (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-extrabold">
                                        LIVE
                                    </span>
                                )}
                                {ev.is_public_published && (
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
        rows: eventsList,
        columns: eventColumns,
        getRowId: (ev) => ev.event_id,
        pageSize: 50,
    });

    return (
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
                            onClick={() => setEventForm(createInitialEventForm())}
                            className="text-[11px] font-bold text-rose-600 hover:underline"
                        >
                            Reset Baru
                        </button>
                    )}
                </div>

                <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300">
                    <b>Multi-Sesi &amp; Pembatalan Dini:</b> Mendukung &gt;3 sesi per hari (mis. Wisata Quran 10–13, 13–15,
                    15–17). Jika dinonaktifkan/dibatalkan, event langsung hilang dari kasir &amp; semua promo di dalamnya otomatis
                    berhenti.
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
                    className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 font-bold shadow-sm transition"
                >
                    {eventForm.event_id > 0 ? 'Simpan Perubahan Event' : 'Simpan Master Event'}
                </button>
            </form>

            {/* List Master Event (Standardized DataGridTable) */}
            <div className="xl:col-span-7 min-w-0">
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
                    onRowDoubleClick={handleEditEvent}
                    hasMore={eventGrid.hasMore}
                    onLoadMore={eventGrid.loadMore}
                    emptyText="Belum ada master event."
                    hideFooterExport
                />
            </div>
        </div>
    );
}