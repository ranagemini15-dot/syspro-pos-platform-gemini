import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  LoginResponse,
  MenuAccess,
  Outlet,
  Pameran,
  UserProfile,
  UserRole,
  UserScope,
} from '../types/pos';

interface AuthState {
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
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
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
          outlets[0] ??
          null;

        const defaultPameran =
          pameran.find((p) => p.is_current_event) ??
          pameran.find((p) => p.pameran_id === payload.user.pameran_id) ??
          pameran[0] ??
          null;

        set({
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

      setActiveOutlet: (outlet) => set({ activeOutlet: outlet }),
      setActivePameran: (pameran) => set({ activePameran: pameran }),
      setTerminalId: (terminalId) => set({ terminalId: terminalId.trim() || 'WEB-POS-01' }),

      hasPermission: (flag) => {
        const state = get();
        if (state.isSuperAdmin) return true;
        return Boolean(state.role?.[flag]);
      },

      logout: () =>
        set({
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
        }),
    }),
    {
      name: 'syspro-pos-auth',
    },
  ),
);
