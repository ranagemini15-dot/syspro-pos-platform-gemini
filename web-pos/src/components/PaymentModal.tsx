import { getAppTodayIso } from '../lib/regional';
import { getCachedCashierPolicy } from '../lib/cashierPolicyCache';
import { encodeMasterBankNameForSale } from '../lib/receiptPaymentLabel';
import type { PaymentContextInput } from '../types/pos';
import { PaymentGatewayPanel } from './payment/PaymentGatewayPanel';
import { isMethodGatewayMode, paymentGatewayApi, type GatewayCapableMethod, type PaymentGatewayIntent } from '../lib/paymentGatewayApi';
import { useEffect, useMemo, useState , useRef} from 'react';
import { useQuery } from '@tanstack/react-query';
import { Layers, Plus, X } from 'lucide-react';
import { APIError, posApi } from '../lib/api';
import type { PaymentMethodRow } from '../lib/backofficeApi';
import { formatCurrency, generateIdempotencyKey } from '../lib/format';
import {
    getCachedHardwareConfig,
    kickCashDrawer,
    printReceipt,
    resolveReceiptHeaderLines,
    shareDigitalReceipt,
} from '../lib/printBridge';
import { enqueueOfflineTransaction } from '../lib/offlineQueue';
import type {
    AppliedDiscountLog,
    Customer,
    QRISGenerateResult,
    ReceiptPayload,
    RepriceCartResult,
    SalePaymentInput,
} from '../types/pos';
import { useCartStore, type LocalCartLine } from '../store/cartStore';
import {
    FALLBACK_METHODS,
    FALLBACK_QRIS_RAW,
    POINT_VALUE_RP,
    applyCashRoundingClient,
    currentMonthStr,
    getMethodDisplayLabel,
    type SplitLeg,
} from './pos/payment/paymentHelpers';
import { PaymentLeftSummaryColumn } from './pos/payment/PaymentLeftSummaryColumn';
import { CashTenderPanel, DeduksiPayrollPanel, QrisPaymentPanel } from './pos/payment/PaymentMethodPanels';
import { BankTransferPanel } from './pos/payment/BankTransferPanel';
import { PostCheckoutReceiptView } from './pos/payment/PostCheckoutReceiptView';

interface PaymentModalProps {
    priced: RepriceCartResult;
    rawLines: LocalCartLine[];
    kodePameran: string;
    kodeCabang: string;
    terminalId: string;
    kodeSalesType?: number;
    picEventId?: number | null;
    customer: Customer | null;
    isEmployee: boolean;
    employeeDiscountPercent: number;
    eventCode: string;
    promoCode: string;
    notes: string;
    onCompleted: (receipt: ReceiptPayload | null) => void;
    onClose: () => void;
}

