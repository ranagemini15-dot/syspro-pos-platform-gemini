import { useMemo, useState, type FormEvent } from 'react';
import { Award, Clock, Gift, Globe2, Layers, Upload } from 'lucide-react';
import {
    backofficeApi,
    type DiscountRuleItem,
    type EventItem,
    type PromotionProgramRow,
    type PromotionTypeOption,
} from '../../../lib/backofficeApi';
import { eventCalendarApi } from '../../../lib/backoffice/eventCalendarApi';
import { APIError } from '../../../lib/api';
import {
    ALL_DAYS,
    ALL_DAY_CODES,
    dateOnly,
    formatRuleValue,
    timeHHMM,
    todayStr,
    type TabKey,
} from './promoHelpers';

interface PromotionProgramsTabProps {
    discountRules: DiscountRuleItem[];
    promoPrograms: PromotionProgramRow[];
    promoTypes: PromotionTypeOption[];
    ongoingEvents: EventItem[];
    onSwitchTab: (tab: TabKey) => void;
    onSaved: () => void;
    onFeedback: (err: string | null, ok: string | null) => void;
}

const createInitialProgramForm = () => ({
    promotion_id: 0,
    promotion_name: '',
    description: '',
    promotion_type_id: 1,
    start_date: todayStr(),
    end_date: '',
    is_evergreen: false,
    active_days: [...ALL_DAY_CODES] as string[],
    start_time: '',
    end_time: '',
    is_active: true,
    print_di_nota: true,
    benefit_type: 'discount',
    discount_id: '',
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
    is_public_published: false,
    public_badge: '',
    public_summary: '',
    public_banner_url: '',
    public_cta_label: 'Berlaku Saat Berkunjung',
});

