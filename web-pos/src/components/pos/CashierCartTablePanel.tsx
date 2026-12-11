import { useEffect, useState, type MutableRefObject , useRef} from 'react';
import {
    Barcode,
    CalendarDays,
    Camera,
    Check,
    Gift,
    Layers,
    LayoutGrid,
    Minus,
    Percent,
    Plus,
    Trash2,
    X,
} from 'lucide-react';
import { formatCurrency } from '../../lib/format';
import { FsnInlineBadge } from '../common/FsnBadge';
import { PromoCatalogStrip, type PromoCatalogItem } from './PromoCatalogStrip';
import { dateSlice, formatEventTimeSlot, getEventTimeStatus } from './posEventHelpers';
import type { AppliedDiscountLog, POSEventOption, RepriceCartResult } from '../../types/pos';

type CartDisplayItem = RepriceCartResult['items'][number];

function CartQtyInput({
    qty,
    syncKey,
    inputRef,
    onCommit,
}: {
    qty: number;
    syncKey?: number;
    inputRef?: (el: HTMLInputElement | null) => void;
    onCommit: (nextQty: number) => void;
}) {
    const [draft, setDraft] = useState(String(qty));

    useEffect(() => {
        setDraft(String(qty));
    }, [qty, syncKey]);

    const commit = () => {
        const trimmed = draft.trim();
        if (trimmed === '') {
            setDraft(String(qty));
            return;
        }
        const parsed = Math.floor(Number(trimmed));
        if (!Number.isFinite(parsed) || parsed < 0) {
            setDraft(String(qty));
            return;
        }
        if (parsed !== qty) {
            onCommit(parsed);
        }
    };

    return (
        <input
            ref={inputRef}
            type="number"
            min={0}
            step={1}
            value={draft}
            onClick={(e) => e.stopPropagation()}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    commit();
                    e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                    setDraft(String(qty));
                    e.currentTarget.blur();
                }
            }}
            aria-label="Jumlah qty"
            className="w-14 text-center font-bold bg-transparent text-slate-900 dark:text-white focus:outline-none focus:bg-indigo-50 dark:focus:bg-indigo-950/60 py-1 tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
        />
    );
}

interface CashierCartTablePanelProps {
    displayItems: CartDisplayItem[];
    totalQty: number;
    isRepricing: boolean;
    hasTwoStageCompounding: boolean;
    appliedEventId?: number | null;
    itemDiscountLogsBySeq: Map<number, AppliedDiscountLog[]>;
    selectedRowIdx: number | null;
    onSelectRow: (idx: number) => void;
    qtyInputRefs: MutableRefObject<Record<string, HTMLInputElement | null>>;
    onAdjustQty: (kodeProduk: string, delta: number, namaProduk: string) => void;
    lastScannedCode?: string | null;
    lastScannedAt?: number;
    onRemoveItem: (kodeProduk: string) => void;
    onRequestPriceOverride: (kodeProduk: string, currentPrice: number) => void;
    onRequestManualDiscount: (kodeProduk: string, currentPct: number) => void;
    onRequestComplimentary?: (item: CartDisplayItem) => void;
    onRequestBulkComplimentary?: (summary: {
        itemCount: number;
        totalQty: number;
        totalRetailRef: number;
        allComplimentary: boolean;
        sampleReason?: string;
        sampleCostBearer?: string;
        sampleNote?: string;
    }) => void;
    onOpenCameraScanner: () => void;
    onOpenMobileCatalog: () => void;
    activeEvents: POSEventOption[];
    isEventMode: boolean;
    eventCode: string;
    currentHHMM: string;
    onQuickSelectEvent: (ev: POSEventOption) => void;
    onOpenEventModal: () => void;
    kodeCabang: string;
    cartProductCodes: string[];
    onAddPromoProduct: (promoItem: PromoCatalogItem) => void;
}

