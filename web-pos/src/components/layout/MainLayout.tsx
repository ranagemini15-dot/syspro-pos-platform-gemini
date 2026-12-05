import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Columns2,
  KeyRound,
  LayoutDashboard,
  ListTree,
  Menu,
  Monitor,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  Rocket,
  ScrollText,
  Search,
  ShieldCheck,
  ShoppingCart,
  Terminal, Database,
  Trash2,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { useThemeStore } from '../../store/themeStore';
import { useBrandingStore } from '../../store/brandingStore';
import { backofficeApi, type BackofficeMenuItem } from '../../lib/backofficeApi';
import {
  buildFallbackMenuItems,
  buildMenuTree,
  resolveMenuIcon,
  resolveWebRouteFromLegacy,
  type MenuTreeNode,
} from '../../lib/menuRegistry';
import { ROLE_ID_CASHIER, canRoleAccessCashier, isDeveloperRole, resolveSessionRoleId } from '../../lib/roleAccess';
import { PORTAL_SWITCH_SHORTCUT, saveLastBackofficeRoute } from '../../lib/portalSwitch';
import { PWAInstallBanner } from '../PWAInstallBanner';
import { TenantBrandLogo } from '../common/TenantBrandLogo';
import { ThemeMenuDropdown } from './ThemeMenuDropdown';
import { UserMenuDropdown } from './UserMenuDropdown';

interface OpenTab {
  path: string;
  label: string;
}

type DesktopSidebarMode = 'open' | 'rail' | 'closed';

const SIDEBAR_MODE_STORAGE_KEY = 'syspro-bo-sidebar-mode';
const SIDEBAR_GROUPS_STORAGE_KEY = 'syspro-bo-collapsed-groups';
const SIDEBAR_WIDTH_STORAGE_KEY = 'syspro-bo-sidebar-width';
const SIDEBAR_DEFAULT_WIDTH = 256;
const SIDEBAR_MIN_WIDTH = 196;
const SIDEBAR_MAX_WIDTH = 420;
const SIDEBAR_RAIL_WIDTH = 68;
const SIDEBAR_SNAP_TO_RAIL_THRESHOLD = 132;
const SIDEBAR_EXPAND_FROM_RAIL_THRESHOLD = 148;

function readInitialSidebarWidth(): number {
  if (typeof window === 'undefined') return SIDEBAR_DEFAULT_WIDTH;
  const raw = Number(window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY));
  if (Number.isFinite(raw) && raw >= SIDEBAR_MIN_WIDTH && raw <= SIDEBAR_MAX_WIDTH) {
    return Math.round(raw);
  }
  return SIDEBAR_DEFAULT_WIDTH;
}

function readInitialSidebarMode(): DesktopSidebarMode {
  if (typeof window === 'undefined') return 'open';
  const saved = window.localStorage.getItem(SIDEBAR_MODE_STORAGE_KEY);
  if (saved === 'open' || saved === 'rail' || saved === 'closed') return saved;
  return 'open';
}

function readInitialCollapsedGroups(): Set<number> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(SIDEBAR_GROUPS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((x): x is number => typeof x === 'number'));
    }
  } catch {
    // ignore corrupt storage
  }
  return new Set();
}

/**
 * Exact items from legacy frmMDI.vb CreateDeveloperMenu() ("SUPER ADMIN CONSOLE" / nbgDeveloper),
 * dynamically injected ONLY when numeric role_id === 99 (README §3 Role Isolation).
 */
const SUPER_ADMIN_CONSOLE_ITEMS = [
  { id: 'nbiConsoleHub', label: 'Console Hub (Overview)', formKey: 'frmSuperConsole', path: '/backoffice/settings/super-console', icon: Terminal, danger: false },
  { id: 'nbiSetUpdate', label: 'Manajemen Updater', formKey: 'frmEntryUpdate', path: '/backoffice/settings/updater', icon: Rocket, danger: false },
  { id: 'nbiMenuMgr', label: 'Manajemen Menu', formKey: 'frmMasterMenu', path: '/backoffice/menus', icon: ListTree, danger: false },
  { id: 'nbiRoleMgr', label: 'Matrix Hak Akses', formKey: 'frmSettingAkses', path: '/backoffice/role-access', icon: ShieldCheck, danger: false },
  { id: 'nbiUserMgr', label: 'Manajemen User', formKey: 'frmMasterUser', path: '/backoffice/users', icon: Users, danger: false },
  { id: 'nbiLog', label: 'System Error Logs', formKey: 'frmSystemLog', path: '/backoffice/settings/system-log', icon: ScrollText, danger: false },
  { id: 'nbiQuery', label: 'SQL Query Console', formKey: 'frmQueryConsole', path: '/backoffice/settings/query-console', icon: Terminal, danger: false },
  { id: 'nbiReset', label: 'RESET TRANSACTION DATA', formKey: 'ACTION_RESET', path: '/backoffice/settings/reset-transactions', icon: Trash2, danger: true },
] as const;

