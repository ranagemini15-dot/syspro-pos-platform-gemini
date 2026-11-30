import {
    Award,
    CalendarDays,
    Clock,
    CreditCard,
    Layers,
    PauseCircle,
    Phone,
    Sparkles,
    StickyNote,
    Tag,
    UserCheck,
    UserPlus,
    Users,
    Wallet,
    X,
} from 'lucide-react';
import { posApi } from '../../lib/api';
import { formatCurrency } from '../../lib/format';
import { dateSlice, formatEventTimeSlot, type EventTimeStatus } from './posEventHelpers';
import type { AppliedDiscountLog, Customer, POSEventOption, RepriceCartResult } from '../../types/pos';

type SalesContextResult = Awaited<ReturnType<typeof posApi.getSalesContext>>;
type SalesTypeOpt = SalesContextResult['sales_types'][number];
type PicOpt = SalesContextResult['pics'][number];
type ActivePromoOpt = SalesContextResult['active_promos'][number];

interface CashierOrderSidebarProps {
    customer: Customer | null;
    onClearCustomer: () => void;
    onOpenCustomerModal: (mode: 'search' | 'register') => void;
    salesTypes: SalesTypeOpt[];
    salesTypeId: number | null;
    isEventMode: boolean;
    onSelectSalesType: (id: number, name: string, isEvent: boolean) => void;
    selectedEvent: POSEventOption | null;
    selectedEventExpired: boolean;
    selectedEventDeactivated: boolean;
    selectedEventTimeStatus: EventTimeStatus | null;
    onOpenEventModal: () => void;
    activePics: PicOpt[];
    picEventId: number | null;
    picEventName: string;
    onSelectPicEvent: (salesId: number | null, namaPic: string) => void;
    promoCode: string;
    onChangePromoCode: (code: string) => void;
    activePromos: ActivePromoOpt[];
    isEmployee: boolean;
    onChangeIsEmployee: (checked: boolean) => void;
    employeeDiscountPercent: number;
    onChangeEmployeeDiscountPercent: (pct: number) => void;
    notes: string;
    onChangeNotes: (val: string) => void;
    priced: RepriceCartResult | null;
    hasCartItems: boolean;
    isRepricing: boolean;
    hasTwoStageCompounding: boolean;
    subtotalAfterItemDiscount: number;
    invoiceDiscountLogs: AppliedDiscountLog[];
    globalDiscountPercent: number;
    globalDiscountAmount: number;
    onOpenGlobalDiscount: () => void;
    heldCount: number;
    onHoldTransaction: () => void;
    onOpenHoldRecallModal: () => void;
    onKickDrawer: () => void;
    onOpenCheckout: () => void;
}