export function PromotionProgramsTab({
    discountRules,
    promoPrograms,
    promoTypes,
    ongoingEvents,
    onSwitchTab,
    onSaved,
    onFeedback,
}: PromotionProgramsTabProps) {
    const [programForm, setProgramForm] = useState(createInitialProgramForm);
    const [uploadingBanner, setUploadingBanner] = useState(false);

    const handleUploadBanner = async (file: File | null) => {
        if (!file) return;
        setUploadingBanner(true);
        onFeedback(null, null);
        try {
            const res = await eventCalendarApi.uploadLPCMSMedia(file);
            setProgramForm((prev) => ({ ...prev, public_banner_url: res.media_url }));
            onFeedback(null, 'Banner promo berhasil diunggah.');
        } catch (err) {
            onFeedback(err instanceof APIError ? err.message : 'Gagal mengunggah banner promo.', null);
        } finally {
            setUploadingBanner(false);
        }
    };

    const selectedLinkedRule = useMemo(() => {
        const id = Number(programForm.discount_id);
        if (!id) return null;
        return discountRules.find((r) => r.discount_id === id) ?? null;
    }, [programForm.discount_id, discountRules]);

    const toggleActiveDay = (code: string) => {
        setProgramForm((prev) => {
            const exists = prev.active_days.includes(code);
            const nextDays = exists ? prev.active_days.filter((d) => d !== code) : [...prev.active_days, code];
            return { ...prev, active_days: nextDays };
        });
    };

    const handleSaveProgram = async (e: FormEvent) => {
        e.preventDefault();
        onFeedback(null, null);

        const endDateValue = programForm.is_evergreen ? '' : programForm.end_date.trim();
        if (!programForm.is_evergreen && endDateValue && endDateValue < programForm.start_date) {
            onFeedback('Tanggal berakhir promo tidak boleh sebelum tanggal mulai.', null);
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
                is_public_published: programForm.is_public_published,
                public_badge: programForm.public_badge.trim(),
                public_summary: programForm.public_summary.trim(),
                public_banner_url: programForm.public_banner_url.trim(),
                public_cta_label: programForm.public_cta_label.trim(),
            });

            onFeedback(null, `Program Promo "${programForm.promotion_name}" berhasil disimpan!`);
            setProgramForm(createInitialProgramForm());
            onSaved();
        } catch (err) {
            onFeedback(err instanceof APIError ? err.message : 'Gagal menyimpan program promo.', null);
        }
    };

    const handleToggleProgram = async (row: PromotionProgramRow) => {
        onFeedback(null, null);
        try {
            await backofficeApi.setPromotionProgramStatus(row.promotion_id, !row.is_active);
            onFeedback(null, `Promo "${row.promotion_name}" ${!row.is_active ? 'diaktifkan' : 'dinonaktifkan'}.`);
            onSaved();
        } catch (err) {
            onFeedback(err instanceof APIError ? err.message : 'Gagal mengubah status promo.', null);
        }
    };

    const handleEditProgram = (row: PromotionProgramRow) => {
        onFeedback(null, null);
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
            is_public_published: Boolean(row.is_public_published),
            public_badge: row.public_badge ?? '',
            public_summary: row.public_summary ?? '',
            public_banner_url: row.public_banner_url ?? '',
            public_cta_label: row.public_cta_label ?? 'Berlaku Saat Berkunjung',
        });
    };

    return (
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
                            onClick={() => setProgramForm(createInitialProgramForm())}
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
                                onClick={() => onSwitchTab('promos')}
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
                                    #{r.discount_id} • {r.discount_name} ({formatRuleValue(r)} • {(r.applies_to || 'all').toUpperCase()} •
                                    P{r.priority ?? 1})
                                </option>
                            ))}
                        </select>
                        {selectedLinkedRule && (
                            <div className="rounded-lg bg-white/80 dark:bg-slate-900/80 border border-indigo-200/70 dark:border-indigo-900 px-2.5 py-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                                Mesin hitung merujuk ke <b>{selectedLinkedRule.discount_name}</b> ({formatRuleValue(selectedLinkedRule)}{' '}
                                · Target: <b>{selectedLinkedRule.applies_to.toUpperCase()}</b> · Segmen:{' '}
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
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Kaitkan ke Event (Opsional)</label>
                        <select
                            value={programForm.event_code}
                            onChange={(e) => setProgramForm({ ...programForm, event_code: e.target.value })}
                            className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                        >
                            <option value="">Mandiri (Berlaku di Store)</option>
                            {programForm.event_code && !ongoingEvents.some((ev) => ev.kode_event === programForm.event_code) && (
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
                    <label className="inline-flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-400">
                        <input
                            type="checkbox"
                            checked={programForm.is_public_published}
                            onChange={(e) =>
                                setProgramForm({ ...programForm, is_public_published: e.target.checked })
                            }
                        />
                        <Globe2 className="w-3.5 h-3.5" /> Tampilkan di LP Publik (/wisata-quran)
                    </label>
                </div>

                {programForm.is_public_published && (
                    <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/25 p-3 space-y-2.5">
                        <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                            <Globe2 className="w-3.5 h-3.5" /> Pengaturan Tampilan Kartu Promo di Landing Page Publik
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className="font-semibold text-slate-600 dark:text-slate-300">Badge Label</label>
                                <input
                                    value={programForm.public_badge}
                                    onChange={(e) => setProgramForm({ ...programForm, public_badge: e.target.value })}
                                    placeholder="Mis. BOGO SPESIAL / DISKON 20%"
                                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                                />
                            </div>
                            <div>
                                <label className="font-semibold text-slate-600 dark:text-slate-300">Teks Label CTA</label>
                                <input
                                    value={programForm.public_cta_label}
                                    onChange={(e) => setProgramForm({ ...programForm, public_cta_label: e.target.value })}
                                    placeholder="Berlaku Saat Berkunjung"
                                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                                />
                            </div>
                        </div>
                        <div>
                            <label className="font-semibold text-slate-600 dark:text-slate-300">
                                Ringkasan Pemasaran di LP (opsional)
                            </label>
                            <textarea
                                rows={2}
                                value={programForm.public_summary}
                                onChange={(e) => setProgramForm({ ...programForm, public_summary: e.target.value })}
                                placeholder="Kosongkan untuk memakai deskripsi program. Promo khusus karyawan otomatis tidak tampil di publik."
                                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                            />
                        </div>
                        <div className="flex items-center gap-2">
                            <input
                                value={programForm.public_banner_url}
                                onChange={(e) => setProgramForm({ ...programForm, public_banner_url: e.target.value })}
                                placeholder="URL gambar banner promo (/uploads/landing-page/...)"
                                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                            />
                            <label className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 font-semibold cursor-pointer shrink-0">
                                <Upload className="w-3.5 h-3.5" />
                                {uploadingBanner ? 'Upload...' : 'Upload'}
                                <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={(e) => handleUploadBanner(e.target.files?.[0] ?? null)}
                                />
                            </label>
                        </div>
                    </div>
                )}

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
                                            {row.is_public_published && (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-300">
                                                    <Globe2 className="w-3 h-3" /> LP Publik{row.public_badge ? `: ${row.public_badge}` : ''}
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
    );
}