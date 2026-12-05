import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import type {
  LoginResponse,
  MenuAccess,
  Outlet,
  Pameran,
  UserProfile,
  UserRole,
  UserScope,
} from '../types/pos';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

interface AuthState {
  sessionId: string | null;
  accessToken: string | null;
  refreshToken: string | null;
  isSuperAdmin: boolean;
  user: UserProfile | null;
  role: UserRole | null;
  scopes: UserScope[];
  menus: MenuAccess[];
  accessibleOutlets: Outlet[];
  accessiblePameran: Pameran[];
  activeOutlet: Outlet | null;
  activePameran: Pameran | null;
  terminalId: string;

  setSession: (payload: LoginResponse, terminalId: string) => void;
  setActiveOutlet: (outlet: Outlet | null) => void;
  setActivePameran: (pameran: Pameran | null) => void;
  setTerminalId: (terminalId: string) => void;
  hasPermission: (
    flag: keyof Omit<UserRole, 'role_id' | 'role_name' | 'description' | 'access_mode' | 'default_landing'>,
  ) => boolean;
  logout: (opts?: { skipRemote?: boolean } | unknown) => void;
}

/**
 * Helper penentu role Kasir (role_id = 2 atau CASHIER_ONLY).
 */
export function isCashierAuthState(state: {
  isSuperAdmin?: boolean;
  user?: Pick<UserProfile, 'role_id'> | null;
  role?: Pick<UserRole, 'role_id' | 'access_mode'> | null;
  scopes?: Array<Pick<UserScope, 'role_id'>>;
}): boolean {
  if (state.isSuperAdmin) return false;
  const userRoleId = state.user?.role_id ?? null;
  const roleId = state.role?.role_id ?? null;
  if (userRoleId === 1 || userRoleId === 99 || roleId === 1 || roleId === 99) {
    return false;
  }
  if (userRoleId === 2 || roleId === 2) return true;
  if (state.role?.access_mode === 'CASHIER_ONLY') return true;
  if ((state.scopes ?? []).some((sc) => sc.role_id === 2)) return true;
  return false;
}

function stripSessionFields(parsed: { state?: Partial<AuthState>; version?: number }): string {
  return JSON.stringify({
    ...parsed,
    state: {
      ...parsed.state,
      sessionId: null,
      accessToken: null,
      refreshToken: null,
      isSuperAdmin: false,
      user: null,
      role: null,
      scopes: [],
      menus: [],
      accessibleOutlets: [],
      accessiblePameran: [],
      activeOutlet: null,
      activePameran: null,
    },
  });
}

/**
 * Storage tab-only untuk SELURUH role (Kasir, Admin, Developer, SPV):
 * - Token & profil sesi hanya disimpan di sessionStorage (bertahan saat F5 refresh,
 *   tetapi langsung hilang ketika tab/browser ditutup sehingga wajib login ulang).
 * - Hanya terminalId yang tetap disimpan di localStorage agar nama terminal PC tidak hilang.
 */
const tabOnlyAuthStorage: StateStorage = {
  getItem: (name) => {
    if (typeof window === 'undefined') return null;

    const tabRaw = window.sessionStorage.getItem(name);
    if (tabRaw) return tabRaw;

    const localRaw = window.localStorage.getItem(name);
    if (!localRaw) return null;

    try {
      const parsed = JSON.parse(localRaw) as { state?: Partial<AuthState>; version?: number };
      if (parsed?.state?.accessToken || parsed?.state?.refreshToken) {
        const cleaned = stripSessionFields(parsed);
        window.localStorage.setItem(name, cleaned);
        return cleaned;
      }
    } catch {
      // Abaikan error parsing
    }
    return localRaw;
  },

  setItem: (name, value) => {
    if (typeof window === 'undefined') return;
    window.sessionStorage.setItem(name, value);
    try {
      const parsed = JSON.parse(value) as { state?: Partial<AuthState>; version?: number };
      window.localStorage.setItem(name, stripSessionFields(parsed));
    } catch {
      window.localStorage.removeItem(name);
    }
  },

  removeItem: (name) => {
    if (typeof window === 'undefined') return;
    window.sessionStorage.removeItem(name);
    window.localStorage.removeItem(name);
  },
};

