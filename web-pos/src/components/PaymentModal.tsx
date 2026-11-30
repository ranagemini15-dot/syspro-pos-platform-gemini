import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  Award,
  Banknote,
  Bluetooth,
  Briefcase,
  CheckCircle2,
  CreditCard,
  Delete,
  Landmark,
  Layers,
  MessageCircle,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Share2,
  Smartphone,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { APIError, posApi } from '../lib/api';
import type { PaymentMethodRow } from '../lib/backofficeApi';
import { formatCurrency, formatDateTime, generateIdempotencyKey } from '../lib/format';
import {
  getCachedHardwareConfig,
  getEReceiptUrl,
  kickCashDrawer,
  printReceipt,
  shareDigitalReceipt,
} from '../lib/printBridge';
import { openWhatsAppReceipt } from '../lib/whatsappReceipt';
import { enqueueOfflineTransaction } from '../lib/offlineQueue';
import type {
  AppliedDiscountLog,
  Customer,
  PricedCartItem,
  QRISGenerateResult,
  ReceiptPayload,
  RepriceCartResult,
  SalePaymentInput,
} from '../types/pos';
import { useCartStore, type LocalCartLine } from '../store/cartStore';

const FALLBACK_QRIS_RAW =
  (import.meta.env.VITE_DEFAULT_QRIS_RAW as string | undefined) ??
  '00020101021153033605802ID5910SYSPRO POS6007JAKARTA63040000';

const FALLBACK_METHODS: PaymentMethodRow[] = [
  { pay_id: 1, pay_code: '01', pay_name: 'Cash', method_key: 'cash', lookup_id: 1, cash_payment: true, tax_status: 'Y', tax_type: 'E', is_need_bank: false, is_need_refno: false, requires_employee: false, service_fee: 0, is_active: true },
  { pay_id: 6, pay_code: '06', pay_name: 'QRIS', method_key: 'qris', lookup_id: 27, cash_payment: false, tax_status: 'Y', tax_type: 'E', is_need_bank: true, is_need_refno: false, requires_employee: false, service_fee: 0, is_active: true },
  { pay_id: 3, pay_code: '03', pay_name: 'Debit', method_key: 'debit_card', lookup_id: 3, cash_payment: false, tax_status: 'Y', tax_type: 'E', is_need_bank: true, is_need_refno: true, requires_employee: false, service_fee: 0, is_active: true },
  { pay_id: 2, pay_code: '02', pay_name: 'Credit', method_key: 'credit_card', lookup_id: 2, cash_payment: false, tax_status: 'Y', tax_type: 'E', is_need_bank: true, is_need_refno: true, requires_employee: false, service_fee: 0, is_active: true },
  { pay_id: 5, pay_code: '05', pay_name: 'Transfer', method_key: 'transfer', lookup_id: 5, cash_payment: false, tax_status: 'Y', tax_type: 'E', is_need_bank: true, is_need_refno: true, requires_employee: false, service_fee: 0, is_active: true },
  { pay_id: 4, pay_code: '04', pay_name: 'Deduksi', method_key: 'deduksi', lookup_id: 28, cash_payment: false, tax_status: 'Y', tax_type: 'E', is_need_bank: false, is_need_refno: false, requires_employee: true, service_fee: 0, is_active: true },
];

function getMethodIcon(methodKey: string) {
  switch (methodKey) {
    case 'cash':
      return Banknote;
    case 'qris':
      return QrCode;
    case 'debit_card':
    case 'credit_card':
      return CreditCard;
    case 'transfer':
      return Landmark;
    case 'deduksi':
      return Briefcase;
    case 'ewallet':
      return Smartphone;
    default:
      return Banknote;
  }
}

function getMethodDisplayLabel(methodKey: string, fallbackName?: string): string {
  switch (methodKey) {
    case 'cash':
      return fallbackName || 'Tunai';
    case 'qris':
      return fallbackName || 'QRIS';
    case 'debit_card':
      return fallbackName || 'Debit';
    case 'credit_card':
      return fallbackName || 'Kredit';
    case 'transfer':
      return fallbackName || 'Transfer';
    case 'deduksi':
      return 'Deduksi (Potong Gaji)';
    case 'ewallet':
      return fallbackName || 'E-Wallet';
    default:
      return fallbackName || methodKey.toUpperCase();
  }
}

