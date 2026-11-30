import { Award, Layers, Trash2 } from 'lucide-react';
import type { PaymentMethodRow } from '../../../lib/backofficeApi';
import { formatCurrency } from '../../../lib/format';
import type { AppliedDiscountLog, Customer, RepriceCartResult } from '../../../types/pos';
import { POINT_VALUE_RP, formatSignedCurrency, getMethodIcon, type SplitLeg } from './paymentHelpers';

interface PaymentLeftSummaryColumnProps {
    priced: RepriceCartResult;
    customer: Customer | null;
    invoiceDiscountLogs: AppliedDiscountLog[];
    subtotalAfterItemDisc: number;
    hasTwoStageCompounding: boolean;
    loyaltyDiscountRp: number;
    exactTotalAfterLoyalty: number;
    cashRoundingMode: string;
    cashRoundingUnit: number;
    cashRoundingAmount: number;
    effectiveGrandTotal: number;
    hasCashComponent: boolean;
    availablePoints: number;
    availableCashback: number;
    redeemPoints: number;
    redeemCashback: number;
    onChangeRedeemPoints: (pts: number) => void;
    onChangeRedeemCashback: (amt: number) => void;
    onResetLoyalty: () => void;
    activeMethods: PaymentMethodRow[];
    selectedMethodKey: string;
    onSelectMethod: (methodKey: string) => void;
    splitMode: boolean;
    splitLegs: SplitLeg[];
    splitRemaining: number;
    onRemoveSplitLeg: (idx: number) => void;
    isPureDeduksi: boolean;
    paidAmount: number;
    changeAmount: number;
}