function resolveLayerBadge(item: CartDisplayItem): { label: string; cls: string } | null {
    if (item.event_id) {
        return { label: 'EVENT', cls: 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300' };
    }
    if (item.promotion_id) {
        return { label: 'PROMO', cls: 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300' };
    }
    if (item.discount_rule_id) {
        return { label: 'RULE', cls: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300' };
    }
    return null;
}

export function CashierCartTablePanel({
    displayItems,
    totalQty,
    isRepricing,
    hasTwoStageCompounding,
    appliedEventId,
    itemDiscountLogsBySeq,
    selectedRowIdx,
    onSelectRow,
    qtyInputRefs,
    onAdjustQty,
    lastScannedCode,
    lastScannedAt,
    onRemoveItem,
    onRequestPriceOverride,
    onRequestManualDiscount,
    onRequestComplimentary,
    onRequestBulkComplimentary,
    onOpenCameraScanner,
    onOpenMobileCatalog,
    activeEvents,
    isEventMode,
    eventCode,
    currentHHMM,
    onQuickSelectEvent,
    onOpenEventModal,
    kodeCabang,
    cartProductCodes,
    onAddPromoProduct,
}: CashierCartTablePanelProps) {
    const scrollContainerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!lastScannedCode || !lastScannedAt) return;
        const rafId = window.requestAnimationFrame(() => {
            const container = scrollContainerRef.current;
            if (!container) return;
            const nodes = container.querySelectorAll<HTMLElement>('[data-cart-code]');
            const visibleNode = Array.from(nodes).find(
                (el) => el.dataset.cartCode === lastScannedCode && el.offsetParent !== null,
            );
            if (visibleNode) {
                const rowEl = visibleNode.closest('tr') ?? visibleNode;
                rowEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } else {
                container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
            }
        });
        return () => window.cancelAnimationFrame(rafId);
    }, [lastScannedCode, lastScannedAt, displayItems.length]);
    return (
        <div className="flex-1 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col">
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 font-semibold">
                <div className="flex items-center gap-2 flex-wrap">
                    <span>
                        KERANJANG BELANJA ({displayItems.length} baris · {totalQty} pcs)
                    </span>
                    {hasTwoStageCompounding && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                            <Layers className="h-3 w-3" /> Bertingkat 2-Tahap
                        </span>
                    )}
                    {appliedEventId && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                            <CalendarDays className="h-3 w-3" /> Promo Event Aktif
                        </span>
                    )}
                </div>
                <div className="flex items-center gap-2">
                    {isRepricing && (
                        <span className="text-indigo-600 dark:text-indigo-400 animate-pulse">Menghitung promo &amp; harga...</span>
                    )}
                    {onRequestBulkComplimentary && displayItems.some((it) => !it.is_promo_bonus) && (() => {
                        const nonBonus = displayItems.filter((it) => !it.is_promo_bonus);
                        const allComp = nonBonus.length > 0 && nonBonus.every((it) => Boolean(it.is_complimentary));
                        const sumQty = nonBonus.reduce((acc, it) => acc + it.qty, 0);
                        const sumRetail = nonBonus.reduce((acc, it) => acc + it.harga * it.qty, 0);
                        const firstComp = nonBonus.find((it) => it.is_complimentary);
                        return (
                            <button
                                type="button"
                                onClick={() =>
                                    onRequestBulkComplimentary({
                                        itemCount: nonBonus.length,
                                        totalQty: sumQty,
                                        totalRetailRef: sumRetail,
                                        allComplimentary: allComp,
                                        sampleReason: firstComp?.complimentary_reason,
                                        sampleCostBearer: firstComp?.cost_bearer,
                                        sampleNote: firstComp?.complimentary_note,
                                    })
                                }
                                title="Tandai seluruh item di keranjang sebagai Hadiah (Complimentary) cukup dengan 1x PIN Supervisor"
                                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition ${
                                    allComp
                                        ? 'bg-purple-600 text-white hover:bg-purple-700 shadow-xs'
                                        : 'border border-purple-300 dark:border-purple-700 bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 hover:bg-purple-100 dark:hover:bg-purple-950/70'
                                }`}
                            >
                                <Gift className="h-3.5 w-3.5" />
                                <span>{allComp ? 'Semua Hadiah (Ubah/Batal)' : 'Semua Hadiah (1x PIN)'}</span>
                            </button>
                        );
                    })()}
                </div>
            </div>

            <div ref={scrollContainerRef} className="flex-1 overflow-y-auto">
                {displayItems.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-slate-400 p-6 sm:p-8 text-center">
                        <Barcode className="h-12 w-12 mb-3 opacity-30" />
                        <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">Siap menerima scan barcode</p>
                        <p className="text-xs mt-1 max-w-md">
                            Gunakan tombol <strong>Kamera</strong> di HP/Tablet, scan USB barcode, ketik{' '}
                            <code className="font-mono bg-slate-100 dark:bg-slate-800 px-1 rounded">qty*barcode</code>, atau buka tab{' '}
                            <strong>Katalog</strong>.
                        </p>
                        <div className="mt-4 flex lg:hidden gap-2">
                            <button
                                type="button"
                                onClick={onOpenCameraScanner}
                                className="rounded-xl bg-emerald-600 text-white px-4 py-2 text-xs font-bold flex items-center gap-1.5 shadow-sm"
                            >
                                <Camera className="h-4 w-4" /> Scan Kamera
                            </button>
                            <button
                                type="button"
                                onClick={onOpenMobileCatalog}
                                className="rounded-xl bg-indigo-600 text-white px-4 py-2 text-xs font-bold flex items-center gap-1.5 shadow-sm"
                            >
                                <LayoutGrid className="h-4 w-4" /> Buka Katalog
                            </button>
                        </div>
                    </div>
                ) : (
                    <>
                        {/* Phone Touch Cart Cards (< md) */}
                        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                            {displayItems.map((item) => {
                                const layerBadge = resolveLayerBadge(item);
                                return (
                                    <div
                                        key={`m-${item.seq}-${item.kode_produk}-${item.is_promo_bonus ? 'bonus' : item.is_split_line ? 'split' : 'paid'}`}
                                        className={`p-3 space-y-2 ${item.is_promo_bonus ? 'bg-emerald-50/70 dark:bg-emerald-950/30' : ''}`}
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                                                    {!item.is_promo_bonus && <FsnInlineBadge source={item} />}
                                                    {item.is_bundle_parent && (
                                                        <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded-full bg-indigo-600 text-white shrink-0">PAKET</span>
                                                    )}
                                                    <span data-cart-code={item.kode_produk}>{item.nama_produk}</span>{!item.is_promo_bonus && lastScannedCode && item.kode_produk === lastScannedCode && (<span className="inline-flex items-center gap-1 text-[9px] font-extrabold px-1.5 py-0.5 rounded-full bg-indigo-600 text-white animate-pulse">SCAN TERAKHIR</span>)}
                                                    {item.is_promo_bonus && (
                                                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-600 text-white">
                                                            <Gift className="h-2.5 w-2.5" /> {item.promo_label || 'GRATIS'}
                                                        </span>
                                                    )}
                                                    {item.is_split_line && !item.is_promo_bonus && (
                                                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300">
                                                            AUTO-SPLIT
                                                        </span>
                                                    )}
                                                    {!item.is_promo_bonus && layerBadge && (
                                                        <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full ${layerBadge.cls}`}>
                                                            {layerBadge.label}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-2 flex-wrap">
                                                    <button
                                                        type="button"
                                                        disabled={item.is_promo_bonus}
                                                        onClick={() => onRequestPriceOverride(item.kode_produk, item.harga)}
                                                        className="font-semibold hover:underline"
                                                    >
                                                        {item.is_promo_bonus ? 'Rp 0' : formatCurrency(item.harga)}
                                                    </button>
                                                    {!item.is_promo_bonus && (
                                                        <button
                                                            type="button"
                                                            onClick={() => onRequestManualDiscount(item.kode_produk, item.diskon_persen)}
                                                            className="text-emerald-700 dark:text-emerald-400 font-semibold"
                                                        >
                                                            {item.diskon_persen > 0
                                                                ? `Diskon -${item.diskon_persen}% (${formatCurrency(item.diskon_angka)})`
                                                                : '+ Diskon'}
                                                        </button>
                                                    )}
                                                </div>
                                                {item.discount_source && !item.is_promo_bonus && (
                                                    <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-medium truncate">
                                                        {item.discount_source}
                                                    </div>
                                                )}
                                            </div>
                                            {!item.is_promo_bonus && (
                                                <button
                                                    type="button"
                                                    title={
                                                        item.is_split_line
                                                            ? `Hapus baris split ini (-${item.qty} pcs)`
                                                            : 'Hapus item dari keranjang'
                                                    }
                                                    onClick={() => {
                                                        if (item.is_split_line) {
                                                            onAdjustQty(item.kode_produk, -item.qty, item.nama_produk);
                                                        } else {
                                                            onRemoveItem(item.kode_produk);
                                                        }
                                                    }}
                                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </button>
                                            )}
                                        </div>
                                        <div className="flex items-center justify-between gap-2">
                                            {item.is_promo_bonus ? (
                                                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                                                    Bonus {item.qty} pcs
                                                </span>
                                            ) : (
                                                <div className={`inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 ${!item.is_promo_bonus && lastScannedCode && item.kode_produk === lastScannedCode ? "ring-2 ring-indigo-500 border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/60" : ""}`}>
                                                    <button
                                                        type="button"
                                                        onClick={() => onAdjustQty(item.kode_produk, -1, item.nama_produk)}
                                                        className="p-2 text-slate-700 dark:text-slate-200 active:bg-slate-200 dark:active:bg-slate-700 rounded-l-xl"
                                                    >
                                                        <Minus className="h-3.5 w-3.5" />
                                                    </button>
                                                    <CartQtyInput
                                                        qty={item.qty}
                                                        syncKey={totalQty}
                                                        onCommit={(nextQty) =>
                                                            onAdjustQty(item.kode_produk, nextQty - item.qty, item.nama_produk)
                                                        }
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => onAdjustQty(item.kode_produk, 1, item.nama_produk)}
                                                        className="p-2 text-slate-700 dark:text-slate-200 active:bg-slate-200 dark:active:bg-slate-700 rounded-r-xl"
                                                    >
                                                        <Plus className="h-3.5 w-3.5" />
                                                    </button>
                                                </div>
                                            )}
                                            <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                                                {formatCurrency(item.total)}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        {/* Tablet & Desktop Table (md+) */}
                        <table className="hidden md:table w-full text-sm">
                            <thead className="bg-slate-50/90 dark:bg-slate-800/90 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 sticky top-0 border-b border-slate-200 dark:border-slate-800">
                                <tr>
                                    <th className="py-2.5 pl-4 text-left w-10">#</th>
                                    <th className="py-2.5 text-left">Produk</th>
                                    <th className="py-2.5 text-center w-32">Qty</th>
                                    <th className="py-2.5 text-right w-32">Harga</th>
                                    <th className="py-2.5 text-right w-28">Diskon</th>
                                    <th className="py-2.5 text-right w-36">Subtotal</th>
                                    <th className="py-2.5 pr-4 text-right w-12"></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                                {displayItems.map((item, idx) => {
                                    const stackedLogs = itemDiscountLogsBySeq.get(item.seq) ?? [];
                                    const layerBadge = resolveLayerBadge(item);
                                    const rowRefKey = `${item.seq}-${item.kode_produk}`;

                                    return (
                                        <tr
                                            key={`${item.seq}-${item.kode_produk}-${item.is_promo_bonus ? 'bonus' : item.is_split_line ? 'split' : 'paid'}`}
                                            onClick={() => onSelectRow(idx)}
                                            className={`cursor-pointer transition ${selectedRowIdx === idx
                                                ? 'bg-indigo-50/90 dark:bg-indigo-950/50 ring-1 ring-inset ring-indigo-400/70'
                                                : item.is_promo_bonus
                                                    ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                                                    : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                                                }`}
                                        >
                                            <td className="py-3 pl-4 text-xs text-slate-400 font-mono">{item.seq}</td>
                                            <td className="py-3 pr-2">
                                                <div className="font-semibold flex items-center gap-1.5 flex-wrap">
                                                    {!item.is_promo_bonus && <FsnInlineBadge source={item} />}
                                                    {item.is_bundle_parent && (
                                                        <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded-full bg-indigo-600 text-white shrink-0">PAKET</span>
                                                    )}
                                                    <span data-cart-code={item.kode_produk}>{item.nama_produk}</span>{!item.is_promo_bonus && lastScannedCode && item.kode_produk === lastScannedCode && (<span className="inline-flex items-center gap-1 text-[9px] font-extrabold px-1.5 py-0.5 rounded-full bg-indigo-600 text-white animate-pulse">SCAN TERAKHIR</span>)}
                                                    {item.is_promo_bonus && (
                                                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-600 text-white">
                                                            <Gift className="h-3 w-3" /> {item.promo_label || 'GRATIS'}
                                                        </span>
                                                    )}
                                                    {item.is_split_line && !item.is_promo_bonus && (
                                                        <span className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                                                            AUTO-SPLIT KUOTA
                                                        </span>
                                                    )}
                                                    {!item.is_promo_bonus && layerBadge && (
                                                        <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full ${layerBadge.cls}`}>
                                                            {layerBadge.label}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="text-[11px] text-slate-400 font-mono flex items-center gap-2 flex-wrap">
                                                    <span>{item.kode_barcode || item.kode_produk}</span>
                                                    {item.discount_source && !item.is_promo_bonus && (
                                                        <span className="font-sans text-emerald-700 dark:text-emerald-400 font-medium">
                                                            • {item.discount_source}
                                                        </span>
                                                    )}
                                                </div>
                                                {stackedLogs.length > 1 && !item.is_promo_bonus && (
                                                    <div className="mt-1 flex flex-wrap gap-1">
                                                        {stackedLogs.map((dl, li) => (
                                                            <span
                                                                key={`${dl.discount_name}-${li}`}
                                                                className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                                                            >
                                                                P{dl.priority}: {dl.discount_name} (-{formatCurrency(dl.discount_amount)})
                                                            </span>
                                                        ))}
                                                    </div>
                                                )}
                                            </td>
                                            <td className="py-3 text-center">
                                                {item.is_promo_bonus ? (
                                                    <span className="font-bold text-emerald-700 dark:text-emerald-400">{item.qty}</span>
                                                ) : (
                                                    <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                onAdjustQty(item.kode_produk, -1, item.nama_produk);
                                                            }}
                                                            className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                                                        >
                                                            <Minus className="h-3.5 w-3.5" />
                                                        </button>
                                                        <CartQtyInput
                                                            qty={item.qty}
                                                            syncKey={totalQty}
                                                            inputRef={(el) => {
                                                                qtyInputRefs.current[rowRefKey] = el;
                                                            }}
                                                            onCommit={(nextQty) =>
                                                                onAdjustQty(item.kode_produk, nextQty - item.qty, item.nama_produk)
                                                            }
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                onAdjustQty(item.kode_produk, 1, item.nama_produk);
                                                            }}
                                                            className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                                                        >
                                                            <Plus className="h-3.5 w-3.5" />
                                                        </button>
                                                    </div>
                                                )}
                                            </td>
                                            <td className="py-3 text-right">
                                                {item.is_promo_bonus ? (
                                                    <span className="text-emerald-700 dark:text-emerald-400 font-semibold">Rp 0</span>
                                                ) : item.is_complimentary ? (
                                                    <div className="inline-flex flex-col items-end tabular-nums">
                                                        <span className="text-[10px] line-through text-slate-400">
                                                            {formatCurrency(item.harga)}
                                                        </span>
                                                        <span className="text-purple-700 dark:text-purple-300 font-extrabold">
                                                            Rp 0
                                                        </span>
                                                    </div>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => onRequestPriceOverride(item.kode_produk, item.harga)}
                                                        title="Klik untuk override harga (butuh izin / PIN Supervisor)"
                                                        className="hover:underline font-medium"
                                                    >
                                                        {formatCurrency(item.harga)}
                                                    </button>
                                                )}
                                            </td>
                                            <td className="py-3 text-right">
                                                {item.is_promo_bonus ? (
                                                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">100%</span>
                                                ) : item.is_complimentary ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => onRequestComplimentary?.(item)}
                                                        title="Klik untuk ubah atau batalkan status Hadiah (Complimentary)"
                                                        className="inline-flex flex-col items-end gap-0.5 text-right"
                                                    >
                                                        <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 dark:bg-purple-950/70 text-purple-800 dark:text-purple-200 px-2 py-0.5 text-[10px] font-extrabold">
                                                            <Gift className="h-3 w-3" /> HADIAH
                                                        </span>
                                                        <span className="text-[9px] font-semibold text-purple-600 dark:text-purple-400">
                                                            {item.complimentary_reason || 'FREE_GIFT'} | {item.cost_bearer || 'INTERNAL'}
                                                        </span>
                                                    </button>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => onRequestManualDiscount(item.kode_produk, item.diskon_persen)}
                                                        title="Klik untuk ubah diskon manual item (0-99%; untuk hadiah gunakan ikon Gift)"
                                                        className="inline-flex flex-col items-end text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                                                    >
                                                        <span>
                                                            {item.diskon_persen > 0 ? (
                                                                `${item.diskon_persen}%`
                                                            ) : (
                                                                <Percent className="h-3 w-3 opacity-40" />
                                                            )}
                                                        </span>
                                                        {item.diskon_angka > 0 && (
                                                            <span className="text-[10px] font-normal opacity-85">
                                                                -{formatCurrency(item.diskon_angka)}
                                                            </span>
                                                        )}
                                                    </button>
                                                )}
                                            </td>
                                            <td className="py-3 text-right font-bold">
                                                {item.is_complimentary ? (
                                                    <span className="text-purple-700 dark:text-purple-300">{formatCurrency(0)}</span>
                                                ) : (
                                                    formatCurrency(item.total)
                                                )}
                                            </td>
                                            <td className="py-3 pr-4 text-right">
                                                {!item.is_promo_bonus && (
                                                    <div className="inline-flex items-center gap-1">
                                                        {onRequestComplimentary && (
                                                            <button
                                                                type="button"
                                                                title={
                                                                    item.is_complimentary
                                                                        ? `Ubah / Batalkan Hadiah (${item.complimentary_reason || 'FREE_GIFT'} | ${item.cost_bearer || 'INTERNAL'})`
                                                                        : 'Tandai Sebagai Hadiah (Complimentary / Free Gift - PIN Supervisor)'
                                                                }
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    onRequestComplimentary(item);
                                                                }}
                                                                className={`p-1.5 rounded-lg transition ${
                                                                    item.is_complimentary
                                                                        ? 'text-purple-700 bg-purple-100 dark:text-purple-200 dark:bg-purple-950/70'
                                                                        : 'text-slate-400 hover:text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/50'
                                                                }`}
                                                            >
                                                                <Gift className="h-4 w-4" />
                                                            </button>
                                                        )}
                                                        <button
                                                            type="button"
                                                            title={
                                                                item.is_split_line
                                                                    ? `Hapus baris split ini (-${item.qty} pcs)`
                                                                    : 'Hapus item dari keranjang'
                                                            }
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                if (item.is_split_line) {
                                                                    onAdjustQty(item.kode_produk, -item.qty, item.nama_produk);
                                                                } else {
                                                                    onRemoveItem(item.kode_produk);
                                                                }
                                                            }}
                                                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                                                        >
                                                            <Trash2 className="h-4 w-4" />
                                                    </button>
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </>
                )}
            </div>

            {/* Quick Bar: Event Sedang Berlangsung (diurutkan LIVE teratas + label Jam Sesi) */}
            {activeEvents.length > 0 && (
                <div className="border-t border-slate-200 dark:border-slate-800 bg-amber-50/70 dark:bg-amber-950/20 px-3.5 py-2 shrink-0">
                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wide text-amber-700 dark:text-amber-400 shrink-0">
                            <CalendarDays className="h-3.5 w-3.5" />
                            Event Aktif:
                        </span>

                        {activeEvents.slice(0, 6).map((ev) => {
                            const isPicked = isEventMode && eventCode === ev.kode_event;
                            const start = dateSlice(ev.event_start_date);
                            const end = dateSlice(ev.event_end_date);
                            const slot = formatEventTimeSlot(ev);
                            const timeStatus = getEventTimeStatus(ev, currentHHMM);
                            const isTimed = ev.is_all_day === false;

                            return (
                                <button
                                    key={ev.event_id}
                                    type="button"
                                    onClick={() => onQuickSelectEvent(ev)}
                                    title={
                                        isPicked
                                            ? 'Klik untuk batal & kembali ke Store'
                                            : `Klik untuk tautkan transaksi ke ${ev.nama_event} • Sesi: ${slot}${start ? ` (${start} s/d ${end || start})` : ''}${ev.pic_name ? ` • PIC: ${ev.pic_name}` : ''}`
                                    }
                                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold border transition shrink-0 ${isPicked
                                        ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-xs'
                                        : timeStatus === 'LIVE'
                                            ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border-emerald-400/80 dark:border-emerald-700 hover:bg-emerald-50/60 dark:hover:bg-emerald-950/40'
                                            : 'bg-white/75 dark:bg-slate-900/75 text-slate-500 dark:text-slate-400 border-slate-300/80 dark:border-slate-700 hover:border-amber-400'
                                        }`}
                                >
                                    {isPicked ? (
                                        <Check className="h-3 w-3 shrink-0" />
                                    ) : timeStatus === 'LIVE' ? (
                                        <span
                                            className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0"
                                            title="Sedang berlangsung (LIVE)"
                                        />
                                    ) : null}

                                    <span className="max-w-[165px] truncate">{ev.nama_event}</span>

                                    {isTimed && (
                                        <span
                                            className={`text-[9px] px-1.5 py-0.2 rounded font-mono font-extrabold ${isPicked
                                                ? 'bg-slate-950/20 text-slate-950'
                                                : timeStatus === 'LIVE'
                                                    ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                                    : timeStatus === 'UPCOMING'
                                                        ? 'bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300'
                                                        : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                                                }`}
                                        >
                                            {slot}
                                        </span>
                                    )}

                                    {ev.promotion_name && (
                                        <span
                                            className={`text-[9px] px-1.5 py-0.2 rounded font-extrabold ${isPicked
                                                ? 'bg-slate-950/20 text-slate-950'
                                                : 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                                                }`}
                                        >
                                            PROMO
                                        </span>
                                    )}
                                    {isPicked && <X className="h-3 w-3 ml-0.5 opacity-80" />}
                                </button>
                            );
                        })}

                        <button
                            type="button"
                            onClick={onOpenEventModal}
                            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 shrink-0 transition"
                        >
                            {activeEvents.length > 6 ? `Semua (${activeEvents.length})` : 'Cari Event'}
                        </button>
                    </div>
                </div>
            )}

            {/* Strip Katalog Barang Promo Spesial Hari Ini */}
            <PromoCatalogStrip
                kodeCabang={kodeCabang}
                cartProductCodes={cartProductCodes}
                onAddPromoProduct={onAddPromoProduct}
            />
        </div>
    );
}