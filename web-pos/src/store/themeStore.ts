import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ThemeAccent = 'syaamil' | 'indigo' | 'ocean' | 'amber' | 'rose' | 'slate';
export type ThemeDensity = 'comfortable' | 'compact';

export interface ThemePresetMeta {
  id: ThemeAccent;
  label: string;
  tagline: string;
  swatch: string;
  secondarySwatch: string;
  sidebarPreview: string;
}

export const THEME_PRESETS: ThemePresetMeta[] = [
  {
    id: 'syaamil',
    label: 'Syaamil Emerald',
    tagline: 'Hijau zamrud & emas khas Syaamil Group',
    swatch: '#059669',
    secondarySwatch: '#f59e0b',
    sidebarPreview: '#041f1a',
  },
  {
    id: 'indigo',
    label: 'SYSPro Indigo',
    tagline: 'Biru indigo modern & tajam',
    swatch: '#4f46e5',
    secondarySwatch: '#818cf8',
    sidebarPreview: '#020617',
  },
  {
    id: 'ocean',
    label: 'Ocean Blue',
    tagline: 'Biru laut sejuk untuk shift panjang',
    swatch: '#0284c7',
    secondarySwatch: '#38bdf8',
    sidebarPreview: '#071a2b',
  },
  {
    id: 'amber',
    label: 'Warm Gold',
    tagline: 'Nuansa hangat buku & pameran',
    swatch: '#d97706',
    secondarySwatch: '#fbbf24',
    sidebarPreview: '#1c150c',
  },
  {
    id: 'rose',
    label: 'Crimson Retail',
    tagline: 'Kontras tinggi & energik',
    swatch: '#e11d48',
    secondarySwatch: '#fb7185',
    sidebarPreview: '#1c0c14',
  },
  {
    id: 'slate',
    label: 'Minimal Graphite',
    tagline: 'Monokrom bersih & fokus data',
    swatch: '#475569',
    secondarySwatch: '#94a3b8',
    sidebarPreview: '#09090b',
  },
];

export function normalizeThemeAccent(raw?: string | null): ThemeAccent {
  const v = (raw ?? '').trim().toLowerCase();
  if (v === 'emerald') return 'syaamil';
  if (v === 'syaamil' || v === 'indigo' || v === 'ocean' || v === 'amber' || v === 'rose' || v === 'slate') {
    return v;
  }
  return 'syaamil';
}

export function normalizeThemeMode(raw?: string | null): ThemeMode {
  const v = (raw ?? '').trim().toLowerCase();
  if (v === 'light' || v === 'dark' || v === 'system') return v;
  return 'dark';
}

function resolveEffectiveDark(mode: ThemeMode): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
}

function syncDom(mode: ThemeMode, accent: ThemeAccent, density: ThemeDensity) {
  if (typeof document === 'undefined') return;
  const isDark = resolveEffectiveDark(mode);
  document.documentElement.classList.toggle('dark', isDark);
  document.documentElement.setAttribute('data-accent', accent);
  document.documentElement.setAttribute('data-density', density);
}

interface ThemeState {
  mode: ThemeMode;
  accent: ThemeAccent;
  density: ThemeDensity;
  userCustomized: boolean;
  tenantDefaultMode: ThemeMode;
  tenantDefaultAccent: ThemeAccent;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
  setAccent: (accent: ThemeAccent) => void;
  setDensity: (density: ThemeDensity) => void;
  applyTenantDefault: (mode?: string | null, accent?: string | null) => void;
  resetToTenantDefault: () => void;
  applyToDom: () => void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => ({
      mode: 'dark',
      accent: 'syaamil',
      density: 'comfortable',
      userCustomized: false,
      tenantDefaultMode: 'dark',
      tenantDefaultAccent: 'syaamil',
      setMode: (mode) => {
        syncDom(mode, get().accent, get().density);
        set({ mode, userCustomized: true });
      },
      toggleMode: () => {
        const currentlyDark = resolveEffectiveDark(get().mode);
        const next: ThemeMode = currentlyDark ? 'light' : 'dark';
        syncDom(next, get().accent, get().density);
        set({ mode: next, userCustomized: true });
      },
      setAccent: (accent) => {
        syncDom(get().mode, accent, get().density);
        set({ accent, userCustomized: true });
      },
      setDensity: (density) => {
        syncDom(get().mode, get().accent, density);
        set({ density });
      },
      applyTenantDefault: (rawMode, rawAccent) => {
        const nextMode = normalizeThemeMode(rawMode);
        const nextAccent = normalizeThemeAccent(rawAccent);
        const state = get();
        if (!state.userCustomized) {
          syncDom(nextMode, nextAccent, state.density);
          set({
            mode: nextMode,
            accent: nextAccent,
            tenantDefaultMode: nextMode,
            tenantDefaultAccent: nextAccent,
          });
        } else {
          set({
            tenantDefaultMode: nextMode,
            tenantDefaultAccent: nextAccent,
          });
        }
      },
      resetToTenantDefault: () => {
        const { tenantDefaultMode, tenantDefaultAccent, density } = get();
        syncDom(tenantDefaultMode, tenantDefaultAccent, density);
        set({
          mode: tenantDefaultMode,
          accent: tenantDefaultAccent,
          userCustomized: false,
        });
      },
      applyToDom: () => {
        const { mode, accent, density } = get();
        syncDom(mode, accent, density);
      },
    }),
    {
      name: 'syspro-pos-theme-v2',
      onRehydrateStorage: () => (state) => {
        if (state) {
          const safeAccent = normalizeThemeAccent(state.accent);
          const safeMode = normalizeThemeMode(state.mode);
          syncDom(safeMode, safeAccent, state.density || 'comfortable');
        }
      },
    },
  ),
);

// React automatically to OS color scheme changes when mode === 'system'
if (typeof window !== 'undefined' && window.matchMedia) {
  const mql = window.matchMedia('(prefers-color-scheme: dark)');
  mql.addEventListener?.('change', () => {
    const st = useThemeStore.getState();
    if (st.mode === 'system') {
      st.applyToDom();
    }
  });
}
