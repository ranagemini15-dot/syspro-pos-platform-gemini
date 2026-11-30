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
        text: 'Mode Offline aktif â€” transaksi masuk antrean IndexedDB lokal & otomatis tersinkron saat online.',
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
      `Buka laci kasir manual (No-Sale) di ${kodePameran || kodeCabang} â€¢ Terminal ${terminalId} â€¢ Isi keranjang: ${lines.length} baris â€¢ Status bridge: ${ok ? 'OK' : 'Offline'}`,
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
              showToast('error', 'Mode Event aktif â€” pilih Event penjualan terlebih dahulu.');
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
            `Override harga ${kodeProduk}: ${formatCurrency(currentPrice)} â†’ ${formatCurrency(num)} di ${kodePameran || kodeCabang}`,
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
        showToast('info', 'Mode Event dinonaktifkan â€” kembali ke penjualan Store.');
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
        `Event aktif: ${ev.nama_event} (${slot})${ev.pic_name ? ` â€¢ PIC: ${ev.pic_name}` : ''}${ev.promotion_name ? ` â€¢ Promo: ${ev.promotion_name}` : ''}`,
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
      showToast('error', 'Mode Event aktif â€” pilih Event penjualan terlebih dahulu.');
      setShowEventModal(true);
      return;
    }
    if (selectedEventExpired) {
      showToast('error', 'Event terpilih sudah berakhir â€” pilih Event yang aktif atau kembali ke mode Store.');
      setShowEventModal(true);
      return;
    }
    setShowPaymentModal(true);
  };

  const handleManualOfflineSync = async () => {
    if (!isOnline) {
      showToast('info', `Offline â€” ${offlineStats.total} transaksi menunggu koneksi internet.`);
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
      showToast('success', 'Koneksi Online â€¢ Semua data tersinkron.');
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
              {terminalId} â€¢ {nowClock.toLocaleTimeString('id-ID')}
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
                  {o.outlet_code} â€” {o.outlet_name}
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
                  Pameran: {p.kode_pameran} â€” {p.nama_pameran}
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
                {totalQty} pcs {customer ? `â€¢ ${customer.nama_customer}` : ''}
                {(priced?.total_saved ?? 0) > 0 ? ` â€¢ Hemat ${formatCurrency(priced?.total_saved ?? 0)}` : ''}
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
            <kbd className="font-mono font-bold">â†‘â†“/Q/Del</kbd> Baris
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
                `Event aktif: ${ev.nama_event} (${slot})${ev.pic_name ? ` â€¢ PIC: ${ev.pic_name}` : ''}${ev.promotion_name ? ` â€¢ Promo: ${ev.promotion_name}` : ''}`,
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
              showToast('success', 'Transaksi selesai â€” siap melayani pelanggan berikutnya.');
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
