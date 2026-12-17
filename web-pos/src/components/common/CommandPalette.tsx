import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Building2,
  Calendar,
  CalendarClock,
  Check,
  ClipboardCheck,
  Command,
  Copy,
  LayoutDashboard,
  Loader2,
  Monitor,
  Package,
  PackagePlus,
  ReceiptText,
  RotateCcw,
  ScrollText,
  Search,
  ShoppingCart,
  Sparkles,
  Table2,
  Tag,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import {
  canRoleAccessBackoffice,
  canRoleAccessCashier,
  isSupplierRole,
  resolveSessionRoleId,
} from '../../lib/roleAccess';
import { PORTAL_SWITCH_SHORTCUT } from '../../lib/portalSwitch';
import { isPublicNoAuthPath } from '../../lib/publicRoutes';
import { resolveWebRouteFromLegacy } from '../../lib/menuRegistry';
import { formatCurrency } from '../../lib/format';
import {
  dispatchSpotlightPosAddProduct,
  globalWildcardSearch,
  matchesWildcardQuery,
  SPOTLIGHT_OPEN_EVENT,
  type WildcardSearchHit,
  type WildcardSearchResult,
} from '../../lib/wildcardSearch';

type SpotlightTab = 'all' | 'menu' | 'product' | 'transaction' | 'customer' | 'supplier' | 'event';

interface SpotlightItem {
  id: string;
  group: Exclude<SpotlightTab, 'all'>;
  groupLabel: string;
  code?: string;
  title: string;
  subtitle: string;
  badge?: string;
  amount?: number;
  qtyAvailable?: number | null;
  route: string;
  icon: typeof ShoppingCart;
}

const WILDCARD_EXAMPLES_BACKOFFICE = [
  { label: '*madina*', desc: 'mengandung "madina"' },
  { label: 'PJL-2612*', desc: 'faktur Des 2026' },
  { label: 'HMA-?L*', desc: '? = 1 karakter bebas' },
  { label: 'mushaf navy', desc: 'multi-kata (AND)' },
  { label: '*opname*', desc: 'cari menu opname' },
];

const WILDCARD_EXAMPLES_CASHIER = [
  { label: '*madina*', desc: 'produk mengandung "madina"' },
  { label: 'HMA-?L*', desc: '? = 1 karakter bebas' },
  { label: 'mushaf navy', desc: 'multi-kata (AND)' },
  { label: 'dzikir*', desc: 'diawali "dzikir"' },
  { label: '899*', desc: 'awalan barcode 899' },
];