export function PaymentLeftSummaryColumn({
    priced,
    customer,
    invoiceDiscountLogs,
    subtotalAfterItemDisc,
    hasTwoStageCompounding,
    loyaltyDiscountRp,
    exactTotalAfterLoyalty,
    cashRoundingMode,
    cashRoundingUnit,
    cashRoundingAmount,
    effectiveGrandTotal,
    hasCashComponent,
    availablePoints,
    availableCashback,
    redeemPoints,
    redeemCashback,
    onChangeRedeemPoints,
    onChangeRedeemCashback,
    onResetLoyalty,
    activeMethods,
    selectedMethodKey,
    onSelectMethod,
    splitMode,
    splitLegs,
    splitRemaining,
    onRemoveSplitLeg,
    isPureDeduksi,
    paidAmount,
    changeAmount,
}: PaymentLeftSummaryColumnProps) {
    return (
        <div className="lg:col-span-5 p-5 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-4">
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-1.5 text-sm">
                <div className="flex justify-between text-slate-500 dark:text-slate-400">
                    <span>Subtotal ({priced.items.length} baris)</span>
                    <span className="tabular-nums">{formatCurrency(priced.subtotal)}</span>
                </div>

                {(priced.item_discount_total ?? 0) > 0 && (
                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-medium text-xs">
                        <span>Diskon Produk (Tahap 1)</span>
                        <span className="tabular-nums">-{formatCurrency(priced.item_discount_total)}</span>
                    </div>
                )}

                {hasTwoStageCompounding && (
                    <div className="flex justify-between text-[11px] text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-1">
                        <span>Subtotal Setelah Item</span>
                        <span className="tabular-nums">{formatCurrency(subtotalAfterItemDisc)}</span>
                    </div>
                )}

                {invoiceDiscountLogs.length > 0 ? (
                    <div className="space-y-1">
                        {invoiceDiscountLogs.map((dl, idx) => (
                            <div
                                key={`${dl.discount_name}-${idx}`}
                                className="flex justify-between gap-2 text-xs text-amber-600 dark:text-amber-400 font-semibold"
                            >
                                <span className="truncate inline-flex items-center gap-1">
                                    <Layers className="w-3 h-3 shrink-0" />
                                    <span className="truncate">{dl.discount_name}</span>
                                </span>
                                <span className="tabular-nums shrink-0">-{formatCurrency(dl.discount_amount)}</span>
                            </div>
                        ))}
                    </div>
                ) : (
                    (priced.cart_discount_total ?? 0) > 0 && (
                        <div className="flex justify-between text-xs text-amber-600 dark:text-amber-400 font-semibold">
                            <span>Diskon Invoice / Member (Tahap 2)</span>
                            <span className="tabular-nums">-{formatCurrency(priced.cart_discount_total)}</span>
                        </div>
                    )
                )}

                {priced.tax_amount > 0 && (
                    <div className="flex justify-between text-slate-500 dark:text-slate-400 text-xs">
                        <span>PPN</span>
                        <span className="tabular-nums">{formatCurrency(priced.tax_amount)}</span>
                    </div>
                )}
                {priced.service_charge > 0 && (
                    <div className="flex justify-between text-slate-500 dark:text-slate-400 text-xs">
                        <span>Service Charge</span>
                        <span className="tabular-nums">{formatCurrency(priced.service_charge)}</span>
                    </div>
                )}
                {loyaltyDiscountRp > 0 && (
                    <div className="flex justify-between text-amber-600 dark:text-amber-400 font-semibold text-xs">
                        <span>Tukar Poin / Cashback</span>
                        <span className="tabular-nums">-{formatCurrency(loyaltyDiscountRp)}</span>
                    </div>
                )}

                {cashRoundingAmount !== 0 && (
                    <>
                        <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 border-t border-slate-100 dark:border-slate-800 pt-1.5">
                            <span>Total</span>
                            <span className="tabular-nums">{formatCurrency(exactTotalAfterLoyalty)}</span>
                        </div>
                        <div className="flex justify-between text-sky-600 dark:text-sky-400 font-semibold text-xs">
                            <span>
                                Pembulatan Tunai ({cashRoundingMode} Rp {cashRoundingUnit})
                            </span>
                            <span className="tabular-nums">{formatSignedCurrency(cashRoundingAmount)}</span>
                        </div>
                    </>
                )}

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between items-baseline">
                    <span className="font-bold text-slate-900 dark:text-white">GRAND TOTAL</span>
                    <span className="text-2xl font-extrabold text-indigo-700 dark:text-indigo-400 tabular-nums">
                        {formatCurrency(effectiveGrandTotal)}
                    </span>
                </div>

                {!hasCashComponent && cashRoundingUnit > 1 && exactTotalAfterLoyalty % cashRoundingUnit !== 0 && (
                    <div className="text-[10px] text-slate-400 text-right">
                        Non-tunai ditagih nominal eksak sampai Rp 1
                    </div>
                )}
            </div>

            {/* Member Point & Cashback Redeem Panel */}
            {customer && (availablePoints > 0 || availableCashback > 0) && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/30 p-3 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-amber-900 dark:text-amber-200 inline-flex items-center gap-1.5">
                            <Award className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                            Tukar Poin &amp; Cashback ({customer.membership_name || 'Member'})
                        </span>
                        {(redeemPoints > 0 || redeemCashback > 0) && (
                            <button
                                type="button"
                                onClick={onResetLoyalty}
                                className="text-[10px] font-bold text-rose-600 dark:text-rose-400 hover:underline"
                            >
                                Reset
                            </button>
                        )}
                    </div>

                    {availablePoints > 0 && (
                        <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] text-slate-700 dark:text-slate-300">
                                <span>
                                    Saldo Poin: <b>{availablePoints.toLocaleString('id-ID')}</b> (
                                    {formatCurrency(availablePoints * POINT_VALUE_RP)})
                                </span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        const maxPtsByTotal = Math.floor(
                                            Math.max(0, priced.grand_total - redeemCashback) / POINT_VALUE_RP,
                                        );
                                        const maxPts = Math.min(availablePoints, maxPtsByTotal);
                                        onChangeRedeemPoints(redeemPoints > 0 ? 0 : maxPts);
                                    }}
                                    className="px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-bold"
                                >
                                    {redeemPoints > 0 ? 'Batal Poin' : 'Pakai Maks'}
                                </button>
                            </div>
                            <div className="flex items-center gap-2">
                                <input
                                    type="number"
                                    min={0}
                                    max={Math.min(
                                        availablePoints,
                                        Math.floor(Math.max(0, priced.grand_total - redeemCashback) / POINT_VALUE_RP),
                                    )}
                                    value={redeemPoints || ''}
                                    onChange={(e) => {
                                        const raw = Math.max(0, Math.floor(Number(e.target.value) || 0));
                                        const cap = Math.min(
                                            availablePoints,
                                            Math.floor(Math.max(0, priced.grand_total - redeemCashback) / POINT_VALUE_RP),
                                        );
                                        onChangeRedeemPoints(Math.min(raw, cap));
                                    }}
                                    placeholder="Jumlah poin ditukar (1 poin = Rp 100)"
                                    className="flex-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs tabular-nums"
                                />
                                <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300 tabular-nums shrink-0">
                                    = {formatCurrency(redeemPoints * POINT_VALUE_RP)}
                                </span>
                            </div>
                        </div>
                    )}

                    {availableCashback > 0 && (
                        <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] text-slate-700 dark:text-slate-300">
                                <span>
                                    Saldo Cashback: <b>{formatCurrency(availableCashback)}</b>
                                </span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        const cap = Math.min(
                                            availableCashback,
                                            Math.max(0, Math.floor(priced.grand_total - redeemPoints * POINT_VALUE_RP)),
                                        );
                                        onChangeRedeemCashback(redeemCashback > 0 ? 0 : cap);
                                    }}
                                    className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold"
                                >
                                    {redeemCashback > 0 ? 'Batal Cashback' : 'Pakai Maks'}
                                </button>
                            </div>
                            <input
                                type="number"
                                min={0}
                                max={Math.min(
                                    availableCashback,
                                    Math.max(0, Math.floor(priced.grand_total - redeemPoints * POINT_VALUE_RP)),
                                )}
                                value={redeemCashback || ''}
                                onChange={(e) => {
                                    const raw = Math.max(0, Math.floor(Number(e.target.value) || 0));
                                    const cap = Math.min(
                                        availableCashback,
                                        Math.max(0, Math.floor(priced.grand_total - redeemPoints * POINT_VALUE_RP)),
                                    );
                                    onChangeRedeemCashback(Math.min(raw, cap));
                                }}
                                placeholder="Nominal cashback dipakai (Rp)"
                                className="w-full rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs tabular-nums"
                            />
                        </div>
                    )}
                </div>
            )}

            {/* Dynamic Payment Methods from public.t_pay_methode */}
            <div>
                <div className="flex items-center justify-between mb-2">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Metode Pembayaran Aktif
                    </label>
                    <span className="text-[10px] font-mono text-slate-400">t_pay_methode</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2">
                    {activeMethods.map((m) => {
                        const Icon = getMethodIcon(m.method_key);
                        const active = selectedMethodKey === m.method_key;
                        const isDeduksiTab = m.method_key === 'deduksi';
                        return (
                            <button
                                key={m.pay_id}
                                type="button"
                                onClick={() => onSelectMethod(m.method_key)}
                                className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition ${active
                                        ? isDeduksiTab
                                            ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
                                            : 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                                        : isDeduksiTab
                                            ? 'bg-violet-50/70 dark:bg-violet-950/30 text-violet-800 dark:text-violet-200 border-violet-200 dark:border-violet-800/60 hover:border-violet-400'
                                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                                    }`}
                            >
                                <Icon className="w-4 h-4 shrink-0" />
                                <div className="min-w-0">
                                    <div className="text-xs font-bold truncate">{m.pay_name}</div>
                                    <div className={`text-[10px] truncate ${active ? 'text-white/80' : 'text-slate-400'}`}>
                                        {isDeduksiTab ? 'Potong Gaji' : m.pay_code}
                                    </div>
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Split Payment Legs List */}
            {splitMode && (
                <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/60 dark:bg-indigo-950/30 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold text-indigo-800 dark:text-indigo-300">
                        <span>Rincian Bayar Campuran</span>
                        <span>Sisa: {formatCurrency(splitRemaining)}</span>
                    </div>
                    {splitLegs.length === 0 ? (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Pilih metode, masukkan nominal, lalu klik &quot;Tambah Pembayaran&quot;.
                        </p>
                    ) : (
                        <div className="space-y-1.5">
                            {splitLegs.map((leg, idx) => (
                                <div
                                    key={idx}
                                    className="flex items-center justify-between rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-xs"
                                >
                                    <span className="font-semibold text-slate-700 dark:text-slate-200">{leg.label}</span>
                                    <div className="flex items-center gap-2">
                                        <span className="font-bold tabular-nums text-indigo-700 dark:text-indigo-400">
                                            {formatCurrency(leg.amount)}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => onRemoveSplitLeg(idx)}
                                            className="text-rose-500 hover:text-rose-700"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* Live Paid & Change Card */}
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-1.5 text-xs">
                <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">
                        {isPureDeduksi ? 'Nominal Potong Gaji' : 'Total Dibayar'}
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                        {formatCurrency(paidAmount)}
                    </span>
                </div>
                <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Kembalian</span>
                    <span
                        className={`font-extrabold text-sm tabular-nums ${changeAmount > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-300'
                            }`}
                    >
                        {formatCurrency(changeAmount)}
                    </span>
                </div>
            </div>
        </div>
    );
}