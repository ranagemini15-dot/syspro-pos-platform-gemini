import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeftRight,
  Barcode,
  Bluetooth,
  Camera,
  Clock,
  CreditCard,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Maximize2,
  Menu,
  MessageCircle,
  Minimize2,
  Monitor,
  MonitorOff,
  Printer,
  ReceiptText,
  Search,
  ShoppingCart,
  Sparkles,
  Store,
  Users,
  Volume2,
  VolumeX,
  Wallet,
} from 'lucide-react';
import { APIError, posApi } from '../lib/api';
import { broadcastCFDClose } from '../lib/cfdMedia';
import { formatCurrency } from '../lib/format';
import { cacheHardwareConfig, kickCashDrawer, printReceipt } from '../lib/printBridge';
import { openWhatsAppReceipt } from '../lib/whatsappReceipt';
import {
  cacheOfflineCatalog,
  getCachedOfflineCatalog,
  getOfflineQueueStats,
  retryConflictTransactions,
  subscribeOfflineQueue,
  syncOfflineQueue,
} from '../lib/offlineQueue';
import { playCheckoutSuccess, playScanError, playScanSuccess } from '../lib/posAudio';
import { canRoleAccessBackoffice, resolveSessionRoleId } from '../lib/roleAccess';
import { useAuthStore } from '../store/authStore';
import { useCartStore } from '../store/cartStore';
import { useThemeStore } from '../store/themeStore';
import { useBarcodeScanner } from '../hooks/useBarcodeScanner';
import { BREAKPOINTS, useIsDesktop, useMediaQuery } from '../hooks/useMediaQuery';
import { useWakeLock } from '../hooks/useWakeLock';
import { ThemeMenuDropdown } from '../components/layout/ThemeMenuDropdown';
import { PWAInstallBanner } from '../components/PWAInstallBanner';
import type { PromoCatalogItem } from '../components/pos/PromoCatalogStrip';
import { CashierQuickCatalogPanel, type PosPaketItem } from '../components/pos/CashierQuickCatalogPanel';
import { CashierCartTablePanel } from '../components/pos/CashierCartTablePanel';
import { CashierOrderSidebar } from '../components/pos/CashierOrderSidebar';
import {
  GlobalDiscountModal,
  MobileToolsSheet,
  StockWarningModal,
  type StockWarningState,
} from '../components/pos/CashierUtilityModals';
import {
  dateSlice,
  formatEventTimeSlot,
  getEventTimeStatus,
  isPosEventOngoing,
  localNowHHMM,
  timeSlice,
  type EventTimeStatus,
} from '../components/pos/posEventHelpers';
import type { AppliedDiscountLog, POSEventOption, Product, SaleTransaction, UpsellPrompt } from '../types/pos';

// Lazy-load heavy POS modals so Mobile/Tablet 4G initial load stays lightning-fast
const preloadPaymentModal = () => import('../components/PaymentModal');
const PaymentModal = lazy(() => preloadPaymentModal().then((m) => ({ default: m.PaymentModal })));
const SessionModal = lazy(() => import('../components/SessionModal').then((m) => ({ default: m.SessionModal })));
const CameraBarcodeModal = lazy(() =>
  import('../components/CameraBarcodeModal').then((m) => ({ default: m.CameraBarcodeModal })),
);
const MobilePrintConfigModal = lazy(() =>
  import('../components/MobilePrintConfigModal').then((m) => ({ default: m.MobilePrintConfigModal })),
);
const ProductSearchModal = lazy(() =>
  import('../components/ProductSearchModal').then((m) => ({ default: m.ProductSearchModal })),
);
const CustomerSearchModal = lazy(() =>
  import('../components/CustomerSearchModal').then((m) => ({ default: m.CustomerSearchModal })),
);
const EventPickerModal = lazy(() =>
  import('../components/EventPickerModal').then((m) => ({ default: m.EventPickerModal })),
);
const PromoOfferModal = lazy(() =>
  import('../components/PromoOfferModal').then((m) => ({ default: m.PromoOfferModal })),
);
const HoldRecallModal = lazy(() =>
  import('../components/HoldRecallModal').then((m) => ({ default: m.HoldRecallModal })),
);
const ShiftHistoryModal = lazy(() =>
  import('../components/ShiftHistoryModal').then((m) => ({ default: m.ShiftHistoryModal })),
);
const SupervisorPinModal = lazy(() =>
  import('../components/SupervisorPinModal').then((m) => ({ default: m.SupervisorPinModal })),
);