/**
 * Standardized enterprise MainLayout per README §7 & §3 + Mobile/Tablet WFA Ready:
 * - Desktop (lg+): collapsible sidebar supporting Open (w-64), Mini Icon Rail (w-[68px]), & Closed (w-0) + Ctrl+B shortcut
 * - Group expand/collapse all toggle + persistent state in localStorage
 * - Phone & Tablet (< lg): slide-over off-canvas drawer + WFA bottom navigation bar
 */
export function MainLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, role, scopes, menus: authMenus, terminalId } = useAuthStore();
  const applyToDom = useThemeStore((s) => s.applyToDom);
  const branding = useBrandingStore((s) => s.branding);
  const loadSessionBranding = useBrandingStore((s) => s.loadSessionBranding);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [menuSearch, setMenuSearch] = useState('');
  const [sidebarMode, setSidebarMode] = useState<DesktopSidebarMode>(readInitialSidebarMode);
  const [sidebarWidth, setSidebarWidth] = useState<number>(readInitialSidebarWidth);
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<number>>(readInitialCollapsedGroups);
  const [devConsoleCollapsed, setDevConsoleCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  useEffect(() => {
    applyToDom();
  }, [applyToDom]);

  useEffect(() => {
    void loadSessionBranding();
  }, [loadSessionBranding, user?.user_id]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_MODE_STORAGE_KEY, sidebarMode);
    } catch {
      // ignore storage quota errors
    }
  }, [sidebarMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(sidebarWidth));
    } catch {
      // ignore storage quota errors
    }
  }, [sidebarWidth]);

  const startSidebarResize = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizingSidebar(true);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev: MouseEvent) => {
      const nextX = ev.clientX;
      if (nextX < SIDEBAR_SNAP_TO_RAIL_THRESHOLD) {
        setSidebarMode('rail');
        return;
      }
      if (nextX >= SIDEBAR_EXPAND_FROM_RAIL_THRESHOLD) {
        setSidebarMode('open');
        setSidebarWidth(Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, Math.round(nextX))));
      }
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setIsResizingSidebar(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const resetSidebarWidth = () => {
    setSidebarMode('open');
    setSidebarWidth(SIDEBAR_DEFAULT_WIDTH);
  };

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_GROUPS_STORAGE_KEY, JSON.stringify([...collapsedGroups]));
    } catch {
      // ignore storage quota errors
    }
  }, [collapsedGroups]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Close mobile drawer automatically on route change
  useEffect(() => {
    setMobileDrawerOpen(false);
  }, [location.pathname, location.search]);

  // Global keyboard shortcut: Ctrl+B / Cmd+B toggles sidebar open <-> closed, Escape closes mobile drawer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && mobileDrawerOpen) {
        setMobileDrawerOpen(false);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        if (window.innerWidth < 1024) {
          setMobileDrawerOpen((v) => !v);
        } else {
          setSidebarMode((prev) => (prev === 'closed' ? 'open' : 'closed'));
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileDrawerOpen]);

  const roleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  const isDev = isDeveloperRole(roleId);
  const isCashier = roleId === ROLE_ID_CASHIER;
  const canOpenCashier = canRoleAccessCashier(roleId, role, authMenus?.length ?? 0);

  const filteredDevConsoleItems = useMemo(() => {
    if (!isDev) return [];
    const q = menuSearch.trim().toLowerCase();
    if (!q) return [...SUPER_ADMIN_CONSOLE_ITEMS];
    if ('super admin console developer maintenance'.includes(q)) {
      return [...SUPER_ADMIN_CONSOLE_ITEMS];
    }
    return SUPER_ADMIN_CONSOLE_ITEMS.filter(
      (it) => it.label.toLowerCase().includes(q) || it.formKey.toLowerCase().includes(q),
    );
  }, [isDev, menuSearch]);

  const { data: navData, isError: navError, refetch: refetchNav } = useQuery({
    queryKey: ['bo-nav-menus', roleId],
    queryFn: backofficeApi.navigationMenus,
    staleTime: 60_000,
    retry: 1,
  });

  const resolvedMenuItems: BackofficeMenuItem[] = useMemo(() => {
    if (navData?.items && navData.items.length > 0) {
      return navData.items;
    }
    if (authMenus && authMenus.length > 0) {
      return authMenus.map((m) => ({
        menu_id: m.menu_id,
        parent_id: m.parent_id,
        menu_name: m.menu_name,
        menu_caption: m.menu_caption,
        menu_icon: m.menu_icon,
        menu_url: m.menu_url,
        form_name: m.form_name,
        web_route: resolveWebRouteFromLegacy(m.menu_url, m.form_name, m.web_route),
        is_web_enabled: m.is_web_enabled ?? true,
        menu_order: m.menu_order ?? 0,
        is_active: true,
        can_view: m.can_view,
        can_add: m.can_add,
        can_edit: m.can_edit,
        can_delete: m.can_delete,
      }));
    }
    return buildFallbackMenuItems(roleId);
  }, [navData?.items, authMenus, roleId]);

  const menuTree = useMemo(() => buildMenuTree(resolvedMenuItems), [resolvedMenuItems]);

  const allFolderGroupIds = useMemo(() => {
    const ids: number[] = [];
    const collect = (nodes: MenuTreeNode[]) => {
      for (const n of nodes) {
        if (n.children.length > 0 && !n.item.web_route) {
          ids.push(n.item.menu_id);
          collect(n.children);
        }
      }
    };
    collect(menuTree);
    return ids;
  }, [menuTree]);

  const areAllGroupsCollapsed =
    allFolderGroupIds.length > 0 &&
    allFolderGroupIds.every((id) => collapsedGroups.has(id)) &&
    (!isDev || devConsoleCollapsed);

  const toggleAllGroups = () => {
    if (areAllGroupsCollapsed) {
      setCollapsedGroups(new Set());
      setDevConsoleCollapsed(false);
    } else {
      setCollapsedGroups(new Set(allFolderGroupIds));
      if (isDev) setDevConsoleCollapsed(true);
    }
  };

  const filteredTree = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    if (!q) return menuTree;
    const filterNodes = (nodes: MenuTreeNode[]): MenuTreeNode[] =>
      nodes
        .map((n) => {
          const kids = filterNodes(n.children);
          const selfHit =
            n.item.menu_name.toLowerCase().includes(q) ||
            (n.item.form_name ?? '').toLowerCase().includes(q) ||
            (n.item.menu_url ?? '').toLowerCase().includes(q);
          if (selfHit || kids.length > 0) {
            return { ...n, children: selfHit ? n.children : kids };
          }
          return null;
        })
        .filter((x): x is MenuTreeNode => x !== null);
    return filterNodes(menuTree);
  }, [menuTree, menuSearch]);

  // Flat navigable leaf items for Compact Icon Rail mode
  const railLeafItems = useMemo(() => {
    const leaves: BackofficeMenuItem[] = [];
    const collect = (nodes: MenuTreeNode[]) => {
      for (const n of nodes) {
        if (n.item.web_route) leaves.push(n.item);
        if (n.children.length > 0) collect(n.children);
      }
    };
    collect(menuTree);
    return leaves;
  }, [menuTree]);

  const fullCurrentPath = `${location.pathname}${location.search}`;

  const activeMeta = useMemo(() => {
    const devHit = SUPER_ADMIN_CONSOLE_ITEMS.find((it) => it.path === location.pathname);
    if (devHit) {
      return { group: 'SUPER ADMIN CONSOLE', label: devHit.label, route: devHit.path };
    }
    const flat = resolvedMenuItems;
    const exact = flat.find((m) => m.web_route === fullCurrentPath);
    if (exact) return { group: exact.parent_name || 'Backoffice', label: exact.menu_name, route: exact.web_route! };
    const byPath = flat.find((m) => m.web_route && m.web_route.split('?')[0] === location.pathname);
    if (byPath) return { group: byPath.parent_name || 'Backoffice', label: byPath.menu_name, route: location.pathname };
    return {
      group: 'Ringkasan',
      label: location.pathname === '/backoffice' ? 'Dashboard' : location.pathname.split('/').pop() || 'Backoffice',
      route: fullCurrentPath,
    };
  }, [resolvedMenuItems, fullCurrentPath, location.pathname]);

  const [openTabs, setOpenTabs] = useState<OpenTab[]>(() =>
    isCashier
      ? [{ path: '/backoffice/settings/hardware', label: 'Printer & Perangkat Lokal' }]
      : [{ path: '/backoffice', label: 'Dashboard' }],
  );

  useEffect(() => {
    if (!activeMeta.route) return;
    setOpenTabs((prev) => {
      if (prev.some((t) => t.path === activeMeta.route)) return prev;
      return [...prev.slice(-11), { path: activeMeta.route, label: activeMeta.label }];
    });
  }, [activeMeta.route, activeMeta.label]);

  const toggleGroup = (menuId: number) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(menuId)) next.delete(menuId);
      else next.add(menuId);
      return next;
    });
  };

  const closeTab = (path: string) => {
    setOpenTabs((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((t) => t.path !== path);
      if (fullCurrentPath === path || location.pathname === path) {
        navigate(next[next.length - 1].path);
      }
      return next;
    });
  };

  const toggleDesktopSidebar = () => {
    setSidebarMode((prev) => (prev === 'closed' ? 'open' : 'closed'));
  };

  const renderMenuNode = (node: MenuTreeNode) => {
    const { item, children } = node;
    const Icon = resolveMenuIcon(item);

    if (children.length > 0 && !item.web_route) {
      const isClosed = !menuSearch.trim() && collapsedGroups.has(item.menu_id);
      return (
        <div key={item.menu_id} className="space-y-0.5">
          <button
            type="button"
            onClick={() => toggleGroup(item.menu_id)}
            className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[11px] font-bold uppercase tracking-wider text-slate-400 hover:text-white hover:bg-slate-800/60 transition"
          >
            <span className="flex items-center gap-2 truncate">
              <Icon className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
              <span className="truncate">{item.menu_name}</span>
            </span>
            {isClosed ? <ChevronRight className="h-3.5 w-3.5 shrink-0" /> : <ChevronDown className="h-3.5 w-3.5 shrink-0" />}
          </button>
          {!isClosed && <div className="pl-2 space-y-0.5 border-l border-slate-800/80 ml-3">{children.map(renderMenuNode)}</div>}
        </div>
      );
    }

    if (!item.web_route) return null;
    const target = item.web_route;
    const isExactActive = target.includes('?') ? fullCurrentPath === target : location.pathname === target && !location.search;

    return (
      <NavLink
        key={item.menu_id}
        to={target}
        title={item.menu_name}
        className={() =>
          `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition ${
            isExactActive
              ? 'bg-indigo-600 text-white shadow-sm font-semibold'
              : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
          }`
        }
      >
        <Icon className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{item.menu_name}</span>
      </NavLink>
    );
  };

  const renderExpandedSidebarContent = (isMobileDrawer: boolean) => (
    <>
      <div className="h-14 px-3.5 flex items-center justify-between gap-2 border-b border-slate-800/80 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <TenantBrandLogo size="sm" />
          <div className="leading-tight min-w-0">
            <div className="font-bold text-white text-sm truncate">{branding.app_title || 'Syaamil Group'}</div>
            <div className="text-[10px] text-slate-400 truncate">
              {isDev
                ? `${branding.tenant_code || 'TENANT'} • Dev (99)`
                : `${branding.app_subtitle || 'SYSPro Backoffice'} • ${navData?.count ?? 0} modul`}
            </div>
          </div>
        </div>

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(false)}
            className="p-1.5 rounded-lg bg-slate-900 text-slate-400 hover:text-white"
            aria-label="Tutup menu"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setSidebarMode('rail')}
              title="Mode Ringkas Ikon"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
            >
              <Columns2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setSidebarMode('closed')}
              title="Tutup Sidebar (Ctrl+B)"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Quick Sidebar Menu Search + Expand/Collapse All Groups */}
      <div className="p-2.5 border-b border-slate-800/80 shrink-0 flex items-center gap-1.5">
        <div className="relative flex-1 min-w-0">
          <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            ref={isMobileDrawer ? undefined : searchInputRef}
            type="text"
            value={menuSearch}
            onChange={(e) => setMenuSearch(e.target.value)}
            placeholder="Cari menu / form..."
            className="w-full rounded-lg bg-slate-900 border border-slate-800 pl-8 pr-6 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
          />
          {menuSearch && (
            <button
              type="button"
              onClick={() => setMenuSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={toggleAllGroups}
          title={areAllGroupsCollapsed ? 'Buka semua grup menu' : 'Tutup semua grup menu'}
          className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700 shrink-0"
        >
          {areAllGroupsCollapsed ? <ChevronsUpDown className="h-3.5 w-3.5" /> : <ChevronsDownUp className="h-3.5 w-3.5" />}
        </button>
      </div>

      <nav className="flex-1 p-2.5 space-y-2 overflow-y-auto no-scrollbar">
        {navError && (
          <button
            type="button"
            onClick={() => void refetchNav()}
            className="w-full rounded-lg bg-amber-500/15 border border-amber-500/30 px-2.5 py-1.5 text-left text-[10px] text-amber-200 hover:bg-amber-500/25"
          >
            Mode menu fallback aktif. Ketuk untuk sinkron DB `t_menu`.
          </button>
        )}
        {!isCashier && (
          <NavLink
            to="/backoffice"
            end
            className={({ isActive }) =>
              `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition ${
                isActive ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
              }`
            }
          >
            <LayoutDashboard className="h-4 w-4 shrink-0" />
            <span>Dashboard Ringkasan</span>
          </NavLink>
        )}

        {/* SUPER ADMIN CONSOLE (frmMDI.vb CreateDeveloperMenu -> nbgDeveloper, strictly role_id = 99) */}
        {isDev && filteredDevConsoleItems.length > 0 && (
          <div className="rounded-xl border border-rose-500/35 bg-gradient-to-b from-rose-950/50 to-slate-900/90 p-1.5 space-y-0.5 shadow-inner">
            <button
              type="button"
              onClick={() => setDevConsoleCollapsed((v) => !v)}
              className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-[11px] font-extrabold uppercase tracking-wider text-rose-300 hover:text-white hover:bg-rose-500/20 transition"
            >
              <span className="flex items-center gap-2 truncate">
                <Terminal className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                <span className="truncate">SUPER ADMIN CONSOLE</span>
              </span>
              {!menuSearch.trim() && devConsoleCollapsed ? (
                <ChevronRight className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 shrink-0" />
              )}
            </button>
            {(Boolean(menuSearch.trim()) || !devConsoleCollapsed) && (
              <div className="space-y-0.5 pt-0.5">
                {filteredDevConsoleItems.map((devItem) => {
                  const DevIcon = devItem.icon;
                  const active = location.pathname === devItem.path;
                  return (
                    <NavLink
                      key={devItem.id}
                      to={devItem.path}
                      className={() =>
                        `flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-semibold transition ${
                          active
                            ? devItem.danger
                              ? 'bg-rose-600 text-white shadow-sm'
                              : 'bg-rose-500/90 text-white shadow-sm'
                            : devItem.danger
                              ? 'text-rose-300 hover:bg-rose-950/80 hover:text-rose-100'
                              : 'text-slate-200 hover:bg-slate-800/90 hover:text-white'
                        }`
                      }
                    >
                      <DevIcon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{devItem.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {filteredTree.map(renderMenuNode)}
      </nav>

      {/* Quick Launch POS Cashier & Customer Display */}
      <div className="p-3 border-t border-slate-800 space-y-2 shrink-0 pb-safe">
        {canOpenCashier && (
          <button
            type="button"
            onClick={() => {
              saveLastBackofficeRoute(location.pathname, location.search);
              navigate('/pos');
            }}
            title={`Pindah cepat ke Layar Kasir POS (${PORTAL_SWITCH_SHORTCUT})`}
            className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 px-3 text-xs font-bold flex items-center justify-between gap-2 shadow"
          >
            <span className="inline-flex items-center gap-2">
              <ShoppingCart className="h-4 w-4" />
              Buka Layar Kasir POS
            </span>
            <kbd className="rounded bg-emerald-800/80 border border-emerald-400/30 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-100">
              {PORTAL_SWITCH_SHORTCUT}
            </kbd>
          </button>
        )}
        <button
          type="button"
          onClick={() =>
            window.open(`/display/${encodeURIComponent(terminalId)}`, `syspro-display-${terminalId}`, 'noopener')
          }
          className="w-full rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 py-2 px-3 text-xs font-semibold flex items-center justify-center gap-2"
        >
          <Monitor className="h-3.5 w-3.5 text-indigo-400" />
          Customer Display
        </button>
      </div>
    </>
  );

  const renderRailSidebarContent = () => (
    <>
      <div className="h-14 flex flex-col items-center justify-center border-b border-slate-800/80 shrink-0">
        <button
          type="button"
          onClick={() => setSidebarMode('open')}
          title={`Lebarkan Sidebar (${branding.app_title || 'Syaamil Group'})`}
          className="relative group rounded-xl transition hover:scale-105"
        >
          <TenantBrandLogo size="md" />
          <span className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow ring-2 ring-slate-950">
            <PanelLeftOpen className="h-2.5 w-2.5" />
          </span>
        </button>
      </div>

      <div className="p-2 border-b border-slate-800/80 flex justify-center shrink-0">
        <button
          type="button"
          onClick={() => {
            setSidebarMode('open');
            window.setTimeout(() => searchInputRef.current?.focus(), 60);
          }}
          title="Cari Menu / Form"
          className="h-9 w-9 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 flex items-center justify-center text-slate-400 hover:text-white"
        >
          <Search className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 py-2 px-2 space-y-1.5 overflow-y-auto flex flex-col items-center no-scrollbar">
        {!isCashier && (
          <NavLink
            to="/backoffice"
            end
            title="Dashboard Ringkasan"
            className={({ isActive }) =>
              `h-9 w-9 rounded-xl flex items-center justify-center transition shrink-0 ${
                isActive ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:bg-slate-800 hover:text-white'
              }`
            }
          >
            <LayoutDashboard className="h-4 w-4" />
          </NavLink>
        )}

        {isDev && (
          <NavLink
            to="/backoffice/settings/super-console"
            title="SUPER ADMIN CONSOLE (role_id: 99)"
            className={({ isActive }) =>
              `h-9 w-9 rounded-xl flex items-center justify-center transition shrink-0 border ${
                isActive
                  ? 'bg-rose-600 border-rose-500 text-white shadow-sm'
                  : 'bg-rose-950/60 border-rose-500/40 text-rose-300 hover:bg-rose-600 hover:text-white'
              }`
            }
          >
            <Terminal className="h-4 w-4" />
          </NavLink>
        )}

        <div className="w-6 h-px bg-slate-800 my-1 shrink-0" />

        {railLeafItems.map((item) => {
          const Icon = resolveMenuIcon(item);
          const target = item.web_route!;
          const isExactActive = target.includes('?')
            ? fullCurrentPath === target
            : location.pathname === target && !location.search;
          return (
            <NavLink
              key={item.menu_id}
              to={target}
              title={item.parent_name ? `${item.parent_name} • ${item.menu_name}` : item.menu_name}
              className={() =>
                `h-9 w-9 rounded-xl flex items-center justify-center transition shrink-0 ${
                  isExactActive
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`
              }
            >
              <Icon className="h-4 w-4" />
            </NavLink>
          );
        })}
      </nav>

      <div className="p-2 border-t border-slate-800 space-y-1.5 flex flex-col items-center shrink-0">
        {canOpenCashier && (
          <button
            type="button"
            onClick={() => {
              saveLastBackofficeRoute(location.pathname, location.search);
              navigate('/pos');
            }}
            title={`Buka Layar Kasir POS (${PORTAL_SWITCH_SHORTCUT})`}
            className="h-9 w-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center shadow"
          >
            <ShoppingCart className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={() =>
            window.open(`/display/${encodeURIComponent(terminalId)}`, `syspro-display-${terminalId}`, 'noopener')
          }
          title="Buka Customer Display"
          className="h-9 w-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-indigo-400 flex items-center justify-center"
        >
          <Monitor className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setSidebarMode('closed')}
          title="Sembunyikan Penuh Sidebar (Ctrl+B)"
          className="h-8 w-9 rounded-lg text-slate-500 hover:text-white hover:bg-slate-800 flex items-center justify-center"
        >
          <PanelLeftClose className="h-3.5 w-3.5" />
        </button>
      </div>
    </>
  );

  const [devRuntimeHealth, setDevRuntimeHealth] = useState<{
    appEnv: string;
    dbName: string;
    dbHost?: string;
    isProdBackend?: boolean;
  } | null>(null);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    let cancelled = false;
    const apiBase = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api/v1').replace(/\/+$/, '');
    fetch(`${apiBase}/health`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const env = String(data.app_env ?? '').trim();
        const dbName = String(data.database?.name ?? '').trim();
        const dbHost = String(data.database?.host ?? '').trim();
        if (env && env !== 'production' && dbName) {
          setDevRuntimeHealth({ appEnv: env, dbName, dbHost });
        } else {
          setDevRuntimeHealth({ appEnv: 'production', dbName: 'PRODUCTION (Hidden)', isProdBackend: true });
        }
      })
      .catch(() => {
        if (!cancelled) setDevRuntimeHealth(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <div className="min-h-[100dvh] bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Resizable Collapsible Sidebar (lg+): Open (196-420px) | Icon Rail (68px) | Closed (0px) */}
      <aside
        style={{
          width:
            sidebarMode === 'open'
              ? `${sidebarWidth}px`
              : sidebarMode === 'rail'
                ? `${SIDEBAR_RAIL_WIDTH}px`
                : '0px',
        }}
        className={`hidden lg:flex syspro-sidebar bg-slate-950 text-slate-200 flex-col shrink-0 sticky top-0 h-[100dvh] overflow-hidden ${
          isResizingSidebar ? 'transition-none' : 'transition-[width] duration-200 ease-out'
        } ${sidebarMode === 'closed' ? 'border-r-0' : 'border-r border-slate-800/90'}`}
      >
        {sidebarMode === 'rail' ? renderRailSidebarContent() : sidebarMode === 'open' ? renderExpandedSidebarContent(false) : null}
      </aside>

      {/* Sleek Draggable Sidebar Splitter (Desktop lg+) */}
      {sidebarMode !== 'closed' && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Ubah lebar sidebar"
          onMouseDown={startSidebarResize}
          onDoubleClick={resetSidebarWidth}
          title="Geser kiri/kanan untuk ubah lebar sidebar • Klik 2x untuk reset"
          className="hidden lg:flex sticky top-0 h-[100dvh] w-3 -ml-1.5 -mr-1.5 z-30 shrink-0 cursor-col-resize select-none group items-center justify-center"
        >
          {/* Full-height subtle accent hairline */}
          <div
            className={`w-[2px] h-full transition-colors duration-150 ${
              isResizingSidebar
                ? 'bg-indigo-500 shadow-[0_0_10px_rgba(99,102,241,0.65)]'
                : 'bg-transparent group-hover:bg-indigo-500/70'
            }`}
          />
          {/* Centered sleek 2x5 dotted grip pill */}
          <div
            className={`absolute flex items-center justify-center rounded-full border px-[3px] py-2 transition-all duration-150 ${
              isResizingSidebar
                ? 'border-indigo-400 bg-indigo-600/20 dark:bg-slate-900 shadow-[0_0_12px_rgba(99,102,241,0.45)] scale-105'
                : 'border-slate-300/80 dark:border-slate-700/90 bg-white/95 dark:bg-slate-900/95 shadow-sm opacity-75 group-hover:opacity-100 group-hover:border-indigo-400 dark:group-hover:border-indigo-500 group-hover:shadow-md'
            }`}
          >
            <span className="grid grid-cols-2 gap-[2.5px]">
              {Array.from({ length: 10 }).map((_, dotIdx) => (
                <span
                  key={dotIdx}
                  className={`h-[2px] w-[2px] rounded-full transition-colors ${
                    isResizingSidebar
                      ? 'bg-indigo-400'
                      : 'bg-slate-400 dark:bg-slate-500 group-hover:bg-indigo-500 dark:group-hover:bg-indigo-400'
                  }`}
                />
              ))}
            </span>
          </div>
        </div>
      )}

      {/* Mobile & Tablet Off-Canvas Drawer (< lg) */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] syspro-sidebar bg-slate-950 text-slate-200 flex flex-col h-[100dvh] shadow-2xl border-r border-slate-800">
            {renderExpandedSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 px-3 sm:px-5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 sticky top-0 z-30">
          <div className="flex items-center gap-2 min-w-0">
            {/* Mobile Drawer Trigger (< lg) */}
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
              aria-label="Buka menu navigasi"
            >
              <Menu className="h-4 w-4" />
            </button>

            {/* Desktop Sidebar Open / Close Button (lg+, Ctrl+B) */}
            <button
              type="button"
              onClick={toggleDesktopSidebar}
              title={
                sidebarMode === 'closed'
                  ? 'Buka Menu Sidebar (Ctrl+B)'
                  : 'Tutup Menu Sidebar (Ctrl+B)'
              }
              className={`hidden lg:inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                sidebarMode === 'closed'
                  ? 'border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {sidebarMode === 'closed' ? (
                <>
                  <PanelLeftOpen className="h-4 w-4" />
                  <span>Menu</span>
                </>
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>

            {sidebarMode === 'rail' && (
              <button
                type="button"
                onClick={() => setSidebarMode('open')}
                title="Lebarkan Teks Sidebar"
                className="hidden lg:inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50"
              >
                <PanelLeftOpen className="h-3.5 w-3.5 text-indigo-500" />
                <span>Lebarkan</span>
              </button>
            )}

            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 min-w-0">
              <span className="font-semibold text-slate-700 dark:text-slate-300 hidden sm:inline">Backoffice</span>
              <ChevronRight className="h-3.5 w-3.5 hidden sm:inline shrink-0" />
              <span className="hidden md:inline truncate">{activeMeta.group}</span>
              <ChevronRight className="h-3.5 w-3.5 hidden md:inline shrink-0" />
              <span className="font-bold text-slate-900 dark:text-white truncate">{activeMeta.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {canOpenCashier && (
              <button
                type="button"
                onClick={() => {
                  saveLastBackofficeRoute(location.pathname, location.search);
                  navigate('/pos');
                }}
                title={`Pindah cepat ke Layar Kasir POS (${PORTAL_SWITCH_SHORTCUT}) — halaman Backoffice ini akan diingat saat kembali`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white px-2.5 sm:px-3 py-1.5 text-xs font-bold shadow-xs transition"
              >
                <ShoppingCart className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Kasir POS</span>
                <kbd className="hidden md:inline-block rounded bg-emerald-800/80 border border-emerald-400/30 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-100 leading-none">
                  {PORTAL_SWITCH_SHORTCUT}
                </kbd>
              </button>
            )}
            {isDev && (
              <button
                type="button"
                onClick={() => navigate('/backoffice/settings/super-console')}
                title="Klik untuk membuka Super Admin Console (frmMDI Developer Mode)"
                className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 text-[10px] font-extrabold tracking-wide shadow-xs transition"
              >
                <Terminal className="h-3 w-3 shrink-0" />
                <span className="hidden xl:inline">MODE: SUPER DEVELOPER (Maintenance)</span>
                <span className="xl:hidden">SUPER DEV (99)</span>
              </button>
            )}
            {import.meta.env.DEV && devRuntimeHealth && (
              <span
                title={`Mode Backend: ${devRuntimeHealth.appEnv.toUpperCase()} | Database: ${devRuntimeHealth.dbName}${devRuntimeHealth.dbHost ? ` (${devRuntimeHealth.dbHost})` : ''} — Badge ini otomatis hilang saat build production`}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-mono font-bold border ${
                  devRuntimeHealth.isProdBackend
                    ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200 border-rose-300 dark:border-rose-700'
                    : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                }`}
              >
                <Database className="h-3 w-3 shrink-0" />
                <span>
                  {devRuntimeHealth.isProdBackend
                    ? 'DB: PRODUCTION!'
                    : `${devRuntimeHealth.appEnv.toUpperCase()}: ${devRuntimeHealth.dbName}`}
                </span>
              </span>
            )}            <span
              title={isOnline ? 'Koneksi WFA Online' : 'Offline — periksa koneksi internet'}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold border ${
                isOnline
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                  : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
              }`}
            >
              {isOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              <span className="hidden sm:inline">{isOnline ? 'WFA Online' : 'Offline'}</span>
            </span>
            <PWAInstallBanner compact />
            <ThemeMenuDropdown />
            <UserMenuDropdown />
          </div>
        </header>

        {/* Browser-style Multi-Document Tab Bar (Tablet & Desktop) */}
        <div className="hidden md:flex px-4 pt-2 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 items-center gap-1 overflow-x-auto no-scrollbar">
          {openTabs.map((tab) => {
            const active = tab.path === fullCurrentPath || (!tab.path.includes('?') && tab.path === location.pathname && !location.search);
  return (
              <div
                key={tab.path}
                onClick={() => navigate(tab.path)}
                className={`group flex items-center gap-2 rounded-t-xl px-3 py-1.5 text-xs font-semibold cursor-pointer border border-b-0 transition whitespace-nowrap ${
                  active
                    ? 'bg-slate-100 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-indigo-700 dark:text-indigo-300'
                    : 'bg-transparent border-transparent text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
                }`}
              >
                <span>{tab.label}</span>
                {openTabs.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(tab.path);
                    }}
                    className="rounded p-0.5 opacity-60 hover:opacity-100 hover:bg-slate-300/60 dark:hover:bg-slate-700"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <main className="flex-1 min-w-0 p-3 sm:p-4 lg:p-5 pb-20 lg:pb-5 overflow-y-auto overflow-x-hidden no-scrollbar">
          {!isOnline && (
            <div className="mb-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-3.5 py-2 text-xs font-semibold text-amber-800 dark:text-amber-200 flex items-center gap-2">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>Anda sedang offline — menampilkan data terakhir di perangkat ini.</span>
            </div>
          )}
          <Outlet />
        </main>
      </div>

      {/* WFA Mobile & Tablet Bottom Navigation (< lg) */}
      <nav
        className={`lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid ${
          isCashier ? 'grid-cols-4' : canOpenCashier ? 'grid-cols-5' : 'grid-cols-4'
        } pb-safe`}
      >
        {isCashier ? (
          <>
            <NavLink
              to="/backoffice/settings/hardware"
              className={({ isActive }) =>
                `flex flex-col items-center justify-center py-2 text-[10px] font-bold transition ${
                  isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500 dark:text-slate-400'
                }`
              }
            >
              <Printer className="h-4 w-4 mb-0.5" />
              <span>Printer</span>
            </NavLink>
            <NavLink
              to="/backoffice/settings/password"
              className={({ isActive }) =>
                `flex flex-col items-center justify-center py-2 text-[10px] font-bold transition ${
                  isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500 dark:text-slate-400'
                }`
              }
            >
              <KeyRound className="h-4 w-4 mb-0.5" />
              <span>Password</span>
            </NavLink>
          </>
        ) : (
          <>
            <NavLink
              to="/backoffice"
              end
              className={({ isActive }) =>
                `flex flex-col items-center justify-center py-2 text-[10px] font-bold transition ${
                  isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500 dark:text-slate-400'
                }`
              }
            >
              <LayoutDashboard className="h-4 w-4 mb-0.5" />
              <span>Dashboard</span>
            </NavLink>
            <NavLink
              to="/backoffice/reports"
              className={({ isActive }) =>
                `flex flex-col items-center justify-center py-2 text-[10px] font-bold transition ${
                  isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500 dark:text-slate-400'
                }`
              }
            >
              <BarChart3 className="h-4 w-4 mb-0.5" />
              <span>Laporan</span>
            </NavLink>
            <NavLink
              to="/backoffice/reports/stok"
              className={({ isActive }) =>
                `flex flex-col items-center justify-center py-2 text-[10px] font-bold transition ${
                  isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500 dark:text-slate-400'
                }`
              }
            >
              <Package className="h-4 w-4 mb-0.5" />
              <span>Stok</span>
            </NavLink>
          </>
        )}
        {canOpenCashier && (
          <button
            type="button"
            onClick={() => {
              saveLastBackofficeRoute(location.pathname, location.search);
              navigate('/pos');
            }}
            className="flex flex-col items-center justify-center py-2 text-[10px] font-bold text-emerald-600 dark:text-emerald-400"
          >
            <ShoppingCart className="h-4 w-4 mb-0.5" />
            <span>Kasir POS</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          className="flex flex-col items-center justify-center py-2 text-[10px] font-bold text-slate-600 dark:text-slate-300"
        >
          <Menu className="h-4 w-4 mb-0.5" />
          <span>Semua Menu</span>
        </button>
      </nav>
    </div>
  );
}