export function CommandPalette() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { user, role, scopes, menus, activeOutlet, activePameran, terminalId, accessToken } = useAuthStore();
  const isPublicRoute = isPublicNoAuthPath(pathname);
  const isCashierMode = pathname === '/pos' || pathname.startsWith('/pos/');
  const kodeCabang = activeOutlet?.outlet_code ?? activePameran?.kode_pameran ?? '';
  const roleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  const menusCount = menus?.length ?? 0;
  const canAccessBackoffice = canRoleAccessBackoffice(roleId, role, menusCount);
  const canAccessCashier = canRoleAccessCashier(roleId, role, menusCount);
  const isSupplier = isSupplierRole(roleId);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<SpotlightTab>('all');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [remoteRes, setRemoteRes] = useState<WildcardSearchResult | null>(null);
  const [searchingRemote, setSearchingRemote] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  // Build unified menu & quick action catalog (curated + dynamic DB t_menu items)
  const menuItems = useMemo<SpotlightItem[]>(() => {
    const curated: Array<SpotlightItem & { adminOnly?: boolean }> = [
      { id: 'pos', group: 'menu', groupLabel: 'Menu & Aksi', title: 'Layar Kasir Web POS', subtitle: '/pos · Transaksi Kasir', badge: 'POS', route: '/pos', icon: ShoppingCart },
      { id: 'display', group: 'menu', groupLabel: 'Menu & Aksi', title: `Buka Customer Display (${terminalId})`, subtitle: `/display/${terminalId}`, badge: 'POS', route: `/display/${encodeURIComponent(terminalId)}`, icon: Monitor },
      { id: 'bo-dash', group: 'menu', groupLabel: 'Menu & Aksi', title: 'Dashboard Eksekutif Backoffice', subtitle: '/backoffice', badge: 'Backoffice', route: '/backoffice', adminOnly: true, icon: LayoutDashboard },
      { id: 'bo-sales-grid', group: 'menu', groupLabel: 'Menu & Aksi', title: 'Laporan Penjualan Toko (Grid Excel 14 Kolom)', subtitle: '/backoffice/reports?view=detail', badge: 'Laporan', route: '/backoffice/reports?view=detail', adminOnly: true, icon: Table2 },
      { id: 'bo-rep', group: 'menu', groupLabel: 'Menu & Aksi', title: 'Laporan Penjualan, Profit, Deduksi HRD & Komisi PIC', subtitle: '/backoffice/reports', badge: 'Laporan', route: '/backoffice/reports', adminOnly: true, icon: BarChart3 },
      { id: 'bo-scm', group: 'menu', groupLabel: 'Menu & Aksi', title: 'Supply Chain Management (IR / PO / GRN / Transfer)', subtitle: '/backoffice/scm', badge: 'SCM', route: '/backoffice/scm', adminOnly: true, icon: Truck },
      { id: 'bo-daily-stock', group: 'menu', groupLabel: 'Menu & Aksi', title: 'Laporan Daily Stock (Posisi Stok Harian / As-Of Date)', subtitle: '/backoffice/scm?tab=daily-stock', badge: 'SCM', route: '/backoffice/scm?tab=daily-stock', adminOnly: true, icon: CalendarClock },
      { id: 'bo-scm-opname', group: 'menu', groupLabel: 'Menu & Aksi', title: 'Stock Opname SCM (Full / Cycle / Blind Count)', subtitle: '/backoffice/scm?tab=opname', badge: 'SCM', route: '/backoffice/scm?tab=opname', adminOnly: true, icon: ClipboardCheck },
      { id: 'bo-sales', group: 'menu', groupLabel: 'Menu & Aksi', title: 'Daftar Transaksi Penjualan Pameran', subtitle: '/backoffice/penjualan-pameran', badge: 'Transaksi', route: '/backoffice/penjualan-pameran', adminOnly: true, icon: ReceiptText },
      { id: 'bo-prod', group: 'menu', groupLabel: 'Menu & Aksi', title: 'Master Produk, Klasifikasi FSN & Foto', subtitle: '/backoffice/produk', badge: 'Master', route: '/backoffice/produk', adminOnly: true, icon: Package },
      { id: 'bo-paket', group: 'menu', groupLabel: 'Menu & Aksi', title: 'Paket Bundling (t_paket)', subtitle: '/backoffice/transaksi/paket', badge: 'Master', route: '/backoffice/transaksi/paket', adminOnly: true, icon: Sparkles },
      { id: 'bo-promo', group: 'menu', groupLabel: 'Menu & Aksi', title: 'Promo, Diskon, Voucher & Event Pameran', subtitle: '/backoffice/promos', badge: 'Promo', route: '/backoffice/promos', adminOnly: true, icon: Tag },
      { id: 'bo-retur', group: 'menu', groupLabel: 'Menu & Aksi', title: 'Retur Penjualan (frmReturPameran)', subtitle: '/backoffice/transaksi/retur', badge: 'Transaksi', route: '/backoffice/transaksi/retur', adminOnly: true, icon: RotateCcw },
      { id: 'bo-beli', group: 'menu', groupLabel: 'Menu & Aksi', title: 'Pembelian / Stok Masuk Langsung', subtitle: '/backoffice/transaksi/pembelian', badge: 'Transaksi', route: '/backoffice/transaksi/pembelian', adminOnly: true, icon: PackagePlus },
      { id: 'bo-stok', group: 'menu', groupLabel: 'Menu & Aksi', title: 'Laporan Posisi Stok & Smart Restock (DOI)', subtitle: '/backoffice/reports/stok', badge: 'Laporan', route: '/backoffice/reports/stok', adminOnly: true, icon: Package },
      { id: 'bo-hist', group: 'menu', groupLabel: 'Menu & Aksi', title: 'Riwayat Mutasi Stok / Inventory Ledger', subtitle: '/backoffice/reports/history-stok', badge: 'Laporan', route: '/backoffice/reports/history-stok', adminOnly: true, icon: ScrollText },
      { id: 'bo-cust', group: 'menu', groupLabel: 'Menu & Aksi', title: 'Data Pelanggan, Member & Karyawan', subtitle: '/backoffice/master/pelanggan', badge: 'Master', route: '/backoffice/master/pelanggan', adminOnly: true, icon: Users },
      { id: 'bo-sup', group: 'menu', groupLabel: 'Menu & Aksi', title: 'Data Supplier & Konsinyasi', subtitle: '/backoffice/master/supplier', badge: 'Master', route: '/backoffice/master/supplier', adminOnly: true, icon: Building2 },
      { id: 'bo-audit', group: 'menu', groupLabel: 'Menu & Aksi', title: 'Audit Trail Operasional (t_audit_log)', subtitle: '/backoffice/settings/audit', badge: 'Sistem', route: '/backoffice/settings/audit', adminOnly: true, icon: ScrollText },
    ];

    const seenRoutes = new Set<string>();
    const out: SpotlightItem[] = [];
    for (const item of curated) {
      if (item.adminOnly && !canAccessBackoffice) continue;
      if (item.id === 'pos' && !canAccessCashier) continue;
      seenRoutes.add(item.route);
      out.push(item);
    }

    // Merge user's dynamic t_menu routes so every enabled screen is wildcard-searchable
    if (canAccessBackoffice && Array.isArray(menus)) {
      for (const m of menus) {
        if (!m.can_view || m.is_web_enabled === false) continue;
        const route = resolveWebRouteFromLegacy(m.menu_url, m.form_name, m.web_route);
        if (!route || seenRoutes.has(route)) continue;
        seenRoutes.add(route);
        out.push({
          id: `menu-${m.menu_id}`,
          group: 'menu',
          groupLabel: 'Menu & Aksi',
          title: m.menu_name,
          subtitle: `${route}${m.form_name ? ` · ${m.form_name}` : ''}`,
          badge: 'Menu',
          route,
          icon: LayoutDashboard,
        });
      }
    }
    return out;
  }, [canAccessBackoffice, canAccessCashier, menus, terminalId]);

  // Debounced live wildcard query to PostgreSQL backend
  useEffect(() => {
    if (!open || !accessToken || isSupplier || isPublicRoute) return;
    const trimmed = query.trim();
    if (trimmed.length < 2 && !trimmed.includes('*') && !trimmed.includes('?')) {
      setRemoteRes(null);
      setSearchingRemote(false);
      return;
    }

    let cancelled = false;
    setSearchingRemote(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await globalWildcardSearch(trimmed, {
          limit: isCashierMode ? 15 : 8,
          scope: isCashierMode ? 'products' : 'all',
          kodeCabang: isCashierMode ? kodeCabang : undefined,
        });
        if (!cancelled) setRemoteRes(res);
      } catch {
        if (!cancelled) setRemoteRes(null);
      } finally {
        if (!cancelled) setSearchingRemote(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, accessToken, isSupplier, isPublicRoute, isCashierMode, kodeCabang]);

  const matchedMenus = useMemo(() => {
    if (isCashierMode) return [];
    const q = query.trim();
    if (!q) return menuItems.slice(0, 10);
    return menuItems.filter((item) => matchesWildcardQuery(q, item.title, item.subtitle, item.badge));
  }, [isCashierMode, menuItems, query]);

  const toSpotlightItems = (hits: WildcardSearchHit[] | undefined, group: Exclude<SpotlightTab, 'all'>, groupLabel: string, icon: typeof ShoppingCart): SpotlightItem[] =>
    (hits ?? []).map((h, idx) => ({
      id: `${group}-${h.code || idx}-${idx}`,
      group,
      groupLabel,
      code: h.code,
      title: h.title,
      subtitle: h.subtitle,
      badge: h.badge,
      amount: h.amount,
      qtyAvailable: h.qty_available,
      route: h.route,
      icon,
    }));

  const allItems = useMemo<SpotlightItem[]>(() => {
    const products = toSpotlightItems(remoteRes?.products, 'product', 'Produk', Package);
    if (isCashierMode) return products;
    const transactions = toSpotlightItems(remoteRes?.transactions, 'transaction', 'Transaksi', ReceiptText);
    const customers = toSpotlightItems(remoteRes?.customers, 'customer', 'Pelanggan', Users);
    const suppliers = toSpotlightItems(remoteRes?.suppliers, 'supplier', 'Supplier', Building2);
    const events = toSpotlightItems(remoteRes?.events, 'event', 'Event', Calendar);
    return [...matchedMenus, ...products, ...transactions, ...customers, ...suppliers, ...events];
  }, [isCashierMode, matchedMenus, remoteRes]);

  const tabCounts = useMemo<Record<SpotlightTab, number>>(
    () => ({
      all: allItems.length,
      menu: matchedMenus.length,
      product: remoteRes?.products?.length ?? 0,
      transaction: remoteRes?.transactions?.length ?? 0,
      customer: remoteRes?.customers?.length ?? 0,
      supplier: remoteRes?.suppliers?.length ?? 0,
      event: remoteRes?.events?.length ?? 0,
    }),
    [allItems.length, matchedMenus.length, remoteRes],
  );

  const visibleItems = useMemo(
    () => (isCashierMode || activeTab === 'all' ? allItems : allItems.filter((it) => it.group === activeTab)),
    [isCashierMode, allItems, activeTab],
  );

  const handleActivateItem = (picked: SpotlightItem) => {
    setOpen(false);
    if (isCashierMode && picked.group === 'product' && picked.code) {
      dispatchSpotlightPosAddProduct({
        kode_produk: picked.code,
        nama_produk: picked.title,
        qty_available: picked.qtyAvailable,
      });
      return;
    }
    navigate(picked.route);
  };

  useEffect(() => {
    setSelectedIdx(0);
  }, [query, activeTab, open]);

  // Auto-scroll highlighted row into view during arrow key navigation
  useEffect(() => {
    if (!open || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(`[data-spot-idx="${selectedIdx}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIdx, open]);

  // Focus input cleanly when opened
  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  // Listen for custom open trigger event
  useEffect(() => {
    const onCustomOpen = (ev: Event) => {
      if (!accessToken || isSupplier || isPublicRoute) return;
      const detail = (ev as CustomEvent<{ query?: string }>).detail;
      setOpen(true);
      setActiveTab('all');
      if (typeof detail?.query === 'string') setQuery(detail.query);
    };
    window.addEventListener(SPOTLIGHT_OPEN_EVENT, onCustomOpen);
    return () => window.removeEventListener(SPOTLIGHT_OPEN_EVENT, onCustomOpen);
  }, [accessToken, isSupplier, isPublicRoute]);

  // Global Spotlight Keyboard Shortcuts:
  // - Win + Space / Cmd + Space (Meta + Space — MacBook Spotlight standard)
  // - Ctrl + Space (Windows-safe Spotlight trigger when Windows OS intercepts Win+Space)
  // - Alt + Space (PowerToys Run / Spotlight fallback)
  // - Ctrl + K / Cmd + K (legacy command palette trigger)
  useEffect(() => {
    const tabsOrder: SpotlightTab[] = canAccessBackoffice
      ? ['all', 'menu', 'product', 'transaction', 'customer', 'supplier', 'event']
      : ['all', 'menu', 'product', 'customer'];

    const onKeyDown = (e: KeyboardEvent) => {
      if (!accessToken || isSupplier || isPublicRoute) return;

      const isSpace = e.code === 'Space' || e.key === ' ';
      const isSpotlightTrigger =
        (e.metaKey && isSpace) ||
        (e.ctrlKey && !e.altKey && !e.metaKey && isSpace) ||
        (e.altKey && !e.ctrlKey && !e.metaKey && isSpace) ||
        ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k');

      if (isSpotlightTrigger) {
        e.preventDefault();
        e.stopPropagation();
        setOpen((prev) => {
          const next = !prev;
          if (next) {
            setActiveTab('all');
          }
          return next;
        });
        return;
      }

      if (!open) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      } else if (e.key === 'Tab' && !isCashierMode) {
        e.preventDefault();
        setActiveTab((cur) => {
          const idx = tabsOrder.indexOf(cur);
          const nextIdx = e.shiftKey
            ? (idx - 1 + tabsOrder.length) % tabsOrder.length
            : (idx + 1) % tabsOrder.length;
          return tabsOrder[nextIdx];
        });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIdx((i) => (visibleItems.length === 0 ? 0 : (i + 1) % visibleItems.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIdx((i) =>
          visibleItems.length === 0 ? 0 : (i - 1 + visibleItems.length) % visibleItems.length,
        );
      } else if (e.key === 'Enter' && visibleItems[selectedIdx]) {
        e.preventDefault();
        handleActivateItem(visibleItems[selectedIdx]);
      }
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [accessToken, isSupplier, isPublicRoute, isCashierMode, canAccessBackoffice, open, visibleItems, selectedIdx, navigate]);

  const handleCopyCode = (id: string, code: string) => {
    void navigator.clipboard?.writeText(code);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1400);
  };

  if (!open || isPublicRoute) return null;

  const tabs: Array<{ id: SpotlightTab; label: string }> = [
    { id: 'all', label: 'Semua' },
    { id: 'menu', label: 'Menu' },
    { id: 'product', label: 'Produk' },
    ...(canAccessBackoffice ? [{ id: 'transaction' as SpotlightTab, label: 'Transaksi' }] : []),
    { id: 'customer', label: 'Pelanggan' },
    ...(canAccessBackoffice ? [{ id: 'supplier' as SpotlightTab, label: 'Supplier' }] : []),
    ...(canAccessBackoffice ? [{ id: 'event' as SpotlightTab, label: 'Event' }] : []),
  ];

  const hasWildcardSyntax = query.includes('*') || query.includes('?');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Spotlight Pencarian Wildcard SYSPro"
      className="fixed inset-0 z-[90] bg-slate-950/55 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-2xl rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200/80 dark:border-slate-700/80 shadow-[0_25px_80px_-15px_rgba(15,23,42,0.55)] overflow-hidden flex flex-col max-h-[82vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Spotlight Search Bar */}
        <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center gap-3.5">
          <div className="p-2 rounded-2xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 shrink-0">
            {searchingRemote ? <Loader2 className="h-5 w-5 animate-spin" /> : <Search className="h-5 w-5" />}
          </div>
          <input
            ref={inputRef}
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isCashierMode
                ? 'Cari produk dengan wildcard (* / ?)... mis. *madina*, HMA-?L*, mushaf navy'
                : 'Cari apa saja dengan wildcard (* / ?)... mis. *madina*, PJL-2612*, mushaf navy'
            }
            className="flex-1 bg-transparent text-base sm:text-lg font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          {hasWildcardSyntax && (
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 px-2.5 py-0.5 text-[10px] font-extrabold shrink-0">
              <Sparkles className="h-3 w-3" /> Wildcard Aktif
            </span>
          )}
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Bersihkan pencarian"
              className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 transition"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Category Filter Tabs (Backoffice) OR Product-Only Cashier Banner (/pos) */}
        {isCashierMode ? (
          <div className="px-5 py-2 border-b border-slate-100 dark:border-slate-800/80 bg-emerald-50/70 dark:bg-emerald-950/30 flex items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-300">
              <Package className="h-3.5 w-3.5" />
              Mode Kasir — Khusus Pencarian Produk (Enter langsung tambah ke keranjang)
            </span>
            {remoteRes && (
              <span className="text-[10px] font-mono text-emerald-700/80 dark:text-emerald-400 whitespace-nowrap shrink-0">
                {remoteRes.total_count} produk · {remoteRes.elapsed_ms} ms
              </span>
            )}
          </div>
        ) : (
          <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/40 flex items-center justify-between gap-2 overflow-x-auto">
            <div className="flex items-center gap-1.5">
              {tabs.map((t) => {
                const count = tabCounts[t.id];
                const isAct = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-[11px] font-bold transition whitespace-nowrap ${
                      isAct
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{t.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                        isAct
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-200/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
            {remoteRes && (
              <span className="text-[10px] font-mono text-slate-400 whitespace-nowrap shrink-0">
                {remoteRes.total_count} hasil DB · {remoteRes.elapsed_ms} ms
              </span>
            )}
          </div>
        )}

        {/* Wildcard Example Chips when query empty */}
        {!query.trim() && (
          <div className="px-5 py-2.5 bg-indigo-50/50 dark:bg-indigo-950/20 border-b border-indigo-100/80 dark:border-indigo-900/40 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-bold text-indigo-700 dark:text-indigo-300 mr-1">Contoh Wildcard:</span>
            {(isCashierMode ? WILDCARD_EXAMPLES_CASHIER : WILDCARD_EXAMPLES_BACKOFFICE).map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => {
                  setQuery(ex.label);
                  inputRef.current?.focus();
                }}
                title={ex.desc}
                className="rounded-lg bg-white dark:bg-slate-800 border border-indigo-200/80 dark:border-indigo-800/80 px-2 py-0.5 font-mono text-[10.5px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition"
              >
                {ex.label}
              </button>
            ))}
          </div>
        )}

        {/* Results List */}
        <div ref={listRef} className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
          {visibleItems.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-1.5">
              <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                {searchingRemote
                  ? isCashierMode
                    ? 'Mencari produk...'
                    : 'Mencari data lintas modul...'
                  : !query.trim() && isCashierMode
                    ? 'Ketik nama, kode SKU, barcode, atau pola wildcard produk (minimal 2 karakter).'
                    : `Tidak ada ${isCashierMode ? 'produk' : 'hasil'} cocok untuk "${query}".`}
              </div>
              <div className="text-[11px] text-slate-400">
                Gunakan <code className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">*</code> untuk
                karakter bebas, <code className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">?</code>{' '}
                untuk 1 karakter, atau pisahkan kata dengan spasi.
              </div>
            </div>
          ) : (
            visibleItems.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === selectedIdx;
              return (
                <div
                  key={item.id}
                  data-spot-idx={idx}
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => handleActivateItem(item)}
                  className={`w-full px-5 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition ${
                    active ? 'bg-indigo-50/90 dark:bg-indigo-950/60' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div
                      className={`p-1.5 rounded-xl shrink-0 ${
                        active
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{item.title}</div>
                      <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {item.subtitle}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isCashierMode && typeof item.qtyAvailable === 'number' && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full tabular-nums ${
                          item.qtyAvailable <= 0
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            : item.qtyAvailable <= 5
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        }`}
                      >
                        Stok: {item.qtyAvailable}
                      </span>
                    )}
                    {typeof item.amount === 'number' && item.amount > 0 && (
                      <span className="text-xs font-extrabold tabular-nums text-slate-800 dark:text-slate-100">
                        {formatCurrency(item.amount)}
                      </span>
                    )}
                    {item.code && (
                      <button
                        type="button"
                        title={`Salin kode ${item.code}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopyCode(item.id, item.code!);
                        }}
                        className="p-1 rounded-lg hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-400 hover:text-indigo-600 transition"
                      >
                        {copiedId === item.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700">
                      {isCashierMode ? '+ Keranjang' : item.badge || item.groupLabel}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Shortcut Legend */}
        <div className="px-5 py-2.5 bg-slate-50/90 dark:bg-slate-950/80 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1 font-semibold">
              <Command className="h-3 w-3 text-indigo-500" />
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">
                Win/Ctrl + Space
              </kbd>
              <span>atau</span>
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">
                Ctrl + K
              </kbd>
            </span>
            <span>
              {isCashierMode
                ? '· ↑ ↓ pilih produk · Enter tambah ke keranjang'
                : '· ↑ ↓ pilih · Tab kategori · Enter buka'}
            </span>
            {!isCashierMode && canAccessBackoffice && canAccessCashier && (
              <span className="text-indigo-600 dark:text-indigo-400 font-semibold">
                · {PORTAL_SWITCH_SHORTCUT} Kasir ↔ Backoffice
              </span>
            )}
          </div>
          <span className="font-mono">Esc tutup</span>
        </div>
      </div>
    </div>
  );
}