function resolveSyncedPameran(outlet: Outlet | null, pameranList: Pameran[]): Pameran | null {
  if (!outlet) return null;
  const code = outlet.outlet_code.trim().toLowerCase();
  const matched =
    pameranList.find((p) => p.outlet_id != null && p.outlet_id === outlet.outlet_id) ??
    pameranList.find((p) => p.kode_pameran.trim().toLowerCase() === code);
  if (matched) return matched;
  return {
    kode_pameran: outlet.outlet_code,
    pameran_id: null,
    tenant_id: outlet.tenant_id ?? null,
    outlet_id: outlet.outlet_id,
    nama_pameran: outlet.outlet_name,
    is_current_event: Boolean(outlet.is_current_event),
    tax_rate: outlet.tax_rate ?? 0,
    service_charge_rate: outlet.service_charge_rate ?? 0,
    rounding_mode: outlet.rounding_mode ?? 'NONE',
    rounding_value: outlet.rounding_value ?? 100,
    currency_symbol: 'Rp',
    is_tax_included: outlet.is_tax_included ?? true,
    header_struk_1: outlet.receipt_header,
    header_struk_2: outlet.receipt_header_2,
    footer_struk_1: outlet.receipt_footer,
    footer_struk_2: outlet.receipt_footer_2,
  };
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      sessionId: null,
      accessToken: null,
      refreshToken: null,
      isSuperAdmin: false,
      user: null,
      role: null,
      scopes: [],
      menus: [],
      accessibleOutlets: [],
      accessiblePameran: [],
      activeOutlet: null,
      activePameran: null,
      terminalId: 'WEB-POS-01',

      setSession: (payload, terminalId) => {
        const outlets = payload.accessible_outlets ?? [];
        const pameran = payload.accessible_pameran ?? [];

        const defaultOutlet =
          outlets.find((o) => o.outlet_id === payload.user.default_outlet_id) ??
          outlets.find((o) => o.outlet_id === payload.user.outlet_id) ??
          outlets.find((o) => o.is_current_event) ??
          outlets[0] ??
          null;

        const defaultPameran =
          resolveSyncedPameran(defaultOutlet, pameran) ??
          pameran.find((p) => p.is_current_event) ??
          pameran.find((p) => p.pameran_id === payload.user.pameran_id) ??
          pameran[0] ??
          null;

        set({
          sessionId: payload.session_id ?? null,
          accessToken: payload.access_token,
          refreshToken: payload.refresh_token,
          isSuperAdmin: payload.is_super_admin,
          user: payload.user,
          role: payload.role,
          scopes: payload.scopes ?? [],
          menus: payload.menus ?? [],
          accessibleOutlets: outlets,
          accessiblePameran: pameran,
          activeOutlet: defaultOutlet,
          activePameran: defaultPameran,
          terminalId: terminalId.trim() || 'WEB-POS-01',
        });
      },

      setActiveOutlet: (outlet) =>
        set((state) => ({
          activeOutlet: outlet,
          activePameran: outlet ? resolveSyncedPameran(outlet, state.accessiblePameran) : state.activePameran,
        })),
      setActivePameran: (pameran) => set({ activePameran: pameran }),
      setTerminalId: (terminalId) => set({ terminalId: terminalId.trim() || 'WEB-POS-01' }),

      hasPermission: (flag) => {
        const state = get();
        if (state.isSuperAdmin) return true;
        return Boolean(state.role?.[flag]);
      },

      logout: (opts) => {
        const currentToken = get().accessToken;
        const skipRemote = Boolean(
          opts &&
            typeof opts === 'object' &&
            'skipRemote' in opts &&
            (opts as { skipRemote?: boolean }).skipRemote,
        );
        if (!skipRemote && currentToken && typeof fetch !== 'undefined') {
          void fetch(`${API_BASE}/api/v1/auth/logout`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${currentToken}`,
            },
            keepalive: true,
          }).catch(() => {});
        }
        set({
          sessionId: null,
          accessToken: null,
          refreshToken: null,
          isSuperAdmin: false,
          user: null,
          role: null,
          scopes: [],
          menus: [],
          accessibleOutlets: [],
          accessiblePameran: [],
          activeOutlet: null,
          activePameran: null,
        });
      },
    }),
    {
      name: 'syspro-pos-auth',
      storage: createJSONStorage(() => tabOnlyAuthStorage),
    },
  ),
);