export function POSCashierPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const applyThemeToDom = useThemeStore((s) => s.applyToDom);

  useEffect(() => {
    applyThemeToDom();
  }, [applyThemeToDom]);

  const {
    user,
    role,
    scopes,
    menus,
    accessibleOutlets,
    accessiblePameran,
    activeOutlet,
    activePameran,
    terminalId,
    setActiveOutlet,
    setActivePameran,
    hasPermission,
    logout,
  } = useAuthStore();

  const sessionRoleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  const showBackofficeShortcut = canRoleAccessBackoffice(sessionRoleId, role, menus?.length ?? 0);

  const {
    lines,
    customer,
    isEmployee,
    employeeDiscountPercent,
    globalDiscountPercent,
    globalDiscountAmount,
    salesTypeId,
    isEventMode,
    selectedEvent,
    picEventId,
    picEventName,
    eventCode,
    promoCode,
    notes,
    priced,
    isRepricing,
    repriceError,
    lastReceipt,
    addItem,
    updateQty,
    removeItem,
    setOverridePrice,
    setManualDiscount,
    setCustomer,
    setIsEmployee,
    setEmployeeDiscountPercent,
    setGlobalDiscount,
    setSalesType,
    setSelectedEvent,
    setPicEvent,
    setPromoCode,
    setNotes,
    setPriced,
    setIsRepricing,
    setLastReceipt,
    loadFromHold,
    clearCart,
  } = useCartStore();

  const scanInputRef = useRef<HTMLInputElement>(null);
  const qtyInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const displayWinRef = useRef<Window | null>(null);
  const hadItemsRef = useRef(false);

  const [scanInput, setScanInput] = useState('');
  const [toast, setToast] = useState<{ type: 'info' | 'error' | 'success'; text: string } | null>(null);
  const [muted, setMuted] = useState(false);
  const [showQuickCatalog, setShowQuickCatalog] = useState(false);
  const [catalogTab, setCatalogTab] = useState<'produk' | 'paket'>('produk');
  const [catalogQuery, setCatalogQuery] = useState('');
  const [debouncedCatalogQuery, setDebouncedCatalogQuery] = useState('');
  const [catalogCategory, setCatalogCategory] = useState('');
  const [catalogPromoOnly, setCatalogPromoOnly] = useState(false);
  const [nowClock, setNowClock] = useState(() => new Date());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [offlineStats, setOfflineStats] = useState(() => getOfflineQueueStats());

  const isDesktop = useIsDesktop();
  const isTablet = useMediaQuery(BREAKPOINTS.md) && !isDesktop;
  useWakeLock(true);
  const [mobileTab, setMobileTab] = useState<'keranjang' | 'katalog' | 'detail'>('keranjang');
  const [showCameraScanner, setShowCameraScanner] = useState(false);
  const [showMobilePrintModal, setShowMobilePrintModal] = useState(false);
  const [showMobileMenuSheet, setShowMobileMenuSheet] = useState(false);

  const hasCartItems = lines.length > 0;
  useEffect(() => {
    if (hasCartItems) void preloadPaymentModal();
  }, [hasCartItems]);

  // Modals
  const [showProductModal, setShowProductModal] = useState(false);
  const [customerModalMode, setCustomerModalMode] = useState<'search' | 'register' | null>(null);
  const [showEventModal, setShowEventModal] = useState(false);
  const [showPromoOfferModal, setShowPromoOfferModal] = useState(false);
  const [dismissedPromoKeys, setDismissedPromoKeys] = useState<string[]>([]);
  const [showHoldRecallModal, setShowHoldRecallModal] = useState(false);
  const [showShiftHistoryModal, setShowShiftHistoryModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [sessionModalMode, setSessionModalMode] = useState<'open' | 'close' | 'cashflow' | null>(null);
  const [lastReceiptPhone, setLastReceiptPhone] = useState<string>('');
  const [pinRequest, setPinRequest] = useState<{
    title: string;
    permission: string;
    onAuthorized: () => void;
  } | null>(null);
  const [selectedRowIdx, setSelectedRowIdx] = useState<number | null>(null);
  const [showGlobalDiscModal, setShowGlobalDiscModal] = useState(false);
  const [globalDiscType, setGlobalDiscType] = useState<'pct' | 'amt'>('pct');
  const [globalDiscValue, setGlobalDiscValue] = useState('');
  const [stockWarning, setStockWarning] = useState<StockWarningState | null>(null);

  const kodeCabang = activeOutlet?.outlet_code ?? activePameran?.kode_pameran ?? 'DEFAULT';
  const kodePameran = activePameran?.kode_pameran ?? '';

  // Live digital clock
  useEffect(() => {
    const id = window.setInterval(() => setNowClock(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Reactive IndexedDB offline queue stats
  useEffect(() => {
    setOfflineStats(getOfflineQueueStats());
    return subscribeOfflineQueue(() => {
      setOfflineStats(getOfflineQueueStats());
    });
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore browser fullscreen denial
    }
  };

  // Offline-First PWA network listener & auto-sync queue
  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      const res = await syncOfflineQueue();
      setOfflineStats(getOfflineQueueStats());
      if (res.synced > 0) {
        setToast({ type: 'success', text: `${res.synced} transaksi offline berhasil disinkronkan ke server!` });
      } else if (res.conflicts > 0) {
        setToast({
          type: 'error',
          text: `${res.conflicts} transaksi offline mengalami konflik validasi. Klik status Offline untuk coba ulang.`,
        });
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
      setToast({
        type: 'info',
        text: 'Mode Offline aktif — transaksi masuk antrean IndexedDB lokal & otomatis tersinkron saat online.',
      });
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const showToast = useCallback((type: 'info' | 'error' | 'success', text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Queries
  const { data: sessionInfo, refetch: refetchSession } = useQuery({
    queryKey: ['active-session', kodeCabang, activeOutlet?.outlet_id],
    queryFn: () => posApi.getCurrentSession(kodeCabang, activeOutlet?.outlet_id),
    enabled: Boolean(user && kodeCabang),
    retry: 1,
  });

  const { data: posSettings } = useQuery({
    queryKey: ['pos-settings'],
    queryFn: posApi.getPOSSettings,
    enabled: Boolean(user),
    staleTime: 60_000,
  });
  const allowNegativeStock = posSettings?.allow_negative_stock ?? true;

  useQuery({
    queryKey: ['pos-hardware-setting', terminalId],
    queryFn: async () => {
      const hw = await posApi.getHardwareSetting(terminalId);
      cacheHardwareConfig(hw);
      return hw;
    },
    enabled: Boolean(user && terminalId),
    staleTime: 60_000,
  });

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedCatalogQuery(catalogQuery.trim()), 200);
    return () => window.clearTimeout(t);
  }, [catalogQuery]);

  const isCatalogVisible = isDesktop ? showQuickCatalog : isTablet ? mobileTab !== 'detail' : mobileTab === 'katalog';
  const isCartVisible = isDesktop || (isTablet ? mobileTab !== 'detail' : mobileTab === 'keranjang');

  const { data: catalogProducts = [], isFetching: catalogLoading } = useQuery({
    queryKey: ['pos-quick-catalog', debouncedCatalogQuery, kodeCabang],
    queryFn: async () => {
      const res = await posApi.searchProducts(debouncedCatalogQuery, kodeCabang, 80);
      const items = res.items ?? [];
      if (!debouncedCatalogQuery) cacheOfflineCatalog(items);
      return items;
    },
    enabled: Boolean(user && kodeCabang),
    staleTime: 120_000,
    placeholderData: (prev) => prev,
  });

  const { data: promoCatalogProducts = [], isFetching: promoCatalogLoading } = useQuery({
    queryKey: ['pos-quick-catalog-promo', kodeCabang],
    queryFn: async (): Promise<Product[]> => {
      const token = useAuthStore.getState().accessToken;
      const base = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
      const qs = new URLSearchParams({ limit: '100' });
      if (kodeCabang.trim()) qs.set('kode_cabang', kodeCabang.trim());
      const res = await fetch(`${base}/api/v1/pos/products/promo?${qs.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) return [];
      const json = await res.json();
      const payload = json.data ?? json;
      return (payload.items ?? []) as Product[];
    },
    enabled: Boolean(user && kodeCabang),
    staleTime: 15_000,
    refetchOnWindowFocus: true,
  });

  const catalogCategories = useMemo(() => {
    const source = catalogPromoOnly ? promoCatalogProducts : catalogProducts;
    return Array.from(new Set(source.map((p) => p.category).filter((c): c is string => Boolean(c)))).slice(0, 8);
  }, [catalogProducts, promoCatalogProducts, catalogPromoOnly]);

  const catalogPromoCount = useMemo(
    () =>
      promoCatalogProducts.length > 0
        ? promoCatalogProducts.length
        : catalogProducts.filter((p) => Boolean(p.promo_badge) || p.diskon > 0).length,
    [promoCatalogProducts, catalogProducts],
  );

  const filteredCatalogProducts = useMemo(() => {
    const q = catalogQuery.trim().toLowerCase();
    const sourceList = catalogPromoOnly ? promoCatalogProducts : catalogProducts;
    return sourceList.filter((p) => {
      if (catalogCategory && p.category !== catalogCategory) return false;
      if (!q) return true;
      return (
        p.nama_produk.toLowerCase().includes(q) ||
        p.kode_produk.toLowerCase().includes(q) ||
        (p.kode_barcode ?? '').toLowerCase().includes(q)
      );
    });
  }, [catalogProducts, promoCatalogProducts, catalogPromoOnly, catalogCategory, catalogQuery]);

  const catalogBarcodeIndex = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of promoCatalogProducts) {
      if (p.kode_barcode) map.set(p.kode_barcode.trim().toLowerCase(), p);
      if (p.kode_produk) map.set(p.kode_produk.trim().toLowerCase(), p);
    }
    for (const p of catalogProducts) {
      if (p.kode_barcode) map.set(p.kode_barcode.trim().toLowerCase(), p);
      if (p.kode_produk) map.set(p.kode_produk.trim().toLowerCase(), p);
    }
    return map;
  }, [catalogProducts, promoCatalogProducts]);

  const { data: catalogPaket = [], isFetching: paketLoading } = useQuery({
    queryKey: ['pos-quick-paket'],
    queryFn: async () => {
      const res = await posApi.listPaketBundling();
      return res.items ?? [];
    },
    enabled: isCatalogVisible && catalogTab === 'paket',
    staleTime: 60_000,
  });

  const { data: heldListData, refetch: refetchHeldCount } = useQuery({
    queryKey: ['pos-held-count', kodePameran],
    queryFn: () => posApi.listHeldTransactions(kodePameran),
    enabled: Boolean(user),
    staleTime: 20_000,
  });
  const heldCount = heldListData?.count ?? heldListData?.items?.length ?? 0;

  const { data: salesContext, refetch: refetchSalesContext } = useQuery({
    queryKey: ['pos-sales-context'],
    queryFn: posApi.getSalesContext,
    enabled: Boolean(user),
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: 1,
  });

  const salesTypes = salesContext?.sales_types ?? [
    { id: 18, code: 'toko', name: 'Store', is_event: false, is_active: true },
    { id: 19, code: 'event', name: 'Event', is_event: true, is_active: true },
    { id: 20, code: 'pameran', name: 'Pameran', is_event: true, is_active: true },
  ];

  const currentHHMM = localNowHHMM(nowClock);
  const allEvents = salesContext?.events ?? [];

  const activeEvents = useMemo(() => {
    const rank = (ev: POSEventOption) => {
      const st = getEventTimeStatus(ev, currentHHMM);
      if (st === 'LIVE') return ev.is_all_day === false ? 0 : 1;
      if (st === 'UPCOMING') return 2;
      return 3;
    };
    return allEvents
      .filter(isPosEventOngoing)
      .sort((a, b) => {
        const diff = rank(a) - rank(b);
        if (diff !== 0) return diff;
        const tA = timeSlice(a.event_start_time) || '99:99';
        const tB = timeSlice(b.event_start_time) || '99:99';
        if (tA !== tB) return tA.localeCompare(tB);
        return b.event_id - a.event_id;
      });
  }, [allEvents, currentHHMM]);

  const selectedEventDeactivated = Boolean(
    isEventMode && selectedEvent && salesContext && !allEvents.some((ev) => ev.kode_event === selectedEvent.kode_event),
  );
  const selectedEventExpired = Boolean(
    isEventMode && selectedEvent && (!isPosEventOngoing(selectedEvent) || selectedEventDeactivated),
  );
  const selectedEventTimeStatus: EventTimeStatus | null = useMemo(() => {
    if (!isEventMode || !selectedEvent || selectedEventExpired) return null;
    return getEventTimeStatus(selectedEvent, currentHHMM);
  }, [isEventMode, selectedEvent, selectedEventExpired, currentHHMM]);

  const activePics = salesContext?.pics ?? [];
  const activePromos = salesContext?.active_promos ?? [];

  // Multi-layer Discount Breakdown
  const appliedDiscounts = priced?.applied_discounts ?? [];
  const invoiceDiscountLogs = useMemo(
    () => appliedDiscounts.filter((d) => (d.apply_stage || '').toUpperCase() === 'INVOICE'),
    [appliedDiscounts],
  );
  const itemDiscountLogsBySeq = useMemo(() => {
    const map = new Map<number, AppliedDiscountLog[]>();
    for (const d of appliedDiscounts) {
      if ((d.apply_stage || '').toUpperCase() === 'ITEM' && d.seq_item != null) {
        const list = map.get(d.seq_item) ?? [];
        list.push(d);
        map.set(d.seq_item, list);
      }
    }
    return map;
  }, [appliedDiscounts]);

  const subtotalAfterItemDiscount = Math.max(0, (priced?.subtotal ?? 0) - (priced?.item_discount_total ?? 0));
  const hasTwoStageCompounding = (priced?.item_discount_total ?? 0) > 0 && (priced?.cart_discount_total ?? 0) > 0;

  const mustOpenSession = Boolean(sessionInfo?.must_open_session);
  const anyModalOpen =
    mustOpenSession ||
    sessionModalMode !== null ||
    showProductModal ||
    customerModalMode !== null ||
    showEventModal ||
    showPromoOfferModal ||
    showHoldRecallModal ||
    showShiftHistoryModal ||
    showGlobalDiscModal ||
    showPaymentModal ||
    showCameraScanner ||
    showMobilePrintModal ||
    showMobileMenuSheet ||
    pinRequest !== null ||
    stockWarning !== null;

  const getPromoKey = useCallback(
    (p: UpsellPrompt) => `${p.type}:${p.promotion_id ?? p.discount_rule_id ?? 0}:${p.kode_produk ?? ''}`,
    [],
  );

  const unseenPromoPrompts = useMemo(() => {
    const prompts = priced?.upsell_prompts ?? [];
    return prompts.filter((p) => !dismissedPromoKeys.includes(getPromoKey(p)));
  }, [priced?.upsell_prompts, dismissedPromoKeys, getPromoKey]);

  useEffect(() => {
    if (lines.length === 0 && dismissedPromoKeys.length > 0) {
      setDismissedPromoKeys([]);
    }
  }, [lines.length, dismissedPromoKeys.length]);

  useEffect(() => {
    if (
      unseenPromoPrompts.length > 0 &&
      !showPaymentModal &&
      !mustOpenSession &&
      customerModalMode === null &&
      !showEventModal
    ) {
      setShowPromoOfferModal(true);
    }
  }, [unseenPromoPrompts.length, showPaymentModal, mustOpenSession, customerModalMode, showEventModal]);

  // Order-Independent Reactive Cart Repricing
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      if (lines.length === 0) {
        setPriced(null, null);
        if (hadItemsRef.current) {
          hadItemsRef.current = false;
          void posApi
            .repriceCart(
              {
                kode_pameran: kodePameran,
                kode_cabang: kodeCabang,
                terminal_id: terminalId,
                cust_kode: customer?.kode_customer ?? '',
                is_employee: isEmployee,
                employee_discount_percent: employeeDiscountPercent,
                event_code: eventCode,
                promo_code: promoCode,
                items: [],
              },
              controller.signal,
            )
            .catch(() => { });
        }
        return;
      }

      hadItemsRef.current = true;
      setIsRepricing(true);
      try {
        const result = await posApi.repriceCart(
          {
            kode_pameran: kodePameran,
            kode_cabang: kodeCabang,
            terminal_id: terminalId,
            cust_kode: customer?.kode_customer ?? '',
            is_employee: isEmployee,
            employee_discount_percent: employeeDiscountPercent,
            global_discount_percent: globalDiscountPercent,
            global_discount_amount: globalDiscountAmount,
            event_code: eventCode,
            promo_code: promoCode,
            items: lines.map((l) => ({
              kode_produk: l.kode_produk,
              qty: l.qty,
              override_price: l.override_price,
              manual_discount_percent: l.manual_discount_percent,
            })),
          },
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setPriced(result, null);
        }
      } catch (err) {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        setPriced(null, err instanceof APIError ? err.message : 'Gagal menghitung ulang keranjang.');
      } finally {
        if (!controller.signal.aborted) setIsRepricing(false);
      }
    }, 100);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [
    lines,
    customer,
    isEmployee,
    employeeDiscountPercent,
    globalDiscountPercent,
    globalDiscountAmount,
    eventCode,
    promoCode,
    kodePameran,
    kodeCabang,
    terminalId,
    setPriced,
    setIsRepricing,
  ]);

  const tryAddWithStockCheck = useCallback(
    (kodeProduk: string, qty: number, namaProduk: string, qtyAvailable?: number | null) => {
      const currentLines = useCartStore.getState().lines;
      const existing = currentLines.find((l) => l.kode_produk === kodeProduk && !l.is_promo_bonus);
      const effAvail = qtyAvailable !== undefined ? qtyAvailable : existing?.qty_available;
      const nextTotal = (existing?.qty ?? 0) + qty;
      if (!allowNegativeStock && effAvail !== null && effAvail !== undefined && nextTotal > effAvail) {
        setStockWarning({
          kode_produk: kodeProduk,
          nama_produk: namaProduk || existing?.nama_produk || kodeProduk,
          requested_qty: nextTotal,
          available_qty: effAvail,
          mode: 'add',
          add_delta: qty,
        });
        return;
      }
      addItem(kodeProduk, qty, namaProduk, effAvail);
      playScanSuccess(muted);
      try {
        navigator.vibrate?.(18);
      } catch {
        // ignore unsupported vibration
      }
      if (effAvail !== null && effAvail !== undefined && effAvail <= 0) {
        showToast('info', `+${qty} ${namaProduk} (Stok: ${effAvail} pcs)`);
      } else if (effAvail !== null && effAvail !== undefined && effAvail <= 5) {
        showToast('success', `+${qty} ${namaProduk} (Stok tipis: ${effAvail} pcs)`);
      } else {
        showToast('success', `+${qty} ${namaProduk}`);
      }
    },
    [addItem, muted, showToast, allowNegativeStock],
  );

  const tryUpdateQtyWithStockCheck = useCallback(
    (kodeProduk: string, nextQty: number, namaProduk?: string) => {
      const currentLines = useCartStore.getState().lines;
      const existing = currentLines.find((l) => l.kode_produk === kodeProduk && !l.is_promo_bonus);
      const effAvail = existing?.qty_available;
      if (!allowNegativeStock && effAvail !== null && effAvail !== undefined && nextQty > effAvail) {
        setStockWarning({
          kode_produk: kodeProduk,
          nama_produk: namaProduk || existing?.nama_produk || kodeProduk,
          requested_qty: nextQty,
          available_qty: effAvail,
          mode: 'set',
        });
        return;
      }
      updateQty(kodeProduk, nextQty);
    },
    [updateQty, allowNegativeStock],
  );

  const handleScanCode = useCallback(
    async (rawCode: string) => {
      const trimmed = rawCode.trim();
      if (!trimmed) return;

      let parsedQty = 1;
      let lookupCode = trimmed;
      const mulMatch = trimmed.match(/^(\d+)\*(.+)$/);
      if (mulMatch) {
        const q = parseInt(mulMatch[1], 10);
        if (q > 0 && mulMatch[2].trim()) {
          parsedQty = q;
          lookupCode = mulMatch[2].trim();
        }
      }

      const lowerCode = lookupCode.toLowerCase();
      const localMatch =
        catalogBarcodeIndex.get(lowerCode) ??
        (!isOnline
          ? getCachedOfflineCatalog().find(
            (p) =>
              (p.kode_barcode ?? '').trim().toLowerCase() === lowerCode ||
              p.kode_produk.trim().toLowerCase() === lowerCode,
          )
          : undefined);

      if (localMatch) {
        tryAddWithStockCheck(localMatch.kode_produk, parsedQty, localMatch.nama_produk, localMatch.qty_available);
        return;
      }

      try {
        const result = await posApi.scanProduct(trimmed, kodeCabang);
        tryAddWithStockCheck(
          result.product.kode_produk,
          result.qty,
          result.product.nama_produk,
          result.product.qty_available,
        );
      } catch (err) {
        playScanError(muted);
        showToast(
          'error',
          err instanceof APIError ? err.message : `Barcode "${trimmed}" tidak ditemukan di kode_barcode aktif.`,
        );
      }
    },
    [kodeCabang, catalogBarcodeIndex, isOnline, tryAddWithStockCheck, showToast, muted],
  );

  const handleScanSubmit = (e: FormEvent) => {
    e.preventDefault();
    const val = scanInput.trim();
    if (!val) return;
    setScanInput('');
    void handleScanCode(val);
  };

  const resetCartAndDisplay = useCallback(() => {
    clearCart();
    setSelectedRowIdx(null);
    void posApi
      .repriceCart({
        kode_pameran: kodePameran,
        kode_cabang: kodeCabang,
        terminal_id: terminalId,
        cust_kode: '',
        is_employee: false,
        employee_discount_percent: 0,
        event_code: '',
        promo_code: '',
        items: [],
      })
      .catch(() => { });
  }, [clearCart, kodePameran, kodeCabang, terminalId]);

  const handleHoldTransaction = useCallback(async () => {
    if (lines.length === 0) {
      showToast('info', 'Keranjang masih kosong.');
      return;
    }
    const holdLabel = window.prompt('Nama / Catatan Antrean Hold (opsional):', customer?.nama_customer || notes || '');
    if (holdLabel === null) return;
    try {
      const held = await posApi.holdTransaction({
        kode_pameran: kodePameran,
        kode_cabang: kodeCabang,
        cust_kode: customer?.kode_customer ?? '',
        cust_name: holdLabel.trim() || customer?.nama_customer || 'Antrean Hold',
        keterangan: holdLabel.trim() || notes,
        items: lines.map((l) => ({ kode_produk: l.kode_produk, qty: l.qty })),
      });
      resetCartAndDisplay();
      void refetchHeldCount();
      showToast('success', `Transaksi ditahan: ${held.master.kode_penjualan}`);
    } catch (err) {
      showToast('error', err instanceof APIError ? err.message : 'Gagal menahan transaksi.');
    }
  }, [lines, kodePameran, kodeCabang, customer, notes, resetCartAndDisplay, refetchHeldCount, showToast]);

  const handleOpenCustomerDisplay = useCallback(() => {
    displayWinRef.current = window.open(`/display/${encodeURIComponent(terminalId)}`, `syspro-display-${terminalId}`);
  }, [terminalId]);

  const handleCloseCustomerDisplay = useCallback(async () => {
    try {
      if (displayWinRef.current && !displayWinRef.current.closed) {
        displayWinRef.current.close();
      }
      displayWinRef.current = null;
    } catch {
      // ignore window close restriction
    }
    broadcastCFDClose(terminalId);
    try {
      const token = useAuthStore.getState().accessToken;
      await fetch(`/api/v1/pos/display/${encodeURIComponent(terminalId)}/command`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ command: 'CLOSE_DISPLAY' }),
      });
    } catch {
      // ignore if offline
    }
    showToast('info', `Customer Display (${terminalId}) ditutup.`);
  }, [terminalId, showToast]);

  const handleReprintLast = async () => {
    if (!lastReceipt) {
      showToast('info', 'Belum ada struk terakhir pada sesi ini.');
      return;
    }
    const res = await printReceipt(lastReceipt, { openDrawer: false });
    showToast('info', `Cetak ulang ${lastReceipt.kode_penjualan}: ${res.message}`);
  };

  const logPosSecurityEvent = useCallback(
    (eventCategory: 'CASH_DRAWER_NO_SALE' | 'PRICE_OVERRIDE' | 'MANUAL_DISCOUNT', description: string) => {
      const token = useAuthStore.getState().accessToken;
      if (!token) return;
      const base = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
      void fetch(`${base}/api/v1/pos/client-log`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          event_category: eventCategory,
          module_name: 'POSCashierPage',
          machine_name: `${terminalId} (${kodePameran || kodeCabang})`,
          description,
        }),
      }).catch(() => { });
    },
    [terminalId, kodePameran, kodeCabang],
  );

  const handleKickDrawer = async () => {
    const ok = await kickCashDrawer();
    logPosSecurityEvent(
      'CASH_DRAWER_NO_SALE',
      `Buka laci kasir manual (No-Sale) di ${kodePameran || kodeCabang} • Terminal ${terminalId} • Isi keranjang: ${lines.length} baris • Status bridge: ${ok ? 'OK' : 'Offline'}`,
    );
    showToast(ok ? 'success' : 'info', ok ? 'Laci kasir terbuka.' : 'Local Print Bridge (127.0.0.1:9100) belum aktif.');
  };

  const handleShortcut = useCallback(
    (key: string) => {
      if (mustOpenSession) return;
      switch (key) {
        case 'F2':
          scanInputRef.current?.focus();
          break;
        case 'F3':
          setShowProductModal(true);
          break;
        case 'F4':
          setShowShiftHistoryModal(true);
          break;
        case 'F6':
          setCustomerModalMode('search');
          break;
        case 'F7':
          setIsEmployee(!isEmployee);
          break;
        case 'F8':
          void handleHoldTransaction();
          break;
        case 'F9':
          setShowHoldRecallModal(true);
          break;
        case 'F10':
          setSessionModalMode(sessionInfo?.has_active_session ? 'close' : 'open');
          break;
        case 'F11':
          handleOpenCustomerDisplay();
          break;
        case 'F12':
          if (priced && priced.items.length > 0) {
            if (isEventMode && !eventCode) {
              showToast('error', 'Mode Event aktif — pilih Event penjualan terlebih dahulu.');
              setShowEventModal(true);
            } else if (selectedEventExpired) {
              showToast('error', 'Event terpilih sudah berakhir. Ganti event aktif atau kembali ke mode Store.');
              setShowEventModal(true);
            } else {
              setShowPaymentModal(true);
            }
          } else {
            showToast('info', 'Tambahkan minimal 1 item sebelum checkout.');
          }
          break;
      }
    },
    [
      mustOpenSession,
      isEmployee,
      setIsEmployee,
      handleHoldTransaction,
      sessionInfo?.has_active_session,
      handleOpenCustomerDisplay,
      priced,
      isEventMode,
      eventCode,
      selectedEventExpired,
      showToast,
    ],
  );

  useBarcodeScanner({
    enabled: !anyModalOpen,
    onScan: (code) => void handleScanCode(code),
    onShortcut: handleShortcut,
  });

  const handleUpsellAction = (prompt: UpsellPrompt) => {
    if (prompt.requires_member && !customer) {
      setCustomerModalMode('search');
      return;
    }
    if (prompt.kode_produk && prompt.add_qty && prompt.add_qty > 0) {
      addItem(prompt.kode_produk, prompt.add_qty, prompt.nama_produk);
      playScanSuccess(muted);
      showToast('success', `Promo diaktifkan: +${prompt.add_qty} ${prompt.nama_produk ?? prompt.kode_produk}`);
    } else {
      setShowProductModal(true);
    }
  };

  const handleRequestPriceOverride = (kodeProduk: string, currentPrice: number) => {
    const promptPrice = () => {
      const raw = window.prompt('Masukkan harga satuan baru (Rp):', String(currentPrice));
      if (raw === null) return;
      const num = Number(raw);
      if (Number.isFinite(num) && num >= 0) {
        setOverridePrice(kodeProduk, num);
        if (num !== currentPrice) {
          logPosSecurityEvent(
            'PRICE_OVERRIDE',
            `Override harga ${kodeProduk}: ${formatCurrency(currentPrice)} → ${formatCurrency(num)} di ${kodePameran || kodeCabang}`,
          );
        }
      }
    };
    if (hasPermission('can_override_price')) {
      promptPrice();
      return;
    }
    setPinRequest({
      title: 'Otorisasi Override Harga',
      permission: 'can_override_price',
      onAuthorized: () => {
        setPinRequest(null);
        promptPrice();
      },
    });
  };

  const handleRequestManualDiscount = (kodeProduk: string, currentPct: number) => {
    const promptDisc = () => {
      const raw = window.prompt('Masukkan diskon manual item (0 - 100%):', String(currentPct));
      if (raw === null) return;
      const num = Number(raw);
      if (Number.isFinite(num) && num >= 0 && num <= 100) {
        setManualDiscount(kodeProduk, num);
        if (num > 0) {
          logPosSecurityEvent(
            'MANUAL_DISCOUNT',
            `Diskon manual item ${kodeProduk} sebesar ${num}% di ${kodePameran || kodeCabang}`,
          );
        }
      }
    };
    if (hasPermission('can_give_discount')) {
      promptDisc();
      return;
    }
    setPinRequest({
      title: 'Otorisasi Diskon Manual',
      permission: 'can_give_discount',
      onAuthorized: () => {
        setPinRequest(null);
        promptDisc();
      },
    });
  };

  const handleRecallHold = (tx: SaleTransaction) => {
    loadFromHold(
      tx.items.map((it) => ({
        kode_produk: it.kode_produk,
        qty: it.jumlah,
        nama_produk: it.nama_produk,
      })),
      tx.master.cust_kode,
    );
    showToast('info', `Transaksi Hold ${tx.master.kode_penjualan} dimuat ke keranjang.`);
  };

  const handleLogout = () => {
    clearCart();
    logout();
    navigate('/login', { replace: true });
  };

  const displayItems = priced?.items ?? [];
  const totalQty = displayItems.reduce((sum, it) => sum + it.qty, 0);

  useEffect(() => {
    if (displayItems.length === 0) {
      setSelectedRowIdx(null);
      return;
    }
    if (selectedRowIdx !== null && selectedRowIdx >= displayItems.length) {
      setSelectedRowIdx(displayItems.length - 1);
    }
  }, [displayItems.length, selectedRowIdx]);

  useEffect(() => {
    if (anyModalOpen || displayItems.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditable) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedRowIdx((prev) => (prev === null ? 0 : Math.min(displayItems.length - 1, prev + 1)));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedRowIdx((prev) => (prev === null ? displayItems.length - 1 : Math.max(0, prev - 1)));
      } else if (selectedRowIdx !== null && displayItems[selectedRowIdx]) {
        const cur = displayItems[selectedRowIdx];
        if (cur.is_promo_bonus) return;
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          removeItem(cur.kode_produk);
          showToast('info', `${cur.nama_produk} dihapus dari keranjang.`);
        } else if (e.key.toLowerCase() === 'q') {
          e.preventDefault();
          qtyInputRefs.current[cur.kode_produk]?.focus();
        } else if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          tryUpdateQtyWithStockCheck(cur.kode_produk, cur.qty + 1, cur.nama_produk);
        } else if (e.key === '-') {
          e.preventDefault();
          updateQty(cur.kode_produk, cur.qty - 1);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [anyModalOpen, displayItems, selectedRowIdx, removeItem, updateQty, tryUpdateQtyWithStockCheck, showToast]);

  const handleOpenGlobalDiscount = () => {
    const openModal = () => {
      if (globalDiscountAmount > 0) {
        setGlobalDiscType('amt');
        setGlobalDiscValue(String(globalDiscountAmount));
      } else {
        setGlobalDiscType('pct');
        setGlobalDiscValue(globalDiscountPercent > 0 ? String(globalDiscountPercent) : '');
      }
      setShowGlobalDiscModal(true);
    };
    if (hasPermission('can_give_discount')) {
      openModal();
      return;
    }
    setPinRequest({
      title: 'Otorisasi Diskon Nota Global',
      permission: 'can_give_discount',
      onAuthorized: () => {
        setPinRequest(null);
        openModal();
      },
    });
  };

  const cartQtyByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of lines) {
      if (!l.is_promo_bonus) {
        map.set(l.kode_produk, (map.get(l.kode_produk) ?? 0) + l.qty);
      }
    }
    return map;
  }, [lines]);

  const cartProductCodes = useMemo(() => lines.filter((l) => !l.is_promo_bonus).map((l) => l.kode_produk), [lines]);

  const handleReturnToStoreMode = useCallback(() => {
    const storeType = salesTypes.find((st) => !st.is_event) ?? salesTypes[0];
    if (storeType) {
      setSalesType(storeType.id, storeType.name, false);
    }
    showToast('info', 'Kembali ke mode penjualan Store.');
    if (isDesktop) scanInputRef.current?.focus();
  }, [salesTypes, setSalesType, showToast, isDesktop]);

  const handleQuickSelectEvent = useCallback(
    (ev: POSEventOption) => {
      const storeType = salesTypes.find((st) => !st.is_event) ?? salesTypes[0];
      const eventType = salesTypes.find((st) => st.is_event);

      // Toggle off jika klik ulang event yang sudah terpilih
      if (isEventMode && eventCode === ev.kode_event) {
        if (storeType) {
          setSalesType(storeType.id, storeType.name, false);
        }
        showToast('info', 'Mode Event dinonaktifkan — kembali ke penjualan Store.');
        if (isDesktop) scanInputRef.current?.focus();
        return;
      }

      if (!isEventMode && eventType) {
        setSalesType(eventType.id, eventType.name, true);
      }
      setSelectedEvent(ev);
      const slot = formatEventTimeSlot(ev);
      showToast(
        'success',
        `Event aktif: ${ev.nama_event} (${slot})${ev.pic_name ? ` • PIC: ${ev.pic_name}` : ''}${ev.promotion_name ? ` • Promo: ${ev.promotion_name}` : ''}`,
      );
      if (isDesktop) scanInputRef.current?.focus();
    },
    [salesTypes, isEventMode, eventCode, setSalesType, setSelectedEvent, showToast, isDesktop],
  );

  const handleAddPaket = useCallback(
    (pk: PosPaketItem) => {
      if (pk.items.length === 0) {
        showToast('info', `Paket ${pk.nama_paket} belum memiliki komponen produk.`);
        return;
      }
      for (const comp of pk.items) {
        addItem(comp.kode_produk, comp.jumlah, comp.nama_produk || comp.kode_produk);
      }
      playScanSuccess(muted);
      showToast('success', `Paket "${pk.nama_paket}" (${pk.items.length} produk) ditambahkan!`);
      if (isDesktop) scanInputRef.current?.focus();
    },
    [addItem, muted, showToast, isDesktop],
  );

  const handleOpenCheckout = () => {
    if (!priced || priced.items.length === 0 || isRepricing) return;
    if (isEventMode && !eventCode) {
      showToast('error', 'Mode Event aktif — pilih Event penjualan terlebih dahulu.');
      setShowEventModal(true);
      return;
    }
    if (selectedEventExpired) {
      showToast('error', 'Event terpilih sudah berakhir — pilih Event yang aktif atau kembali ke mode Store.');
      setShowEventModal(true);
      return;
    }
    setShowPaymentModal(true);
  };

  const handleManualOfflineSync = async () => {
    if (!isOnline) {
      showToast('info', `Offline — ${offlineStats.total} transaksi menunggu koneksi internet.`);
      return;
    }
    if (offlineStats.conflict > 0) {
      await retryConflictTransactions();
    }
    const res = await syncOfflineQueue({ includeConflicts: true });
    setOfflineStats(getOfflineQueueStats());
    if (res.synced > 0) {
      showToast('success', `${res.synced} transaksi tersinkron.`);
    } else if (res.conflicts > 0) {
      showToast('error', `${res.conflicts} transaksi offline gagal validasi server (konflik).`);
    } else {
      showToast('success', 'Koneksi Online • Semua data tersinkron.');
    }
  };

  const isCatalogFetching = catalogPromoOnly ? promoCatalogLoading : catalogLoading;

  return (
    <div className="h-[100dvh] flex flex-col bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Top Cockpit Header */}
      <header className="h-14 bg-slate-900 text-white px-2.5 sm:px-4 flex items-center justify-between gap-2 shrink-0 border-b border-slate-800 pt-safe">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shrink-0 shadow">
            <Store className="h-4 w-4 text-white" />
          </div>
          <div className="leading-tight hidden md:block">
            <div className="font-bold text-sm tracking-tight">SYSPro POS</div>
            <div className="text-[10px] text-slate-400 font-mono">
              {terminalId} • {nowClock.toLocaleTimeString('id-ID')}
            </div>
          </div>

          {accessibleOutlets.length > 0 && (
            <select
              value={activeOutlet?.outlet_id ?? ''}
              onChange={(e) => {
                const found = accessibleOutlets.find((o) => String(o.outlet_id) === e.target.value) ?? null;
                setActiveOutlet(found);
              }}
              className="rounded-lg bg-slate-800 border border-slate-700 px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-indigo-400 max-w-[135px] sm:max-w-[200px] truncate"
            >
              {accessibleOutlets.map((o) => (
                <option key={o.outlet_id} value={o.outlet_id}>
                  {o.outlet_code} — {o.outlet_name}
                </option>
              ))}
            </select>
          )}

          {accessiblePameran.length > 0 && (
            <select
              value={activePameran?.kode_pameran ?? ''}
              onChange={(e) => {
                const found = accessiblePameran.find((p) => p.kode_pameran === e.target.value) ?? null;
                setActivePameran(found);
              }}
              className="rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-indigo-400 hidden xl:block"
            >
              <option value="">Tanpa Pameran</option>
              {accessiblePameran.map((p) => (
                <option key={p.kode_pameran} value={p.kode_pameran}>
                  Pameran: {p.kode_pameran} — {p.nama_pameran}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <PWAInstallBanner compact />

          <button
            type="button"
            onClick={() => setShowQuickCatalog((v) => !v)}
            title="Toggle Panel Katalog Cepat"
            className={`hidden lg:flex px-2.5 py-1.5 rounded-lg text-xs font-semibold items-center gap-1.5 transition ${showQuickCatalog ? 'bg-indigo-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
              }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>Katalog</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCameraScanner(true)}
            title="Scan Barcode via Kamera HP / Tablet"
            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
          >
            <Camera className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Scan</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMobilePrintModal(true)}
            title="Pengaturan Printer Bluetooth, Print Bridge LAN & E-Receipt"
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-400"
          >
            <Bluetooth className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void handleReprintLast()}
            disabled={!lastReceipt}
            title={lastReceipt ? `Cetak ulang ${lastReceipt.kode_penjualan}` : 'Belum ada struk terakhir'}
            className="hidden md:flex px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-slate-200 items-center gap-1.5"
          >
            <Printer className="h-3.5 w-3.5 text-emerald-400" />
            <span className="hidden xl:inline">Struk Terakhir</span>
          </button>

          <button
            type="button"
            onClick={() => setShowShiftHistoryModal(true)}
            title="Riwayat Transaksi Shift Hari Ini (F4)"
            className="hidden md:flex px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-indigo-300 items-center gap-1.5"
          >
            <ReceiptText className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Riwayat (F4)</span>
          </button>

          {lastReceipt && (
            <button
              type="button"
              onClick={() => openWhatsAppReceipt(lastReceiptPhone || customer?.telepon_customer, lastReceipt)}
              title={`Kirim struk ${lastReceipt.kode_penjualan} via WhatsApp`}
              className="hidden sm:flex px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/30 text-xs font-semibold text-emerald-300 items-center gap-1"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">WA</span>
            </button>
          )}

          {sessionInfo?.has_active_session && (
            <button
              type="button"
              onClick={() => setSessionModalMode('cashflow')}
              title="Catat Kas Masuk / Kas Keluar / Setor Brankas (t_arus_kas)"
              className="hidden lg:flex px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-sky-300 items-center gap-1.5"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>Kas Shift</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleManualOfflineSync()}
            title="Status Koneksi PWA & Antrean Offline IndexedDB"
            className={`px-2 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 border ${isOnline
                ? offlineStats.conflict > 0
                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                  : offlineStats.total > 0
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                : 'bg-rose-500/20 text-rose-300 border-rose-500/30'
              }`}
          >
            <span className={`h-2 w-2 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-rose-400 animate-pulse'}`} />
            <span className="hidden xl:inline">{isOnline ? 'Online' : 'Offline'}</span>
            {offlineStats.total > 0 && (
              <span
                className={`px-1 rounded ${offlineStats.conflict > 0 ? 'bg-rose-500 text-white' : 'bg-amber-500 text-slate-950'
                  }`}
              >
                {offlineStats.total}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSessionModalMode(sessionInfo?.has_active_session ? 'close' : 'open')}
            className={`px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition ${sessionInfo?.has_active_session
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/30'
                : 'bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:bg-amber-500/30'
              }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {sessionInfo?.has_active_session ? `Shift #${sessionInfo.session?.id_sesi}` : 'Buka Shift'}
            </span>
          </button>

          {showBackofficeShortcut && (
            <button
              type="button"
              onClick={() => navigate('/backoffice')}
              title="Buka Backoffice"
              className="hidden lg:flex px-2.5 py-1.5 rounded-lg bg-indigo-600/90 hover:bg-indigo-600 text-xs font-semibold text-white items-center gap-1.5"
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              <span>Backoffice</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleOpenCustomerDisplay}
            title="Buka Customer Display (F11)"
            className="hidden lg:inline-flex p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-indigo-400"
          >
            <Monitor className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleCloseCustomerDisplay()}
            title="Tutup Customer Display"
            className="hidden lg:inline-flex p-2 rounded-lg bg-slate-800 hover:bg-rose-600 text-rose-400 hover:text-white transition"
          >
            <MonitorOff className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            title={isFullscreen ? 'Keluar Layar Penuh' : 'Mode Layar Penuh (Kiosk)'}
            className="hidden md:inline-flex p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5 text-amber-400" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setMuted((v) => !v)}
            title={muted ? 'Nyalakan suara scan' : 'Matikan suara scan'}
            className="hidden lg:inline-flex p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5 text-rose-400" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
            )}
          </button>

          <ThemeMenuDropdown />

          <div className="hidden lg:flex items-center gap-2 pl-2 border-l border-slate-700">
            <div className="text-right leading-tight">
              <div className="text-xs font-semibold">{user?.user_name}</div>
              <div className="text-[10px] text-slate-400">{role?.role_name ?? 'Kasir'}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Keluar"
              className="p-2 rounded-lg hover:bg-rose-500/20 text-slate-300 hover:text-rose-300"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowMobileMenuSheet(true)}
            className="lg:hidden p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
            aria-label="Menu Kasir Lainnya"
          >
            <Menu className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 flex overflow-hidden">
        {isCatalogVisible && (
          <CashierQuickCatalogPanel
            catalogTab={catalogTab}
            onChangeCatalogTab={setCatalogTab}
            catalogQuery={catalogQuery}
            onChangeCatalogQuery={setCatalogQuery}
            catalogCategory={catalogCategory}
            onChangeCatalogCategory={setCatalogCategory}
            catalogPromoOnly={catalogPromoOnly}
            onToggleCatalogPromoOnly={() => {
              setCatalogPromoOnly((v) => !v);
              setCatalogCategory('');
            }}
            onResetFilters={() => {
              setCatalogPromoOnly(false);
              setCatalogCategory('');
              setCatalogQuery('');
            }}
            catalogCategories={catalogCategories}
            catalogPromoCount={catalogPromoCount}
            products={filteredCatalogProducts}
            isProductsFetching={isCatalogFetching}
            paketList={catalogPaket}
            isPaketLoading={paketLoading}
            cartQtyByProduct={cartQtyByProduct}
            onAddProduct={(p) => {
              tryAddWithStockCheck(p.kode_produk, 1, p.nama_produk, p.qty_available);
              if (isDesktop) scanInputRef.current?.focus();
            }}
            onUpdateProductQty={updateQty}
            onAddPaket={handleAddPaket}
            onOpenCameraScanner={() => setShowCameraScanner(true)}
          />
        )}

        {isCartVisible && (
          <main className="flex-1 flex flex-col min-w-0 p-2.5 sm:p-4 gap-2.5 sm:gap-3 overflow-hidden">
            {/* Scan Bar */}
            <form onSubmit={handleScanSubmit} className="flex gap-1.5 sm:gap-2 shrink-0">
              <div className="relative flex-1 min-w-0">
                <Barcode className="h-5 w-5 text-indigo-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  ref={scanInputRef}
                  type="text"
                  autoFocus={isDesktop}
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  placeholder="Scan barcode / qty*barcode..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-10 pr-3 py-2.5 sm:py-3 text-xs sm:text-sm font-medium shadow-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 dark:focus:ring-indigo-900 outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowCameraScanner(true)}
                title="Scan Barcode via Kamera"
                className="px-3 py-2.5 sm:py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold shadow-sm flex items-center gap-1.5 shrink-0"
              >
                <Camera className="h-4 w-4" />
                <span className="hidden md:inline">Kamera</span>
              </button>
              <button
                type="button"
                onClick={() => setShowProductModal(true)}
                className="px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold shadow-sm flex items-center gap-1.5 shrink-0"
              >
                <Search className="h-4 w-4" />
                <span className="hidden sm:inline">Cari</span>
                <kbd className="hidden xl:inline text-[10px] px-1.5 py-0.5 rounded bg-black/25 font-mono">F3</kbd>
              </button>
            </form>

            {/* Expired / Deactivated Event Guard Banner */}
            {selectedEventExpired && selectedEvent && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 px-3.5 py-2 text-xs text-amber-900 dark:text-amber-200 shrink-0 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    Event <b>{selectedEvent.nama_event}</b>{' '}
                    {selectedEventDeactivated
                      ? 'telah dinonaktifkan / dibatalkan.'
                      : `sudah melewati masa berlaku (${dateSlice(selectedEvent.event_start_date)} s/d ${dateSlice(selectedEvent.event_end_date)}).`}{' '}
                    Promo Event otomatis dinonaktifkan.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleReturnToStoreMode}
                  className="rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 px-2.5 py-1 text-[11px] font-bold shrink-0"
                >
                  Kembali ke Store
                </button>
              </div>
            )}

            {/* Info Sesi Jam (Non-blokir) */}
            {!selectedEventExpired &&
              selectedEvent &&
              (selectedEventTimeStatus === 'UPCOMING' || selectedEventTimeStatus === 'ENDED_TODAY') && (
                <div className="rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-300 dark:border-sky-800 px-3.5 py-2 text-xs text-sky-900 dark:text-sky-200 shrink-0 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold">
                    <Clock className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
                    <span>
                      Sesi <b>{selectedEvent.nama_event}</b> terjadwal jam{' '}
                      <b className="font-mono">{formatEventTimeSlot(selectedEvent)}</b> (
                      {selectedEventTimeStatus === 'UPCOMING' ? 'belum dimulai' : 'jam sesi telah lewat'}). Pencatatan
                      PIC &amp; komisi tetap tersimpan, namun promo Event otomatis hanya aktif pada jam sesi.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowEventModal(true)}
                    className="rounded-lg bg-sky-600 hover:bg-sky-700 text-white px-2.5 py-1 text-[11px] font-bold shrink-0"
                  >
                    Ganti Sesi
                  </button>
                </div>
              )}

            {/* Toast Notification */}
            {toast && (
              <div
                className={`rounded-xl px-4 py-2 text-xs font-semibold shrink-0 flex items-center justify-between border ${toast.type === 'error'
                    ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                    : toast.type === 'success'
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 border-indigo-200 dark:border-indigo-800'
                  }`}
              >
                <span>{toast.text}</span>
              </div>
            )}

            {repriceError && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-4 py-2 text-xs text-rose-700 dark:text-rose-300 shrink-0">
                {repriceError}
              </div>
            )}

            {/* Structured Repricing Alerts */}
            {priced?.alerts && priced.alerts.length > 0 && (
              <div className="space-y-1.5 shrink-0 max-h-24 overflow-y-auto">
                {priced.alerts.map((al, idx) => {
                  const tone =
                    al.type === 'EMPLOYEE_QUOTA'
                      ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-200'
                      : al.type === 'APPLIED' || al.type === 'CART_BENEFIT'
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                        : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200';
                  return (
                    <div
                      key={`${al.type}-${al.kode_produk ?? idx}`}
                      className={`rounded-xl border px-3.5 py-2 text-xs ${tone}`}
                    >
                      <span className="font-bold mr-1.5">[{al.type}]</span>
                      <span className="font-semibold">{al.title}:</span> <span>{al.message}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Interactive Upsell / Promo Prompts */}
            {priced && priced.upsell_prompts.length > 0 && (
              <div className="space-y-2 shrink-0">
                {priced.upsell_prompts.map((prompt, idx) => (
                  <div
                    key={`${prompt.type}-${prompt.kode_produk ?? idx}`}
                    className="rounded-xl bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/50 dark:to-orange-950/50 border border-amber-300 dark:border-amber-800 px-4 py-2.5 flex items-center justify-between gap-3 shadow-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Sparkles className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-amber-900 dark:text-amber-200">{prompt.title}</div>
                        <div className="text-xs text-amber-800 dark:text-amber-300 truncate">{prompt.message}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUpsellAction(prompt)}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 shadow-xs"
                    >
                      {prompt.action_label}
                    </button>
                  </div>
                ))}
              </div>
            )}

            <CashierCartTablePanel
              displayItems={displayItems}
              totalQty={totalQty}
              isRepricing={isRepricing}
              hasTwoStageCompounding={hasTwoStageCompounding}
              appliedEventId={priced?.applied_event_id}
              itemDiscountLogsBySeq={itemDiscountLogsBySeq}
              selectedRowIdx={selectedRowIdx}
              onSelectRow={setSelectedRowIdx}
              qtyInputRefs={qtyInputRefs}
              onUpdateQty={updateQty}
              onUpdateQtyWithStockCheck={tryUpdateQtyWithStockCheck}
              onRemoveItem={removeItem}
              onRequestPriceOverride={handleRequestPriceOverride}
              onRequestManualDiscount={handleRequestManualDiscount}
              onOpenCameraScanner={() => setShowCameraScanner(true)}
              onOpenMobileCatalog={() => setMobileTab('katalog')}
              activeEvents={activeEvents}
              isEventMode={isEventMode}
              eventCode={eventCode}
              currentHHMM={currentHHMM}
              onQuickSelectEvent={handleQuickSelectEvent}
              onOpenEventModal={() => setShowEventModal(true)}
              kodeCabang={kodeCabang}
              cartProductCodes={cartProductCodes}
              onAddPromoProduct={(promoItem: PromoCatalogItem) => {
                tryAddWithStockCheck(promoItem.kode_produk, 1, promoItem.nama_produk, promoItem.qty_available);
                if (isDesktop) scanInputRef.current?.focus();
              }}
            />
          </main>
        )}

        {(isDesktop || mobileTab === 'detail') && (
          <CashierOrderSidebar
            customer={customer}
            onClearCustomer={() => setCustomer(null)}
            onOpenCustomerModal={setCustomerModalMode}
            salesTypes={salesTypes}
            salesTypeId={salesTypeId}
            isEventMode={isEventMode}
            onSelectSalesType={setSalesType}
            selectedEvent={selectedEvent}
            selectedEventExpired={selectedEventExpired}
            selectedEventDeactivated={selectedEventDeactivated}
            selectedEventTimeStatus={selectedEventTimeStatus}
            onOpenEventModal={() => setShowEventModal(true)}
            activePics={activePics}
            picEventId={picEventId}
            picEventName={picEventName}
            onSelectPicEvent={setPicEvent}
            promoCode={promoCode}
            onChangePromoCode={setPromoCode}
            activePromos={activePromos}
            isEmployee={isEmployee}
            onChangeIsEmployee={setIsEmployee}
            employeeDiscountPercent={employeeDiscountPercent}
            onChangeEmployeeDiscountPercent={setEmployeeDiscountPercent}
            notes={notes}
            onChangeNotes={setNotes}
            priced={priced}
            hasCartItems={hasCartItems}
            isRepricing={isRepricing}
            hasTwoStageCompounding={hasTwoStageCompounding}
            subtotalAfterItemDiscount={subtotalAfterItemDiscount}
            invoiceDiscountLogs={invoiceDiscountLogs}
            globalDiscountPercent={globalDiscountPercent}
            globalDiscountAmount={globalDiscountAmount}
            onOpenGlobalDiscount={handleOpenGlobalDiscount}
            heldCount={heldCount}
            onHoldTransaction={() => void handleHoldTransaction()}
            onOpenHoldRecallModal={() => setShowHoldRecallModal(true)}
            onKickDrawer={() => void handleKickDrawer()}
            onOpenCheckout={handleOpenCheckout}
          />
        )}
      </div>

      {/* Mobile & Tablet Sticky Checkout Bar + Bottom Navigation (< lg) */}
      <div className="lg:hidden bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shrink-0 pb-safe">
        {displayItems.length > 0 && (
          <div className="px-3 py-2 bg-slate-900 text-white flex items-center justify-between gap-3 border-b border-slate-800">
            <div className="min-w-0 tabular-nums">
              <div className="text-[10px] text-slate-400">
                {totalQty} pcs {customer ? `• ${customer.nama_customer}` : ''}
                {(priced?.total_saved ?? 0) > 0 ? ` • Hemat ${formatCurrency(priced?.total_saved ?? 0)}` : ''}
              </div>
              <div className="text-lg font-extrabold leading-tight truncate">
                {formatCurrency(priced?.grand_total ?? 0)}
              </div>
            </div>
            <button
              type="button"
              disabled={!priced || priced.items.length === 0 || isRepricing}
              onClick={handleOpenCheckout}
              className="rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 disabled:opacity-40 text-slate-950 px-5 py-2.5 text-sm font-extrabold flex items-center gap-1.5 shadow shrink-0"
            >
              <CreditCard className="h-4 w-4" />
              BAYAR
            </button>
          </div>
        )}

        <div className={`grid ${isTablet ? 'grid-cols-2' : 'grid-cols-3'} text-[11px] font-bold`}>
          {!isTablet && (
            <button
              type="button"
              onClick={() => setMobileTab('katalog')}
              className={`py-2.5 flex flex-col items-center justify-center gap-0.5 transition ${mobileTab === 'katalog'
                  ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50/60 dark:bg-indigo-950/30'
                  : 'text-slate-500 dark:text-slate-400'
                }`}
            >
              <LayoutGrid className="h-4 w-4" />
              <span>Katalog</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileTab('keranjang')}
            className={`py-2.5 flex flex-col items-center justify-center gap-0.5 relative transition ${(isTablet ? mobileTab !== 'detail' : mobileTab === 'keranjang')
                ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50/60 dark:bg-indigo-950/30'
                : 'text-slate-500 dark:text-slate-400'
              }`}
          >
            <div className="relative">
              <ShoppingCart className="h-4 w-4" />
              {totalQty > 0 && (
                <span className="absolute -top-1.5 -right-3 px-1.5 rounded-full bg-emerald-600 text-white text-[9px] font-extrabold tabular-nums">
                  {totalQty}
                </span>
              )}
            </div>
            <span>{isTablet ? 'Kasir & Katalog' : 'Keranjang'}</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('detail')}
            className={`py-2.5 flex flex-col items-center justify-center gap-0.5 relative transition ${mobileTab === 'detail'
                ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50/60 dark:bg-indigo-950/30'
                : 'text-slate-500 dark:text-slate-400'
              }`}
          >
            <div className="relative">
              <Users className="h-4 w-4" />
              {(customer || isEventMode || promoCode || heldCount > 0) && (
                <span className="absolute -top-0.5 -right-1.5 h-2 w-2 rounded-full bg-amber-500" />
              )}
            </div>
            <span>Member &amp; Promo</span>
          </button>
        </div>
      </div>

      {/* Shortcut Legend Footer (Desktop Only) */}
      <footer className="hidden lg:flex h-8 bg-slate-200/90 dark:bg-slate-900 border-t border-slate-300 dark:border-slate-800 px-4 items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 shrink-0">
        <div className="flex items-center gap-3 overflow-x-auto">
          <span>
            <kbd className="font-mono font-bold">F2</kbd> Scan
          </span>
          <span>
            <kbd className="font-mono font-bold">F3</kbd> Cari Produk
          </span>
          <span>
            <kbd className="font-mono font-bold">F4</kbd> Riwayat
          </span>
          <span>
            <kbd className="font-mono font-bold">F6</kbd> Member
          </span>
          <span>
            <kbd className="font-mono font-bold">F7</kbd> Karyawan
          </span>
          <span>
            <kbd className="font-mono font-bold">F8</kbd> Hold
          </span>
          <span>
            <kbd className="font-mono font-bold">F9</kbd> Recall
          </span>
          <span>
            <kbd className="font-mono font-bold">F10</kbd> Shift
          </span>
          <span>
            <kbd className="font-mono font-bold">F11</kbd> Display
          </span>
          <span>
            <kbd className="font-mono font-bold">F12</kbd> Bayar
          </span>
          <span>
            <kbd className="font-mono font-bold">↑↓/Q/Del</kbd> Baris
          </span>
          <span>
            <kbd className="font-mono font-bold">Ctrl+K</kbd> Menu Cepat
          </span>
        </div>
        <button
          type="button"
          onClick={resetCartAndDisplay}
          className="text-rose-600 dark:text-rose-400 hover:underline font-semibold shrink-0 ml-2"
        >
          Reset Keranjang
        </button>
      </footer>

      {/* Lazy-Loaded Modals */}
      <Suspense fallback={null}>
        {showCameraScanner && (
          <CameraBarcodeModal
            onDetected={(code) => void handleScanCode(code)}
            onClose={() => setShowCameraScanner(false)}
          />
        )}

        {showMobilePrintModal && <MobilePrintConfigModal onClose={() => setShowMobilePrintModal(false)} />}

        {(mustOpenSession || sessionModalMode !== null) && (
          <SessionModal
            mode={mustOpenSession ? 'open' : (sessionModalMode ?? 'open')}
            kodeCabang={kodeCabang}
            activeSession={sessionInfo?.session ?? null}
            required={mustOpenSession}
            onSuccess={() => {
              setSessionModalMode(null);
              void refetchSession();
              void queryClient.invalidateQueries({ queryKey: ['active-session'] });
            }}
            onClose={() => setSessionModalMode(null)}
          />
        )}

        {showProductModal && (
          <ProductSearchModal
            kodeCabang={kodeCabang}
            onSelect={(prod: Product) =>
              tryAddWithStockCheck(prod.kode_produk, 1, prod.nama_produk, prod.qty_available)
            }
            onClose={() => setShowProductModal(false)}
          />
        )}

        {customerModalMode !== null && (
          <CustomerSearchModal
            initialTab={customerModalMode}
            onSelect={(cust) => {
              setCustomer(cust);
              showToast(
                'success',
                cust
                  ? `Member aktif: ${cust.nama_customer}${cust.telepon_customer ? ` (${cust.telepon_customer})` : ''}`
                  : 'Kembali ke Pelanggan Umum',
              );
            }}
            onClose={() => setCustomerModalMode(null)}
          />
        )}

        {showEventModal && (
          <EventPickerModal
            events={activeEvents}
            pics={activePics}
            selectedEventCode={eventCode}
            onSelectEvent={(ev: POSEventOption) => {
              setSelectedEvent(ev);
              const slot = formatEventTimeSlot(ev);
              showToast(
                'success',
                `Event aktif: ${ev.nama_event} (${slot})${ev.pic_name ? ` • PIC: ${ev.pic_name}` : ''}${ev.promotion_name ? ` • Promo: ${ev.promotion_name}` : ''}`,
              );
            }}
            onRefreshEvents={() => void refetchSalesContext()}
            onClose={() => setShowEventModal(false)}
          />
        )}

        {showPromoOfferModal && (priced?.upsell_prompts?.length ?? 0) > 0 && (
          <PromoOfferModal
            prompts={unseenPromoPrompts.length > 0 ? unseenPromoPrompts : (priced?.upsell_prompts ?? [])}
            onAcceptPrompt={(prompt) => {
              setDismissedPromoKeys((prev) => Array.from(new Set([...prev, getPromoKey(prompt)])));
              setShowPromoOfferModal(false);
              handleUpsellAction(prompt);
            }}
            onDismissAll={() => {
              const keys = (priced?.upsell_prompts ?? []).map(getPromoKey);
              setDismissedPromoKeys((prev) => Array.from(new Set([...prev, ...keys])));
              setShowPromoOfferModal(false);
            }}
          />
        )}

        {showHoldRecallModal && (
          <HoldRecallModal
            kodeCabang={kodeCabang}
            kodePameran={kodePameran}
            onRecall={(tx) => {
              handleRecallHold(tx);
              void refetchHeldCount();
            }}
            onChanged={() => {
              void refetchHeldCount();
              showToast('info', 'Antrean Hold dibatalkan.');
            }}
            onClose={() => setShowHoldRecallModal(false)}
          />
        )}

        {showShiftHistoryModal && (
          <ShiftHistoryModal
            kodeCabang={kodeCabang}
            kodePameran={kodePameran}
            onRequestVoidAuth={(onAuthorized) => {
              if (hasPermission('can_cancel_transaction')) {
                onAuthorized();
                return;
              }
              setPinRequest({
                title: 'Otorisasi Void Transaksi',
                permission: 'can_cancel_transaction',
                onAuthorized: () => {
                  setPinRequest(null);
                  onAuthorized();
                },
              });
            }}
            onToast={showToast}
            onClose={() => setShowShiftHistoryModal(false)}
          />
        )}

        {showPaymentModal && priced && (
          <PaymentModal
            priced={priced}
            rawLines={lines}
            kodePameran={kodePameran}
            kodeCabang={kodeCabang}
            terminalId={terminalId}
            kodeSalesType={salesTypeId}
            picEventId={picEventId}
            customer={customer}
            isEmployee={isEmployee}
            employeeDiscountPercent={employeeDiscountPercent}
            eventCode={eventCode}
            promoCode={promoCode}
            notes={notes}
            onCompleted={(completedReceipt) => {
              if (completedReceipt) {
                setLastReceipt(completedReceipt);
                setLastReceiptPhone(customer?.telepon_customer ?? '');
              }
              setOfflineStats(getOfflineQueueStats());
              playCheckoutSuccess(muted);
              setShowPaymentModal(false);
              clearCart();
              void refetchSession();
              showToast('success', 'Transaksi selesai — siap melayani pelanggan berikutnya.');
              scanInputRef.current?.focus();
            }}
            onClose={() => setShowPaymentModal(false)}
          />
        )}

        {pinRequest && (
          <SupervisorPinModal
            title={pinRequest.title}
            requiredPermission={pinRequest.permission}
            onAuthorized={() => pinRequest.onAuthorized()}
            onClose={() => setPinRequest(null)}
          />
        )}
      </Suspense>

      {showMobileMenuSheet && (
        <MobileToolsSheet
          userName={user?.user_name}
          roleName={role?.role_name}
          terminalId={terminalId}
          accessiblePameran={accessiblePameran}
          activePameranCode={activePameran?.kode_pameran ?? ''}
          onSelectPameran={setActivePameran}
          hasLastReceipt={Boolean(lastReceipt)}
          hasActiveSession={Boolean(sessionInfo?.has_active_session)}
          heldCount={heldCount}
          muted={muted}
          showBackofficeShortcut={showBackofficeShortcut}
          onOpenShiftHistory={() => {
            setShowMobileMenuSheet(false);
            setShowShiftHistoryModal(true);
          }}
          onReprintLast={() => {
            setShowMobileMenuSheet(false);
            void handleReprintLast();
          }}
          onOpenPrintConfig={() => {
            setShowMobileMenuSheet(false);
            setShowMobilePrintModal(true);
          }}
          onOpenSessionModal={() => {
            setShowMobileMenuSheet(false);
            setSessionModalMode(sessionInfo?.has_active_session ? 'close' : 'open');
          }}
          onOpenHoldRecall={() => {
            setShowMobileMenuSheet(false);
            setShowHoldRecallModal(true);
          }}
          onToggleMute={() => setMuted((v) => !v)}
          onOpenCustomerDisplay={() => {
            setShowMobileMenuSheet(false);
            handleOpenCustomerDisplay();
          }}
          onOpenBackoffice={() => {
            setShowMobileMenuSheet(false);
            navigate('/backoffice');
          }}
          onResetCart={() => {
            resetCartAndDisplay();
            setShowMobileMenuSheet(false);
          }}
          onLogout={handleLogout}
          onClose={() => setShowMobileMenuSheet(false)}
        />
      )}

      {stockWarning && (
        <StockWarningModal
          warning={stockWarning}
          onCancel={() => setStockWarning(null)}
          onAdjustToAvailable={() => {
            const w = stockWarning;
            setStockWarning(null);
            const hasLine = lines.some((l) => l.kode_produk === w.kode_produk && !l.is_promo_bonus);
            if (hasLine) {
              updateQty(w.kode_produk, w.available_qty);
            } else {
              addItem(w.kode_produk, w.available_qty, w.nama_produk, w.available_qty);
            }
            showToast('info', `Qty ${w.nama_produk} disesuaikan ke ${w.available_qty} pcs.`);
          }}
          onForceContinue={() => {
            const w = stockWarning;
            setStockWarning(null);
            const proceed = () => {
              if (w.mode === 'add') {
                addItem(w.kode_produk, w.add_delta ?? 1, w.nama_produk, w.available_qty);
              } else {
                updateQty(w.kode_produk, w.requested_qty);
              }
              showToast('info', `Qty ${w.nama_produk} diset ${w.requested_qty} pcs (otorisasi disetujui).`);
            };
            if (hasPermission('can_override_price') || hasPermission('can_manage_inventory')) {
              proceed();
              return;
            }
            setPinRequest({
              title: 'Otorisasi PIN: Jual Melebihi Stok',
              permission: 'can_override_price',
              onAuthorized: () => {
                setPinRequest(null);
                proceed();
              },
            });
          }}
        />
      )}

      {showGlobalDiscModal && (
        <GlobalDiscountModal
          discType={globalDiscType}
          discValue={globalDiscValue}
          onChangeType={setGlobalDiscType}
          onChangeValue={setGlobalDiscValue}
          onReset={() => {
            setGlobalDiscount(0, 0);
            setShowGlobalDiscModal(false);
          }}
          onClose={() => setShowGlobalDiscModal(false)}
          onApply={() => {
            const num = Math.max(0, Number(globalDiscValue) || 0);
            if (globalDiscType === 'pct') {
              const pct = Math.min(100, num);
              setGlobalDiscount(pct, 0);
              if (pct > 0) {
                logPosSecurityEvent('MANUAL_DISCOUNT', `Diskon nota global ${pct}% di ${kodePameran || kodeCabang}`);
              }
            } else {
              setGlobalDiscount(0, num);
              if (num > 0) {
                logPosSecurityEvent(
                  'MANUAL_DISCOUNT',
                  `Diskon nota global ${formatCurrency(num)} di ${kodePameran || kodeCabang}`,
                );
              }
            }
            setShowGlobalDiscModal(false);
          }}
        />
      )}
    </div>
  );
}

// import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
// import { useNavigate } from 'react-router-dom';
// import { useQuery, useQueryClient } from '@tanstack/react-query';
// import {
//   AlertTriangle,
//   ArrowLeftRight,
//   Award,
//   Barcode,
//   Bluetooth,
//   CalendarDays,
//   Camera,
//   Check,
//   Clock,
//   CreditCard,
//   Gift,
//   Layers,
//   LayoutDashboard,
//   LayoutGrid,
//   LogOut,
//   Maximize2,
//   Menu,
//   MessageCircle,
//   Minimize2,
//   Minus,
//   Monitor,
//   MonitorOff,
//   PauseCircle,
//   Percent,
//   Phone,
//   Plus,
//   Printer,
//   ReceiptText,
//   Search,
//   ShoppingCart,
//   Sparkles,
//   StickyNote,
//   Store,
//   Tag,
//   Trash2,
//   UserCheck,
//   UserPlus,
//   Users,
//   Volume2,
//   VolumeX,
//   Wallet,
//   X,
// } from 'lucide-react';
// import { APIError, posApi } from '../lib/api';
// import { broadcastCFDClose } from '../lib/cfdMedia';
// import { formatCurrency } from '../lib/format';
// import { cacheHardwareConfig, kickCashDrawer, printReceipt } from '../lib/printBridge';
// import { openWhatsAppReceipt } from '../lib/whatsappReceipt';
// import { cacheOfflineCatalog, getCachedOfflineCatalog, getOfflineQueue, syncOfflineQueue } from '../lib/offlineQueue';
// import { playCheckoutSuccess, playScanError, playScanSuccess } from '../lib/posAudio';
// import { canRoleAccessBackoffice, resolveSessionRoleId } from '../lib/roleAccess';
// import { useAuthStore } from '../store/authStore';
// import { useCartStore } from '../store/cartStore';
// import { useThemeStore } from '../store/themeStore';
// import { useBarcodeScanner } from '../hooks/useBarcodeScanner';
// import { BREAKPOINTS, useIsDesktop, useMediaQuery } from '../hooks/useMediaQuery';
// import { useWakeLock } from '../hooks/useWakeLock';
// import { ThemeMenuDropdown } from '../components/layout/ThemeMenuDropdown';
// import { PWAInstallBanner } from '../components/PWAInstallBanner';
// import { ProductImage } from '../components/common/ProductImage';
// import { PromoCatalogStrip, type PromoCatalogItem } from '../components/pos/PromoCatalogStrip';
// import type { AppliedDiscountLog, POSEventOption, Product, SaleTransaction, UpsellPrompt } from '../types/pos';

// // Lazy-load heavy POS modals so Mobile/Tablet 4G initial load stays lightning-fast
// const preloadPaymentModal = () => import('../components/PaymentModal');
// const PaymentModal = lazy(() => preloadPaymentModal().then((m) => ({ default: m.PaymentModal })));
// const SessionModal = lazy(() => import('../components/SessionModal').then((m) => ({ default: m.SessionModal })));
// const CameraBarcodeModal = lazy(() =>
//   import('../components/CameraBarcodeModal').then((m) => ({ default: m.CameraBarcodeModal })),
// );
// const MobilePrintConfigModal = lazy(() =>
//   import('../components/MobilePrintConfigModal').then((m) => ({ default: m.MobilePrintConfigModal })),
// );
// const ProductSearchModal = lazy(() =>
//   import('../components/ProductSearchModal').then((m) => ({ default: m.ProductSearchModal })),
// );
// const CustomerSearchModal = lazy(() =>
//   import('../components/CustomerSearchModal').then((m) => ({ default: m.CustomerSearchModal })),
// );
// const EventPickerModal = lazy(() =>
//   import('../components/EventPickerModal').then((m) => ({ default: m.EventPickerModal })),
// );
// const PromoOfferModal = lazy(() =>
//   import('../components/PromoOfferModal').then((m) => ({ default: m.PromoOfferModal })),
// );
// const HoldRecallModal = lazy(() =>
//   import('../components/HoldRecallModal').then((m) => ({ default: m.HoldRecallModal })),
// );
// const ShiftHistoryModal = lazy(() =>
//   import('../components/ShiftHistoryModal').then((m) => ({ default: m.ShiftHistoryModal })),
// );
// const SupervisorPinModal = lazy(() =>
//   import('../components/SupervisorPinModal').then((m) => ({ default: m.SupervisorPinModal })),
// );

// const CLOSED_EVENT_STATUSES = new Set(['closed', 'selesai', 'batal', 'cancelled', 'nonaktif']);

// function localTodayStr(): string {
//   const d = new Date();
//   return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// }

// function dateSlice(val?: string | null): string {
//   return val ? val.slice(0, 10) : '';
// }

// function isPosEventOngoing(ev: POSEventOption): boolean {
//   const st = (ev.event_status || 'aktif').trim().toLowerCase();
//   if (CLOSED_EVENT_STATUSES.has(st)) return false;
//   const today = localTodayStr();
//   const start = dateSlice(ev.event_start_date);
//   const end = dateSlice(ev.event_end_date) || start;
//   if (start && today < start) return false;
//   if (end && today > end) return false;
//   return true;
// }

// function localNowHHMM(d: Date): string {
//   return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
// }

// function timeSlice(val?: string | null): string {
//   return val ? val.slice(0, 5) : '';
// }

// function formatEventTimeSlot(ev: POSEventOption): string {
//   if (ev.is_all_day === false) {
//     const start = timeSlice(ev.event_start_time);
//     const end = timeSlice(ev.event_end_time);
//     if (start && end) return `${start}–${end}`;
//     if (start) return `Mulai ${start}`;
//     if (end) return `s/d ${end}`;
//   }
//   return 'All Day';
// }

// type EventTimeStatus = 'LIVE' | 'UPCOMING' | 'ENDED_TODAY' | 'EXPIRED';

// function getEventTimeStatus(ev: POSEventOption, nowHHMM: string): EventTimeStatus {
//   if (!isPosEventOngoing(ev)) return 'EXPIRED';
//   if (ev.is_all_day !== false) return 'LIVE';
//   const start = timeSlice(ev.event_start_time);
//   const end = timeSlice(ev.event_end_time);
//   if (start && nowHHMM < start) return 'UPCOMING';
//   if (end && nowHHMM > end) return 'ENDED_TODAY';
//   return 'LIVE';
// }

// function getPromoBadgeClass(badge: string): string {
//   const upper = badge.trim().toUpperCase();
//   if (upper.startsWith('EVENT')) {
//     return 'bg-gradient-to-r from-amber-500 to-orange-600 text-slate-950';
//   }
//   if (upper.startsWith('MEMBER')) {
//     return 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white';
//   }
//   if (upper.startsWith('BUNDLE')) {
//     return 'bg-gradient-to-r from-indigo-500 to-violet-600 text-white';
//   }
//   if (upper.startsWith('BOGO')) {
//     return 'bg-gradient-to-r from-rose-500 to-pink-600 text-white';
//   }
//   return 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950';
// }

// function CartQtyInput({
//   qty,
//   inputRef,
//   onCommit,
// }: {
//   qty: number;
//   inputRef?: (el: HTMLInputElement | null) => void;
//   onCommit: (nextQty: number) => void;
// }) {
//   const [draft, setDraft] = useState(String(qty));

//   useEffect(() => {
//     setDraft(String(qty));
//   }, [qty]);

//   const commit = () => {
//     const trimmed = draft.trim();
//     if (trimmed === '') {
//       setDraft(String(qty));
//       return;
//     }
//     const parsed = Math.floor(Number(trimmed));
//     if (!Number.isFinite(parsed) || parsed < 0) {
//       setDraft(String(qty));
//       return;
//     }
//     if (parsed !== qty) {
//       onCommit(parsed);
//     }
//   };

//   return (
//     <input
//       ref={inputRef}
//       type="number"
//       min={0}
//       step={1}
//       value={draft}
//       onFocus={(e) => e.currentTarget.select()}
//       onChange={(e) => setDraft(e.target.value)}
//       onBlur={commit}
//       onKeyDown={(e) => {
//         if (e.key === 'Enter') {
//           e.preventDefault();
//           commit();
//           e.currentTarget.blur();
//         } else if (e.key === 'Escape') {
//           setDraft(String(qty));
//           e.currentTarget.blur();
//         }
//       }}
//       aria-label="Jumlah qty"
//       className="w-14 text-center font-bold bg-transparent text-slate-900 dark:text-white focus:outline-none focus:bg-indigo-50 dark:focus:bg-indigo-950/60 py-1 tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
//     />
//   );
// }

// export function POSCashierPage() {
//   const navigate = useNavigate();
//   const queryClient = useQueryClient();
//   const applyThemeToDom = useThemeStore((s) => s.applyToDom);

//   useEffect(() => {
//     applyThemeToDom();
//   }, [applyThemeToDom]);

//   const {
//     user,
//     role,
//     scopes,
//     menus,
//     accessibleOutlets,
//     accessiblePameran,
//     activeOutlet,
//     activePameran,
//     terminalId,
//     setActiveOutlet,
//     setActivePameran,
//     hasPermission,
//     logout,
//   } = useAuthStore();

//   const sessionRoleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
//   const showBackofficeShortcut = canRoleAccessBackoffice(sessionRoleId, role, menus?.length ?? 0);

//   const {
//     lines,
//     customer,
//     isEmployee,
//     employeeDiscountPercent,
//     globalDiscountPercent,
//     globalDiscountAmount,
//     salesTypeId,
//     isEventMode,
//     selectedEvent,
//     picEventId,
//     picEventName,
//     eventCode,
//     promoCode,
//     notes,
//     priced,
//     isRepricing,
//     repriceError,
//     lastReceipt,
//     addItem,
//     updateQty,
//     removeItem,
//     setOverridePrice,
//     setManualDiscount,
//     setCustomer,
//     setIsEmployee,
//     setEmployeeDiscountPercent,
//     setGlobalDiscount,
//     setSalesType,
//     setSelectedEvent,
//     setPicEvent,
//     setPromoCode,
//     setNotes,
//     setPriced,
//     setIsRepricing,
//     setLastReceipt,
//     loadFromHold,
//     clearCart,
//   } = useCartStore();

//   const scanInputRef = useRef<HTMLInputElement>(null);
//   const [scanInput, setScanInput] = useState('');
//   const [toast, setToast] = useState<{ type: 'info' | 'error' | 'success'; text: string } | null>(null);
//   const [muted, setMuted] = useState(false);
//   const [showQuickCatalog, setShowQuickCatalog] = useState(false);
//   const [catalogTab, setCatalogTab] = useState<'produk' | 'paket'>('produk');
//   const [catalogQuery, setCatalogQuery] = useState('');
//   const [debouncedCatalogQuery, setDebouncedCatalogQuery] = useState('');
//   const [catalogCategory, setCatalogCategory] = useState('');
//   const [catalogPromoOnly, setCatalogPromoOnly] = useState(false);
//   const hadItemsRef = useRef(false);
//   const [nowClock, setNowClock] = useState(() => new Date());
//   const [isFullscreen, setIsFullscreen] = useState(false);
//   const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
//   const [offlineCount, setOfflineCount] = useState(() => getOfflineQueue().length);

//   const isDesktop = useIsDesktop();
//   const isTablet = useMediaQuery(BREAKPOINTS.md) && !isDesktop;
//   useWakeLock(true);
//   const [mobileTab, setMobileTab] = useState<'keranjang' | 'katalog' | 'detail'>('keranjang');
//   const [showCameraScanner, setShowCameraScanner] = useState(false);
//   const [showMobilePrintModal, setShowMobilePrintModal] = useState(false);
//   const [showMobileMenuSheet, setShowMobileMenuSheet] = useState(false);

//   // Preload PaymentModal silently as soon as cashier adds first item for 0ms checkout open
//   const hasCartItems = lines.length > 0;
//   useEffect(() => {
//     if (hasCartItems) void preloadPaymentModal();
//   }, [hasCartItems]);

//   // Modals
//   const [showProductModal, setShowProductModal] = useState(false);
//   const [customerModalMode, setCustomerModalMode] = useState<'search' | 'register' | null>(null);
//   const [showEventModal, setShowEventModal] = useState(false);
//   const [showPromoOfferModal, setShowPromoOfferModal] = useState(false);
//   const [dismissedPromoKeys, setDismissedPromoKeys] = useState<string[]>([]);
//   const [showHoldRecallModal, setShowHoldRecallModal] = useState(false);
//   const [showShiftHistoryModal, setShowShiftHistoryModal] = useState(false);
//   const [showPaymentModal, setShowPaymentModal] = useState(false);
//   const [sessionModalMode, setSessionModalMode] = useState<'open' | 'close' | 'cashflow' | null>(null);
//   const [lastReceiptPhone, setLastReceiptPhone] = useState<string>('');
//   const [pinRequest, setPinRequest] = useState<{
//     title: string;
//     permission: string;
//     onAuthorized: () => void;
//   } | null>(null);
//   const [selectedRowIdx, setSelectedRowIdx] = useState<number | null>(null);
//   const qtyInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
//   const [showGlobalDiscModal, setShowGlobalDiscModal] = useState(false);
//   const [globalDiscType, setGlobalDiscType] = useState<'pct' | 'amt'>('pct');
//   const [globalDiscValue, setGlobalDiscValue] = useState('');
//   const [stockWarning, setStockWarning] = useState<{
//     kode_produk: string;
//     nama_produk: string;
//     requested_qty: number;
//     available_qty: number;
//     mode: 'set' | 'add';
//     add_delta?: number;
//   } | null>(null);

//   const kodeCabang = activeOutlet?.outlet_code ?? activePameran?.kode_pameran ?? 'DEFAULT';
//   const kodePameran = activePameran?.kode_pameran ?? '';

//   // Live digital clock (legacy frmMDI Timer1_Tick)
//   useEffect(() => {
//     const id = window.setInterval(() => setNowClock(new Date()), 1000);
//     return () => window.clearInterval(id);
//   }, []);

//   useEffect(() => {
//     const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
//     document.addEventListener('fullscreenchange', onFsChange);
//     return () => document.removeEventListener('fullscreenchange', onFsChange);
//   }, []);

//   const toggleFullscreen = async () => {
//     try {
//       if (!document.fullscreenElement) {
//         await document.documentElement.requestFullscreen();
//       } else {
//         await document.exitFullscreen();
//       }
//     } catch {
//       // ignore browser fullscreen denial
//     }
//   };

//   // Offline-First PWA network listener & auto-sync queue
//   useEffect(() => {
//     const handleOnline = async () => {
//       setIsOnline(true);
//       const res = await syncOfflineQueue();
//       setOfflineCount(res.remaining);
//       if (res.synced > 0) {
//         setToast({ type: 'success', text: `${res.synced} transaksi offline berhasil disinkronkan ke server!` });
//       }
//     };
//     const handleOffline = () => {
//       setIsOnline(false);
//       setToast({
//         type: 'info',
//         text: 'Mode Offline aktif — transaksi akan masuk antrean lokal & otomatis tersinkron saat online.',
//       });
//     };
//     window.addEventListener('online', handleOnline);
//     window.addEventListener('offline', handleOffline);
//     return () => {
//       window.removeEventListener('online', handleOnline);
//       window.removeEventListener('offline', handleOffline);
//     };
//   }, []);

//   const showToast = useCallback((type: 'info' | 'error' | 'success', text: string) => {
//     setToast({ type, text });
//   }, []);

//   useEffect(() => {
//     if (!toast) return;
//     const t = window.setTimeout(() => setToast(null), 3500);
//     return () => window.clearTimeout(t);
//   }, [toast]);

//   // Query active cashier session & outlet use_sesi_kasir rule (Blueprint §4.2)
//   const { data: sessionInfo, refetch: refetchSession } = useQuery({
//     queryKey: ['active-session', kodeCabang, activeOutlet?.outlet_id],
//     queryFn: () => posApi.getCurrentSession(kodeCabang, activeOutlet?.outlet_id),
//     enabled: Boolean(user && kodeCabang),
//     retry: 1,
//   });

//   const { data: posSettings } = useQuery({
//     queryKey: ['pos-settings'],
//     queryFn: posApi.getPOSSettings,
//     enabled: Boolean(user),
//     staleTime: 60_000,
//   });
//   const allowNegativeStock = posSettings?.allow_negative_stock ?? true;

//   // Sync terminal hardware settings (selected Windows printer, paper size, logo) for silent direct print
//   useQuery({
//     queryKey: ['pos-hardware-setting', terminalId],
//     queryFn: async () => {
//       const hw = await posApi.getHardwareSetting(terminalId);
//       cacheHardwareConfig(hw);
//       return hw;
//     },
//     enabled: Boolean(user && terminalId),
//     staleTime: 60_000,
//   });

//   useEffect(() => {
//     const t = window.setTimeout(() => setDebouncedCatalogQuery(catalogQuery.trim()), 200);
//     return () => window.clearTimeout(t);
//   }, [catalogQuery]);

//   const isCatalogVisible = isDesktop ? showQuickCatalog : isTablet ? mobileTab !== 'detail' : mobileTab === 'katalog';
//   const isCartVisible = isDesktop || (isTablet ? mobileTab !== 'detail' : mobileTab === 'keranjang');

//   // Pre-warm Catalog Query on POS load so local barcode lookup & offline cache are 0ms instantaneous!
//   const { data: catalogProducts = [], isFetching: catalogLoading } = useQuery({
//     queryKey: ['pos-quick-catalog', debouncedCatalogQuery, kodeCabang],
//     queryFn: async () => {
//       const res = await posApi.searchProducts(debouncedCatalogQuery, kodeCabang, 80);
//       const items = res.items ?? [];
//       if (!debouncedCatalogQuery) cacheOfflineCatalog(items);
//       return items;
//     },
//     enabled: Boolean(user && kodeCabang),
//     staleTime: 120_000,
//     placeholderData: (prev) => prev,
//   });

//   // Dedicated Promo Products Query so "Khusus Promo" filter & count never get truncated by the 80-item catalog limit
//   const { data: promoCatalogProducts = [], isFetching: promoCatalogLoading } = useQuery({
//     queryKey: ['pos-quick-catalog-promo', kodeCabang],
//     queryFn: async (): Promise<Product[]> => {
//       const token = useAuthStore.getState().accessToken;
//       const base = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
//       const qs = new URLSearchParams({ limit: '100' });
//       if (kodeCabang.trim()) qs.set('kode_cabang', kodeCabang.trim());
//       const res = await fetch(`${base}/api/v1/pos/products/promo?${qs.toString()}`, {
//         headers: token ? { Authorization: `Bearer ${token}` } : undefined,
//       });
//       if (!res.ok) return [];
//       const json = await res.json();
//       const payload = json.data ?? json;
//       return (payload.items ?? []) as Product[];
//     },
//     enabled: Boolean(user && kodeCabang),
//     staleTime: 15_000,
//     refetchOnWindowFocus: true,
//   });

//   const catalogCategories = useMemo(() => {
//     const source = catalogPromoOnly ? promoCatalogProducts : catalogProducts;
//     return Array.from(new Set(source.map((p) => p.category).filter((c): c is string => Boolean(c)))).slice(0, 8);
//   }, [catalogProducts, promoCatalogProducts, catalogPromoOnly]);

//   const catalogPromoCount = useMemo(
//     () =>
//       promoCatalogProducts.length > 0
//         ? promoCatalogProducts.length
//         : catalogProducts.filter((p) => Boolean(p.promo_badge) || p.diskon > 0).length,
//     [promoCatalogProducts, catalogProducts],
//   );

//   const filteredCatalogProducts = useMemo(() => {
//     const q = catalogQuery.trim().toLowerCase();
//     const sourceList = catalogPromoOnly ? promoCatalogProducts : catalogProducts;
//     return sourceList.filter((p) => {
//       if (catalogCategory && p.category !== catalogCategory) return false;
//       if (!q) return true;
//       return (
//         p.nama_produk.toLowerCase().includes(q) ||
//         p.kode_produk.toLowerCase().includes(q) ||
//         (p.kode_barcode ?? '').toLowerCase().includes(q)
//       );
//     });
//   }, [catalogProducts, promoCatalogProducts, catalogPromoOnly, catalogCategory, catalogQuery]);

//   const catalogBarcodeIndex = useMemo(() => {
//     const map = new Map<string, Product>();
//     for (const p of promoCatalogProducts) {
//       if (p.kode_barcode) map.set(p.kode_barcode.trim().toLowerCase(), p);
//       if (p.kode_produk) map.set(p.kode_produk.trim().toLowerCase(), p);
//     }
//     for (const p of catalogProducts) {
//       if (p.kode_barcode) map.set(p.kode_barcode.trim().toLowerCase(), p);
//       if (p.kode_produk) map.set(p.kode_produk.trim().toLowerCase(), p);
//     }
//     return map;
//   }, [catalogProducts, promoCatalogProducts]);

//   const { data: catalogPaket = [], isFetching: paketLoading } = useQuery({
//     queryKey: ['pos-quick-paket'],
//     queryFn: async () => {
//       const res = await posApi.listPaketBundling();
//       return res.items ?? [];
//     },
//     enabled: isCatalogVisible && catalogTab === 'paket',
//     staleTime: 60_000,
//   });

//   const { data: heldListData, refetch: refetchHeldCount } = useQuery({
//     queryKey: ['pos-held-count', kodePameran],
//     queryFn: () => posApi.listHeldTransactions(kodePameran),
//     enabled: Boolean(user),
//     staleTime: 20_000,
//   });
//   const heldCount = heldListData?.count ?? heldListData?.items?.length ?? 0;

//   // Query Store/Event sales types, active events + PIC + Promo (auto-sync tiap 60 detik jika admin membatalkan event)
//   const { data: salesContext, refetch: refetchSalesContext } = useQuery({
//     queryKey: ['pos-sales-context'],
//     queryFn: posApi.getSalesContext,
//     enabled: Boolean(user),
//     staleTime: 30_000,
//     refetchInterval: 60_000,
//     refetchOnWindowFocus: true,
//     retry: 1,
//   });

//   const salesTypes = salesContext?.sales_types ?? [
//     { id: 18, code: 'toko', name: 'Store', is_event: false, is_active: true },
//     { id: 19, code: 'event', name: 'Event', is_event: true, is_active: true },
//     { id: 20, code: 'pameran', name: 'Pameran', is_event: true, is_active: true },
//   ];

//   const currentHHMM = localNowHHMM(nowClock);
//   const allEvents = salesContext?.events ?? [];

//   // Urutkan sesi: LIVE (slot jam) -> LIVE (All Day) -> Akan Mulai -> Selesai Hari Ini
//   const activeEvents = useMemo(() => {
//     const rank = (ev: POSEventOption) => {
//       const st = getEventTimeStatus(ev, currentHHMM);
//       if (st === 'LIVE') return ev.is_all_day === false ? 0 : 1;
//       if (st === 'UPCOMING') return 2;
//       return 3;
//     };
//     return allEvents
//       .filter(isPosEventOngoing)
//       .sort((a, b) => {
//         const diff = rank(a) - rank(b);
//         if (diff !== 0) return diff;
//         const tA = timeSlice(a.event_start_time) || '99:99';
//         const tB = timeSlice(b.event_start_time) || '99:99';
//         if (tA !== tB) return tA.localeCompare(tB);
//         return b.event_id - a.event_id;
//       });
//   }, [allEvents, currentHHMM]);

//   // Event dianggap tidak berlaku jika tanggal kadaluarsa ATAU sudah dinonaktifkan/dibatalkan oleh Admin di Backoffice
//   const selectedEventDeactivated = Boolean(
//     isEventMode &&
//     selectedEvent &&
//     salesContext &&
//     !allEvents.some((ev) => ev.kode_event === selectedEvent.kode_event),
//   );
//   const selectedEventExpired = Boolean(
//     isEventMode && selectedEvent && (!isPosEventOngoing(selectedEvent) || selectedEventDeactivated),
//   );
//   const selectedEventTimeStatus: EventTimeStatus | null = useMemo(() => {
//     if (!isEventMode || !selectedEvent || selectedEventExpired) return null;
//     return getEventTimeStatus(selectedEvent, currentHHMM);
//   }, [isEventMode, selectedEvent, selectedEventExpired, currentHHMM]);

//   const activePics = salesContext?.pics ?? [];
//   const activePromos = salesContext?.active_promos ?? [];

//   // Multi-layer Discount Breakdown (Tahap 1 Item-Level vs Tahap 2 Invoice-Level Compounding)
//   const appliedDiscounts = priced?.applied_discounts ?? [];
//   const invoiceDiscountLogs = useMemo(
//     () => appliedDiscounts.filter((d) => (d.apply_stage || '').toUpperCase() === 'INVOICE'),
//     [appliedDiscounts],
//   );
//   const itemDiscountLogsBySeq = useMemo(() => {
//     const map = new Map<number, AppliedDiscountLog[]>();
//     for (const d of appliedDiscounts) {
//       if ((d.apply_stage || '').toUpperCase() === 'ITEM' && d.seq_item != null) {
//         const list = map.get(d.seq_item) ?? [];
//         list.push(d);
//         map.set(d.seq_item, list);
//       }
//     }
//     return map;
//   }, [appliedDiscounts]);

//   const subtotalAfterItemDiscount = Math.max(
//     0,
//     (priced?.subtotal ?? 0) - (priced?.item_discount_total ?? 0),
//   );
//   const hasTwoStageCompounding =
//     (priced?.item_discount_total ?? 0) > 0 && (priced?.cart_discount_total ?? 0) > 0;

//   const mustOpenSession = Boolean(sessionInfo?.must_open_session);
//   const anyModalOpen =
//     mustOpenSession ||
//     sessionModalMode !== null ||
//     showProductModal ||
//     customerModalMode !== null ||
//     showEventModal ||
//     showPromoOfferModal ||
//     showHoldRecallModal ||
//     showShiftHistoryModal ||
//     showGlobalDiscModal ||
//     showPaymentModal ||
//     showCameraScanner ||
//     showMobilePrintModal ||
//     showMobileMenuSheet ||
//     pinRequest !== null ||
//     stockWarning !== null;

//   // Automatically pop up PromoOfferModal when new Cross-Sell (A->B), Member Benefit, or BOGO offers arrive!
//   const getPromoKey = useCallback(
//     (p: UpsellPrompt) => `${p.type}:${p.promotion_id ?? p.discount_rule_id ?? 0}:${p.kode_produk ?? ''}`,
//     [],
//   );

//   const unseenPromoPrompts = useMemo(() => {
//     const prompts = priced?.upsell_prompts ?? [];
//     return prompts.filter((p) => !dismissedPromoKeys.includes(getPromoKey(p)));
//   }, [priced?.upsell_prompts, dismissedPromoKeys, getPromoKey]);

//   useEffect(() => {
//     if (lines.length === 0 && dismissedPromoKeys.length > 0) {
//       setDismissedPromoKeys([]);
//     }
//   }, [lines.length, dismissedPromoKeys.length]);

//   useEffect(() => {
//     if (
//       unseenPromoPrompts.length > 0 &&
//       !showPaymentModal &&
//       !mustOpenSession &&
//       customerModalMode === null &&
//       !showEventModal
//     ) {
//       setShowPromoOfferModal(true);
//     }
//   }, [unseenPromoPrompts.length, showPaymentModal, mustOpenSession, customerModalMode, showEventModal]);

//   // Order-Independent Reactive Cart Repricing (Bottom-Up Modular 2-Stage Compounding, README §5)
//   useEffect(() => {
//     const controller = new AbortController();
//     const timer = window.setTimeout(async () => {
//       if (lines.length === 0) {
//         setPriced(null, null);
//         if (hadItemsRef.current) {
//           hadItemsRef.current = false;
//           void posApi
//             .repriceCart(
//               {
//                 kode_pameran: kodePameran,
//                 kode_cabang: kodeCabang,
//                 terminal_id: terminalId,
//                 cust_kode: customer?.kode_customer ?? '',
//                 is_employee: isEmployee,
//                 employee_discount_percent: employeeDiscountPercent,
//                 event_code: eventCode,
//                 promo_code: promoCode,
//                 items: [],
//               },
//               controller.signal,
//             )
//             .catch(() => { });
//         }
//         return;
//       }

//       hadItemsRef.current = true;
//       setIsRepricing(true);
//       try {
//         const result = await posApi.repriceCart(
//           {
//             kode_pameran: kodePameran,
//             kode_cabang: kodeCabang,
//             terminal_id: terminalId,
//             cust_kode: customer?.kode_customer ?? '',
//             is_employee: isEmployee,
//             employee_discount_percent: employeeDiscountPercent,
//             global_discount_percent: globalDiscountPercent,
//             global_discount_amount: globalDiscountAmount,
//             event_code: eventCode,
//             promo_code: promoCode,
//             items: lines.map((l) => ({
//               kode_produk: l.kode_produk,
//               qty: l.qty,
//               override_price: l.override_price,
//               manual_discount_percent: l.manual_discount_percent,
//             })),
//           },
//           controller.signal,
//         );
//         if (!controller.signal.aborted) {
//           setPriced(result, null);
//         }
//       } catch (err) {
//         if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
//           return;
//         }
//         setPriced(null, err instanceof APIError ? err.message : 'Gagal menghitung ulang keranjang.');
//       } finally {
//         if (!controller.signal.aborted) setIsRepricing(false);
//       }
//     }, 100);

//     return () => {
//       controller.abort();
//       window.clearTimeout(timer);
//     };
//   }, [
//     lines,
//     customer,
//     isEmployee,
//     employeeDiscountPercent,
//     globalDiscountPercent,
//     globalDiscountAmount,
//     eventCode,
//     promoCode,
//     kodePameran,
//     kodeCabang,
//     terminalId,
//     setPriced,
//     setIsRepricing,
//   ]);

//   const tryAddWithStockCheck = useCallback(
//     (kodeProduk: string, qty: number, namaProduk: string, qtyAvailable?: number | null) => {
//       const currentLines = useCartStore.getState().lines;
//       const existing = currentLines.find((l) => l.kode_produk === kodeProduk && !l.is_promo_bonus);
//       const effAvail = qtyAvailable !== undefined ? qtyAvailable : existing?.qty_available;
//       const nextTotal = (existing?.qty ?? 0) + qty;
//       if (!allowNegativeStock && effAvail !== null && effAvail !== undefined && nextTotal > effAvail) {
//         setStockWarning({
//           kode_produk: kodeProduk,
//           nama_produk: namaProduk || existing?.nama_produk || kodeProduk,
//           requested_qty: nextTotal,
//           available_qty: effAvail,
//           mode: 'add',
//           add_delta: qty,
//         });
//         return;
//       }
//       addItem(kodeProduk, qty, namaProduk, effAvail);
//       playScanSuccess(muted);
//       try {
//         navigator.vibrate?.(18);
//       } catch {
//         // ignore unsupported vibration
//       }
//       if (effAvail !== null && effAvail !== undefined && effAvail <= 0) {
//         showToast('info', `+${qty} ${namaProduk} (Stok: ${effAvail} pcs)`);
//       } else if (effAvail !== null && effAvail !== undefined && effAvail <= 5) {
//         showToast('success', `+${qty} ${namaProduk} (Stok tipis: ${effAvail} pcs)`);
//       } else {
//         showToast('success', `+${qty} ${namaProduk}`);
//       }
//     },
//     [addItem, muted, showToast, allowNegativeStock],
//   );

//   const tryUpdateQtyWithStockCheck = useCallback(
//     (kodeProduk: string, nextQty: number, namaProduk?: string) => {
//       const currentLines = useCartStore.getState().lines;
//       const existing = currentLines.find((l) => l.kode_produk === kodeProduk && !l.is_promo_bonus);
//       const effAvail = existing?.qty_available;
//       if (!allowNegativeStock && effAvail !== null && effAvail !== undefined && nextQty > effAvail) {
//         setStockWarning({
//           kode_produk: kodeProduk,
//           nama_produk: namaProduk || existing?.nama_produk || kodeProduk,
//           requested_qty: nextQty,
//           available_qty: effAvail,
//           mode: 'set',
//         });
//         return;
//       }
//       updateQty(kodeProduk, nextQty);
//     },
//     [updateQty, allowNegativeStock],
//   );

//   const handleScanCode = useCallback(
//     async (rawCode: string) => {
//       const trimmed = rawCode.trim();
//       if (!trimmed) return;

//       // Fast local parse for qty*barcode (e.g. 5*20004224) + zero-latency local catalog/offline cache lookup
//       let parsedQty = 1;
//       let lookupCode = trimmed;
//       const mulMatch = trimmed.match(/^(\d+)\*(.+)$/);
//       if (mulMatch) {
//         const q = parseInt(mulMatch[1], 10);
//         if (q > 0 && mulMatch[2].trim()) {
//           parsedQty = q;
//           lookupCode = mulMatch[2].trim();
//         }
//       }

//       const lowerCode = lookupCode.toLowerCase();
//       const localMatch =
//         catalogBarcodeIndex.get(lowerCode) ??
//         (!isOnline
//           ? getCachedOfflineCatalog().find(
//             (p) =>
//               (p.kode_barcode ?? '').trim().toLowerCase() === lowerCode ||
//               p.kode_produk.trim().toLowerCase() === lowerCode,
//           )
//           : undefined);

//       if (localMatch) {
//         tryAddWithStockCheck(localMatch.kode_produk, parsedQty, localMatch.nama_produk, localMatch.qty_available);
//         return;
//       }

//       try {
//         const result = await posApi.scanProduct(trimmed, kodeCabang);
//         tryAddWithStockCheck(
//           result.product.kode_produk,
//           result.qty,
//           result.product.nama_produk,
//           result.product.qty_available,
//         );
//       } catch (err) {
//         playScanError(muted);
//         showToast(
//           'error',
//           err instanceof APIError ? err.message : `Barcode "${trimmed}" tidak ditemukan di kode_barcode aktif.`,
//         );
//       }
//     },
//     [kodeCabang, catalogBarcodeIndex, isOnline, tryAddWithStockCheck, showToast, muted],
//   );

//   const handleScanSubmit = (e: FormEvent) => {
//     e.preventDefault();
//     const val = scanInput.trim();
//     if (!val) return;
//     setScanInput('');
//     void handleScanCode(val);
//   };

//   const handleHoldTransaction = useCallback(async () => {
//     if (lines.length === 0) {
//       showToast('info', 'Keranjang masih kosong.');
//       return;
//     }
//     const holdLabel = window.prompt('Nama / Catatan Antrean Hold (opsional):', customer?.nama_customer || notes || '');
//     if (holdLabel === null) return;
//     try {
//       const held = await posApi.holdTransaction({
//         kode_pameran: kodePameran,
//         kode_cabang: kodeCabang,
//         cust_kode: customer?.kode_customer ?? '',
//         cust_name: holdLabel.trim() || customer?.nama_customer || 'Antrean Hold',
//         keterangan: holdLabel.trim() || notes,
//         items: lines.map((l) => ({ kode_produk: l.kode_produk, qty: l.qty })),
//       });
//       clearCart();
//       void refetchHeldCount();
//       void posApi
//         .repriceCart({
//           kode_pameran: kodePameran,
//           kode_cabang: kodeCabang,
//           terminal_id: terminalId,
//           cust_kode: '',
//           is_employee: false,
//           employee_discount_percent: 0,
//           event_code: '',
//           promo_code: '',
//           items: [],
//         })
//         .catch(() => { });
//       showToast('success', `Transaksi ditahan: ${held.master.kode_penjualan}`);
//     } catch (err) {
//       showToast('error', err instanceof APIError ? err.message : 'Gagal menahan transaksi.');
//     }
//   }, [lines, kodePameran, kodeCabang, terminalId, customer, notes, clearCart, refetchHeldCount, showToast]);

//   const displayWinRef = useRef<Window | null>(null);

//   const handleOpenCustomerDisplay = useCallback(() => {
//     displayWinRef.current = window.open(
//       `/display/${encodeURIComponent(terminalId)}`,
//       `syspro-display-${terminalId}`,
//     );
//   }, [terminalId]);

//   const handleCloseCustomerDisplay = useCallback(async () => {
//     try {
//       if (displayWinRef.current && !displayWinRef.current.closed) {
//         displayWinRef.current.close();
//       }
//       displayWinRef.current = null;
//     } catch {
//       // ignore window close restriction
//     }
//     broadcastCFDClose(terminalId);
//     try {
//       const token = useAuthStore.getState().accessToken;
//       await fetch(`/api/v1/pos/display/${encodeURIComponent(terminalId)}/command`, {
//         method: 'POST',
//         headers: {
//           'Content-Type': 'application/json',
//           ...(token ? { Authorization: `Bearer ${token}` } : {}),
//         },
//         body: JSON.stringify({ command: 'CLOSE_DISPLAY' }),
//       });
//     } catch {
//       // ignore if offline
//     }
//     showToast('info', `Customer Display (${terminalId}) ditutup.`);
//   }, [terminalId, showToast]);

//   const handleReprintLast = async () => {
//     if (!lastReceipt) {
//       showToast('info', 'Belum ada struk terakhir pada sesi ini.');
//       return;
//     }
//     const res = await printReceipt(lastReceipt, { openDrawer: false });
//     showToast('info', `Cetak ulang ${lastReceipt.kode_penjualan}: ${res.message}`);
//   };

//   // Silent fire-and-forget security audit log (Quick Win #2: Anti-Fraud & Loss Prevention)
//   const logPosSecurityEvent = useCallback(
//     (
//       eventCategory: 'CASH_DRAWER_NO_SALE' | 'PRICE_OVERRIDE' | 'MANUAL_DISCOUNT',
//       description: string,
//     ) => {
//       const token = useAuthStore.getState().accessToken;
//       if (!token) return;
//       const base = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
//       void fetch(`${base}/api/v1/pos/client-log`, {
//         method: 'POST',
//         headers: {
//           'Content-Type': 'application/json',
//           Authorization: `Bearer ${token}`,
//         },
//         body: JSON.stringify({
//           event_category: eventCategory,
//           module_name: 'POSCashierPage',
//           machine_name: `${terminalId} (${kodePameran || kodeCabang})`,
//           description,
//         }),
//       }).catch(() => { });
//     },
//     [terminalId, kodePameran, kodeCabang],
//   );

//   const handleKickDrawer = async () => {
//     const ok = await kickCashDrawer();
//     logPosSecurityEvent(
//       'CASH_DRAWER_NO_SALE',
//       `Buka laci kasir manual (No-Sale) di ${kodePameran || kodeCabang} • Terminal ${terminalId} • Isi keranjang: ${lines.length} baris • Status bridge: ${ok ? 'OK' : 'Offline'}`,
//     );
//     showToast(ok ? 'success' : 'info', ok ? 'Laci kasir terbuka.' : 'Local Print Bridge (127.0.0.1:9100) belum aktif.');
//   };

//   const handleShortcut = useCallback(
//     (key: string) => {
//       if (mustOpenSession) return;
//       switch (key) {
//         case 'F2':
//           scanInputRef.current?.focus();
//           break;
//         case 'F3':
//           setShowProductModal(true);
//           break;
//         case 'F4':
//           setShowShiftHistoryModal(true);
//           break;
//         case 'F6':
//           setCustomerModalMode('search');
//           break;
//         case 'F7':
//           setIsEmployee(!isEmployee);
//           break;
//         case 'F8':
//           void handleHoldTransaction();
//           break;
//         case 'F9':
//           setShowHoldRecallModal(true);
//           break;
//         case 'F10':
//           setSessionModalMode(sessionInfo?.has_active_session ? 'close' : 'open');
//           break;
//         case 'F11':
//           handleOpenCustomerDisplay();
//           break;
//         case 'F12':
//           if (priced && priced.items.length > 0) {
//             if (isEventMode && !eventCode) {
//               showToast('error', 'Mode Event aktif — pilih Event penjualan terlebih dahulu.');
//               setShowEventModal(true);
//             } else if (selectedEventExpired) {
//               showToast('error', 'Event terpilih sudah berakhir. Ganti event aktif atau kembali ke mode Store.');
//               setShowEventModal(true);
//             } else {
//               setShowPaymentModal(true);
//             }
//           } else {
//             showToast('info', 'Tambahkan minimal 1 item sebelum checkout.');
//           }
//           break;
//       }
//     },
//     [
//       mustOpenSession,
//       isEmployee,
//       setIsEmployee,
//       handleHoldTransaction,
//       sessionInfo?.has_active_session,
//       handleOpenCustomerDisplay,
//       priced,
//       isEventMode,
//       eventCode,
//       selectedEventExpired,
//       showToast,
//     ],
//   );

//   useBarcodeScanner({
//     enabled: !anyModalOpen,
//     onScan: (code) => void handleScanCode(code),
//     onShortcut: handleShortcut,
//   });

//   const handleUpsellAction = (prompt: UpsellPrompt) => {
//     if (prompt.requires_member && !customer) {
//       setCustomerModalMode('search');
//       return;
//     }
//     if (prompt.kode_produk && prompt.add_qty && prompt.add_qty > 0) {
//       addItem(prompt.kode_produk, prompt.add_qty, prompt.nama_produk);
//       playScanSuccess(muted);
//       showToast('success', `Promo diaktifkan: +${prompt.add_qty} ${prompt.nama_produk ?? prompt.kode_produk}`);
//     } else {
//       setShowProductModal(true);
//     }
//   };

//   const handleRequestPriceOverride = (kodeProduk: string, currentPrice: number) => {
//     const promptPrice = () => {
//       const raw = window.prompt('Masukkan harga satuan baru (Rp):', String(currentPrice));
//       if (raw === null) return;
//       const num = Number(raw);
//       if (Number.isFinite(num) && num >= 0) {
//         setOverridePrice(kodeProduk, num);
//         if (num !== currentPrice) {
//           logPosSecurityEvent(
//             'PRICE_OVERRIDE',
//             `Override harga ${kodeProduk}: ${formatCurrency(currentPrice)} → ${formatCurrency(num)} di ${kodePameran || kodeCabang}`,
//           );
//         }
//       }
//     };
//     if (hasPermission('can_override_price')) {
//       promptPrice();
//       return;
//     }
//     setPinRequest({
//       title: 'Otorisasi Override Harga',
//       permission: 'can_override_price',
//       onAuthorized: () => {
//         setPinRequest(null);
//         promptPrice();
//       },
//     });
//   };

//   const handleRequestManualDiscount = (kodeProduk: string, currentPct: number) => {
//     const promptDisc = () => {
//       const raw = window.prompt('Masukkan diskon manual item (0 - 100%):', String(currentPct));
//       if (raw === null) return;
//       const num = Number(raw);
//       if (Number.isFinite(num) && num >= 0 && num <= 100) {
//         setManualDiscount(kodeProduk, num);
//         if (num > 0) {
//           logPosSecurityEvent(
//             'MANUAL_DISCOUNT',
//             `Diskon manual item ${kodeProduk} sebesar ${num}% di ${kodePameran || kodeCabang}`,
//           );
//         }
//       }
//     };
//     if (hasPermission('can_give_discount')) {
//       promptDisc();
//       return;
//     }
//     setPinRequest({
//       title: 'Otorisasi Diskon Manual',
//       permission: 'can_give_discount',
//       onAuthorized: () => {
//         setPinRequest(null);
//         promptDisc();
//       },
//     });
//   };

//   const handleRecallHold = (tx: SaleTransaction) => {
//     loadFromHold(
//       tx.items.map((it) => ({
//         kode_produk: it.kode_produk,
//         qty: it.jumlah,
//         nama_produk: it.nama_produk,
//       })),
//       tx.master.cust_kode,
//     );
//     showToast('info', `Transaksi Hold ${tx.master.kode_penjualan} dimuat ke keranjang.`);
//   };

//   const handleLogout = () => {
//     clearCart();
//     logout();
//     navigate('/login', { replace: true });
//   };

//   const displayItems = priced?.items ?? [];
//   const totalQty = displayItems.reduce((sum, it) => sum + it.qty, 0);

//   // Full-Keyboard Cart Navigation (↑ / ↓ select row, Q focus Qty, + / - adjust Qty, Delete remove row)
//   useEffect(() => {
//     if (displayItems.length === 0) {
//       setSelectedRowIdx(null);
//       return;
//     }
//     if (selectedRowIdx !== null && selectedRowIdx >= displayItems.length) {
//       setSelectedRowIdx(displayItems.length - 1);
//     }
//   }, [displayItems.length, selectedRowIdx]);

//   useEffect(() => {
//     if (anyModalOpen || displayItems.length === 0) return;
//     const onKey = (e: KeyboardEvent) => {
//       const target = e.target as HTMLElement | null;
//       const isEditable =
//         target &&
//         (target.tagName === 'INPUT' ||
//           target.tagName === 'TEXTAREA' ||
//           target.tagName === 'SELECT' ||
//           target.isContentEditable);
//       if (isEditable) return;

//       if (e.key === 'ArrowDown') {
//         e.preventDefault();
//         setSelectedRowIdx((prev) => (prev === null ? 0 : Math.min(displayItems.length - 1, prev + 1)));
//       } else if (e.key === 'ArrowUp') {
//         e.preventDefault();
//         setSelectedRowIdx((prev) => (prev === null ? displayItems.length - 1 : Math.max(0, prev - 1)));
//       } else if (selectedRowIdx !== null && displayItems[selectedRowIdx]) {
//         const cur = displayItems[selectedRowIdx];
//         if (cur.is_promo_bonus) return;
//         if (e.key === 'Delete' || e.key === 'Backspace') {
//           e.preventDefault();
//           removeItem(cur.kode_produk);
//           showToast('info', `${cur.nama_produk} dihapus dari keranjang.`);
//         } else if (e.key.toLowerCase() === 'q') {
//           e.preventDefault();
//           qtyInputRefs.current[cur.kode_produk]?.focus();
//         } else if (e.key === '+' || e.key === '=') {
//           e.preventDefault();
//           tryUpdateQtyWithStockCheck(cur.kode_produk, cur.qty + 1, cur.nama_produk);
//         } else if (e.key === '-') {
//           e.preventDefault();
//           updateQty(cur.kode_produk, cur.qty - 1);
//         }
//       }
//     };
//     window.addEventListener('keydown', onKey);
//     return () => window.removeEventListener('keydown', onKey);
//   }, [anyModalOpen, displayItems, selectedRowIdx, removeItem, updateQty, tryUpdateQtyWithStockCheck, showToast]);

//   const handleOpenGlobalDiscount = () => {
//     const openModal = () => {
//       if (globalDiscountAmount > 0) {
//         setGlobalDiscType('amt');
//         setGlobalDiscValue(String(globalDiscountAmount));
//       } else {
//         setGlobalDiscType('pct');
//         setGlobalDiscValue(globalDiscountPercent > 0 ? String(globalDiscountPercent) : '');
//       }
//       setShowGlobalDiscModal(true);
//     };
//     if (hasPermission('can_give_discount')) {
//       openModal();
//       return;
//     }
//     setPinRequest({
//       title: 'Otorisasi Diskon Nota Global',
//       permission: 'can_give_discount',
//       onAuthorized: () => {
//         setPinRequest(null);
//         openModal();
//       },
//     });
//   };

//   const cartQtyByProduct = useMemo(() => {
//     const map = new Map<string, number>();
//     for (const l of lines) {
//       if (!l.is_promo_bonus) {
//         map.set(l.kode_produk, (map.get(l.kode_produk) ?? 0) + l.qty);
//       }
//     }
//     return map;
//   }, [lines]);

//   const cartProductCodes = useMemo(
//     () => lines.filter((l) => !l.is_promo_bonus).map((l) => l.kode_produk),
//     [lines],
//   );

//   const handleReturnToStoreMode = useCallback(() => {
//     const storeType = salesTypes.find((st) => !st.is_event) ?? salesTypes[0];
//     if (storeType) {
//       setSalesType(storeType.id, storeType.name, false);
//     }
//     showToast('info', 'Kembali ke mode penjualan Store.');
//     if (isDesktop) scanInputRef.current?.focus();
//   }, [salesTypes, setSalesType, showToast, isDesktop]);

//   const handleQuickSelectEvent = useCallback(
//     (ev: POSEventOption) => {
//       const storeType = salesTypes.find((st) => !st.is_event) ?? salesTypes[0];
//       const eventType = salesTypes.find((st) => st.is_event);
//       const slot = formatEventTimeSlot(ev);
//       showToast(
//         'success',
//         `Event aktif: ${ev.nama_event} (${slot})${ev.pic_name ? ` • PIC: ${ev.pic_name}` : ''}${ev.promotion_name ? ` • Promo: ${ev.promotion_name}` : ''}`,
//       );

//       // Klik ulang event yang sedang aktif -> kembali ke mode Store (toggle off)
//       if (isEventMode && eventCode === ev.kode_event) {
//         if (storeType) {
//           setSalesType(storeType.id, storeType.name, false);
//         }
//         showToast('info', 'Mode Event dinonaktifkan — kembali ke penjualan Store.');
//         if (isDesktop) scanInputRef.current?.focus();
//         return;
//       }

//       // Aktifkan mode Event jika masih di Store, lalu set event (identik dengan EventPickerModal)
//       if (!isEventMode && eventType) {
//         setSalesType(eventType.id, eventType.name, true);
//       }
//       setSelectedEvent(ev);
//       showToast(
//         'success',
//         `Event aktif: ${ev.nama_event}${ev.pic_name ? ` • PIC: ${ev.pic_name}` : ''}${ev.promotion_name ? ` • Promo: ${ev.promotion_name}` : ''}`,
//       );
//       if (isDesktop) scanInputRef.current?.focus();
//     },
//     [salesTypes, isEventMode, eventCode, setSalesType, setSelectedEvent, showToast, isDesktop],
//   );


//   const handleOpenCheckout = () => {
//     if (!priced || priced.items.length === 0 || isRepricing) return;
//     if (isEventMode && !eventCode) {
//       showToast('error', 'Mode Event aktif — pilih Event penjualan terlebih dahulu.');
//       setShowEventModal(true);
//       return;
//     }
//     if (selectedEventExpired) {
//       showToast('error', 'Event terpilih sudah berakhir — pilih Event yang aktif atau kembali ke mode Store.');
//       setShowEventModal(true);
//       return;
//     }
//     setShowPaymentModal(true);
//   };

//   const isCatalogFetching = catalogPromoOnly ? promoCatalogLoading : catalogLoading;

//   return (
//     <div className="h-[100dvh] flex flex-col bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
//       {/* Top Cockpit Header (Responsive for Phone, Tablet & Desktop) */}
//       <header className="h-14 bg-slate-900 text-white px-2.5 sm:px-4 flex items-center justify-between gap-2 shrink-0 border-b border-slate-800 pt-safe">
//         <div className="flex items-center gap-2 sm:gap-3 min-w-0">
//           <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shrink-0 shadow">
//             <Store className="h-4 w-4 text-white" />
//           </div>
//           <div className="leading-tight hidden md:block">
//             <div className="font-bold text-sm tracking-tight">SYSPro POS</div>
//             <div className="text-[10px] text-slate-400 font-mono">
//               {terminalId} • {nowClock.toLocaleTimeString('id-ID')}
//             </div>
//           </div>

//           {accessibleOutlets.length > 0 && (
//             <select
//               value={activeOutlet?.outlet_id ?? ''}
//               onChange={(e) => {
//                 const found = accessibleOutlets.find((o) => String(o.outlet_id) === e.target.value) ?? null;
//                 setActiveOutlet(found);
//               }}
//               className="rounded-lg bg-slate-800 border border-slate-700 px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-indigo-400 max-w-[135px] sm:max-w-[200px] truncate"
//             >
//               {accessibleOutlets.map((o) => (
//                 <option key={o.outlet_id} value={o.outlet_id}>
//                   {o.outlet_code} — {o.outlet_name}
//                 </option>
//               ))}
//             </select>
//           )}

//           {accessiblePameran.length > 0 && (
//             <select
//               value={activePameran?.kode_pameran ?? ''}
//               onChange={(e) => {
//                 const found = accessiblePameran.find((p) => p.kode_pameran === e.target.value) ?? null;
//                 setActivePameran(found);
//               }}
//               className="rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-indigo-400 hidden xl:block"
//             >
//               <option value="">Tanpa Pameran</option>
//               {accessiblePameran.map((p) => (
//                 <option key={p.kode_pameran} value={p.kode_pameran}>
//                   Pameran: {p.kode_pameran} — {p.nama_pameran}
//                 </option>
//               ))}
//             </select>
//           )}
//         </div>

//         <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
//           <PWAInstallBanner compact />

//           {/* Desktop Quick Catalog Toggle */}
//           <button
//             type="button"
//             onClick={() => setShowQuickCatalog((v) => !v)}
//             title="Toggle Panel Katalog Cepat"
//             className={`hidden lg:flex px-2.5 py-1.5 rounded-lg text-xs font-semibold items-center gap-1.5 transition ${showQuickCatalog
//               ? 'bg-indigo-600 text-white'
//               : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
//               }`}
//           >
//             <LayoutGrid className="h-3.5 w-3.5" />
//             <span>Katalog</span>
//           </button>

//           {/* Camera Barcode Scanner Trigger (Phone / Tablet / Webcam) */}
//           <button
//             type="button"
//             onClick={() => setShowCameraScanner(true)}
//             title="Scan Barcode via Kamera HP / Tablet"
//             className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
//           >
//             <Camera className="h-3.5 w-3.5" />
//             <span className="hidden sm:inline">Scan</span>
//           </button>

//           {/* Mobile/Bluetooth/LAN Printer Settings */}
//           <button
//             type="button"
//             onClick={() => setShowMobilePrintModal(true)}
//             title="Pengaturan Printer Bluetooth, Print Bridge LAN & E-Receipt"
//             className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-400"
//           >
//             <Bluetooth className="h-3.5 w-3.5" />
//           </button>

//           {/* Reprint Last Receipt (Desktop/Tablet) */}
//           <button
//             type="button"
//             onClick={() => void handleReprintLast()}
//             disabled={!lastReceipt}
//             title={lastReceipt ? `Cetak ulang ${lastReceipt.kode_penjualan}` : 'Belum ada struk terakhir'}
//             className="hidden md:flex px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-slate-200 items-center gap-1.5"
//           >
//             <Printer className="h-3.5 w-3.5 text-emerald-400" />
//             <span className="hidden xl:inline">Struk Terakhir</span>
//           </button>

//           {/* Shift History (F4) */}
//           <button
//             type="button"
//             onClick={() => setShowShiftHistoryModal(true)}
//             title="Riwayat Transaksi Shift Hari Ini (F4)"
//             className="hidden md:flex px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-indigo-300 items-center gap-1.5"
//           >
//             <ReceiptText className="h-3.5 w-3.5" />
//             <span className="hidden xl:inline">Riwayat (F4)</span>
//           </button>

//           {/* 1-Click WhatsApp Last Receipt */}
//           {lastReceipt && (
//             <button
//               type="button"
//               onClick={() => openWhatsAppReceipt(lastReceiptPhone || customer?.telepon_customer, lastReceipt)}
//               title={`Kirim struk ${lastReceipt.kode_penjualan} via WhatsApp`}
//               className="hidden sm:flex px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/30 text-xs font-semibold text-emerald-300 items-center gap-1"
//             >
//               <MessageCircle className="h-3.5 w-3.5" />
//               <span className="hidden xl:inline">WA</span>
//             </button>
//           )}

//           {/* Shift Cash In/Out (Petty Cash / Cash Drop) */}
//           {sessionInfo?.has_active_session && (
//             <button
//               type="button"
//               onClick={() => setSessionModalMode('cashflow')}
//               title="Catat Kas Masuk / Kas Keluar / Setor Brankas (t_arus_kas)"
//               className="hidden lg:flex px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-sky-300 items-center gap-1.5"
//             >
//               <ArrowLeftRight className="h-3.5 w-3.5" />
//               <span>Kas Shift</span>
//             </button>
//           )}

//           {/* Offline-First PWA Status & Sync Pill */}
//           <button
//             type="button"
//             onClick={async () => {
//               if (!isOnline) {
//                 showToast('info', `Offline — ${offlineCount} transaksi menunggu koneksi internet.`);
//                 return;
//               }
//               const res = await syncOfflineQueue();
//               setOfflineCount(res.remaining);
//               showToast(
//                 'success',
//                 res.synced > 0 ? `${res.synced} transaksi tersinkron.` : 'Koneksi Online • Semua data tersinkron.',
//               );
//             }}
//             title="Status Koneksi PWA & Antrean Offline"
//             className={`px-2 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 border ${isOnline
//               ? offlineCount > 0
//                 ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
//                 : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
//               : 'bg-rose-500/20 text-rose-300 border-rose-500/30'
//               }`}
//           >
//             <span className={`h-2 w-2 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-rose-400 animate-pulse'}`} />
//             <span className="hidden xl:inline">{isOnline ? 'Online' : 'Offline'}</span>
//             {offlineCount > 0 && <span className="px-1 rounded bg-amber-500 text-slate-950">{offlineCount}</span>}
//           </button>

//           {/* Session Status Pill */}
//           <button
//             type="button"
//             onClick={() => setSessionModalMode(sessionInfo?.has_active_session ? 'close' : 'open')}
//             className={`px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition ${sessionInfo?.has_active_session
//               ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/30'
//               : 'bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:bg-amber-500/30'
//               }`}
//           >
//             <Wallet className="h-3.5 w-3.5" />
//             <span className="hidden sm:inline">
//               {sessionInfo?.has_active_session ? `Shift #${sessionInfo.session?.id_sesi}` : 'Buka Shift'}
//             </span>
//           </button>

//           {/* Backoffice Shortcut — shown for any role granted Backoffice access in frmSettingAkses */}
//           {showBackofficeShortcut && (
//             <button
//               type="button"
//               onClick={() => navigate('/backoffice')}
//               title="Buka Backoffice"
//               className="hidden lg:flex px-2.5 py-1.5 rounded-lg bg-indigo-600/90 hover:bg-indigo-600 text-xs font-semibold text-white items-center gap-1.5"
//             >
//               <LayoutDashboard className="h-3.5 w-3.5" />
//               <span>Backoffice</span>
//             </button>
//           )}

//           {/* Customer Display Window Launcher & Remote Close (Desktop) */}
//           <button
//             type="button"
//             onClick={handleOpenCustomerDisplay}
//             title="Buka Customer Display (F11)"
//             className="hidden lg:inline-flex p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-indigo-400"
//           >
//             <Monitor className="h-3.5 w-3.5" />
//           </button>
//           <button
//             type="button"
//             onClick={() => void handleCloseCustomerDisplay()}
//             title="Tutup Customer Display"
//             className="hidden lg:inline-flex p-2 rounded-lg bg-slate-800 hover:bg-rose-600 text-rose-400 hover:text-white transition"
//           >
//             <MonitorOff className="h-3.5 w-3.5" />
//           </button>

//           {/* Kiosk Fullscreen Toggle (Desktop/Tablet) */}
//           <button
//             type="button"
//             onClick={() => void toggleFullscreen()}
//             title={isFullscreen ? 'Keluar Layar Penuh' : 'Mode Layar Penuh (Kiosk)'}
//             className="hidden md:inline-flex p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
//           >
//             {isFullscreen ? (
//               <Minimize2 className="h-3.5 w-3.5 text-amber-400" />
//             ) : (
//               <Maximize2 className="h-3.5 w-3.5" />
//             )}
//           </button>

//           {/* Audio Mute Toggle (Desktop) */}
//           <button
//             type="button"
//             onClick={() => setMuted((v) => !v)}
//             title={muted ? 'Nyalakan suara scan' : 'Matikan suara scan'}
//             className="hidden lg:inline-flex p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
//           >
//             {muted ? (
//               <VolumeX className="h-3.5 w-3.5 text-rose-400" />
//             ) : (
//               <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
//             )}
//           </button>

//           <ThemeMenuDropdown />

//           {/* Desktop User & Logout */}
//           <div className="hidden lg:flex items-center gap-2 pl-2 border-l border-slate-700">
//             <div className="text-right leading-tight">
//               <div className="text-xs font-semibold">{user?.user_name}</div>
//               <div className="text-[10px] text-slate-400">{role?.role_name ?? 'Kasir'}</div>
//             </div>
//             <button
//               type="button"
//               onClick={handleLogout}
//               title="Keluar"
//               className="p-2 rounded-lg hover:bg-rose-500/20 text-slate-300 hover:text-rose-300"
//             >
//               <LogOut className="h-4 w-4" />
//             </button>
//           </div>

//           {/* Mobile & Tablet Quick Tools Sheet Trigger (< lg) */}
//           <button
//             type="button"
//             onClick={() => setShowMobileMenuSheet(true)}
//             className="lg:hidden p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
//             aria-label="Menu Kasir Lainnya"
//           >
//             <Menu className="h-4 w-4" />
//           </button>
//         </div>
//       </header>

//       {/* Main Split Workspace (3-col Desktop | Tabbed Phone/Tablet) */}
//       <div className="flex-1 flex overflow-hidden">
//         {/* Quick-Pick Product Catalog (Desktop Left Drawer | Tablet Split Left | Phone 'katalog' Tab) */}
//         {isCatalogVisible && (
//           <section className="w-full md:w-[44%] lg:w-80 xl:w-96 bg-white dark:bg-slate-900 md:border-r border-slate-200 dark:border-slate-800 flex flex-col shrink-0 overflow-hidden">
//             <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2">
//               <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-[11px] font-bold">
//                 <button
//                   type="button"
//                   onClick={() => setCatalogTab('produk')}
//                   className={`py-1.5 rounded-lg transition ${catalogTab === 'produk'
//                     ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
//                     : 'text-slate-500 dark:text-slate-400'
//                     }`}
//                 >
//                   Produk
//                 </button>
//                 <button
//                   type="button"
//                   onClick={() => setCatalogTab('paket')}
//                   className={`py-1.5 rounded-lg transition flex items-center justify-center gap-1 ${catalogTab === 'paket'
//                     ? 'bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 shadow-xs'
//                     : 'text-slate-500 dark:text-slate-400'
//                     }`}
//                 >
//                   <Sparkles className="h-3 w-3" /> Paket Bundling
//                 </button>
//               </div>
//               <div className="flex gap-2">
//                 <div className="relative flex-1">
//                   <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
//                   <input
//                     type="text"
//                     value={catalogQuery}
//                     onChange={(e) => setCatalogQuery(e.target.value)}
//                     placeholder={
//                       catalogTab === 'paket'
//                         ? 'Cari paket bundling...'
//                         : catalogPromoOnly
//                           ? 'Cari barang promo...'
//                           : 'Cari produk di katalog cepat...'
//                     }
//                     className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
//                   />
//                 </div>
//                 <button
//                   type="button"
//                   onClick={() => setShowCameraScanner(true)}
//                   className="lg:hidden rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 text-xs font-bold flex items-center gap-1 shrink-0"
//                 >
//                   <Camera className="h-3.5 w-3.5" />
//                 </button>
//               </div>
//               {catalogTab === 'produk' && (catalogCategories.length > 0 || catalogPromoCount > 0) && (
//                 <div className="flex gap-1 overflow-x-auto no-scrollbar pb-0.5">
//                   <button
//                     type="button"
//                     onClick={() => {
//                       setCatalogPromoOnly(false);
//                       setCatalogCategory('');
//                     }}
//                     className={`px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap transition ${!catalogPromoOnly && catalogCategory === ''
//                       ? 'bg-indigo-600 text-white'
//                       : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
//                       }`}
//                   >
//                     Semua
//                   </button>
//                   <button
//                     type="button"
//                     onClick={() => {
//                       setCatalogPromoOnly((v) => !v);
//                       setCatalogCategory('');
//                     }}
//                     className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold whitespace-nowrap transition ${catalogPromoOnly
//                       ? 'bg-amber-500 text-slate-950 shadow-xs'
//                       : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300/70 dark:border-amber-800/70 hover:bg-amber-200 dark:hover:bg-amber-900/60'
//                       }`}
//                   >
//                     <Sparkles className="h-2.5 w-2.5" />
//                     <span>Khusus Promo</span>
//                     {catalogPromoCount > 0 && (
//                       <span
//                         className={`px-1 rounded-full text-[9px] tabular-nums ${catalogPromoOnly
//                           ? 'bg-slate-950/20 text-slate-950'
//                           : 'bg-amber-500/20 text-amber-900 dark:text-amber-200'
//                           }`}
//                       >
//                         {catalogPromoCount}
//                       </span>
//                     )}
//                   </button>
//                   {catalogCategories.map((cat) => (
//                     <button
//                       key={cat}
//                       type="button"
//                       onClick={() => setCatalogCategory(catalogCategory === cat ? '' : cat)}
//                       className={`px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap transition ${catalogCategory === cat
//                         ? 'bg-indigo-600 text-white'
//                         : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
//                         }`}
//                     >
//                       {cat}
//                     </button>
//                   ))}
//                 </div>
//               )}
//             </div>

//             <div className="flex-1 overflow-y-auto p-2.5">
//               {catalogTab === 'paket' ? (
//                 <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
//                   {paketLoading ? (
//                     <div className="col-span-full py-10 text-center text-xs text-slate-400">Memuat paket bundling...</div>
//                   ) : catalogPaket.filter(
//                     (pk) =>
//                       !catalogQuery.trim() ||
//                       pk.nama_paket.toLowerCase().includes(catalogQuery.toLowerCase()) ||
//                       pk.kode_paket.toLowerCase().includes(catalogQuery.toLowerCase()),
//                   ).length === 0 ? (
//                     <div className="col-span-full py-10 text-center text-xs text-slate-400">
//                       Belum ada paket bundling aktif.
//                     </div>
//                   ) : (
//                     catalogPaket
//                       .filter(
//                         (pk) =>
//                           !catalogQuery.trim() ||
//                           pk.nama_paket.toLowerCase().includes(catalogQuery.toLowerCase()) ||
//                           pk.kode_paket.toLowerCase().includes(catalogQuery.toLowerCase()),
//                       )
//                       .map((pk) => (
//                         <button
//                           key={pk.kode_paket}
//                           type="button"
//                           onClick={() => {
//                             if (pk.items.length === 0) {
//                               showToast('info', `Paket ${pk.nama_paket} belum memiliki komponen produk.`);
//                               return;
//                             }
//                             for (const comp of pk.items) {
//                               addItem(comp.kode_produk, comp.jumlah, comp.nama_produk || comp.kode_produk);
//                             }
//                             playScanSuccess(muted);
//                             showToast('success', `Paket "${pk.nama_paket}" (${pk.items.length} produk) ditambahkan!`);
//                             if (isDesktop) scanInputRef.current?.focus();
//                           }}
//                           className="w-full rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/60 dark:bg-amber-950/30 hover:border-amber-400 p-3 text-left transition space-y-1.5"
//                         >
//                           <div className="flex items-center justify-between gap-2">
//                             <span className="text-xs font-extrabold text-slate-900 dark:text-white">
//                               {pk.nama_paket}
//                             </span>
//                             {pk.diskon_paket > 0 && (
//                               <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-emerald-600 text-white">
//                                 -{pk.diskon_paket}%
//                               </span>
//                             )}
//                           </div>
//                           <div className="text-[10px] text-slate-500 dark:text-slate-400">
//                             Isi:{' '}
//                             {pk.items.map((i) => `${i.jumlah}x ${i.nama_produk || i.kode_produk}`).join(', ') || '-'}
//                           </div>
//                           <div className="text-xs font-extrabold text-amber-700 dark:text-amber-400 tabular-nums">
//                             {formatCurrency(pk.harga_paket)}
//                           </div>
//                         </button>
//                       ))
//                   )}
//                 </div>
//               ) : (
//                 <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 gap-2.5 items-stretch">
//                   {isCatalogFetching && filteredCatalogProducts.length === 0 ? (
//                     <div className="col-span-full py-10 text-center text-xs text-slate-400">Memuat katalog...</div>
//                   ) : filteredCatalogProducts.length === 0 ? (
//                     <div className="col-span-full py-10 text-center text-xs text-slate-400 space-y-2">
//                       <div>
//                         {catalogPromoOnly
//                           ? 'Tidak ada barang promo yang cocok dengan filter saat ini.'
//                           : 'Produk tidak ditemukan.'}
//                       </div>
//                       {catalogPromoOnly && (
//                         <button
//                           type="button"
//                           onClick={() => {
//                             setCatalogPromoOnly(false);
//                             setCatalogCategory('');
//                             setCatalogQuery('');
//                           }}
//                           className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline"
//                         >
//                           Tampilkan Semua Produk
//                         </button>
//                       )}
//                     </div>
//                   ) : (
//                     filteredCatalogProducts.map((p) => {
//                       const hasStock = p.qty_available !== null && p.qty_available !== undefined;
//                       const stockQty = hasStock ? Number(p.qty_available) : null;
//                       const inCartQty = cartQtyByProduct.get(p.kode_produk) ?? 0;
//                       const stockTone =
//                         stockQty === null
//                           ? ''
//                           : stockQty <= 0
//                             ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
//                             : stockQty <= 5
//                               ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
//                               : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300';
//                       return (
//                         <div
//                           key={p.kode_produk}
//                           role="button"
//                           tabIndex={0}
//                           onClick={() => {
//                             tryAddWithStockCheck(p.kode_produk, 1, p.nama_produk, p.qty_available);
//                             if (isDesktop) scanInputRef.current?.focus();
//                           }}
//                           onKeyDown={(e) => {
//                             if (e.key === 'Enter' || e.key === ' ') {
//                               e.preventDefault();
//                               tryAddWithStockCheck(p.kode_produk, 1, p.nama_produk, p.qty_available);
//                             }
//                           }}
//                           className={`w-full rounded-xl border p-2 text-left transition flex flex-col justify-between gap-2 group cursor-pointer select-none active:scale-[0.98] ${inCartQty > 0
//                             ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40 ring-1 ring-indigo-500/40'
//                             : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 hover:border-indigo-400 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/40'
//                             }`}
//                         >
//                           <div className="relative w-full h-24 shrink-0 overflow-hidden rounded-lg border border-slate-200/70 dark:border-slate-700/70 bg-white dark:bg-slate-900">
//                             <ProductImage
//                               src={p.image_url}
//                               alt={p.nama_produk}
//                               className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
//                             />
//                             {p.promo_badge ? (
//                               <span
//                                 className={`absolute top-1.5 left-1.5 text-[9px] font-extrabold px-1.5 py-0.5 rounded-md shadow-xs ${getPromoBadgeClass(p.promo_badge)}`}
//                               >
//                                 {p.promo_badge}
//                               </span>
//                             ) : p.diskon > 0 ? (
//                               <span className="absolute top-1.5 left-1.5 text-[9px] font-extrabold px-1.5 py-0.5 rounded-md bg-emerald-600 text-white shadow-xs">
//                                 -{p.diskon}%
//                               </span>
//                             ) : null}
//                             {stockQty !== null && (
//                               <span
//                                 className={`absolute top-1.5 right-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded-md shadow-xs tabular-nums ${stockTone}`}
//                               >
//                                 Stok {stockQty}
//                               </span>
//                             )}
//                           </div>
//                           <div className="px-0.5 w-full space-y-1">
//                             <div className="text-xs font-bold leading-snug line-clamp-2 min-h-[2rem]">
//                               {p.nama_produk}
//                             </div>
//                             <div className="text-[10px] font-mono text-slate-400 truncate">
//                               {p.kode_barcode || p.kode_produk}
//                             </div>
//                             <div className="flex items-center justify-between gap-1 pt-0.5">
//                               <span className="text-xs font-extrabold text-indigo-700 dark:text-indigo-400 tabular-nums">
//                                 {formatCurrency(p.harga)}
//                               </span>
//                               {inCartQty > 0 && (
//                                 <div
//                                   className="inline-flex items-center rounded-lg bg-indigo-600 text-white shadow-xs"
//                                   onClick={(e) => e.stopPropagation()}
//                                 >
//                                   <button
//                                     type="button"
//                                     onClick={() => updateQty(p.kode_produk, inCartQty - 1)}
//                                     className="px-1.5 py-1 hover:bg-indigo-700 rounded-l-lg"
//                                     aria-label="Kurangi qty"
//                                   >
//                                     <Minus className="h-3 w-3" />
//                                   </button>
//                                   <span className="px-1.5 text-[11px] font-extrabold tabular-nums">{inCartQty}</span>
//                                   <button
//                                     type="button"
//                                     onClick={() =>
//                                       tryAddWithStockCheck(p.kode_produk, 1, p.nama_produk, p.qty_available)
//                                     }
//                                     className="px-1.5 py-1 hover:bg-indigo-700 rounded-r-lg"
//                                     aria-label="Tambah qty"
//                                   >
//                                     <Plus className="h-3 w-3" />
//                                   </button>
//                                 </div>
//                               )}
//                             </div>
//                           </div>
//                         </div>
//                       );
//                     })
//                   )}
//                 </div>
//               )}
//             </div>
//           </section>
//         )}

//         {/* Center: Scanner + Alerts + Upsell Prompts + Cart + Quick Event & Promo Strip */}
//         {isCartVisible && (
//           <main className="flex-1 flex flex-col min-w-0 p-2.5 sm:p-4 gap-2.5 sm:gap-3 overflow-hidden">
//             {/* Scan Bar */}
//             <form onSubmit={handleScanSubmit} className="flex gap-1.5 sm:gap-2 shrink-0">
//               <div className="relative flex-1 min-w-0">
//                 <Barcode className="h-5 w-5 text-indigo-500 absolute left-3 top-1/2 -translate-y-1/2" />
//                 <input
//                   ref={scanInputRef}
//                   type="text"
//                   autoFocus={isDesktop}
//                   value={scanInput}
//                   onChange={(e) => setScanInput(e.target.value)}
//                   placeholder="Scan barcode / qty*barcode..."
//                   className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-10 pr-3 py-2.5 sm:py-3 text-xs sm:text-sm font-medium shadow-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 dark:focus:ring-indigo-900 outline-none"
//                 />
//               </div>
//               <button
//                 type="button"
//                 onClick={() => setShowCameraScanner(true)}
//                 title="Scan Barcode via Kamera"
//                 className="px-3 py-2.5 sm:py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold shadow-sm flex items-center gap-1.5 shrink-0"
//               >
//                 <Camera className="h-4 w-4" />
//                 <span className="hidden md:inline">Kamera</span>
//               </button>
//               <button
//                 type="button"
//                 onClick={() => setShowProductModal(true)}
//                 className="px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold shadow-sm flex items-center gap-1.5 shrink-0"
//               >
//                 <Search className="h-4 w-4" />
//                 <span className="hidden sm:inline">Cari</span>
//                 <kbd className="hidden xl:inline text-[10px] px-1.5 py-0.5 rounded bg-black/25 font-mono">F3</kbd>
//               </button>
//             </form>

//             {/* Expired Event Guard Banner (Date Inheritance) */}
//             {selectedEventExpired && selectedEvent && (
//               <div className="rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 px-3.5 py-2 text-xs text-amber-900 dark:text-amber-200 shrink-0 flex flex-wrap items-center justify-between gap-2">
//                 <div className="flex items-center gap-2 font-semibold">
//                   <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
//                   <span>
//                     Event <b>{selectedEvent.nama_event}</b> sudah melewati masa berlaku (
//                     {dateSlice(selectedEvent.event_start_date)} s/d {dateSlice(selectedEvent.event_end_date)}). Promo
//                     Event otomatis dinonaktifkan.
//                   </span>
//                 </div>
//                 <button
//                   type="button"
//                   onClick={handleReturnToStoreMode}
//                   className="rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 px-2.5 py-1 text-[11px] font-bold shrink-0"
//                 >
//                   Kembali ke Store
//                 </button>
//               </div>
//             )}
//             {/* Info Sesi Jam (Non-blokir: tetap bisa catat komisi PIC untuk antrean susulan, tapi promo Event hanya aktif di jam sesi) */}
//             {!selectedEventExpired &&
//               selectedEvent &&
//               (selectedEventTimeStatus === 'UPCOMING' || selectedEventTimeStatus === 'ENDED_TODAY') && (
//                 <div className="rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-300 dark:border-sky-800 px-3.5 py-2 text-xs text-sky-900 dark:text-sky-200 shrink-0 flex flex-wrap items-center justify-between gap-2">
//                   <div className="flex items-center gap-2 font-semibold">
//                     <Clock className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
//                     <span>
//                       Sesi <b>{selectedEvent.nama_event}</b> terjadwal jam{' '}
//                       <b className="font-mono">{formatEventTimeSlot(selectedEvent)}</b> (
//                       {selectedEventTimeStatus === 'UPCOMING' ? 'belum dimulai' : 'jam sesi telah lewat'}). Pencatatan
//                       PIC &amp; komisi tetap tersimpan, namun promo Event otomatis hanya aktif pada jam sesi.
//                     </span>
//                   </div>
//                   <button
//                     type="button"
//                     onClick={() => setShowEventModal(true)}
//                     className="rounded-lg bg-sky-600 hover:bg-sky-700 text-white px-2.5 py-1 text-[11px] font-bold shrink-0"
//                   >
//                     Ganti Sesi
//                   </button>
//                 </div>
//               )}
//             {/* Toast Notification */}
//             {toast && (
//               <div
//                 className={`rounded-xl px-4 py-2 text-xs font-semibold shrink-0 flex items-center justify-between border ${toast.type === 'error'
//                   ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
//                   : toast.type === 'success'
//                     ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
//                     : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 border-indigo-200 dark:border-indigo-800'
//                   }`}
//               >
//                 <span>{toast.text}</span>
//               </div>
//             )}

//             {repriceError && (
//               <div className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-4 py-2 text-xs text-rose-700 dark:text-rose-300 shrink-0">
//                 {repriceError}
//               </div>
//             )}

//             {/* Structured Repricing Alerts per README §5 */}
//             {priced?.alerts && priced.alerts.length > 0 && (
//               <div className="space-y-1.5 shrink-0 max-h-24 overflow-y-auto">
//                 {priced.alerts.map((al, idx) => {
//                   const tone =
//                     al.type === 'EMPLOYEE_QUOTA'
//                       ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-200'
//                       : al.type === 'APPLIED' || al.type === 'CART_BENEFIT'
//                         ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
//                         : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200';
//                   return (
//                     <div
//                       key={`${al.type}-${al.kode_produk ?? idx}`}
//                       className={`rounded-xl border px-3.5 py-2 text-xs ${tone}`}
//                     >
//                       <span className="font-bold mr-1.5">[{al.type}]</span>
//                       <span className="font-semibold">{al.title}:</span> <span>{al.message}</span>
//                     </div>
//                   );
//                 })}
//               </div>
//             )}

//             {/* Interactive Upsell / Promo Prompts */}
//             {priced && priced.upsell_prompts.length > 0 && (
//               <div className="space-y-2 shrink-0">
//                 {priced.upsell_prompts.map((prompt, idx) => (
//                   <div
//                     key={`${prompt.type}-${prompt.kode_produk ?? idx}`}
//                     className="rounded-xl bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/50 dark:to-orange-950/50 border border-amber-300 dark:border-amber-800 px-4 py-2.5 flex items-center justify-between gap-3 shadow-xs"
//                   >
//                     <div className="flex items-center gap-2.5 min-w-0">
//                       <Sparkles className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
//                       <div className="min-w-0">
//                         <div className="text-xs font-bold text-amber-900 dark:text-amber-200">{prompt.title}</div>
//                         <div className="text-xs text-amber-800 dark:text-amber-300 truncate">{prompt.message}</div>
//                       </div>
//                     </div>
//                     <button
//                       type="button"
//                       onClick={() => handleUpsellAction(prompt)}
//                       className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 shadow-xs"
//                     >
//                       {prompt.action_label}
//                     </button>
//                   </div>
//                 ))}
//               </div>
//             )}

//             {/* Cart Table + Quick Active Event Bar + Promo Catalog Strip */}
//             <div className="flex-1 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col">
//               <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 font-semibold">
//                 <div className="flex items-center gap-2 flex-wrap">
//                   <span>
//                     KERANJANG BELANJA ({displayItems.length} baris · {totalQty} pcs)
//                   </span>
//                   {hasTwoStageCompounding && (
//                     <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
//                       <Layers className="h-3 w-3" /> Bertingkat 2-Tahap
//                     </span>
//                   )}
//                   {priced?.applied_event_id && (
//                     <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
//                       <CalendarDays className="h-3 w-3" /> Promo Event Aktif
//                     </span>
//                   )}
//                 </div>
//                 {isRepricing && (
//                   <span className="text-indigo-600 dark:text-indigo-400 animate-pulse">
//                     Menghitung promo &amp; harga...
//                   </span>
//                 )}
//               </div>

//               <div className="flex-1 overflow-y-auto">
//                 {displayItems.length === 0 ? (
//                   <div className="h-full flex flex-col items-center justify-center text-slate-400 p-6 sm:p-8 text-center">
//                     <Barcode className="h-12 w-12 mb-3 opacity-30" />
//                     <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
//                       Siap menerima scan barcode
//                     </p>
//                     <p className="text-xs mt-1 max-w-md">
//                       Gunakan tombol <strong>Kamera</strong> di HP/Tablet, scan USB barcode, ketik{' '}
//                       <code className="font-mono bg-slate-100 dark:bg-slate-800 px-1 rounded">qty*barcode</code>, atau
//                       buka tab <strong>Katalog</strong>.
//                     </p>
//                     <div className="mt-4 flex lg:hidden gap-2">
//                       <button
//                         type="button"
//                         onClick={() => setShowCameraScanner(true)}
//                         className="rounded-xl bg-emerald-600 text-white px-4 py-2 text-xs font-bold flex items-center gap-1.5 shadow-sm"
//                       >
//                         <Camera className="h-4 w-4" /> Scan Kamera
//                       </button>
//                       <button
//                         type="button"
//                         onClick={() => setMobileTab('katalog')}
//                         className="rounded-xl bg-indigo-600 text-white px-4 py-2 text-xs font-bold flex items-center gap-1.5 shadow-sm"
//                       >
//                         <LayoutGrid className="h-4 w-4" /> Buka Katalog
//                       </button>
//                     </div>
//                   </div>
//                 ) : (
//                   <>
//                     {/* Phone Touch Cart Cards (< md) */}
//                     <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
//                       {displayItems.map((item) => {
//                         const layerBadge = item.event_id
//                           ? { label: 'EVENT', cls: 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300' }
//                           : item.promotion_id
//                             ? {
//                               label: 'PROMO',
//                               cls: 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300',
//                             }
//                             : item.discount_rule_id
//                               ? {
//                                 label: 'RULE',
//                                 cls: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300',
//                               }
//                               : null;

//                         return (
//                           <div
//                             key={`m-${item.seq}-${item.kode_produk}-${item.is_promo_bonus ? 'bonus' : item.is_split_line ? 'split' : 'paid'}`}
//                             className={`p-3 space-y-2 ${item.is_promo_bonus ? 'bg-emerald-50/70 dark:bg-emerald-950/30' : ''
//                               }`}
//                           >
//                             <div className="flex items-start justify-between gap-2">
//                               <div className="min-w-0">
//                                 <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
//                                   <span>{item.nama_produk}</span>
//                                   {item.is_promo_bonus && (
//                                     <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-600 text-white">
//                                       <Gift className="h-2.5 w-2.5" /> {item.promo_label || 'GRATIS'}
//                                     </span>
//                                   )}
//                                   {item.is_split_line && !item.is_promo_bonus && (
//                                     <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300">
//                                       AUTO-SPLIT
//                                     </span>
//                                   )}
//                                   {!item.is_promo_bonus && layerBadge && (
//                                     <span
//                                       className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full ${layerBadge.cls}`}
//                                     >
//                                       {layerBadge.label}
//                                     </span>
//                                   )}
//                                 </div>
//                                 <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-2 flex-wrap">
//                                   <button
//                                     type="button"
//                                     disabled={item.is_promo_bonus}
//                                     onClick={() => handleRequestPriceOverride(item.kode_produk, item.harga)}
//                                     className="font-semibold hover:underline"
//                                   >
//                                     {item.is_promo_bonus ? 'Rp 0' : formatCurrency(item.harga)}
//                                   </button>
//                                   {!item.is_promo_bonus && (
//                                     <button
//                                       type="button"
//                                       onClick={() => handleRequestManualDiscount(item.kode_produk, item.diskon_persen)}
//                                       className="text-emerald-700 dark:text-emerald-400 font-semibold"
//                                     >
//                                       {item.diskon_persen > 0
//                                         ? `Diskon -${item.diskon_persen}% (${formatCurrency(item.diskon_angka)})`
//                                         : '+ Diskon'}
//                                     </button>
//                                   )}
//                                 </div>
//                                 {item.discount_source && !item.is_promo_bonus && (
//                                   <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-medium truncate">
//                                     {item.discount_source}
//                                   </div>
//                                 )}
//                               </div>
//                               {!item.is_promo_bonus && (
//                                 <button
//                                   type="button"
//                                   onClick={() => removeItem(item.kode_produk)}
//                                   className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600"
//                                 >
//                                   <Trash2 className="h-4 w-4" />
//                                 </button>
//                               )}
//                             </div>
//                             <div className="flex items-center justify-between gap-2">
//                               {item.is_promo_bonus ? (
//                                 <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
//                                   Bonus {item.qty} pcs
//                                 </span>
//                               ) : (
//                                 <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
//                                   <button
//                                     type="button"
//                                     onClick={() => updateQty(item.kode_produk, item.qty - 1)}
//                                     className="p-2 text-slate-700 dark:text-slate-200 active:bg-slate-200 dark:active:bg-slate-700 rounded-l-xl"
//                                   >
//                                     <Minus className="h-3.5 w-3.5" />
//                                   </button>
//                                   <CartQtyInput
//                                     qty={item.qty}
//                                     onCommit={(nextQty) =>
//                                       tryUpdateQtyWithStockCheck(item.kode_produk, nextQty, item.nama_produk)
//                                     }
//                                   />
//                                   <button
//                                     type="button"
//                                     onClick={() =>
//                                       tryUpdateQtyWithStockCheck(item.kode_produk, item.qty + 1, item.nama_produk)
//                                     }
//                                     className="p-2 text-slate-700 dark:text-slate-200 active:bg-slate-200 dark:active:bg-slate-700 rounded-r-xl"
//                                   >
//                                     <Plus className="h-3.5 w-3.5" />
//                                   </button>
//                                 </div>
//                               )}
//                               <div className="text-sm font-extrabold text-slate-900 dark:text-white">
//                                 {formatCurrency(item.total)}
//                               </div>
//                             </div>
//                           </div>
//                         );
//                       })}
//                     </div>

//                     {/* Tablet & Desktop Table (md+) */}
//                     <table className="hidden md:table w-full text-sm">
//                       <thead className="bg-slate-50/90 dark:bg-slate-800/90 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 sticky top-0 border-b border-slate-200 dark:border-slate-800">
//                         <tr>
//                           <th className="py-2.5 pl-4 text-left w-10">#</th>
//                           <th className="py-2.5 text-left">Produk</th>
//                           <th className="py-2.5 text-center w-32">Qty</th>
//                           <th className="py-2.5 text-right w-32">Harga</th>
//                           <th className="py-2.5 text-right w-28">Diskon</th>
//                           <th className="py-2.5 text-right w-36">Subtotal</th>
//                           <th className="py-2.5 pr-4 text-right w-12"></th>
//                         </tr>
//                       </thead>
//                       <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
//                         {displayItems.map((item, idx) => {
//                           const stackedLogs = itemDiscountLogsBySeq.get(item.seq) ?? [];
//                           const layerBadge = item.event_id
//                             ? {
//                               label: 'EVENT',
//                               cls: 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300',
//                             }
//                             : item.promotion_id
//                               ? {
//                                 label: 'PROMO',
//                                 cls: 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300',
//                               }
//                               : item.discount_rule_id
//                                 ? {
//                                   label: 'RULE',
//                                   cls: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300',
//                                 }
//                                 : null;

//                           return (
//                             <tr
//                               key={`${item.seq}-${item.kode_produk}-${item.is_promo_bonus ? 'bonus' : item.is_split_line ? 'split' : 'paid'}`}
//                               onClick={() => setSelectedRowIdx(idx)}
//                               className={`cursor-pointer transition ${selectedRowIdx === idx
//                                 ? 'bg-indigo-50/90 dark:bg-indigo-950/50 ring-1 ring-inset ring-indigo-400/70'
//                                 : item.is_promo_bonus
//                                   ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
//                                   : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
//                                 }`}
//                             >
//                               <td className="py-3 pl-4 text-xs text-slate-400 font-mono">{item.seq}</td>
//                               <td className="py-3 pr-2">
//                                 <div className="font-semibold flex items-center gap-1.5 flex-wrap">
//                                   <span>{item.nama_produk}</span>
//                                   {item.is_promo_bonus && (
//                                     <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-600 text-white">
//                                       <Gift className="h-3 w-3" /> {item.promo_label || 'GRATIS'}
//                                     </span>
//                                   )}
//                                   {item.is_split_line && !item.is_promo_bonus && (
//                                     <span className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
//                                       AUTO-SPLIT KUOTA
//                                     </span>
//                                   )}
//                                   {!item.is_promo_bonus && layerBadge && (
//                                     <span
//                                       className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full ${layerBadge.cls}`}
//                                     >
//                                       {layerBadge.label}
//                                     </span>
//                                   )}
//                                 </div>
//                                 <div className="text-[11px] text-slate-400 font-mono flex items-center gap-2 flex-wrap">
//                                   <span>{item.kode_barcode || item.kode_produk}</span>
//                                   {item.discount_source && !item.is_promo_bonus && (
//                                     <span className="font-sans text-emerald-700 dark:text-emerald-400 font-medium">
//                                       • {item.discount_source}
//                                     </span>
//                                   )}
//                                 </div>
//                                 {stackedLogs.length > 1 && !item.is_promo_bonus && (
//                                   <div className="mt-1 flex flex-wrap gap-1">
//                                     {stackedLogs.map((dl, li) => (
//                                       <span
//                                         key={`${dl.discount_name}-${li}`}
//                                         className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
//                                       >
//                                         P{dl.priority}: {dl.discount_name} (-{formatCurrency(dl.discount_amount)})
//                                       </span>
//                                     ))}
//                                   </div>
//                                 )}
//                               </td>
//                               <td className="py-3 text-center">
//                                 {item.is_promo_bonus ? (
//                                   <span className="font-bold text-emerald-700 dark:text-emerald-400">{item.qty}</span>
//                                 ) : (
//                                   <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
//                                     <button
//                                       type="button"
//                                       onClick={() => updateQty(item.kode_produk, item.qty - 1)}
//                                       className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
//                                     >
//                                       <Minus className="h-3.5 w-3.5" />
//                                     </button>
//                                     <CartQtyInput
//                                       qty={item.qty}
//                                       inputRef={(el) => {
//                                         qtyInputRefs.current[item.kode_produk] = el;
//                                       }}
//                                       onCommit={(nextQty) =>
//                                         tryUpdateQtyWithStockCheck(item.kode_produk, nextQty, item.nama_produk)
//                                       }
//                                     />
//                                     <button
//                                       type="button"
//                                       onClick={() =>
//                                         tryUpdateQtyWithStockCheck(item.kode_produk, item.qty + 1, item.nama_produk)
//                                       }
//                                       className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
//                                     >
//                                       <Plus className="h-3.5 w-3.5" />
//                                     </button>
//                                   </div>
//                                 )}
//                               </td>
//                               <td className="py-3 text-right">
//                                 {item.is_promo_bonus ? (
//                                   <span className="text-emerald-700 dark:text-emerald-400 font-semibold">Rp 0</span>
//                                 ) : (
//                                   <button
//                                     type="button"
//                                     onClick={() => handleRequestPriceOverride(item.kode_produk, item.harga)}
//                                     title="Klik untuk override harga (butuh izin / PIN Supervisor)"
//                                     className="hover:underline font-medium"
//                                   >
//                                     {formatCurrency(item.harga)}
//                                   </button>
//                                 )}
//                               </td>
//                               <td className="py-3 text-right">
//                                 {item.is_promo_bonus ? (
//                                   <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">100%</span>
//                                 ) : (
//                                   <button
//                                     type="button"
//                                     onClick={() => handleRequestManualDiscount(item.kode_produk, item.diskon_persen)}
//                                     title="Klik untuk ubah diskon manual item (butuh izin / PIN Supervisor)"
//                                     className="inline-flex flex-col items-end text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
//                                   >
//                                     <span>
//                                       {item.diskon_persen > 0 ? (
//                                         `${item.diskon_persen}%`
//                                       ) : (
//                                         <Percent className="h-3 w-3 opacity-40" />
//                                       )}
//                                     </span>
//                                     {item.diskon_angka > 0 && (
//                                       <span className="text-[10px] font-normal opacity-85">
//                                         -{formatCurrency(item.diskon_angka)}
//                                       </span>
//                                     )}
//                                   </button>
//                                 )}
//                               </td>
//                               <td className="py-3 text-right font-bold">{formatCurrency(item.total)}</td>
//                               <td className="py-3 pr-4 text-right">
//                                 {!item.is_promo_bonus && (
//                                   <button
//                                     type="button"
//                                     onClick={() => removeItem(item.kode_produk)}
//                                     className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
//                                   >
//                                     <Trash2 className="h-4 w-4" />
//                                   </button>
//                                 )}
//                               </td>
//                             </tr>
//                           );
//                         })}
//                       </tbody>
//                     </table>
//                   </>
//                 )}
//               </div>

//               {/* Quick Bar: Event Sedang Berlangsung (diurutkan LIVE teratas + label Jam Sesi) */}
//               {activeEvents.length > 0 && (
//                 <div className="border-t border-slate-200 dark:border-slate-800 bg-amber-50/70 dark:bg-amber-950/20 px-3.5 py-2 shrink-0">
//                   <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
//                     <span className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wide text-amber-700 dark:text-amber-400 shrink-0">
//                       <CalendarDays className="h-3.5 w-3.5" />
//                       Event Aktif:
//                     </span>

//                     {activeEvents.slice(0, 6).map((ev) => {
//                       const isPicked = isEventMode && eventCode === ev.kode_event;
//                       const start = dateSlice(ev.event_start_date);
//                       const end = dateSlice(ev.event_end_date);
//                       const slot = formatEventTimeSlot(ev);
//                       const timeStatus = getEventTimeStatus(ev, currentHHMM);
//                       const isTimed = ev.is_all_day === false;

//                       return (
//                         <button
//                           key={ev.event_id}
//                           type="button"
//                           onClick={() => handleQuickSelectEvent(ev)}
//                           title={
//                             isPicked
//                               ? 'Klik untuk batal & kembali ke Store'
//                               : `Klik untuk tautkan transaksi ke ${ev.nama_event} • Sesi: ${slot}${start ? ` (${start} s/d ${end || start})` : ''}${ev.pic_name ? ` • PIC: ${ev.pic_name}` : ''}`
//                           }
//                           className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold border transition shrink-0 ${isPicked
//                             ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-xs'
//                             : timeStatus === 'LIVE'
//                               ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border-emerald-400/80 dark:border-emerald-700 hover:bg-emerald-50/60 dark:hover:bg-emerald-950/40'
//                               : 'bg-white/75 dark:bg-slate-900/75 text-slate-500 dark:text-slate-400 border-slate-300/80 dark:border-slate-700 hover:border-amber-400'
//                             }`}
//                         >
//                           {isPicked ? (
//                             <Check className="h-3 w-3 shrink-0" />
//                           ) : timeStatus === 'LIVE' ? (
//                             <span
//                               className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0"
//                               title="Sedang berlangsung (LIVE)"
//                             />
//                           ) : null}

//                           <span className="max-w-[165px] truncate">{ev.nama_event}</span>

//                           {isTimed && (
//                             <span
//                               className={`text-[9px] px-1.5 py-0.2 rounded font-mono font-extrabold ${isPicked
//                                 ? 'bg-slate-950/20 text-slate-950'
//                                 : timeStatus === 'LIVE'
//                                   ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
//                                   : timeStatus === 'UPCOMING'
//                                     ? 'bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300'
//                                     : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
//                                 }`}
//                             >
//                               {slot}
//                             </span>
//                           )}

//                           {ev.promotion_name && (
//                             <span
//                               className={`text-[9px] px-1.5 py-0.2 rounded font-extrabold ${isPicked
//                                 ? 'bg-slate-950/20 text-slate-950'
//                                 : 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
//                                 }`}
//                             >
//                               PROMO
//                             </span>
//                           )}
//                           {isPicked && <X className="h-3 w-3 ml-0.5 opacity-80" />}
//                         </button>
//                       );
//                     })}

//                     <button
//                       type="button"
//                       onClick={() => setShowEventModal(true)}
//                       className="ml-auto inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 shrink-0 transition"
//                     >
//                       {activeEvents.length > 6 ? `Semua (${activeEvents.length})` : 'Cari Event'}
//                     </button>
//                   </div>
//                 </div>
//               )}

//               {/* Strip Katalog Barang Promo Spesial Hari Ini */}
//               <PromoCatalogStrip
//                 kodeCabang={kodeCabang}
//                 cartProductCodes={cartProductCodes}
//                 onAddPromoProduct={(promoItem: PromoCatalogItem) => {
//                   tryAddWithStockCheck(
//                     promoItem.kode_produk,
//                     1,
//                     promoItem.nama_produk,
//                     promoItem.qty_available,
//                   );
//                   if (isDesktop) scanInputRef.current?.focus();
//                 }}
//               />
//             </div>
//           </main>
//         )}

//         {/* Right Sidebar: Customer, Promo/Event, Notes, Totals & Checkout (Desktop Always | Mobile 'detail' Tab) */}
//         {(isDesktop || mobileTab === 'detail') && (
//           <aside className="w-full lg:w-[340px] xl:w-[390px] bg-white dark:bg-slate-900 lg:border-l border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 flex flex-col gap-3 shrink-0 overflow-y-auto">
//             {/* CRM Member & Pelanggan Card ("Ibu/Bapak sudah jadi member?") */}
//             <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-800/50 space-y-2">
//               <div className="flex items-center justify-between gap-2">
//                 <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
//                   <Users className="h-3.5 w-3.5 text-emerald-500" /> Member / CRM
//                 </span>
//                 <div className="flex items-center gap-1.5">
//                   <button
//                     type="button"
//                     onClick={() => setCustomerModalMode('search')}
//                     className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 px-2 py-1 text-[11px] font-bold transition"
//                   >
//                     <Phone className="h-3 w-3" /> Cari Telp (F6)
//                   </button>
//                   <button
//                     type="button"
//                     onClick={() => setCustomerModalMode('register')}
//                     title="Daftar cepat pelanggan baru sebagai Member CRM"
//                     className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-1 text-[11px] font-bold transition"
//                   >
//                     <UserPlus className="h-3 w-3" /> Daftar
//                   </button>
//                 </div>
//               </div>

//               {customer ? (
//                 <div className="rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70 p-2.5 flex items-start justify-between gap-2">
//                   <div className="min-w-0">
//                     <div className="font-bold text-xs text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
//                       <span className="truncate">{customer.nama_customer}</span>
//                       {(customer.is_member || customer.membership_active) && (
//                         <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
//                           <Award className="h-3 w-3" />
//                           {customer.membership_name || 'Member'}
//                         </span>
//                       )}
//                       {customer.is_employee && (
//                         <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300">
//                           Karyawan
//                         </span>
//                       )}
//                     </div>
//                     <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5 truncate">
//                       {customer.kode_customer}
//                       {customer.telepon_customer ? ` • ${customer.telepon_customer}` : ''}
//                     </div>
//                     <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold mt-0.5">
//                       Poin: {customer.total_points}
//                       {customer.cashback_balance > 0
//                         ? ` • Cashback: ${formatCurrency(customer.cashback_balance)}`
//                         : ''}
//                     </div>
//                   </div>
//                   <button
//                     type="button"
//                     onClick={() => setCustomer(null)}
//                     className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline shrink-0"
//                   >
//                     Umum
//                   </button>
//                 </div>
//               ) : (
//                 <button
//                   type="button"
//                   onClick={() => setCustomerModalMode('search')}
//                   className="w-full rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-400 bg-white/70 dark:bg-slate-900/50 px-3 py-2 text-left transition"
//                 >
//                   <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
//                     Pelanggan Umum (<span className="font-mono">0.00.0000</span>)
//                   </div>
//                   <div className="text-[10px] text-slate-500 dark:text-slate-400">
//                     Tanyakan &ldquo;Sudah jadi member?&rdquo; — klik untuk cari No. HP atau daftar cepat
//                   </div>
//                 </button>
//               )}
//             </div>

//             {/* Tipe Penjualan (Default: Store | Optional: Event + PIC + Promo Event) */}
//             <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3 space-y-2.5">
//               <div>
//                 <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center justify-between mb-1.5">
//                   <span className="inline-flex items-center gap-1">
//                     <CalendarDays className="h-3.5 w-3.5 text-amber-500" /> Tipe Penjualan
//                   </span>
//                   <span className="text-[10px] font-mono text-slate-400">
//                     {isEventMode ? 'Mode Event' : 'Default: Store'}
//                   </span>
//                 </label>
//                 <div className="grid grid-cols-3 gap-1.5">
//                   {salesTypes.map((st) => {
//                     const active = salesTypeId === st.id;
//                     return (
//                       <button
//                         key={st.id}
//                         type="button"
//                         onClick={() => {
//                           setSalesType(st.id, st.name, st.is_event);
//                           if (st.is_event && !selectedEvent) {
//                             setShowEventModal(true);
//                           }
//                         }}
//                         className={`rounded-lg py-1.5 px-2 text-xs font-bold border transition ${active
//                           ? st.is_event
//                             ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm'
//                             : 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
//                           : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
//                           }`}
//                       >
//                         {st.name}
//                       </button>
//                     );
//                   })}
//                 </div>
//               </div>

//               {/* Event, PIC Event & Promo Event Panel (visible when Tipe Penjualan = Event/Pameran) */}
//               {isEventMode && (
//                 <div
//                   className={`rounded-xl border p-2.5 space-y-2 ${selectedEventExpired
//                     ? 'border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/25'
//                     : 'border-amber-300 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/25'
//                     }`}
//                 >
//                   <div className="flex items-center justify-between gap-2">
//                     <div className="min-w-0">
//                       <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
//                         <span>Event Aktif</span>
//                         {selectedEventExpired && (
//                           <span className="px-1.5 py-0.2 rounded bg-rose-600 text-white text-[9px]">BERAKHIR</span>
//                         )}
//                       </div>
//                       {selectedEvent ? (
//                         <>
//                           <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
//                             {selectedEvent.nama_event}{' '}
//                             <span className="font-mono text-[10px] text-amber-700 dark:text-amber-400">
//                               ({selectedEvent.kode_event})
//                             </span>
//                           </div>
//                           {(selectedEvent.event_start_date || selectedEvent.event_end_date) && (
//                             <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
//                               Berlaku: {dateSlice(selectedEvent.event_start_date) || '-'} s/d{' '}
//                               {dateSlice(selectedEvent.event_end_date) || '-'}
//                             </div>
//                           )}
//                         </>
//                       ) : (
//                         <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
//                           Belum pilih event — klik Pilih Event
//                         </div>
//                       )}
//                     </div>
//                     <button
//                       type="button"
//                       onClick={() => setShowEventModal(true)}
//                       className="rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-[11px] px-2.5 py-1.5 shrink-0 transition"
//                     >
//                       {selectedEvent ? 'Ganti' : 'Pilih Event'}
//                     </button>
//                   </div>
//                   <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5 flex-wrap">
//                     <span>Event Aktif</span>
//                     {selectedEventExpired ? (
//                       <span className="px-1.5 py-0.2 rounded bg-rose-600 text-white text-[9px]">
//                         {selectedEventDeactivated ? 'DIBATALKAN' : 'BERAKHIR'}
//                       </span>
//                     ) : selectedEventTimeStatus === 'LIVE' ? (
//                       <span className="px-1.5 py-0.2 rounded bg-emerald-600 text-white text-[9px]">LIVE</span>
//                     ) : selectedEventTimeStatus === 'UPCOMING' ? (
//                       <span className="px-1.5 py-0.2 rounded bg-sky-600 text-white text-[9px]">AKAN MULAI</span>
//                     ) : selectedEventTimeStatus === 'ENDED_TODAY' ? (
//                       <span className="px-1.5 py-0.2 rounded bg-slate-600 text-white text-[9px]">SESI LEWAT</span>
//                     ) : null}
//                   </div>
//                   {selectedEvent ? (
//                     <>
//                       <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
//                         {selectedEvent.nama_event}{' '}
//                         <span className="font-mono text-[10px] text-amber-700 dark:text-amber-400">
//                           ({selectedEvent.kode_event})
//                         </span>
//                       </div>
//                       <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2">
//                         {(selectedEvent.event_start_date || selectedEvent.event_end_date) && (
//                           <span>
//                             {dateSlice(selectedEvent.event_start_date) || '-'} s/d{' '}
//                             {dateSlice(selectedEvent.event_end_date) || '-'}
//                           </span>
//                         )}
//                         <span className="font-sans font-bold text-amber-700 dark:text-amber-300">
//                           • Sesi: {formatEventTimeSlot(selectedEvent)}
//                         </span>
//                       </div>
//                     </>
//                   ) : (
//                     <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
//                       Belum pilih event — klik Pilih Event
//                     </div>
//                   )}
//                   {/* PIC Event selector (auto-filled from t_event -> t_sales, overridable) */}
//                   <div>
//                     <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
//                       PIC Event (<span className="font-mono">t_sales</span>)
//                     </label>
//                     <select
//                       value={picEventId ?? ''}
//                       onChange={(e) => {
//                         const val = Number(e.target.value);
//                         const picked = activePics.find((p) => p.sales_id === val);
//                         setPicEvent(picked ? picked.sales_id : null, picked ? picked.nama_pic : '');
//                       }}
//                       className="w-full rounded-lg border border-amber-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold"
//                     >
//                       <option value="">{picEventName ? picEventName : '-- Pilih PIC Event --'}</option>
//                       {activePics.map((pic) => (
//                         <option key={pic.sales_id} value={pic.sales_id}>
//                           {pic.nama_pic} ({pic.kode_customer})
//                           {pic.pic_type ? ` • ${pic.pic_type}` : ''}
//                           {pic.assigned_area ? ` — ${pic.assigned_area}` : ''}
//                         </option>
//                       ))}
//                     </select>
//                   </div>

//                   {selectedEvent?.promotion_name && !selectedEventExpired && (
//                     <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-2.5 py-1.5 text-[11px] text-emerald-800 dark:text-emerald-300 font-semibold flex items-center gap-1.5">
//                       <Sparkles className="h-3.5 w-3.5 shrink-0" />
//                       Promo Event: {selectedEvent.promotion_name}
//                     </div>
//                   )}
//                 </div>
//               )}

//               {/* Promo Voucher Code (always accessible for Store & Event) */}
//               <div>
//                 <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
//                   <Tag className="h-3 w-3" /> Kode Promo / Voucher
//                 </label>
//                 <div className="relative">
//                   <input
//                     type="text"
//                     list="pos-active-promos"
//                     value={promoCode}
//                     onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
//                     placeholder="Ketik / pilih kode promo..."
//                     className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-2.5 pr-7 py-1.5 text-xs font-mono uppercase focus:border-indigo-500 outline-none"
//                   />
//                   {promoCode && (
//                     <button
//                       type="button"
//                       onClick={() => setPromoCode('')}
//                       title="Hapus kode promo"
//                       className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-500"
//                     >
//                       <X className="h-3.5 w-3.5" />
//                     </button>
//                   )}
//                 </div>
//                 {activePromos.length > 0 && (
//                   <datalist id="pos-active-promos">
//                     {activePromos
//                       .filter((p) => p.code)
//                       .map((p) => (
//                         <option key={`${p.source}-${p.id}`} value={p.code}>
//                           {p.name}
//                         </option>
//                       ))}
//                   </datalist>
//                 )}
//               </div>

//               <div className="flex items-center justify-between pt-0.5">
//                 <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
//                   <input
//                     type="checkbox"
//                     checked={isEmployee}
//                     onChange={(e) => setIsEmployee(e.target.checked)}
//                     className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
//                   />
//                   <UserCheck className="h-3.5 w-3.5 text-indigo-500" />
//                   Karyawan 40%/30% (F7)
//                 </label>
//                 {isEmployee && (
//                   <div className="flex items-center gap-1">
//                     <input
//                       type="number"
//                       min="0"
//                       max="100"
//                       value={employeeDiscountPercent}
//                       onChange={(e) => setEmployeeDiscountPercent(Number(e.target.value) || 0)}
//                       placeholder="40"
//                       className="w-12 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-1 text-xs text-right tabular-nums"
//                     />
//                     <span className="text-xs text-slate-400">%</span>
//                   </div>
//                 )}
//               </div>

//               <div>
//                 <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
//                   <StickyNote className="h-3 w-3" /> Catatan Faktur
//                 </label>
//                 <input
//                   type="text"
//                   value={notes}
//                   onChange={(e) => setNotes(e.target.value)}
//                   placeholder="Catatan opsional..."
//                   className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs focus:border-indigo-500 outline-none"
//                 />
//               </div>
//             </div>

//             {/* Totals Summary Card (2-Stage Compounding: Tahap 1 Item -> Tahap 2 Invoice Member) */}
//             <div className="rounded-2xl bg-slate-900 dark:bg-slate-950 text-white p-4 space-y-1.5 tabular-nums mt-auto border border-slate-800">
//               <div className="flex justify-between text-xs text-slate-300">
//                 <span>Subtotal Awal</span>
//                 <span>{formatCurrency(priced?.subtotal ?? 0)}</span>
//               </div>

//               {/* Tahap 1: Diskon Item / Produk */}
//               {(priced?.item_discount_total ?? 0) > 0 && (
//                 <div className="flex justify-between text-xs text-emerald-400">
//                   <span>Diskon Produk (Tahap 1)</span>
//                   <span>-{formatCurrency(priced?.item_discount_total ?? 0)}</span>
//                 </div>
//               )}

//               {/* Subtotal Antara saat terjadi Compounding 2 Tahap */}
//               {hasTwoStageCompounding && (
//                 <div className="flex justify-between text-[11px] text-slate-400 border-t border-slate-800 pt-1">
//                   <span>Subtotal Setelah Item</span>
//                   <span>{formatCurrency(subtotalAfterItemDiscount)}</span>
//                 </div>
//               )}

//               {/* Tahap 2: Rincian Diskon Invoice / Tambahan Member / Voucher */}
//               {invoiceDiscountLogs.length > 0 ? (
//                 <div className="space-y-1">
//                   {invoiceDiscountLogs.map((dl, i) => (
//                     <div
//                       key={`${dl.discount_name}-${dl.discount_id ?? dl.promotion_id ?? i}`}
//                       title={`Dihitung bertingkat dari dasar ${formatCurrency(dl.base_amount)}`}
//                       className="flex justify-between gap-2 text-xs text-amber-300"
//                     >
//                       <span className="truncate flex items-center gap-1">
//                         <Layers className="h-3 w-3 shrink-0 opacity-80" />
//                         <span className="truncate">{dl.discount_name}</span>
//                       </span>
//                       <span className="shrink-0 font-semibold">-{formatCurrency(dl.discount_amount)}</span>
//                     </div>
//                   ))}
//                 </div>
//               ) : (
//                 (priced?.cart_discount_total ?? 0) > 0 && (
//                   <div className="flex justify-between text-xs text-amber-300">
//                     <span>Diskon Invoice / Member (Tahap 2)</span>
//                     <span>-{formatCurrency(priced?.cart_discount_total ?? 0)}</span>
//                   </div>
//                 )
//               )}

//               <div className="flex items-center justify-between text-xs pt-0.5">
//                 <span className="text-slate-400">Diskon Nota Global</span>
//                 <button
//                   type="button"
//                   disabled={lines.length === 0}
//                   onClick={handleOpenGlobalDiscount}
//                   className="text-[11px] font-bold text-amber-300 hover:underline disabled:opacity-40"
//                 >
//                   {globalDiscountPercent > 0
//                     ? `${globalDiscountPercent}% (Ubah)`
//                     : globalDiscountAmount > 0
//                       ? `${formatCurrency(globalDiscountAmount)} (Ubah)`
//                       : '+ Atur (PIN)'}
//                 </button>
//               </div>

//               {(priced?.service_charge ?? 0) > 0 && (
//                 <div className="flex justify-between text-xs text-slate-300">
//                   <span>Service Charge</span>
//                   <span>{formatCurrency(priced?.service_charge ?? 0)}</span>
//                 </div>
//               )}
//               {(priced?.tax_amount ?? 0) > 0 && (
//                 <div className="flex justify-between text-xs text-slate-300">
//                   <span>Pajak</span>
//                   <span>{formatCurrency(priced?.tax_amount ?? 0)}</span>
//                 </div>
//               )}
//               {(priced?.rounding_amount ?? 0) !== 0 && (
//                 <div className="flex justify-between text-xs text-slate-400">
//                   <span>Pembulatan</span>
//                   <span>{formatCurrency(priced?.rounding_amount ?? 0)}</span>
//                 </div>
//               )}

//               <div className="border-t border-slate-700 pt-2.5 mt-2">
//                 <div className="flex items-baseline justify-between">
//                   <span className="text-xs uppercase tracking-wider text-slate-400 font-semibold">Grand Total</span>
//                   <span className="text-3xl font-extrabold tracking-tight text-white">
//                     {formatCurrency(priced?.grand_total ?? 0)}
//                   </span>
//                 </div>
//                 {(priced?.total_saved ?? 0) > 0 && (
//                   <div className="text-right text-xs text-emerald-400 font-semibold mt-1">
//                     Pelanggan hemat {formatCurrency(priced?.total_saved ?? 0)}
//                   </div>
//                 )}
//               </div>
//             </div>

//             {/* Quick Action Buttons */}
//             <div className="grid grid-cols-3 gap-2">
//               <button
//                 type="button"
//                 onClick={() => void handleHoldTransaction()}
//                 disabled={lines.length === 0}
//                 className="rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 py-2 text-xs font-semibold flex items-center justify-center gap-1"
//               >
//                 <PauseCircle className="h-3.5 w-3.5 text-amber-500" />
//                 Hold (F8)
//               </button>
//               <button
//                 type="button"
//                 onClick={() => setShowHoldRecallModal(true)}
//                 className="rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 py-2 text-xs font-semibold flex items-center justify-center gap-1"
//               >
//                 <Clock className="h-3.5 w-3.5 text-indigo-500" />
//                 Recall (F9)
//                 {heldCount > 0 && (
//                   <span className="px-1.5 py-0.2 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
//                     {heldCount}
//                   </span>
//                 )}
//               </button>
//               <button
//                 type="button"
//                 onClick={() => void handleKickDrawer()}
//                 className="rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 py-2 text-xs font-semibold flex items-center justify-center gap-1"
//               >
//                 <Wallet className="h-3.5 w-3.5 text-emerald-500" />
//                 Laci
//               </button>
//             </div>

//             <button
//               type="button"
//               disabled={!priced || priced.items.length === 0 || isRepricing}
//               onClick={handleOpenCheckout}
//               className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white py-3.5 text-base font-extrabold shadow-lg transition flex items-center justify-center gap-2"
//             >
//               <CreditCard className="h-5 w-5" />
//               BAYAR SEKARANG (F12)
//             </button>
//           </aside>
//         )}
//       </div>

//       {/* Mobile & Tablet Sticky Checkout Bar + 3-Tab Bottom Navigation (< lg) */}
//       <div className="lg:hidden bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shrink-0 pb-safe">
//         {displayItems.length > 0 && (
//           <div className="px-3 py-2 bg-slate-900 text-white flex items-center justify-between gap-3 border-b border-slate-800">
//             <div className="min-w-0 tabular-nums">
//               <div className="text-[10px] text-slate-400">
//                 {totalQty} pcs {customer ? `• ${customer.nama_customer}` : ''}
//                 {(priced?.total_saved ?? 0) > 0 ? ` • Hemat ${formatCurrency(priced?.total_saved ?? 0)}` : ''}
//               </div>
//               <div className="text-lg font-extrabold leading-tight truncate">
//                 {formatCurrency(priced?.grand_total ?? 0)}
//               </div>
//             </div>
//             <button
//               type="button"
//               disabled={!priced || priced.items.length === 0 || isRepricing}
//               onClick={handleOpenCheckout}
//               className="rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 disabled:opacity-40 text-slate-950 px-5 py-2.5 text-sm font-extrabold flex items-center gap-1.5 shadow shrink-0"
//             >
//               <CreditCard className="h-4 w-4" />
//               BAYAR
//             </button>
//           </div>
//         )}

//         <div className={`grid ${isTablet ? 'grid-cols-2' : 'grid-cols-3'} text-[11px] font-bold`}>
//           {!isTablet && (
//             <button
//               type="button"
//               onClick={() => setMobileTab('katalog')}
//               className={`py-2.5 flex flex-col items-center justify-center gap-0.5 transition ${mobileTab === 'katalog'
//                 ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50/60 dark:bg-indigo-950/30'
//                 : 'text-slate-500 dark:text-slate-400'
//                 }`}
//             >
//               <LayoutGrid className="h-4 w-4" />
//               <span>Katalog</span>
//             </button>
//           )}
//           <button
//             type="button"
//             onClick={() => setMobileTab('keranjang')}
//             className={`py-2.5 flex flex-col items-center justify-center gap-0.5 relative transition ${(isTablet ? mobileTab !== 'detail' : mobileTab === 'keranjang')
//               ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50/60 dark:bg-indigo-950/30'
//               : 'text-slate-500 dark:text-slate-400'
//               }`}
//           >
//             <div className="relative">
//               <ShoppingCart className="h-4 w-4" />
//               {totalQty > 0 && (
//                 <span className="absolute -top-1.5 -right-3 px-1.5 rounded-full bg-emerald-600 text-white text-[9px] font-extrabold tabular-nums">
//                   {totalQty}
//                 </span>
//               )}
//             </div>
//             <span>{isTablet ? 'Kasir & Katalog' : 'Keranjang'}</span>
//           </button>
//           <button
//             type="button"
//             onClick={() => setMobileTab('detail')}
//             className={`py-2.5 flex flex-col items-center justify-center gap-0.5 relative transition ${mobileTab === 'detail'
//               ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50/60 dark:bg-indigo-950/30'
//               : 'text-slate-500 dark:text-slate-400'
//               }`}
//           >
//             <div className="relative">
//               <Users className="h-4 w-4" />
//               {(customer || isEventMode || promoCode || heldCount > 0) && (
//                 <span className="absolute -top-0.5 -right-1.5 h-2 w-2 rounded-full bg-amber-500" />
//               )}
//             </div>
//             <span>Member &amp; Promo</span>
//           </button>
//         </div>
//       </div>

//       {/* Shortcut Legend Footer (Desktop Only) */}
//       <footer className="hidden lg:flex h-8 bg-slate-200/90 dark:bg-slate-900 border-t border-slate-300 dark:border-slate-800 px-4 items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 shrink-0">
//         <div className="flex items-center gap-3 overflow-x-auto">
//           <span>
//             <kbd className="font-mono font-bold">F2</kbd> Scan
//           </span>
//           <span>
//             <kbd className="font-mono font-bold">F3</kbd> Cari Produk
//           </span>
//           <span>
//             <kbd className="font-mono font-bold">F4</kbd> Riwayat
//           </span>
//           <span>
//             <kbd className="font-mono font-bold">F6</kbd> Member
//           </span>
//           <span>
//             <kbd className="font-mono font-bold">F7</kbd> Karyawan
//           </span>
//           <span>
//             <kbd className="font-mono font-bold">F8</kbd> Hold
//           </span>
//           <span>
//             <kbd className="font-mono font-bold">F9</kbd> Recall
//           </span>
//           <span>
//             <kbd className="font-mono font-bold">F10</kbd> Shift
//           </span>
//           <span>
//             <kbd className="font-mono font-bold">F11</kbd> Display
//           </span>
//           <span>
//             <kbd className="font-mono font-bold">F12</kbd> Bayar
//           </span>
//           <span>
//             <kbd className="font-mono font-bold">↑↓/Q/Del</kbd> Baris
//           </span>
//           <span>
//             <kbd className="font-mono font-bold">Ctrl+K</kbd> Menu Cepat
//           </span>
//         </div>
//         <button
//           type="button"
//           onClick={() => {
//             clearCart();
//             setSelectedRowIdx(null);
//             void posApi
//               .repriceCart({
//                 kode_pameran: kodePameran,
//                 kode_cabang: kodeCabang,
//                 terminal_id: terminalId,
//                 cust_kode: '',
//                 is_employee: false,
//                 employee_discount_percent: 0,
//                 event_code: '',
//                 promo_code: '',
//                 items: [],
//               })
//               .catch(() => { });
//           }}
//           className="text-rose-600 dark:text-rose-400 hover:underline font-semibold shrink-0 ml-2"
//         >
//           Reset Keranjang
//         </button>
//       </footer>

//       {/* Lazy-Loaded Modals */}
//       <Suspense fallback={null}>
//         {showCameraScanner && (
//           <CameraBarcodeModal
//             onDetected={(code) => void handleScanCode(code)}
//             onClose={() => setShowCameraScanner(false)}
//           />
//         )}

//         {showMobilePrintModal && <MobilePrintConfigModal onClose={() => setShowMobilePrintModal(false)} />}

//         {showMobileMenuSheet && (
//           <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-end justify-center lg:hidden">
//             <div className="w-full bg-white dark:bg-slate-900 rounded-t-3xl border-t border-slate-200 dark:border-slate-800 p-4 space-y-3 pb-safe max-h-[85dvh] overflow-y-auto">
//               <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
//                 <div>
//                   <div className="text-sm font-bold text-slate-900 dark:text-white">{user?.user_name}</div>
//                   <div className="text-[11px] text-slate-500 dark:text-slate-400">
//                     {role?.role_name ?? 'Kasir'} • Terminal {terminalId}
//                   </div>
//                 </div>
//                 <button
//                   type="button"
//                   onClick={() => setShowMobileMenuSheet(false)}
//                   className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
//                 >
//                   <X className="h-4 w-4" />
//                 </button>
//               </div>

//               {accessiblePameran.length > 0 && (
//                 <div>
//                   <label className="block text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
//                     Lokasi Pameran Aktif
//                   </label>
//                   <select
//                     value={activePameran?.kode_pameran ?? ''}
//                     onChange={(e) => {
//                       const found = accessiblePameran.find((p) => p.kode_pameran === e.target.value) ?? null;
//                       setActivePameran(found);
//                     }}
//                     className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold"
//                   >
//                     <option value="">Tanpa Pameran</option>
//                     {accessiblePameran.map((p) => (
//                       <option key={p.kode_pameran} value={p.kode_pameran}>
//                         {p.kode_pameran} — {p.nama_pameran}
//                       </option>
//                     ))}
//                   </select>
//                 </div>
//               )}

//               <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
//                 <button
//                   type="button"
//                   onClick={() => {
//                     setShowMobileMenuSheet(false);
//                     setShowShiftHistoryModal(true);
//                   }}
//                   className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2"
//                 >
//                   <ReceiptText className="h-4 w-4 text-indigo-500" /> Riwayat Shift
//                 </button>
//                 <button
//                   type="button"
//                   disabled={!lastReceipt}
//                   onClick={() => {
//                     setShowMobileMenuSheet(false);
//                     void handleReprintLast();
//                   }}
//                   className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2 disabled:opacity-40"
//                 >
//                   <Printer className="h-4 w-4 text-emerald-500" /> Cetak Ulang
//                 </button>
//                 <button
//                   type="button"
//                   onClick={() => {
//                     setShowMobileMenuSheet(false);
//                     setShowMobilePrintModal(true);
//                   }}
//                   className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2"
//                 >
//                   <Bluetooth className="h-4 w-4 text-sky-500" /> Printer BT / LAN
//                 </button>
//                 <button
//                   type="button"
//                   onClick={() => {
//                     setShowMobileMenuSheet(false);
//                     setSessionModalMode(sessionInfo?.has_active_session ? 'close' : 'open');
//                   }}
//                   className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2"
//                 >
//                   <Wallet className="h-4 w-4 text-amber-500" />{' '}
//                   {sessionInfo?.has_active_session ? 'Shift / Kas' : 'Buka Shift'}
//                 </button>
//                 <button
//                   type="button"
//                   onClick={() => {
//                     setShowMobileMenuSheet(false);
//                     setShowHoldRecallModal(true);
//                   }}
//                   className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2"
//                 >
//                   <Clock className="h-4 w-4 text-indigo-500" /> Recall Hold ({heldCount})
//                 </button>
//                 <button
//                   type="button"
//                   onClick={() => setMuted((v) => !v)}
//                   className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2"
//                 >
//                   {muted ? (
//                     <VolumeX className="h-4 w-4 text-rose-500" />
//                   ) : (
//                     <Volume2 className="h-4 w-4 text-emerald-500" />
//                   )}
//                   {muted ? 'Suara Mati' : 'Suara Aktif'}
//                 </button>
//                 <button
//                   type="button"
//                   onClick={() => {
//                     setShowMobileMenuSheet(false);
//                     handleOpenCustomerDisplay();
//                   }}
//                   className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2"
//                 >
//                   <Monitor className="h-4 w-4 text-indigo-500" /> Buka Display
//                 </button>
//                 {showBackofficeShortcut && (
//                   <button
//                     type="button"
//                     onClick={() => {
//                       setShowMobileMenuSheet(false);
//                       navigate('/backoffice');
//                     }}
//                     className="rounded-xl bg-indigo-600 text-white p-3 flex items-center gap-2 font-bold"
//                   >
//                     <LayoutDashboard className="h-4 w-4" /> Backoffice WFA
//                   </button>
//                 )}
//               </div>

//               <div className="flex gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
//                 <button
//                   type="button"
//                   onClick={() => {
//                     clearCart();
//                     setSelectedRowIdx(null);
//                     setShowMobileMenuSheet(false);
//                   }}
//                   className="flex-1 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 py-2.5 text-xs font-bold"
//                 >
//                   Reset Keranjang
//                 </button>
//                 <button
//                   type="button"
//                   onClick={handleLogout}
//                   className="flex-1 rounded-xl bg-rose-600 text-white py-2.5 text-xs font-bold flex items-center justify-center gap-1.5"
//                 >
//                   <LogOut className="h-3.5 w-3.5" /> Keluar Akun
//                 </button>
//               </div>
//             </div>
//           </div>
//         )}

//         {(mustOpenSession || sessionModalMode !== null) && (
//           <SessionModal
//             mode={mustOpenSession ? 'open' : (sessionModalMode ?? 'open')}
//             kodeCabang={kodeCabang}
//             activeSession={sessionInfo?.session ?? null}
//             required={mustOpenSession}
//             onSuccess={() => {
//               setSessionModalMode(null);
//               void refetchSession();
//               void queryClient.invalidateQueries({ queryKey: ['active-session'] });
//             }}
//             onClose={() => setSessionModalMode(null)}
//           />
//         )}

//         {showProductModal && (
//           <ProductSearchModal
//             kodeCabang={kodeCabang}
//             onSelect={(prod: Product) =>
//               tryAddWithStockCheck(prod.kode_produk, 1, prod.nama_produk, prod.qty_available)
//             }
//             onClose={() => setShowProductModal(false)}
//           />
//         )}

//         {customerModalMode !== null && (
//           <CustomerSearchModal
//             initialTab={customerModalMode}
//             onSelect={(cust) => {
//               setCustomer(cust);
//               showToast(
//                 'success',
//                 cust
//                   ? `Member aktif: ${cust.nama_customer}${cust.telepon_customer ? ` (${cust.telepon_customer})` : ''}`
//                   : 'Kembali ke Pelanggan Umum',
//               );
//             }}
//             onClose={() => setCustomerModalMode(null)}
//           />
//         )}

//         {showEventModal && (
//           <EventPickerModal
//             events={activeEvents}
//             pics={activePics}
//             selectedEventCode={eventCode}
//             onSelectEvent={(ev: POSEventOption) => {
//               setSelectedEvent(ev);
//               showToast(
//                 'success',
//                 `Event aktif: ${ev.nama_event}${ev.pic_name ? ` • PIC: ${ev.pic_name}` : ''}${ev.promotion_name ? ` • Promo: ${ev.promotion_name}` : ''}`,
//               );
//             }}
//             onRefreshEvents={() => void refetchSalesContext()}
//             onClose={() => setShowEventModal(false)}
//           />
//         )}

//         {showPromoOfferModal && (priced?.upsell_prompts?.length ?? 0) > 0 && (
//           <PromoOfferModal
//             prompts={unseenPromoPrompts.length > 0 ? unseenPromoPrompts : (priced?.upsell_prompts ?? [])}
//             onAcceptPrompt={(prompt) => {
//               setDismissedPromoKeys((prev) => Array.from(new Set([...prev, getPromoKey(prompt)])));
//               setShowPromoOfferModal(false);
//               handleUpsellAction(prompt);
//             }}
//             onDismissAll={() => {
//               const keys = (priced?.upsell_prompts ?? []).map(getPromoKey);
//               setDismissedPromoKeys((prev) => Array.from(new Set([...prev, ...keys])));
//               setShowPromoOfferModal(false);
//             }}
//           />
//         )}

//         {showHoldRecallModal && (
//           <HoldRecallModal
//             kodeCabang={kodeCabang}
//             kodePameran={kodePameran}
//             onRecall={(tx) => {
//               handleRecallHold(tx);
//               void refetchHeldCount();
//             }}
//             onChanged={() => {
//               void refetchHeldCount();
//               showToast('info', 'Antrean Hold dibatalkan.');
//             }}
//             onClose={() => setShowHoldRecallModal(false)}
//           />
//         )}

//         {showShiftHistoryModal && (
//           <ShiftHistoryModal
//             kodeCabang={kodeCabang}
//             kodePameran={kodePameran}
//             onRequestVoidAuth={(onAuthorized) => {
//               if (hasPermission('can_cancel_transaction')) {
//                 onAuthorized();
//                 return;
//               }
//               setPinRequest({
//                 title: 'Otorisasi Void Transaksi',
//                 permission: 'can_cancel_transaction',
//                 onAuthorized: () => {
//                   setPinRequest(null);
//                   onAuthorized();
//                 },
//               });
//             }}
//             onToast={showToast}
//             onClose={() => setShowShiftHistoryModal(false)}
//           />
//         )}

//         {showPaymentModal && priced && (
//           <PaymentModal
//             priced={priced}
//             rawLines={lines}
//             kodePameran={kodePameran}
//             kodeCabang={kodeCabang}
//             terminalId={terminalId}
//             kodeSalesType={salesTypeId}
//             picEventId={picEventId}
//             customer={customer}
//             isEmployee={isEmployee}
//             employeeDiscountPercent={employeeDiscountPercent}
//             eventCode={eventCode}
//             promoCode={promoCode}
//             notes={notes}
//             onCompleted={(completedReceipt) => {
//               if (completedReceipt) {
//                 setLastReceipt(completedReceipt);
//                 setLastReceiptPhone(customer?.telepon_customer ?? '');
//               }
//               setOfflineCount(getOfflineQueue().length);
//               playCheckoutSuccess(muted);
//               setShowPaymentModal(false);
//               clearCart();
//               void refetchSession();
//               showToast('success', 'Transaksi selesai — siap melayani pelanggan berikutnya.');
//               scanInputRef.current?.focus();
//             }}
//             onClose={() => setShowPaymentModal(false)}
//           />
//         )}

//         {pinRequest && (
//           <SupervisorPinModal
//             title={pinRequest.title}
//             requiredPermission={pinRequest.permission}
//             onAuthorized={() => pinRequest.onAuthorized()}
//             onClose={() => setPinRequest(null)}
//           />
//         )}
//       </Suspense>

//       {/* Modal Peringatan Qty Melebihi Stok Tersedia */}
//       {stockWarning && (
//         <div className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
//           <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 shadow-2xl overflow-hidden">
//             <div className="px-5 py-4 bg-amber-500 text-slate-950 flex items-center gap-2.5">
//               <AlertTriangle className="h-5 w-5 shrink-0" />
//               <div>
//                 <h3 className="font-extrabold text-sm">Qty Melebihi Stok Tersedia</h3>
//                 <p className="text-[11px] font-medium opacity-85">Konfirmasi kasir diperlukan sebelum melanjutkan</p>
//               </div>
//             </div>
//             <div className="p-5 space-y-3 text-xs">
//               <div className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3">
//                 <div className="font-bold text-sm text-slate-900 dark:text-white">{stockWarning.nama_produk}</div>
//                 <div className="text-[11px] font-mono text-slate-400 mt-0.5">{stockWarning.kode_produk}</div>
//               </div>
//               <div className="grid grid-cols-2 gap-3 tabular-nums">
//                 <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3 text-center">
//                   <div className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">Qty Diminta</div>
//                   <div className="text-xl font-extrabold text-rose-700 dark:text-rose-300">
//                     {stockWarning.requested_qty} pcs
//                   </div>
//                 </div>
//                 <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3 text-center">
//                   <div className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">Stok Tersedia</div>
//                   <div className="text-xl font-extrabold text-emerald-700 dark:text-emerald-300">
//                     {stockWarning.available_qty} pcs
//                   </div>
//                 </div>
//               </div>
//               <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
//                 Jumlah pembelian melebihi stok sistem saat ini. Sesuaikan ke stok tersedia atau tetap lanjutkan bila
//                 stok fisik di rak tersedia.
//               </p>
//             </div>
//             <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap justify-end gap-2">
//               <button
//                 type="button"
//                 onClick={() => setStockWarning(null)}
//                 className="rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
//               >
//                 Batal
//               </button>
//               {stockWarning.available_qty > 0 && (
//                 <button
//                   type="button"
//                   onClick={() => {
//                     const w = stockWarning;
//                     setStockWarning(null);
//                     const hasLine = lines.some((l) => l.kode_produk === w.kode_produk && !l.is_promo_bonus);
//                     if (hasLine) {
//                       updateQty(w.kode_produk, w.available_qty);
//                     } else {
//                       addItem(w.kode_produk, w.available_qty, w.nama_produk, w.available_qty);
//                     }
//                     showToast('info', `Qty ${w.nama_produk} disesuaikan ke ${w.available_qty} pcs.`);
//                   }}
//                   className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 text-xs font-bold"
//                 >
//                   Sesuaikan ({stockWarning.available_qty} pcs)
//                 </button>
//               )}
//               <button
//                 type="button"
//                 onClick={() => {
//                   const w = stockWarning;
//                   setStockWarning(null);
//                   const proceed = () => {
//                     if (w.mode === 'add') {
//                       addItem(w.kode_produk, w.add_delta ?? 1, w.nama_produk, w.available_qty);
//                     } else {
//                       updateQty(w.kode_produk, w.requested_qty);
//                     }
//                     showToast('info', `Qty ${w.nama_produk} diset ${w.requested_qty} pcs (otorisasi disetujui).`);
//                   };
//                   if (hasPermission('can_override_price') || hasPermission('can_manage_inventory')) {
//                     proceed();
//                     return;
//                   }
//                   setPinRequest({
//                     title: 'Otorisasi PIN: Jual Melebihi Stok',
//                     permission: 'can_override_price',
//                     onAuthorized: () => {
//                       setPinRequest(null);
//                       proceed();
//                     },
//                   });
//                 }}
//                 className="rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 px-3.5 py-2 text-xs font-extrabold"
//               >
//                 Tetap Lanjutkan (PIN)
//               </button>
//             </div>
//           </div>
//         </div>
//       )}

//       {/* Modal Diskon Nota Global (% / Rp) */}
//       {showGlobalDiscModal && (
//         <div className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
//           <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
//             <div className="px-5 py-3.5 bg-slate-900 text-white font-bold text-sm flex items-center justify-between">
//               <span>Diskon Nota Global</span>
//               <button
//                 type="button"
//                 onClick={() => setShowGlobalDiscModal(false)}
//                 className="text-slate-400 hover:text-white"
//               >
//                 ✕
//               </button>
//             </div>
//             <div className="p-5 space-y-3 text-xs">
//               <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 font-bold">
//                 <button
//                   type="button"
//                   onClick={() => setGlobalDiscType('pct')}
//                   className={`py-1.5 rounded-lg ${globalDiscType === 'pct' ? 'bg-indigo-600 text-white' : 'text-slate-500'}`}
//                 >
//                   Persentase (%)
//                 </button>
//                 <button
//                   type="button"
//                   onClick={() => setGlobalDiscType('amt')}
//                   className={`py-1.5 rounded-lg ${globalDiscType === 'amt' ? 'bg-indigo-600 text-white' : 'text-slate-500'}`}
//                 >
//                   Nominal (Rp)
//                 </button>
//               </div>
//               <input
//                 type="number"
//                 min={0}
//                 max={globalDiscType === 'pct' ? 100 : undefined}
//                 autoFocus
//                 value={globalDiscValue}
//                 onChange={(e) => setGlobalDiscValue(e.target.value)}
//                 placeholder={globalDiscType === 'pct' ? 'Contoh: 10 (%)' : 'Contoh: 15000 (Rp)'}
//                 className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-right text-base font-extrabold tabular-nums"
//               />
//             </div>
//             <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex justify-between gap-2">
//               <button
//                 type="button"
//                 onClick={() => {
//                   setGlobalDiscount(0, 0);
//                   setShowGlobalDiscModal(false);
//                 }}
//                 className="rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 px-3 py-2 text-xs font-bold"
//               >
//                 Reset 0
//               </button>
//               <div className="flex gap-2">
//                 <button
//                   type="button"
//                   onClick={() => setShowGlobalDiscModal(false)}
//                   className="rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold"
//                 >
//                   Batal
//                 </button>
//                 <button
//                   type="button"
//                   onClick={() => {
//                     const num = Math.max(0, Number(globalDiscValue) || 0);
//                     if (globalDiscType === 'pct') {
//                       const pct = Math.min(100, num);
//                       setGlobalDiscount(pct, 0);
//                       if (pct > 0) {
//                         logPosSecurityEvent(
//                           'MANUAL_DISCOUNT',
//                           `Diskon nota global ${pct}% di ${kodePameran || kodeCabang}`,
//                         );
//                       }
//                     } else {
//                       setGlobalDiscount(0, num);
//                       if (num > 0) {
//                         logPosSecurityEvent(
//                           'MANUAL_DISCOUNT',
//                           `Diskon nota global ${formatCurrency(num)} di ${kodePameran || kodeCabang}`,
//                         );
//                       }
//                     }
//                     setShowGlobalDiscModal(false);
//                   }}
//                   className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-bold"
//                 >
//                   Terapkan
//                 </button>
//               </div>
//             </div>
//           </div>
//         </div>
//       )}
//     </div>
//   );
// }