export function PaymentModal({
    priced: initialPriced,
    rawLines,
    kodePameran,
    kodeCabang,
    terminalId,
    kodeSalesType,
    picEventId,
    customer,
    isEmployee,
    employeeDiscountPercent,
    eventCode,
    promoCode,
    notes,
    onCompleted,
    onClose,
}: PaymentModalProps) {
    const [livePriced, setLivePriced] = useState<RepriceCartResult>(initialPriced);
    const [paymentRepricing, setPaymentRepricing] = useState(false);
    useEffect(() => {
        setLivePriced(initialPriced);
    }, [initialPriced]);
    const priced = livePriced;

    const setCartCustomer = useCartStore((s) => s.setCustomer);
    const globalDiscountPercent = useCartStore((s) => s.globalDiscountPercent);
    const globalDiscountAmount = useCartStore((s) => s.globalDiscountAmount);

    const [selectedMethodKey, setSelectedMethodKey] = useState<string>('cash');
    const [splitMode, setSplitMode] = useState(false);
    const [splitLegs, setSplitLegs] = useState<SplitLeg[]>([]);
    const [cashInput, setCashInput] = useState(String(Math.round(priced.grand_total)));

    // Bank & QRIS state (t_bank + t_bank_kode)
    const [selectedBankId, setSelectedBankId] = useState<number>(0);
    const [selectedBankCode, setSelectedBankCode] = useState<string>('');
    const [refNumber, setRefNumber] = useState('');
    const [qris, setQris] = useState<QRISGenerateResult | null>(null);
    const [qrisLoading, setQrisLoading] = useState(false);

    // Dual-Mode Payment Gateway (LOCAL vs GATEWAY per metode pembayaran)
    const { data: gatewayRouting } = useQuery({
        queryKey: ['pos-payment-gateway-routing', kodeCabang],
        queryFn: () => paymentGatewayApi.getPOSRouting(),
        staleTime: 30_000,
    });
    const [gatewayIntent, setGatewayIntent] = useState<PaymentGatewayIntent | null>(null);
    const [localFallbackMethods, setLocalFallbackMethods] = useState<Record<string, boolean>>({});
    const gatewayAutoFinalizedRef = useRef<string | null>(null);

    // Deduksi (Potong Gaji) state
    const [selectedEmployee, setSelectedEmployee] = useState<Customer | null>(
        customer && (customer.is_employee || isEmployee) ? customer : null,
    );
    const [payrollPeriod, setPayrollPeriod] = useState<string>(() => currentMonthStr(0));
    const [payrollTenor, setPayrollTenor] = useState<number>(1);
    const [deduksiNote, setDeduksiNote] = useState('');

    // Member Loyalty Point & Cashback Redeem (1 Poin = Rp 100)
    const availablePoints = Math.max(0, Math.floor(customer?.total_points ?? 0));
    const availableCashback = Math.max(0, Math.floor(customer?.cashback_balance ?? 0));
    const [redeemPoints, setRedeemPoints] = useState<number>(0);
    const [redeemCashback, setRedeemCashback] = useState<number>(0);
    const [waPhone, setWaPhone] = useState<string>(customer?.telepon_customer ?? '');

    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [receipt, setReceipt] = useState<ReceiptPayload | null>(null);
    const [printMessage, setPrintMessage] = useState<string | null>(null);

    const idempotencyKey = useMemo(() => generateIdempotencyKey(), []);

    // Multi-layer 2-stage compounding breakdown (Tahap 1 Item -> Tahap 2 Invoice Member/Promo)
    const invoiceDiscountLogs = useMemo(
        () => (priced.applied_discounts ?? []).filter((d) => (d.apply_stage || '').toUpperCase() === 'INVOICE'),
        [priced.applied_discounts],
    );
    const subtotalAfterItemDisc = Math.max(0, priced.subtotal - (priced.item_discount_total ?? 0));
    const hasTwoStageCompounding =
        (priced.item_discount_total ?? 0) > 0 && (priced.cart_discount_total ?? 0) > 0;

    // Load dynamic active payment methods (t_pay_methode), active merchant banks (t_bank), & bank codes (t_bank_kode)
    const { data: paymentConfig } = useQuery({
        queryKey: ['pos-payment-config'],
        queryFn: posApi.getPaymentConfig,
        staleTime: 30_000,
        retry: 1,
    });

    const activeMethods: PaymentMethodRow[] = useMemo(() => {
        const live = paymentConfig?.payment_methods ?? [];
        return live.length > 0 ? live : FALLBACK_METHODS;
    }, [paymentConfig]);

    const merchantBanks = paymentConfig?.banks ?? [];
    const bankCodes = paymentConfig?.bank_codes ?? [];

    useEffect(() => {
        if (activeMethods.length > 0 && !activeMethods.some((m) => m.method_key === selectedMethodKey)) {
            setSelectedMethodKey(activeMethods[0].method_key);
        }
    }, [activeMethods, selectedMethodKey]);

    useEffect(() => {
        if (merchantBanks.length === 0) return;
        if (selectedBankId > 0 && merchantBanks.some((b) => b.bank_id === selectedBankId)) return;
        const qrisBank = merchantBanks.find((b) => Boolean(b.bank_qris_raw));
        setSelectedBankId((qrisBank ?? merchantBanks[0]).bank_id);
    }, [merchantBanks, selectedBankId]);

    const activeMethodMeta = useMemo(
        () => activeMethods.find((m) => m.method_key === selectedMethodKey) ?? activeMethods[0],
        [activeMethods, selectedMethodKey],
    );

    const selectedBank = useMemo(
        () => merchantBanks.find((b) => b.bank_id === selectedBankId) ?? merchantBanks[0] ?? null,
        [merchantBanks, selectedBankId],
    );

    const loyaltyDiscountRp = Math.min(
        Math.max(0, priced.grand_total),
        Math.max(0, redeemPoints) * POINT_VALUE_RP + Math.max(0, redeemCashback),
    );
    const exactTotalAfterLoyalty = Math.max(0, Math.round(priced.grand_total - loyaltyDiscountRp));

    // Cash-Only Rounding: pembulatan hanya aktif bila ada komponen Tunai; Non-Tunai tetap eksak Rp 1
    const cashRoundingMode = priced.rounding_mode || 'DOWN';
    const cashRoundingUnit =
        cashRoundingMode.toUpperCase() === 'NONE' || cashRoundingMode.toUpperCase() === 'OFF'
            ? 0
            : priced.rounding_value && priced.rounding_value > 0
                ? priced.rounding_value
                : 100;

    const nonCashSplitSum = useMemo(
        () => splitLegs.filter((l) => l.method !== 'cash').reduce((s, l) => s + l.amount, 0),
        [splitLegs],
    );

    const hasCashComponent = splitMode
        ? selectedMethodKey === 'cash' || splitLegs.some((l) => l.method === 'cash')
        : selectedMethodKey === 'cash';

    const { cashRoundingAmount, effectiveGrandTotal } = useMemo(() => {
        if (!hasCashComponent) {
            return { cashRoundingAmount: 0, effectiveGrandTotal: exactTotalAfterLoyalty };
        }
        const rawCashDue = Math.max(0, exactTotalAfterLoyalty - nonCashSplitSum);
        const { rounded, diff } = applyCashRoundingClient(rawCashDue, cashRoundingMode, cashRoundingUnit);
        return {
            cashRoundingAmount: diff,
            effectiveGrandTotal: nonCashSplitSum + rounded,
        };
    }, [hasCashComponent, exactTotalAfterLoyalty, nonCashSplitSum, cashRoundingMode, cashRoundingUnit]);

    const splitTotalPaid = useMemo(() => splitLegs.reduce((s, l) => s + l.amount, 0), [splitLegs]);
    const splitRemaining = Math.max(0, Math.round(effectiveGrandTotal) - splitTotalPaid);

    useEffect(() => {
        if (!splitMode) {
            setCashInput(String(Math.round(effectiveGrandTotal)));
        } else {
            setCashInput(String(splitRemaining));
        }
    }, [effectiveGrandTotal, splitMode, splitRemaining, selectedMethodKey]);

    const usesDeduksi = splitMode
        ? splitLegs.some((l) => l.method === 'deduksi')
        : selectedMethodKey === 'deduksi';

    const isPureDeduksi = !splitMode && selectedMethodKey === 'deduksi';


    const issuerBankForReprice = useMemo(
        () => bankCodes.find((b) => b.bank_code === selectedBankCode) ?? null,
        [bankCodes, selectedBankCode],
    );
        const isCardMethodForReprice = selectedMethodKey === 'credit_card' || selectedMethodKey === 'debit_card';
    const activeBankCodeForReprice =
        selectedMethodKey === 'cash' || selectedMethodKey === 'deduksi' || selectedMethodKey === 'qris'
            ? ''
            : isCardMethodForReprice
                ? selectedBankCode
                : (selectedBankCode || selectedBank?.bank_code || '');
    const activeBankNameForReprice =
        selectedMethodKey === 'cash' || selectedMethodKey === 'deduksi' || selectedMethodKey === 'qris'
            ? ''
            : isCardMethodForReprice
                ? (issuerBankForReprice?.bank_name || '')
                : (issuerBankForReprice?.bank_name || selectedBank?.bank_name || '');

    useEffect(() => {
        if (receipt || rawLines.length === 0) return;
        let cancelled = false;
        const effCustomer = usesDeduksi && selectedEmployee ? selectedEmployee : customer;
        const effIsEmployee = Boolean(usesDeduksi || isEmployee || effCustomer?.is_employee);
        const paymentCtx: PaymentContextInput[] =
            splitMode && splitLegs.length > 0
                ? splitLegs.map((l) => ({
                    payment_method: l.method,
                    bank_code: l.bank_code || undefined,
                    nama_bank: l.nama_bank || undefined,
                    amount: l.amount,
                }))
                : [
                    {
                        payment_method: selectedMethodKey,
                        bank_code: activeBankCodeForReprice || undefined,
                        nama_bank: activeBankNameForReprice || undefined,
                    },
                ];

        setPaymentRepricing(true);
        const timer = window.setTimeout(() => {
            void posApi
                .repriceCart({
                    kode_pameran: kodePameran,
                    kode_cabang: kodeCabang,
                    terminal_id: terminalId,
                    cust_kode: effCustomer?.kode_customer ?? '',
                    is_employee: effIsEmployee,
                    employee_discount_percent: employeeDiscountPercent,
                    global_discount_percent: globalDiscountPercent > 0 ? globalDiscountPercent : undefined,
                    global_discount_amount: globalDiscountAmount > 0 ? globalDiscountAmount : undefined,
                    event_code: eventCode,
                    promo_code: promoCode,
                    payment_method: paymentCtx[0]?.payment_method,
                    bank_code: paymentCtx[0]?.bank_code,
                    nama_bank: paymentCtx[0]?.nama_bank,
                    payments: paymentCtx,
                    items: rawLines.map((l) => ({
                        kode_produk: l.kode_produk,
                        qty: l.qty,
                        override_price: l.override_price,
                        manual_discount_percent: l.manual_discount_percent,
                        is_complimentary: l.is_complimentary,
                        complimentary_reason: l.complimentary_reason,
                        cost_bearer: l.cost_bearer,
                        complimentary_approved_by: l.complimentary_approved_by,
                        complimentary_note: l.complimentary_note,
                    })),
                })
                .then((res) => {
                    if (!cancelled) setLivePriced(res);
                })
                .catch(() => {})
                .finally(() => {
                    if (!cancelled) setPaymentRepricing(false);
                });
        }, 120);

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
        /* eslint-disable-next-line react-hooks/exhaustive-deps */
    }, [
        receipt,
        selectedMethodKey,
        selectedBankId,
        selectedBankCode,
        splitMode,
        splitLegs,
        selectedEmployee?.kode_customer,
        customer?.kode_customer,
    ]);

    const paymentRuleAlerts = useMemo(
        () =>
            (priced.alerts ?? []).filter(
                (a) => a.type === 'PAYMENT_RULE_EXCLUDED' || a.type === 'PAYMENT_PROMO_INFO',
            ),
        [priced.alerts],
    );
    const paymentDiscountDelta = Math.round(initialPriced.grand_total - priced.grand_total);
    const paidAmount = splitMode
        ? splitTotalPaid
        : selectedMethodKey === 'cash'
            ? Number(cashInput) || 0
            : effectiveGrandTotal;

    const changeAmount = isPureDeduksi ? 0 : Math.max(0, paidAmount - effectiveGrandTotal);

    const deduksiEmployeeValid = !usesDeduksi || Boolean(selectedEmployee && selectedEmployee.kode_customer);
    const canConfirm =
        !paymentRepricing &&
        deduksiEmployeeValid &&
        (splitMode ? splitTotalPaid >= effectiveGrandTotal : paidAmount >= effectiveGrandTotal);

    const qrisAmount = splitMode
        ? Math.max(1, splitRemaining || effectiveGrandTotal)
        : Math.max(1, effectiveGrandTotal);
    const activeQrisRaw = (selectedBank?.bank_qris_raw ?? '').trim() || FALLBACK_QRIS_RAW;
    const isCurrentMethodGateway =
        !localFallbackMethods[selectedMethodKey] &&
        isMethodGatewayMode(gatewayRouting, selectedMethodKey);

    useEffect(() => {
        setGatewayIntent((prev) => {
            if (!prev) return null;
            if (prev.payment_method === selectedMethodKey && Math.abs(prev.amount - qrisAmount) <= 1) {
                return prev;
            }
            return null;
        });
    }, [selectedMethodKey, qrisAmount]);

    const handleGenerateQRIS = async () => {
        setError(null);
        setQrisLoading(true);
        try {
            const res = await posApi.generateQRIS(activeQrisRaw, qrisAmount, terminalId);
            setQris(res);
        } catch (err) {
            setError(err instanceof APIError ? err.message : 'Gagal membuat QRIS dinamis.');
        } finally {
            setQrisLoading(false);
        }
    };

    useEffect(() => {
        if (selectedMethodKey === 'qris' && !isCurrentMethodGateway) {
            void handleGenerateQRIS();
        } else {
            setQris(null);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedMethodKey, selectedBankId, qrisAmount, isCurrentMethodGateway]);

    const handleAddSplitLeg = () => {
        if (selectedMethodKey === 'deduksi' && !selectedEmployee) {
            setError('Pilih karyawan terlebih dahulu sebelum menambahkan potongan gaji (Deduksi).');
            return;
        }
        const amt =
            selectedMethodKey === 'cash' || selectedMethodKey === 'deduksi'
                ? Math.min(
                    Number(cashInput) || splitRemaining,
                    selectedMethodKey === 'deduksi' ? splitRemaining : Number(cashInput) || splitRemaining,
                )
                : splitRemaining;
        if (amt <= 0) return;
        setError(null);
        setSplitLegs((prev) => [
            ...prev,
            {
                method: selectedMethodKey,
                label: getMethodDisplayLabel(selectedMethodKey, activeMethodMeta?.pay_name),
                amount: amt,
                bank_code: activeBankCodeForReprice || undefined,
                nama_bank: activeBankNameForReprice || undefined,
            },
        ]);
    };

    const handleNumpad = (key: string) => {
        if (key === 'C') {
            setCashInput('');
            return;
        }
        if (key === 'BS') {
            setCashInput((prev) => prev.slice(0, -1));
            return;
        }
        setCashInput((prev) => `${prev === '0' ? '' : prev}${key}`);
    };

    const handleSelectEmployee = (emp: Customer) => {
        setSelectedEmployee(emp);
        setCartCustomer(emp);
        if (!waPhone && emp.telepon_customer) {
            setWaPhone(emp.telepon_customer);
        }
        setError(null);
    };

    const handleCheckout = async (paidIntentOverride?: PaymentGatewayIntent | unknown) => {
        if (usesDeduksi && !selectedEmployee) {
            setError('Pembayaran Deduksi (Potong Gaji) wajib memilih Karyawan (NIK/Kode Karyawan).');
            return;
        }
        if (!canConfirm) {
            setError('Nominal pembayaran masih kurang dari Grand Total.');
            return;
        }
        const effGatewayIntent =
            paidIntentOverride && typeof paidIntentOverride === 'object' && 'reference_id' in paidIntentOverride
                ? (paidIntentOverride as PaymentGatewayIntent)
                : gatewayIntent;
        const effGatewayPaid = Boolean(
            effGatewayIntent &&
                effGatewayIntent.status === 'PAID' &&
                effGatewayIntent.payment_method === selectedMethodKey &&
                Math.abs(effGatewayIntent.amount - qrisAmount) <= 1,
        );
        if (effectiveGrandTotal > 0 && (!splitMode && isCurrentMethodGateway && !effGatewayPaid)) {
            setError('Metode ini menggunakan Payment Gateway. Buat tagihan dan tunggu status terverifikasi LUNAS (PAID) terlebih dahulu.');
            return;
        }

        const isZeroComplimentary = effectiveGrandTotal <= 0;
        const paymentLegs: SalePaymentInput[] = isZeroComplimentary
            ? [{ payment_method: 'cash', amount: 0 }]
            : splitMode
                ? splitLegs.map((l) => ({
                    payment_method: l.method,
                    amount: l.amount,
                    bank_code: l.bank_code,
                    nama_bank: l.nama_bank,
                }))
                : [{
                    payment_method: selectedMethodKey,
                    amount: effectiveGrandTotal,
                    bank_code: activeBankCodeForReprice || undefined,
                    nama_bank: activeBankNameForReprice || undefined,
                }];
        const primaryMethod = isZeroComplimentary
            ? 'cash'
            : splitMode
                ? splitLegs[0]?.method ?? 'cash'
                : selectedMethodKey;
        const primaryMeta = activeMethods.find((m) => m.method_key === primaryMethod);

        const effCustomer = usesDeduksi && selectedEmployee ? selectedEmployee : customer;
        const effIsEmployee = Boolean(usesDeduksi || isEmployee || effCustomer?.is_employee);
        if (!waPhone && effCustomer?.telepon_customer) {
            setWaPhone(effCustomer.telepon_customer);
        }

        const issuerBank = bankCodes.find((b) => b.bank_code === selectedBankCode);
        const resolvedBankName = encodeMasterBankNameForSale({
            splitMode,
            splitLegs,
            primaryMethod,
            issuerBankName: issuerBank?.bank_name,
            merchantBankName: selectedBank?.bank_name,
        });

        const noteParts: string[] = [];
        if (notes.trim()) noteParts.push(notes.trim());
        if (refNumber.trim()) noteParts.push(`Ref:${refNumber.trim()}`);
        if (effGatewayPaid && effGatewayIntent) {
            const txSuffix = effGatewayIntent.provider_tx_id ? `|Tx:${effGatewayIntent.provider_tx_id}` : '';
            noteParts.push(`[PG:${effGatewayIntent.provider}|Ref:${effGatewayIntent.reference_id}${txSuffix}]`);
        }
        if (usesDeduksi && selectedEmployee) {
            const deduksiAmount = splitMode
                ? splitLegs.filter((l) => l.method === 'deduksi').reduce((s, l) => s + l.amount, 0)
                : effectiveGrandTotal;
            noteParts.push(
                `[DEDUKSI GAJI|NIK:${selectedEmployee.kode_customer}|Per:${payrollPeriod}|${payrollTenor}x|Rp${Math.round(deduksiAmount)}]`,
            );
            if (deduksiNote.trim()) noteParts.push(deduksiNote.trim());
        }
        const finalKeterangan = noteParts.join(' | ').slice(0, 150);

        const txPayload = {
            kode_pameran: kodePameran,
            kode_cabang: kodeCabang,
            terminal_id: terminalId,
            device_id: terminalId,
            kode_sales_type: kodeSalesType,
            pic_event_id: picEventId ?? undefined,
            event_code: eventCode,
            promo_code: promoCode,
            cust_kode: effCustomer?.kode_customer ?? '',
            cust_name: effCustomer?.nama_customer ?? '',
            cust_phone: effCustomer?.telepon_customer ?? '',
            is_employee: effIsEmployee,
            employee_discount_percent: employeeDiscountPercent,
            global_discount_percent: globalDiscountPercent > 0 ? globalDiscountPercent : undefined,
            global_discount_amount: globalDiscountAmount > 0 ? globalDiscountAmount : undefined,
            redeem_points: redeemPoints > 0 ? redeemPoints : undefined,
            redeem_cashback: redeemCashback > 0 ? redeemCashback : undefined,
            kode_payment: primaryMeta?.lookup_id ?? undefined,
            payment_method: primaryMethod,
            uang: isPureDeduksi ? effectiveGrandTotal : paidAmount,
            nama_bank: resolvedBankName,
            nomor_rekening:
                primaryMethod !== 'cash' && primaryMethod !== 'deduksi'
                    ? refNumber.trim() || selectedBank?.bank_account_number || undefined
                    : undefined,
            qris_payload:
                primaryMethod === 'qris' || splitLegs.some((l) => l.method === 'qris') ? (effGatewayIntent?.qr_string || qris?.payload) : undefined,
            keterangan: finalKeterangan,
            items: rawLines.map((l) => ({
                kode_produk: l.kode_produk,
                qty: l.qty,
                override_price: l.override_price,
                manual_discount_percent: l.manual_discount_percent,
                is_complimentary: l.is_complimentary,
                complimentary_reason: l.complimentary_reason,
                cost_bearer: l.cost_bearer,
                complimentary_approved_by: l.complimentary_approved_by,
                complimentary_note: l.complimentary_note,
            })),
            payments: paymentLegs,
        };

        const fallbackAppliedDiscounts: AppliedDiscountLog[] = [
            ...(priced.applied_discounts ?? []),
            ...(loyaltyDiscountRp > 0
                ? [
                    {
                        apply_stage: 'INVOICE',
                        priority: 98,
                        discount_name: `Redeem Loyalty (${redeemPoints} Poin + Cashback ${formatCurrency(redeemCashback)})`,
                        base_amount: priced.grand_total,
                        discount_amount: loyaltyDiscountRp,
                    },
                ]
                : []),
        ];

        setError(null);
        setSubmitting(true);
        try {
            const tx = await posApi.createTransaction(idempotencyKey, txPayload);
            if (effGatewayPaid && effGatewayIntent) {
                void paymentGatewayApi.linkIntentToSale(effGatewayIntent.reference_id, tx.master.kode_penjualan).catch(() => {});
            }

            let finalReceipt: ReceiptPayload;
            try {
                finalReceipt = await posApi.getReceipt(tx.master.kode_penjualan, kodeCabang);
            } catch {
                finalReceipt = {
                    kode_penjualan: tx.master.kode_penjualan,
                    tanggal: tx.master.tanggal,
                    waktu: tx.master.waktu,
                    status: tx.master.status,
                    cashier_name: tx.master.user_entry,
                    kode_pameran: tx.master.kode_pameran,
                    currency_symbol: 'Rp',
                    header_lines: ['SYSPro Point of Sales'],
                    footer_lines: ['Terima kasih atas kunjungan Anda!'],
                    customer_code: tx.master.cust_kode,
                    customer_name: tx.master.cust_name,
                    nama_bank: tx.master.nama_bank ?? resolvedBankName ?? null,
                    items: tx.items,
                    payments: tx.payments ?? [],
                    subtotal: tx.master.total,
                    total_discount: tx.master.diskon,
                    rounding_amount: tx.master.rounding_amount ?? cashRoundingAmount,
                    grand_total: tx.master.grand_total,
                    uang_diterima: tx.master.uang,
                    kembalian: tx.master.kembalian,
                };
            }

            if (finalReceipt.rounding_amount === undefined && (tx.master.rounding_amount || cashRoundingAmount)) {
                finalReceipt = {
                    ...finalReceipt,
                    rounding_amount: tx.master.rounding_amount ?? cashRoundingAmount,
                };
            }

            const txApplied = (tx as { applied_discounts?: AppliedDiscountLog[] }).applied_discounts;
            const receiptApplied = (finalReceipt as ReceiptPayload & { applied_discounts?: AppliedDiscountLog[] })
                .applied_discounts;
            if (!receiptApplied || receiptApplied.length === 0) {
                (finalReceipt as ReceiptPayload & { applied_discounts?: AppliedDiscountLog[] }).applied_discounts =
                    txApplied && txApplied.length > 0 ? txApplied : fallbackAppliedDiscounts;
            }

            const hw = getCachedHardwareConfig();
            const resolvedHeaders = resolveReceiptHeaderLines(hw);
            if (resolvedHeaders.length > 0) {
                finalReceipt = {
                    ...finalReceipt,
                    header_lines: resolvedHeaders,
                };
            }
            if (hw?.footer_message?.trim()) {
                finalReceipt = {
                    ...finalReceipt,
                    footer_lines: hw.footer_message
                        .split('\n')
                        .map((s) => s.trim())
                        .filter(Boolean),
                };
            }

            setReceipt(finalReceipt);

            const hasCashLeg = splitMode
                ? splitLegs.some((l) => l.method === 'cash')
                : selectedMethodKey === 'cash';
            const cashierPolicy = getCachedCashierPolicy();
            const shouldOpenDrawer =
                hasCashLeg &&
                cashierPolicy.auto_kick_drawer !== false &&
                hw?.is_auto_open_drawer !== false;
            const shouldAutoPrint =
                cashierPolicy.auto_print_receipt !== false &&
                hw?.is_auto_print !== false;

            if (shouldAutoPrint) {
        setPrintMessage('Mengirim struk ke printer lokal...');
        const _prnHint = hw?.printer_name?.trim()
          ? ` (Printer: ${hw.printer_name.trim()})`
          : ' (Printer lokal belum dipilih di Pengaturan Hardware)';
        void printReceipt(finalReceipt, {
                    openDrawer: shouldOpenDrawer,
                    printerName: hw?.printer_name,
                    paperSize: hw?.paper_size,
                    printMode: hw?.print_mode,
                    isAutoCut: hw?.is_auto_cut,
                    rawPrintLineCount: hw?.raw_print_line_count,
                    logoUrl: hw?.logo_url,
                    allowBrowserFallback: false,
                })
          .then((res) => {
            const rawMsg = (res?.message || '').trim() || 'Struk terkirim ke printer.';
            const viaStr = String((res as { via?: string } | undefined)?.via ?? '').toLowerCase();
            const isFail =
              viaStr === 'none' ||
              viaStr === 'error' ||
              /gagal|error|tidak terhubung|tidak merespons|belum aktif|belum dipilih|timeout|ditolak|failed|offline/i.test(
                rawMsg,
              );
            if (isFail) {
              setPrintMessage(`[GAGAL CETAK] ${rawMsg}${rawMsg.includes('Printer') ? '' : _prnHint}`);
            } else {
              setPrintMessage(rawMsg);
            }
          })
          .catch((printErr: unknown) => {
            const errMsg =
              printErr instanceof Error
                ? printErr.message
                : 'Print Bridge lokal tidak merespons (pastikan http://127.0.0.1:9100 aktif).';
            setPrintMessage(`[GAGAL CETAK] ${errMsg}${_prnHint}`);
          });
      } else {
        setPrintMessage(
          '[INFO CETAK] Cetak nota otomatis nonaktif di Pengaturan Hardware. Klik "Cetak Ulang (Copy)" untuk mencetak manual.',
        );
        if (shouldOpenDrawer) {
          void kickCashDrawer(hw?.printer_name);
        }
      }
        } catch (err) {
            if (!(err instanceof APIError) || !navigator.onLine) {
                enqueueOfflineTransaction({
                    idempotency_key: idempotencyKey,
                    created_at: new Date().toISOString(),
                    payload: txPayload,
                });
                const offlineNo = `OFF-${Date.now().toString().slice(-6)}`;
                const offlineReceipt: ReceiptPayload & { applied_discounts?: AppliedDiscountLog[] } = {
                    kode_penjualan: offlineNo,
                    tanggal: getAppTodayIso(),
                    waktu: new Date().toISOString(),
                    status: 'OFFLINE_QUEUED',
                    cashier_name: 'Kasir (Antrean Offline)',
                    kode_pameran: kodePameran,
                    currency_symbol: 'Rp',
                    header_lines: [
                        ...resolveReceiptHeaderLines(getCachedHardwareConfig()),
                        'MODE OFFLINE (AKAN DISINKRON OTOMATIS)',
                    ],
                    footer_lines: ['Transaksi tersimpan aman di antrean lokal.'],
                    customer_code: effCustomer?.kode_customer ?? null,
                    customer_name: effCustomer?.nama_customer ?? null,
                    items: priced.items.map((it) => ({
                        kode_penjualan: offlineNo,
                        kode_produk: it.kode_produk,
                        nama_produk: it.nama_produk,
                        jumlah: it.qty,
                        diskon_persen: it.diskon_persen,
                        diskon_angka: it.diskon_angka,
                        harga: it.harga,
                        total: it.total,
                        harga_net: it.harga_net,
                        seq: it.seq,
                        payment_method: primaryMethod,
                        is_complimentary: it.is_complimentary,
                        complimentary_reason: it.complimentary_reason,
                        cost_bearer: it.cost_bearer,
                        complimentary_approved_by: it.complimentary_approved_by,
                        complimentary_note: it.complimentary_note,
                    })),
                    payments: paymentLegs,
                    applied_discounts: fallbackAppliedDiscounts,
                    subtotal: priced.subtotal,
                    total_discount: priced.total_discount + loyaltyDiscountRp,
                    rounding_amount: cashRoundingAmount,
                    grand_total: effectiveGrandTotal,
                    uang_diterima: isPureDeduksi ? effectiveGrandTotal : paidAmount,
                    kembalian: changeAmount,
                };
                setReceipt(offlineReceipt);
            } else {
                setError(err.message);
            }
        } finally {
            setSubmitting(false);
        }
    };

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !submitting) {
                if (receipt) onCompleted(receipt);
                else onClose();
            } else if (e.key === 'Enter' && e.ctrlKey && !receipt && canConfirm && !submitting) {
                e.preventDefault();
                void handleCheckout();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [receipt, canConfirm, submitting, selectedMethodKey, cashInput, splitLegs, selectedEmployee]);

    const handlePrint = async (forceChannel?: 'bluetooth' | 'bridge') => {
        if (!receipt) return;
        const hw = getCachedHardwareConfig();
        const hasCash = receipt.payments?.some((p) => p.payment_method === 'cash') ?? false;
        let targetReceipt = receipt;
        try {
            const rep = await posApi.reprintReceipt(receipt.kode_penjualan, {
                kodeCabang,
                source: 'Checkout Ulang',
            });
            targetReceipt = {
                ...receipt,
                ...rep.receipt,
                header_lines: receipt.header_lines?.length ? receipt.header_lines : rep.receipt.header_lines,
                footer_lines: receipt.footer_lines?.length ? receipt.footer_lines : rep.receipt.footer_lines,
            };
            setReceipt(targetReceipt);
        } catch (err) {
            if (err instanceof APIError && err.status === 403) {
                setPrintMessage('Copy #2 ke atas memerlukan PIN Supervisor melalui tombol Struk Terakhir atau Riwayat (F4).');
                return;
            }
        }
        const res = await printReceipt(targetReceipt, {
            payrollPeriod,
            payrollTenor,
            printDualDeduksi: false,
            openDrawer: forceChannel !== 'bluetooth' && hasCash && hw?.is_auto_open_drawer !== false,
            printerName: hw?.printer_name,
            paperSize: hw?.paper_size,
            printMode: hw?.print_mode,
            isAutoCut: hw?.is_auto_cut,
            rawPrintLineCount: hw?.raw_print_line_count,
            logoUrl: hw?.logo_url,
            allowBrowserFallback: false,
            forceChannel,
        });
        setPrintMessage(res.message);
    };

    const handleShareReceipt = async () => {
        if (!receipt) return;
        const msg = await shareDigitalReceipt(receipt);
        setPrintMessage(msg);
    };

    const quickDenominations = useMemo(() => {
        const g = Math.ceil(splitMode ? splitRemaining : effectiveGrandTotal);
        const set = new Set<number>([
            g,
            Math.ceil(g / 5000) * 5000,
            Math.ceil(g / 10000) * 10000,
            Math.ceil(g / 50000) * 50000,
            Math.ceil(g / 100000) * 100000,
            50000,
            100000,
            200000,
        ]);
        return Array.from(set)
            .filter((v) => v >= g && v > 0)
            .sort((a, b) => a - b)
            .slice(0, 5);
    }, [effectiveGrandTotal, splitMode, splitRemaining]);

    const receiptHasDeduksi = Boolean(
        receipt?.payments?.some((p) => p.payment_method.toLowerCase() === 'deduksi'),
    );

    if (receipt) {
        return (
            <PostCheckoutReceiptView
                receipt={receipt}
                receiptHasDeduksi={receiptHasDeduksi}
                payrollPeriod={payrollPeriod}
                payrollTenor={payrollTenor}
                printMessage={printMessage}
                waPhone={waPhone}
                onChangeWaPhone={setWaPhone}
                onPrint={(channel) => void handlePrint(channel)}
                onShareReceipt={() => void handleShareReceipt()}
                onCompleted={() => onCompleted(receipt)}
            />
        );
    }

    const showBankSelector =
        selectedMethodKey === 'debit_card' ||
        selectedMethodKey === 'credit_card' ||
        selectedMethodKey === 'transfer' ||
        selectedMethodKey === 'ewallet';

    return (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="w-full max-w-4xl rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[96dvh] sm:max-h-[94vh] border border-slate-200 dark:border-slate-800">
                {/* Header */}
                <div className="px-6 py-4 bg-slate-900 dark:bg-slate-950 text-white flex items-center justify-between gap-3">
                    <div>
                        <h2 className="text-lg font-bold flex items-center gap-2">
                            Pembayaran &amp; Penyelesaian
                            {splitMode && (
                                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/30 text-indigo-200 border border-indigo-400/40">
                                    Split Payment Aktif
                                </span>
                            )}
                        </h2>
                        <p className="text-xs text-slate-400">
                            Pameran: {kodePameran || '-'} • Cabang: {kodeCabang || '-'} • Metode aktif dari{' '}
                            <span className="font-mono text-slate-300">t_pay_methode</span> ({activeMethods.length})
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                setSplitMode((v) => !v);
                                setSplitLegs([]);
                            }}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold border transition ${splitMode
                                ? 'bg-indigo-600 text-white border-indigo-500'
                                : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
                                }`}
                        >
                            <Layers className="w-3.5 h-3.5" />
                            {splitMode ? 'Mode Single' : 'Split Payment'}
                        </button>
                        <button type="button" onClick={onClose} className="rounded-lg p-1.5 hover:bg-slate-800">
                            <X className="w-5 h-5" />
                        </button>
                    </div>
                </div>

                {/* Body */}
                <div className="grid grid-cols-1 lg:grid-cols-12 overflow-y-auto flex-1">
                    <PaymentLeftSummaryColumn
                        priced={priced}
                        customer={customer}
                        invoiceDiscountLogs={invoiceDiscountLogs}
                        subtotalAfterItemDisc={subtotalAfterItemDisc}
                        hasTwoStageCompounding={hasTwoStageCompounding}
                        loyaltyDiscountRp={loyaltyDiscountRp}
                        exactTotalAfterLoyalty={exactTotalAfterLoyalty}
                        cashRoundingMode={cashRoundingMode}
                        cashRoundingUnit={cashRoundingUnit}
                        cashRoundingAmount={cashRoundingAmount}
                        effectiveGrandTotal={effectiveGrandTotal}
                        hasCashComponent={hasCashComponent}
                        availablePoints={availablePoints}
                        availableCashback={availableCashback}
                        redeemPoints={redeemPoints}
                        redeemCashback={redeemCashback}
                        onChangeRedeemPoints={(pts) => {
                            setRedeemPoints(pts);
                            setSplitLegs([]);
                        }}
                        onChangeRedeemCashback={(amt) => {
                            setRedeemCashback(amt);
                            setSplitLegs([]);
                        }}
                        onResetLoyalty={() => {
                            setRedeemPoints(0);
                            setRedeemCashback(0);
                            setSplitLegs([]);
                        }}
                        activeMethods={activeMethods}
                        selectedMethodKey={selectedMethodKey}
                        onSelectMethod={(key) => {
                            setSelectedMethodKey(key);
                            setSelectedBankCode('');
                            setError(null);
                        }}
                        splitMode={splitMode}
                        splitLegs={splitLegs}
                        splitRemaining={splitRemaining}
                        onRemoveSplitLeg={(idx) => setSplitLegs((prev) => prev.filter((_, i) => i !== idx))}
                        isPureDeduksi={isPureDeduksi}
                        paidAmount={paidAmount}
                        changeAmount={changeAmount}
                    />

                    {/* Right Column: Interactive Method Panel */}
                    <div className="lg:col-span-7 p-5 space-y-4">
                        {selectedMethodKey === 'cash' && (
                            <CashTenderPanel
                                splitMode={splitMode}
                                cashInput={cashInput}
                                quickDenominations={quickDenominations}
                                onChangeCashInput={setCashInput}
                                onNumpad={handleNumpad}
                            />
                        )}

                        {selectedMethodKey === 'deduksi' && (
                            <DeduksiPayrollPanel
                                selectedEmployee={selectedEmployee}
                                onSelectEmployee={handleSelectEmployee}
                                onClearEmployee={() => setSelectedEmployee(null)}
                                payrollPeriod={payrollPeriod}
                                onChangePayrollPeriod={setPayrollPeriod}
                                payrollTenor={payrollTenor}
                                onChangePayrollTenor={setPayrollTenor}
                                splitMode={splitMode}
                                splitRemaining={splitRemaining}
                                effectiveGrandTotal={effectiveGrandTotal}
                                cashInput={cashInput}
                                onChangeCashInput={setCashInput}
                                deduksiNote={deduksiNote}
                                onChangeDeduksiNote={setDeduksiNote}
                            />
                        )}

                        {isCurrentMethodGateway && gatewayRouting && (
                            <PaymentGatewayPanel
                                routing={gatewayRouting}
                                paymentMethod={selectedMethodKey as GatewayCapableMethod}
                                methodLabel={getMethodDisplayLabel(selectedMethodKey, activeMethodMeta?.pay_name)}
                                amount={qrisAmount}
                                kodeCabang={kodeCabang}
                                terminalId={terminalId}
                                customerName={customer?.nama_customer ?? ''}
                                customerPhone={customer?.telepon_customer ?? ''}
                                intent={gatewayIntent}
                                onIntentChange={setGatewayIntent}
                                onPaid={(paidIntent) => {
                                    setGatewayIntent(paidIntent);
                                    setRefNumber(paidIntent.provider_tx_id || paidIntent.reference_id);
                                    if (
                                        gatewayRouting.auto_finalize &&
                                        !splitMode &&
                                        gatewayAutoFinalizedRef.current !== paidIntent.reference_id
                                    ) {
                                        gatewayAutoFinalizedRef.current = paidIntent.reference_id;
                                        void handleCheckout(paidIntent);
                                    }
                                }}
                                onSupervisorLocalFallback={() => {
                                    setLocalFallbackMethods((prev) => ({ ...prev, [selectedMethodKey]: true }));
                                    setGatewayIntent(null);
                                }}
                            />
                        )}

                        {!isCurrentMethodGateway && selectedMethodKey === 'qris' && (
                            <QrisPaymentPanel
                                merchantBanks={merchantBanks}
                                selectedBankId={selectedBankId}
                                selectedBank={selectedBank}
                                onSelectBankId={setSelectedBankId}
                                refNumber={refNumber}
                                onChangeRefNumber={setRefNumber}
                                qris={qris}
                                qrisLoading={qrisLoading}
                                onGenerateQRIS={() => void handleGenerateQRIS()}
                            />
                        )}

                        {!isCurrentMethodGateway && showBankSelector && (
                            <BankTransferPanel
                                selectedMethodKey={selectedMethodKey}
                                activeMethodMeta={activeMethodMeta}
                                merchantBanks={merchantBanks}
                                selectedBankId={selectedBankId}
                                onSelectBankId={setSelectedBankId}
                                bankCodes={bankCodes}
                                selectedBankCode={selectedBankCode}
                                onSelectBankCode={setSelectedBankCode}
                                refNumber={refNumber}
                                onChangeRefNumber={setRefNumber}
                            />
                        )}

                        {/* Split Add Leg Button */}
                        {splitMode && splitRemaining > 0 && (
                            <button
                                type="button"
                                onClick={handleAddSplitLeg}
                                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-indigo-400 dark:border-indigo-700 bg-indigo-50/70 dark:bg-indigo-950/30 hover:bg-indigo-100 dark:hover:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold py-2.5 text-xs transition"
                            >
                                <Plus className="w-4 h-4" />
                                Tambahkan Pembayaran {getMethodDisplayLabel(selectedMethodKey, activeMethodMeta?.pay_name)} (
                                {formatCurrency(
                                    selectedMethodKey === 'cash' || selectedMethodKey === 'deduksi'
                                        ? Number(cashInput) || splitRemaining
                                        : splitRemaining,
                                )}
                                )
                            </button>
                        )}

                        {paymentRepricing && (
                            <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-[11px] text-slate-600 dark:text-slate-300 font-semibold">
                                Menghitung ulang diskon berdasarkan metode pembayaran &amp; bank...
                            </div>
                        )}

                        {!paymentRepricing && paymentDiscountDelta > 0 && (
                            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200 font-semibold">
                                Promo Metode Pembayaran aktif! Tambahan hemat{' '}
                                <span className="font-extrabold">{formatCurrency(paymentDiscountDelta)}</span>.
                            </div>
                        )}

                        {!paymentRepricing && paymentDiscountDelta < 0 && (
                            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200 font-semibold">
                                Sebagian diskon tidak berlaku untuk metode pembayaran ini (+
                                {formatCurrency(Math.abs(paymentDiscountDelta))} kembali ke tagihan).
                            </div>
                        )}

                        {!paymentRepricing && paymentRuleAlerts.length > 0 && (
                            <div className="space-y-1.5">
                                {paymentRuleAlerts.map((al, idx) => (
                                    <div
                                        key={`${al.type}-${idx}`}
                                        className={`rounded-xl border px-3.5 py-2 text-[11px] font-medium ${
                                            al.type === 'PAYMENT_RULE_EXCLUDED'
                                                ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                                                : 'bg-sky-50/80 dark:bg-sky-950/30 border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-200'
                                        }`}
                                    >
                                        <span className="font-bold">{al.title}:</span> {al.message}
                                    </div>
                                ))}
                            </div>
                        )}

                        {error && (
                            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 font-semibold">
                                {error}
                            </div>
                        )}
                    </div>
                </div>

                {/* Footer */}
                <div className="px-6 py-4 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                    <div className="text-[11px] text-slate-400 hidden sm:block">
                        Tip: Tekan <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">Ctrl+Enter</kbd>{' '}
                        untuk konfirmasi cepat •{' '}
                        <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">Esc</kbd> batal
                    </div>
                    <div className="flex items-center gap-2.5 ml-auto">
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={submitting}
                            className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                            Batal
                        </button>
                        <button
                            type="button"
                            onClick={handleCheckout}
                            disabled={!canConfirm || submitting}
                            className={`rounded-xl disabled:opacity-50 text-white px-6 py-2.5 text-sm font-bold shadow-sm transition ${isPureDeduksi ? 'bg-violet-600 hover:bg-violet-700' : 'bg-emerald-600 hover:bg-emerald-700'
                                }`}
                        >
                            {submitting
                                ? 'Menyimpan Transaksi...'
                                : isPureDeduksi
                                    ? 'Konfirmasi Potong Gaji & Cetak Bukti'
                                    : 'Konfirmasi & Selesaikan Transaksi'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}