export function CashierOrderSidebar({
    customer,
    onClearCustomer,
    onOpenCustomerModal,
    salesTypes,
    salesTypeId,
    isEventMode,
    onSelectSalesType,
    selectedEvent,
    selectedEventExpired,
    selectedEventDeactivated,
    selectedEventTimeStatus,
    onOpenEventModal,
    activePics,
    picEventId,
    picEventName,
    onSelectPicEvent,
    promoCode,
    onChangePromoCode,
    activePromos,
    isEmployee,
    onChangeIsEmployee,
    employeeDiscountPercent,
    onChangeEmployeeDiscountPercent,
    notes,
    onChangeNotes,
    priced,
    hasCartItems,
    isRepricing,
    hasTwoStageCompounding,
    subtotalAfterItemDiscount,
    invoiceDiscountLogs,
    globalDiscountPercent,
    globalDiscountAmount,
    onOpenGlobalDiscount,
    heldCount,
    onHoldTransaction,
    onOpenHoldRecallModal,
    onKickDrawer,
    onOpenCheckout,
}: CashierOrderSidebarProps) {
    return (
        <aside className="w-full lg:w-[340px] xl:w-[390px] bg-white dark:bg-slate-900 lg:border-l border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 flex flex-col gap-3 shrink-0 overflow-y-auto">
            {/* CRM Member & Pelanggan Card */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-800/50 space-y-2">
                <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5 text-emerald-500" /> Member / CRM
                    </span>
                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            onClick={() => onOpenCustomerModal('search')}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 px-2 py-1 text-[11px] font-bold transition"
                        >
                            <Phone className="h-3 w-3" /> Cari Telp (F6)
                        </button>
                        <button
                            type="button"
                            onClick={() => onOpenCustomerModal('register')}
                            title="Daftar cepat pelanggan baru sebagai Member CRM"
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-1 text-[11px] font-bold transition"
                        >
                            <UserPlus className="h-3 w-3" /> Daftar
                        </button>
                    </div>
                </div>

                {customer ? (
                    <div className="rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70 p-2.5 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                            <div className="font-bold text-xs text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                                <span className="truncate">{customer.nama_customer}</span>
                                {(customer.is_member || customer.membership_active) && (
                                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                                        <Award className="h-3 w-3" />
                                        {customer.membership_name || 'Member'}
                                    </span>
                                )}
                                {customer.is_employee && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300">
                                        Karyawan
                                    </span>
                                )}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5 truncate">
                                {customer.kode_customer}
                                {customer.telepon_customer ? ` • ${customer.telepon_customer}` : ''}
                            </div>
                            <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold mt-0.5">
                                Poin: {customer.total_points}
                                {customer.cashback_balance > 0 ? ` • Cashback: ${formatCurrency(customer.cashback_balance)}` : ''}
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={onClearCustomer}
                            className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline shrink-0"
                        >
                            Umum
                        </button>
                    </div>
                ) : (
                    <button
                        type="button"
                        onClick={() => onOpenCustomerModal('search')}
                        className="w-full rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-400 bg-white/70 dark:bg-slate-900/50 px-3 py-2 text-left transition"
                    >
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                            Pelanggan Umum (<span className="font-mono">0.00.0000</span>)
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            Tanyakan &ldquo;Sudah jadi member?&rdquo; — klik untuk cari No. HP atau daftar cepat
                        </div>
                    </button>
                )}
            </div>

            {/* Tipe Penjualan + Event + Promo + Karyawan + Catatan */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3 space-y-2.5">
                <div>
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center justify-between mb-1.5">
                        <span className="inline-flex items-center gap-1">
                            <CalendarDays className="h-3.5 w-3.5 text-amber-500" /> Tipe Penjualan
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">
                            {isEventMode ? 'Mode Event' : 'Default: Store'}
                        </span>
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                        {salesTypes.map((st) => {
                            const active = salesTypeId === st.id;
                            return (
                                <button
                                    key={st.id}
                                    type="button"
                                    onClick={() => {
                                        onSelectSalesType(st.id, st.name, st.is_event);
                                        if (st.is_event && !selectedEvent) {
                                            onOpenEventModal();
                                        }
                                    }}
                                    className={`rounded-lg py-1.5 px-2 text-xs font-bold border transition ${active
                                            ? st.is_event
                                                ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm'
                                                : 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                                        }`}
                                >
                                    {st.name}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Event Aktif, Jam Sesi, PIC & Promo Event (single clean block) */}
                {isEventMode && (
                    <div
                        className={`rounded-xl border p-2.5 space-y-2 ${selectedEventExpired
                                ? 'border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/25'
                                : 'border-amber-300 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/25'
                            }`}
                    >
                        <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5 flex-wrap">
                                    <span>Event Aktif</span>
                                    {selectedEventExpired ? (
                                        <span className="px-1.5 py-0.2 rounded bg-rose-600 text-white text-[9px]">
                                            {selectedEventDeactivated ? 'DIBATALKAN' : 'BERAKHIR'}
                                        </span>
                                    ) : selectedEventTimeStatus === 'LIVE' ? (
                                        <span className="px-1.5 py-0.2 rounded bg-emerald-600 text-white text-[9px]">LIVE</span>
                                    ) : selectedEventTimeStatus === 'UPCOMING' ? (
                                        <span className="px-1.5 py-0.2 rounded bg-sky-600 text-white text-[9px]">AKAN MULAI</span>
                                    ) : selectedEventTimeStatus === 'ENDED_TODAY' ? (
                                        <span className="px-1.5 py-0.2 rounded bg-slate-600 text-white text-[9px]">SESI LEWAT</span>
                                    ) : null}
                                </div>
                                {selectedEvent ? (
                                    <>
                                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate mt-0.5">
                                            {selectedEvent.nama_event}{' '}
                                            <span className="font-mono text-[10px] text-amber-700 dark:text-amber-400">
                                                ({selectedEvent.kode_event})
                                            </span>
                                        </div>
                                        <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2">
                                            {(selectedEvent.event_start_date || selectedEvent.event_end_date) && (
                                                <span>
                                                    {dateSlice(selectedEvent.event_start_date) || '-'} s/d{' '}
                                                    {dateSlice(selectedEvent.event_end_date) || '-'}
                                                </span>
                                            )}
                                            <span className="font-sans font-bold text-amber-700 dark:text-amber-300">
                                                • Sesi: {formatEventTimeSlot(selectedEvent)}
                                            </span>
                                        </div>
                                    </>
                                ) : (
                                    <div className="text-xs font-semibold text-amber-800 dark:text-amber-300 mt-0.5">
                                        Belum pilih event — klik Pilih Event
                                    </div>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={onOpenEventModal}
                                className="rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-[11px] px-2.5 py-1.5 shrink-0 transition"
                            >
                                {selectedEvent ? 'Ganti' : 'Pilih Event'}
                            </button>
                        </div>

                        <div>
                            <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                                PIC Event (<span className="font-mono">t_sales</span>)
                            </label>
                            <select
                                value={picEventId ?? ''}
                                onChange={(e) => {
                                    const val = Number(e.target.value);
                                    const picked = activePics.find((p) => p.sales_id === val);
                                    onSelectPicEvent(picked ? picked.sales_id : null, picked ? picked.nama_pic : '');
                                }}
                                className="w-full rounded-lg border border-amber-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold"
                            >
                                <option value="">{picEventName ? picEventName : '-- Pilih PIC Event --'}</option>
                                {activePics.map((pic) => (
                                    <option key={pic.sales_id} value={pic.sales_id}>
                                        {pic.nama_pic} ({pic.kode_customer})
                                        {pic.pic_type ? ` • ${pic.pic_type}` : ''}
                                        {pic.assigned_area ? ` — ${pic.assigned_area}` : ''}
                                    </option>
                                ))}
                            </select>
                        </div>

                        {selectedEvent?.promotion_name && !selectedEventExpired && (
                            <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1.5 text-[11px] text-emerald-800 dark:text-emerald-300 font-semibold flex items-center gap-1.5">
                                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                                Promo Event: {selectedEvent.promotion_name}
                            </div>
                        )}
                    </div>
                )}

                <div>
                    <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
                        <Tag className="h-3 w-3" /> Kode Promo / Voucher
                    </label>
                    <div className="relative">
                        <input
                            type="text"
                            list="pos-active-promos"
                            value={promoCode}
                            onChange={(e) => onChangePromoCode(e.target.value.toUpperCase())}
                            placeholder="Ketik / pilih kode promo..."
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-2.5 pr-7 py-1.5 text-xs font-mono uppercase focus:border-indigo-500 outline-none"
                        />
                        {promoCode && (
                            <button
                                type="button"
                                onClick={() => onChangePromoCode('')}
                                title="Hapus kode promo"
                                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-500"
                            >
                                <X className="h-3.5 w-3.5" />
                            </button>
                        )}
                    </div>
                    {activePromos.length > 0 && (
                        <datalist id="pos-active-promos">
                            {activePromos
                                .filter((p) => p.code)
                                .map((p) => (
                                    <option key={`${p.source}-${p.id}`} value={p.code}>
                                        {p.name}
                                    </option>
                                ))}
                        </datalist>
                    )}
                </div>

                <div className="flex items-center justify-between pt-0.5">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                        <input
                            type="checkbox"
                            checked={isEmployee}
                            onChange={(e) => onChangeIsEmployee(e.target.checked)}
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <UserCheck className="h-3.5 w-3.5 text-indigo-500" />
                        Karyawan 40%/30% (F7)
                    </label>
                    {isEmployee && (
                        <div className="flex items-center gap-1">
                            <input
                                type="number"
                                min="0"
                                max="100"
                                value={employeeDiscountPercent}
                                onChange={(e) => onChangeEmployeeDiscountPercent(Number(e.target.value) || 0)}
                                placeholder="40"
                                className="w-12 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-1 text-xs text-right tabular-nums"
                            />
                            <span className="text-xs text-slate-400">%</span>
                        </div>
                    )}
                </div>

                <div>
                    <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
                        <StickyNote className="h-3 w-3" /> Catatan Faktur
                    </label>
                    <input
                        type="text"
                        value={notes}
                        onChange={(e) => onChangeNotes(e.target.value)}
                        placeholder="Catatan opsional..."
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs focus:border-indigo-500 outline-none"
                    />
                </div>
            </div>

            {/* Totals Summary Card (2-Stage Compounding) */}
            <div className="rounded-2xl bg-slate-900 dark:bg-slate-950 text-white p-4 space-y-1.5 tabular-nums mt-auto border border-slate-800">
                <div className="flex justify-between text-xs text-slate-300">
                    <span>Subtotal Awal</span>
                    <span>{formatCurrency(priced?.subtotal ?? 0)}</span>
                </div>

                {(priced?.item_discount_total ?? 0) > 0 && (
                    <div className="flex justify-between text-xs text-emerald-400">
                        <span>Diskon Produk (Tahap 1)</span>
                        <span>-{formatCurrency(priced?.item_discount_total ?? 0)}</span>
                    </div>
                )}

                {hasTwoStageCompounding && (
                    <div className="flex justify-between text-[11px] text-slate-400 border-t border-slate-800 pt-1">
                        <span>Subtotal Setelah Item</span>
                        <span>{formatCurrency(subtotalAfterItemDiscount)}</span>
                    </div>
                )}

                {invoiceDiscountLogs.length > 0 ? (
                    <div className="space-y-1">
                        {invoiceDiscountLogs.map((dl, i) => (
                            <div
                                key={`${dl.discount_name}-${dl.discount_id ?? dl.promotion_id ?? i}`}
                                title={`Dihitung bertingkat dari dasar ${formatCurrency(dl.base_amount)}`}
                                className="flex justify-between gap-2 text-xs text-amber-300"
                            >
                                <span className="truncate flex items-center gap-1">
                                    <Layers className="h-3 w-3 shrink-0 opacity-80" />
                                    <span className="truncate">{dl.discount_name}</span>
                                </span>
                                <span className="shrink-0 font-semibold">-{formatCurrency(dl.discount_amount)}</span>
                            </div>
                        ))}
                    </div>
                ) : (
                    (priced?.cart_discount_total ?? 0) > 0 && (
                        <div className="flex justify-between text-xs text-amber-300">
                            <span>Diskon Invoice / Member (Tahap 2)</span>
                            <span>-{formatCurrency(priced?.cart_discount_total ?? 0)}</span>
                        </div>
                    )
                )}

                <div className="flex items-center justify-between text-xs pt-0.5">
                    <span className="text-slate-400">Diskon Nota Global</span>
                    <button
                        type="button"
                        disabled={!hasCartItems}
                        onClick={onOpenGlobalDiscount}
                        className="text-[11px] font-bold text-amber-300 hover:underline disabled:opacity-40"
                    >
                        {globalDiscountPercent > 0
                            ? `${globalDiscountPercent}% (Ubah)`
                            : globalDiscountAmount > 0
                                ? `${formatCurrency(globalDiscountAmount)} (Ubah)`
                                : '+ Atur (PIN)'}
                    </button>
                </div>

                {(priced?.service_charge ?? 0) > 0 && (
                    <div className="flex justify-between text-xs text-slate-300">
                        <span>Service Charge</span>
                        <span>{formatCurrency(priced?.service_charge ?? 0)}</span>
                    </div>
                )}
                {(priced?.tax_amount ?? 0) > 0 && (
                    <div className="flex justify-between text-xs text-slate-300">
                        <span>Pajak</span>
                        <span>{formatCurrency(priced?.tax_amount ?? 0)}</span>
                    </div>
                )}
                {(priced?.rounding_amount ?? 0) !== 0 && (
                    <div className="flex justify-between text-xs text-slate-400">
                        <span>Pembulatan</span>
                        <span>{formatCurrency(priced?.rounding_amount ?? 0)}</span>
                    </div>
                )}

                <div className="border-t border-slate-700 pt-2.5 mt-2">
                    <div className="flex items-baseline justify-between">
                        <span className="text-xs uppercase tracking-wider text-slate-400 font-semibold">Grand Total</span>
                        <span className="text-3xl font-extrabold tracking-tight text-white">
                            {formatCurrency(priced?.grand_total ?? 0)}
                        </span>
                    </div>
                    {(priced?.total_saved ?? 0) > 0 && (
                        <div className="text-right text-xs text-emerald-400 font-semibold mt-1">
                            Pelanggan hemat {formatCurrency(priced?.total_saved ?? 0)}
                        </div>
                    )}
                </div>
            </div>

            {/* Quick Action Buttons */}
            <div className="grid grid-cols-3 gap-2">
                <button
                    type="button"
                    onClick={onHoldTransaction}
                    disabled={!hasCartItems}
                    className="rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 py-2 text-xs font-semibold flex items-center justify-center gap-1"
                >
                    <PauseCircle className="h-3.5 w-3.5 text-amber-500" />
                    Hold (F8)
                </button>
                <button
                    type="button"
                    onClick={onOpenHoldRecallModal}
                    className="rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 py-2 text-xs font-semibold flex items-center justify-center gap-1"
                >
                    <Clock className="h-3.5 w-3.5 text-indigo-500" />
                    Recall (F9)
                    {heldCount > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
                            {heldCount}
                        </span>
                    )}
                </button>
                <button
                    type="button"
                    onClick={onKickDrawer}
                    className="rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 py-2 text-xs font-semibold flex items-center justify-center gap-1"
                >
                    <Wallet className="h-3.5 w-3.5 text-emerald-500" />
                    Laci
                </button>
            </div>

            <button
                type="button"
                disabled={!priced || priced.items.length === 0 || isRepricing}
                onClick={onOpenCheckout}
                className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white py-3.5 text-base font-extrabold shadow-lg transition flex items-center justify-center gap-2"
            >
                <CreditCard className="h-5 w-5" />
                BAYAR SEKARANG (F12)
            </button>
        </aside>
    );
}