function currentMonthStr(offsetMonths = 0): string {
  const d = new Date();
  d.setMonth(d.getMonth() + offsetMonths);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

// Pembulatan otomatis khusus porsi Tunai (sinkron 100% dengan backend applyCashRounding)
function applyCashRoundingClient(
  rawCashDue: number,
  mode = 'DOWN',
  unit = 100,
): { rounded: number; diff: number } {
  const exact = Math.round(rawCashDue);
  const normalizedMode = (mode || 'DOWN').toUpperCase();
  if (exact <= 0 || normalizedMode === 'NONE' || normalizedMode === 'OFF' || unit <= 1 || exact < unit) {
    return { rounded: exact, diff: 0 };
  }
  let rounded = exact;
  switch (normalizedMode) {
    case 'UP':
    case 'CEIL':
      rounded = Math.ceil(exact / unit) * unit;
      break;
    case 'NEAREST':
    case 'ROUND':
      rounded = Math.round(exact / unit) * unit;
      break;
    default: // DOWN / FLOOR
      rounded = Math.floor(exact / unit) * unit;
      break;
  }
  if (rounded <= 0) {
    return { rounded: exact, diff: 0 };
  }
  return { rounded, diff: rounded - exact };
}

function formatSignedCurrency(amount: number): string {
  if (amount > 0) return `+${formatCurrency(amount)}`;
  if (amount < 0) return `-${formatCurrency(Math.abs(amount))}`;
  return formatCurrency(0);
}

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
  priced,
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
  const setCartCustomer = useCartStore((s) => s.setCustomer);
  const globalDiscountPercent = useCartStore((s) => s.globalDiscountPercent);
  const globalDiscountAmount = useCartStore((s) => s.globalDiscountAmount);

  const [selectedMethodKey, setSelectedMethodKey] = useState<string>('cash');
  const [splitMode, setSplitMode] = useState(false);
  const [splitLegs, setSplitLegs] = useState<Array<{ method: string; label: string; amount: number }>>([]);
  const [cashInput, setCashInput] = useState(String(Math.round(priced.grand_total)));

  // Bank & QRIS state (t_bank + t_bank_kode)
  const [selectedBankId, setSelectedBankId] = useState<number>(0);
  const [selectedBankCode, setSelectedBankCode] = useState<string>('');
  const [bankCodeQuery, setBankCodeQuery] = useState<string>('');
  const [refNumber, setRefNumber] = useState('');
  const [qris, setQris] = useState<QRISGenerateResult | null>(null);
  const [qrisLoading, setQrisLoading] = useState(false);

  // Deduksi (Potong Gaji) state
  const [selectedEmployee, setSelectedEmployee] = useState<Customer | null>(
    customer && (customer.is_employee || isEmployee) ? customer : null,
  );
  const [empSearch, setEmpSearch] = useState('');
  const [payrollPeriod, setPayrollPeriod] = useState<string>(() => currentMonthStr(0));
  const [payrollTenor, setPayrollTenor] = useState<number>(1);
  const [deduksiNote, setDeduksiNote] = useState('');

  // Member Loyalty Point & Cashback Redeem (1 Poin = Rp 100)
  const POINT_VALUE_RP = 100;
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

  const filteredBankCodes = useMemo(() => {
    const q = bankCodeQuery.trim().toLowerCase();
    if (!q) return bankCodes.slice(0, 40);
    return bankCodes
      .filter((b) => b.bank_name.toLowerCase().includes(q) || b.bank_code.toLowerCase().includes(q))
      .slice(0, 40);
  }, [bankCodes, bankCodeQuery]);

  // Inline Employee search when Deduksi tab is active & employee not yet chosen
  const { data: empResults, isFetching: empLoading } = useQuery({
    queryKey: ['pos-deduksi-employees', empSearch],
    queryFn: async () => {
      const res = await posApi.searchCustomers(empSearch, 40);
      return (res.items ?? []).filter((c) => c.is_employee);
    },
    enabled: selectedMethodKey === 'deduksi' && !selectedEmployee,
    staleTime: 30_000,
  });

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

  const paidAmount = splitMode
    ? splitTotalPaid
    : selectedMethodKey === 'cash'
      ? Number(cashInput) || 0
      : effectiveGrandTotal;

  const changeAmount = isPureDeduksi ? 0 : Math.max(0, paidAmount - effectiveGrandTotal);

  const deduksiEmployeeValid = !usesDeduksi || Boolean(selectedEmployee && selectedEmployee.kode_customer);
  const canConfirm =
    deduksiEmployeeValid &&
    (splitMode ? splitTotalPaid >= effectiveGrandTotal : paidAmount >= effectiveGrandTotal);

  const qrisAmount = splitMode
    ? Math.max(1, splitRemaining || effectiveGrandTotal)
    : Math.max(1, effectiveGrandTotal);
  const activeQrisRaw = (selectedBank?.bank_qris_raw ?? '').trim() || FALLBACK_QRIS_RAW;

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
    if (selectedMethodKey === 'qris') {
      void handleGenerateQRIS();
    } else {
      setQris(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMethodKey, selectedBankId, qrisAmount]);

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

  const handleCheckout = async () => {
    if (usesDeduksi && !selectedEmployee) {
      setError('Pembayaran Deduksi (Potong Gaji) wajib memilih Karyawan (NIK/Kode Karyawan).');
      return;
    }
    if (!canConfirm) {
      setError('Nominal pembayaran masih kurang dari Grand Total.');
      return;
    }

    const paymentLegs: SalePaymentInput[] = splitMode
      ? splitLegs.map((l) => ({ payment_method: l.method, amount: l.amount }))
      : [{ payment_method: selectedMethodKey, amount: effectiveGrandTotal }];
    const primaryMethod = splitMode ? splitLegs[0]?.method ?? 'cash' : selectedMethodKey;
    const primaryMeta = activeMethods.find((m) => m.method_key === primaryMethod);

    const effCustomer = usesDeduksi && selectedEmployee ? selectedEmployee : customer;
    const effIsEmployee = Boolean(usesDeduksi || isEmployee || effCustomer?.is_employee);
    if (!waPhone && effCustomer?.telepon_customer) {
      setWaPhone(effCustomer.telepon_customer);
    }

    const issuerBank = bankCodes.find((b) => b.bank_code === selectedBankCode);
    const resolvedBankName =
      primaryMethod === 'cash' || primaryMethod === 'deduksi'
        ? undefined
        : issuerBank
          ? `${issuerBank.bank_name}${selectedBank ? ` -> ${selectedBank.bank_name}` : ''}`.slice(0, 32)
          : selectedBank?.bank_name || undefined;

    const noteParts: string[] = [];
    if (notes.trim()) noteParts.push(notes.trim());
    if (refNumber.trim()) noteParts.push(`Ref:${refNumber.trim()}`);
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
        primaryMethod === 'qris' || splitLegs.some((l) => l.method === 'qris') ? qris?.payload : undefined,
      keterangan: finalKeterangan,
      items: rawLines.map((l) => ({
        kode_produk: l.kode_produk,
        qty: l.qty,
        override_price: l.override_price,
        manual_discount_percent: l.manual_discount_percent,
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
      if (hw?.shop_name_header?.trim()) {
        finalReceipt = {
          ...finalReceipt,
          header_lines: [
            hw.shop_name_header.trim(),
            ...(hw.shop_address_header
              ? hw.shop_address_header
                .split('\n')
                .map((s) => s.trim())
                .filter(Boolean)
              : []),
          ],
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
      const shouldOpenDrawer = hasCashLeg && hw?.is_auto_open_drawer !== false;

      if (hw?.is_auto_print !== false) {
        void printReceipt(finalReceipt, {
          openDrawer: shouldOpenDrawer,
          printerName: hw?.printer_name,
          paperSize: hw?.paper_size,
          printMode: hw?.print_mode,
          isAutoCut: hw?.is_auto_cut,
          rawPrintLineCount: hw?.raw_print_line_count,
          logoUrl: hw?.logo_url,
          allowBrowserFallback: false,
        }).then((res) => setPrintMessage(res.message));
      } else if (shouldOpenDrawer) {
        void kickCashDrawer(hw?.printer_name);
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
          tanggal: new Date().toISOString().slice(0, 10),
          waktu: new Date().toISOString(),
          status: 'OFFLINE_QUEUED',
          cashier_name: 'Kasir (Antrean Offline)',
          kode_pameran: kodePameran,
          currency_symbol: 'Rp',
          header_lines: ['SYSPro Point of Sales', 'MODE OFFLINE (AKAN DISINKRON OTOMATIS)'],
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
    const res = await printReceipt(receipt, {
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

  // --- POST-CHECKOUT RECEIPT VIEW ---
  if (receipt) {
    const receiptDiscounts =
      (receipt as ReceiptPayload & { applied_discounts?: AppliedDiscountLog[] }).applied_discounts ?? [];
    const receiptInvoiceDiscounts = receiptDiscounts.filter(
      (d) => (d.apply_stage || '').toUpperCase() === 'INVOICE' && d.discount_amount > 0,
    );
    const receiptItemDiscountSum = receipt.items.reduce((sum, it) => sum + (it.diskon_angka || 0), 0);
    const receiptRounding = receipt.rounding_amount ?? 0;

    return (
      <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
          <div
            className={`px-6 py-4 text-white flex items-center justify-between ${receiptHasDeduksi
              ? 'bg-gradient-to-r from-violet-600 to-indigo-600'
              : 'bg-gradient-to-r from-emerald-600 to-teal-600'
              }`}
          >
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-7 h-7" />
              <div>
                <h2 className="font-bold text-lg">
                  {receiptHasDeduksi ? 'Transaksi Deduksi (Potong Gaji) Berhasil' : 'Transaksi Berhasil'}
                </h2>
                <p className="text-xs text-white/85 font-mono">{receipt.kode_penjualan}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onCompleted(receipt)}
              className="rounded-lg p-1.5 hover:bg-white/15"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-6 max-h-[68vh] overflow-y-auto bg-slate-50 dark:bg-slate-950">
            <div className="mx-auto max-w-[320px] bg-white text-slate-900 border border-dashed border-slate-300 rounded-xl p-4 font-mono text-xs shadow-sm print:border-0 print:shadow-none">
              <div className="text-center border-b border-dashed border-slate-300 pb-2 mb-2">
                {(receipt.header_lines.length > 0 ? receipt.header_lines : ['SYSPro Point of Sales']).map(
                  (line, i) => (
                    <div key={i} className={i === 0 ? 'font-bold text-sm' : 'text-[11px] text-slate-600'}>
                      {line}
                    </div>
                  ),
                )}
              </div>

              <div className="space-y-0.5 text-[11px] border-b border-dashed border-slate-300 pb-2 mb-2">
                <div className="flex justify-between">
                  <span>No. Faktur</span>
                  <span className="font-semibold">{receipt.kode_penjualan}</span>
                </div>
                <div className="flex justify-between">
                  <span>Waktu</span>
                  <span>{formatDateTime(receipt.waktu)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Kasir</span>
                  <span>{receipt.cashier_name}</span>
                </div>
                {(receipt.customer_name || receipt.customer_code) && (
                  <div className="flex justify-between gap-2">
                    <span>{receiptHasDeduksi ? 'Karyawan' : 'Pelanggan'}</span>
                    <span className="truncate font-semibold">
                      {[receipt.customer_code, receipt.customer_name].filter(Boolean).join(' - ')}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-2 mb-2">
                {receipt.items.map((item: PricedCartItem | ReceiptPayload['items'][number], idx: number) => {
                  const qty = 'jumlah' in item ? item.jumlah : item.qty;
                  return (
                    <div key={idx}>
                      <div className="font-semibold leading-tight">{item.nama_produk || item.kode_produk}</div>
                      <div className="flex justify-between text-[11px] text-slate-600">
                        <span>
                          {qty} x {formatCurrency(item.harga)}
                          {item.diskon_persen > 0 ? ` (-${item.diskon_persen}%)` : ''}
                        </span>
                        <span className="text-slate-900 font-medium">{formatCurrency(item.total)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>{formatCurrency(receipt.subtotal)}</span>
                </div>
                {receiptInvoiceDiscounts.length > 0 ? (
                  <>
                    {receiptItemDiscountSum > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span>Diskon Produk</span>
                        <span>-{formatCurrency(receiptItemDiscountSum)}</span>
                      </div>
                    )}
                    {receiptInvoiceDiscounts.map((dl, idx) => (
                      <div key={idx} className="flex justify-between gap-2 text-emerald-700">
                        <span className="truncate">{dl.discount_name}</span>
                        <span className="shrink-0">-{formatCurrency(dl.discount_amount)}</span>
                      </div>
                    ))}
                  </>
                ) : (
                  receipt.total_discount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Total Diskon</span>
                      <span>-{formatCurrency(receipt.total_discount)}</span>
                    </div>
                  )
                )}
                {receiptRounding !== 0 && (
                  <>
                    <div className="flex justify-between font-semibold text-slate-800 pt-0.5 border-t border-dashed border-slate-200">
                      <span>Total</span>
                      <span>{formatCurrency(receipt.grand_total - receiptRounding)}</span>
                    </div>
                    <div className="flex justify-between text-slate-700">
                      <span>Pembulatan Tunai</span>
                      <span>{formatSignedCurrency(receiptRounding)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between font-bold text-sm pt-1 border-t border-dashed border-slate-300">
                  <span>GRAND TOTAL</span>
                  <span>{formatCurrency(receipt.grand_total)}</span>
                </div>
                {receipt.payments?.map((p, idx) => (
                  <div key={idx} className="flex justify-between text-[11px] text-slate-700 font-semibold">
                    <span>{getMethodDisplayLabel(p.payment_method)}</span>
                    <span>{formatCurrency(p.amount)}</span>
                  </div>
                ))}
                <div className="flex justify-between">
                  <span>Bayar</span>
                  <span>{formatCurrency(receipt.uang_diterima)}</span>
                </div>
                <div className="flex justify-between font-bold text-emerald-700">
                  <span>Kembalian</span>
                  <span>{formatCurrency(receipt.kembalian)}</span>
                </div>
              </div>

              {receiptHasDeduksi && (
                <div className="mt-3 pt-2.5 border-t border-dashed border-slate-400 text-[10px]">
                  <div className="text-center font-bold uppercase tracking-wider text-slate-800">
                    Bukti Potong Gaji Karyawan
                  </div>
                  <div className="mt-1 flex justify-between text-slate-600">
                    <span>Periode: {payrollPeriod}</span>
                    <span>Skema: {payrollTenor}x</span>
                  </div>
                  <div className="mt-4 pt-6 border-t border-slate-400 text-center text-slate-600">
                    Tanda Tangan Karyawan ({receipt.customer_name || receipt.customer_code})
                  </div>
                </div>
              )}

              <div className="mt-3 pt-2 border-t border-dashed border-slate-300 text-center text-[11px] text-slate-600">
                {(receipt.footer_lines.length > 0 ? receipt.footer_lines : ['Terima kasih!']).map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
            </div>

            {printMessage && (
              <p className="mt-3 text-center text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg py-2 px-3">
                {printMessage}
              </p>
            )}

            {/* QR E-Receipt & Rating Pelanggan */}
            <div className="mt-4 rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/70 dark:bg-indigo-950/30 p-3 flex items-center gap-3">
              <div className="bg-white p-2 rounded-xl border border-indigo-100 shrink-0">
                <QRCodeSVG value={getEReceiptUrl(receipt.kode_penjualan)} size={72} level="M" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-xs font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5" /> QR E-Receipt &amp; Rating Pelanggan
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                  Tunjukkan ke pelanggan untuk scan struk digital &amp; penilaian layanan, atau bagikan langsung.
                </p>
                <button
                  type="button"
                  onClick={() => void handleShareReceipt()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-3 py-1.5 text-[11px] transition"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Bagikan / Salin E-Receipt
                </button>
              </div>
            </div>

            {/* 1-Click WhatsApp E-Receipt */}
            <div className="mt-3 rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-emerald-800 dark:text-emerald-300">
                <span className="inline-flex items-center gap-1.5">
                  <MessageCircle className="w-4 h-4" /> Struk Digital WhatsApp (1-Klik)
                </span>
                <span className="text-[10px] font-normal text-emerald-700/80 dark:text-emerald-400">
                  wa.me/62...
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="tel"
                  value={waPhone}
                  onChange={(e) => setWaPhone(e.target.value)}
                  placeholder="No. WA pelanggan (mis. 081234567890)"
                  className="flex-1 min-w-0 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => openWhatsAppReceipt(waPhone, receipt)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3.5 py-2 text-xs shrink-0 transition"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Kirim WA
                </button>
              </div>
            </div>
          </div>

          <div className="px-4 sm:px-6 py-3.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 space-y-2 pb-safe">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handlePrint('bridge')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold py-2.5 px-3 text-xs sm:text-sm"
              >
                <Printer className="w-4 h-4 shrink-0 text-emerald-600" />
                <span className="truncate">{receiptHasDeduksi ? 'Print Bridge + HRD' : 'Print Bridge'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handlePrint('bluetooth')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-sky-800 dark:text-sky-200 font-semibold py-2.5 px-3 text-xs sm:text-sm"
              >
                <Bluetooth className="w-4 h-4 shrink-0 text-sky-500" />
                <span className="truncate">Cetak Bluetooth</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => onCompleted(receipt)}
              className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 px-4 text-sm shadow-sm"
            >
              Transaksi Baru (Esc)
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- MAIN PAYMENT MODAL ---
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
          {/* Left Column: 2-Stage Compounding + Cash-Only Rounding Summary & Method Tabs */}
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
                      onClick={() => {
                        setRedeemPoints(0);
                        setRedeemCashback(0);
                        setSplitLegs([]);
                      }}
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
                          setRedeemPoints(redeemPoints > 0 ? 0 : maxPts);
                          setSplitLegs([]);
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
                          setRedeemPoints(Math.min(raw, cap));
                          setSplitLegs([]);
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
                          setRedeemCashback(redeemCashback > 0 ? 0 : cap);
                          setSplitLegs([]);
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
                        setRedeemCashback(Math.min(raw, cap));
                        setSplitLegs([]);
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
                      onClick={() => {
                        setSelectedMethodKey(m.method_key);
                        setError(null);
                      }}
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
                            onClick={() => setSplitLegs((prev) => prev.filter((_, i) => i !== idx))}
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

          {/* Right Column: Interactive Method Panel */}
          <div className="lg:col-span-7 p-5 space-y-4">
            {/* 1. CASH PANEL */}
            {selectedMethodKey === 'cash' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {splitMode ? 'Nominal Tunai untuk Split' : 'Uang Tunai Diterima (Rp)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={cashInput}
                    onChange={(e) => setCashInput(e.target.value)}
                    autoFocus
                    className="w-full rounded-xl border-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-right text-2xl font-extrabold text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none tabular-nums"
                  />
                </div>

                {/* Quick Denominations */}
                <div className="flex flex-wrap gap-2">
                  {quickDenominations.map((amt, idx) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setCashInput(String(amt))}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 hover:border-indigo-400 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums"
                    >
                      {idx === 0 ? `Uang Pas (${formatCurrency(amt)})` : formatCurrency(amt)}
                    </button>
                  ))}
                </div>

                {/* Touch Numpad */}
                <div className="grid grid-cols-3 gap-2 pt-1">
                  {['7', '8', '9', '4', '5', '6', '1', '2', '3', '000', '0', 'BS'].map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => handleNumpad(k)}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 py-2.5 text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center justify-center transition active:scale-95"
                    >
                      {k === 'BS' ? <Delete className="w-4 h-4" /> : k}
                    </button>
                  ))}
                </div>
              </>
            )}

            {/* 2. DEDUKSI (POTONG GAJI KARYAWAN) PANEL */}
            {selectedMethodKey === 'deduksi' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-violet-200 dark:border-violet-900 bg-violet-50/70 dark:bg-violet-950/30 p-3.5 flex items-start gap-2.5 text-xs text-violet-900 dark:text-violet-200">
                  <Briefcase className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">Pembayaran Deduksi — Potong Gaji Karyawan</div>
                    <p className="text-[11px] text-violet-700 dark:text-violet-300 mt-0.5">
                      Wajib terhubung ke profil Karyawan aktif (<span className="font-mono">is_employee = true</span>).
                      Laci kasir tidak terbuka dan struk otomatis mencetak bukti tanda tangan karyawan untuk HRD/Payroll.
                    </p>
                  </div>
                </div>

                {selectedEmployee ? (
                  <div className="rounded-xl border-2 border-violet-300 dark:border-violet-700 bg-white dark:bg-slate-800 p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-900/60 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
                        <UserCheck className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {selectedEmployee.nama_customer}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          NIK/Kode: {selectedEmployee.kode_customer}
                          {selectedEmployee.telepon_customer ? ` • ${selectedEmployee.telepon_customer}` : ''}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedEmployee(null)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 shrink-0"
                    >
                      Ganti Karyawan
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      Pilih Karyawan untuk Potong Gaji
                    </div>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={empSearch}
                        onChange={(e) => setEmpSearch(e.target.value)}
                        placeholder="Cari nama atau NIK/kode karyawan..."
                        autoFocus
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500"
                      />
                    </div>
                    <div className="max-h-40 overflow-y-auto space-y-1">
                      {empLoading ? (
                        <div className="text-center py-4 text-xs text-slate-400">Mencari data karyawan...</div>
                      ) : (empResults ?? []).length === 0 ? (
                        <div className="text-center py-4 text-xs text-slate-500">
                          Karyawan tidak ditemukan. Pastikan status <b>Karyawan</b> aktif di Master Pelanggan/Karyawan.
                        </div>
                      ) : (
                        (empResults ?? []).map((emp) => (
                          <button
                            key={emp.customer_id}
                            type="button"
                            onClick={() => handleSelectEmployee(emp)}
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-violet-400 hover:bg-violet-50 dark:hover:bg-violet-950/40 px-3 py-2 text-left flex items-center justify-between text-xs transition"
                          >
                            <div>
                              <div className="font-bold text-slate-800 dark:text-slate-100">{emp.nama_customer}</div>
                              <div className="text-[10px] font-mono text-slate-400">{emp.kode_customer}</div>
                            </div>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-100 dark:bg-violet-900 text-violet-700 dark:text-violet-300">
                              Pilih
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Periode Potong Gaji
                    </label>
                    <input
                      type="month"
                      value={payrollPeriod}
                      onChange={(e) => setPayrollPeriod(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold"
                    />
                    <div className="flex gap-1.5 mt-1.5">
                      <button
                        type="button"
                        onClick={() => setPayrollPeriod(currentMonthStr(0))}
                        className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-violet-100"
                      >
                        Bulan Ini
                      </button>
                      <button
                        type="button"
                        onClick={() => setPayrollPeriod(currentMonthStr(1))}
                        className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-violet-100"
                      >
                        Bulan Depan
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Skema Pemotongan
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[1, 2, 3].map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setPayrollTenor(t)}
                          className={`rounded-xl border py-2 text-xs font-bold transition ${payrollTenor === t
                            ? 'bg-violet-600 text-white border-violet-600'
                            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                            }`}
                        >
                          {t === 1 ? '1x Lunas' : `${t}x Bln`}
                        </button>
                      ))}
                    </div>
                    <div className="text-[11px] text-violet-700 dark:text-violet-300 font-semibold mt-1.5 tabular-nums">
                      Est. Potongan:{' '}
                      {formatCurrency(
                        (splitMode ? Number(cashInput) || splitRemaining : effectiveGrandTotal) / payrollTenor,
                      )}{' '}
                      / bln
                    </div>
                  </div>
                </div>

                {splitMode && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Nominal Potong Gaji untuk Split (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={splitRemaining}
                      value={cashInput}
                      onChange={(e) => setCashInput(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-right font-bold text-base tabular-nums"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Catatan HRD / Payroll (Opsional)
                  </label>
                  <input
                    type="text"
                    value={deduksiNote}
                    onChange={(e) => setDeduksiNote(e.target.value)}
                    placeholder="Contoh: Pembelian buku / seragam divisi operasional"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            )}

            {/* 3. QRIS PANEL */}
            {selectedMethodKey === 'qris' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Merchant Bank / QRIS (<span className="font-mono">t_bank</span>)
                    </label>
                    <select
                      value={selectedBankId}
                      onChange={(e) => setSelectedBankId(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium"
                    >
                      {merchantBanks.length === 0 && <option value={0}>QRIS Default</option>}
                      {merchantBanks.map((b) => (
                        <option key={b.bank_id} value={b.bank_id}>
                          {b.bank_name} {b.bank_account_name ? `— ${b.bank_account_name}` : ''}
                          {b.bank_qris_raw ? ' [QRIS]' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      NMID / No. Ref QRIS
                    </label>
                    <input
                      type="text"
                      value={refNumber}
                      onChange={(e) => setRefNumber(e.target.value)}
                      placeholder={selectedBank?.bank_qris_nmid || 'No. Referensi (opsional)'}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 flex flex-col items-center">
                  {qrisLoading ? (
                    <div className="py-10 text-xs text-slate-500">Membuat QRIS dinamis dari t_bank...</div>
                  ) : qris ? (
                    <>
                      <div className="bg-white p-3.5 rounded-2xl shadow-sm border border-slate-200">
                        <QRCodeSVG value={qris.payload} size={185} level="M" includeMargin />
                      </div>
                      <p className="mt-2.5 text-sm font-extrabold text-indigo-700 dark:text-indigo-400 tabular-nums">
                        {formatCurrency(qris.amount)}
                      </p>
                      <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        {selectedBank?.bank_account_name || selectedBank?.bank_name || 'Merchant QRIS'}
                      </p>
                      <p className="text-[10px] text-slate-500 font-mono">
                        CRC16: {qris.crc} • NMID: {selectedBank?.bank_qris_nmid || '-'}
                      </p>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={handleGenerateQRIS}
                      className="rounded-xl bg-indigo-600 text-white px-4 py-2 text-xs font-semibold"
                    >
                      Generate QRIS
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleGenerateQRIS}
                    disabled={qrisLoading}
                    className="mt-2 inline-flex items-center gap-1.5 text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-semibold"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Regenerate &amp; Kirim ke Customer Display
                  </button>
                </div>
              </div>
            )}

            {/* 4. NON-CASH BANK / EDC / TRANSFER PANEL */}
            {showBankSelector && (
              <div className="space-y-3">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Detail Pembayaran {getMethodDisplayLabel(selectedMethodKey, activeMethodMeta?.pay_name)}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Rekening / EDC Toko (<span className="font-mono">t_bank</span>)
                    </label>
                    <select
                      value={selectedBankId}
                      onChange={(e) => setSelectedBankId(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium"
                    >
                      {merchantBanks.length === 0 && <option value={0}>Belum ada bank di Master Bank</option>}
                      {merchantBanks.map((b) => (
                        <option key={b.bank_id} value={b.bank_id}>
                          [{b.bank_code}] {b.bank_name}
                          {b.bank_account_number ? ` — ${b.bank_account_number}` : ''}
                          {b.bank_account_name ? ` (${b.bank_account_name})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {bankCodes.length > 0 && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Bank Kartu / Pengirim (<span className="font-mono">t_bank_kode</span> — {bankCodes.length} bank)
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={bankCodeQuery}
                          onChange={(e) => setBankCodeQuery(e.target.value)}
                          placeholder="Filter bank (BCA, Mandiri, BRI...)"
                          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
                        />
                        <select
                          value={selectedBankCode}
                          onChange={(e) => setSelectedBankCode(e.target.value)}
                          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium"
                        >
                          <option value="">-- Sama dengan Bank Toko --</option>
                          {filteredBankCodes.map((bc) => (
                            <option key={bc.bank_code} value={bc.bank_code}>
                              {bc.bank_code} — {bc.bank_name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Nomor Approval EDC / Referensi Transfer
                    </label>
                    <input
                      type="text"
                      value={refNumber}
                      onChange={(e) => setRefNumber(e.target.value)}
                      placeholder="Contoh: APPR-882910 / 4 digit akhir kartu"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono"
                    />
                  </div>
                </div>
              </div>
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