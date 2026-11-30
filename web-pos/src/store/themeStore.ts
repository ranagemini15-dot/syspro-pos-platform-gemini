import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ThemeMode = 'light' | 'dark';
export type ThemeAccent = 'indigo' | 'emerald' | 'amber' | 'slate';

interface ThemeState {
  mode: ThemeMode;
  accent: ThemeAccent;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
  setAccent: (accent: ThemeAccent) => void;
  applyToDom: () => void;
}

function syncDom(mode: ThemeMode, accent: ThemeAccent) {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', mode === 'dark');
  document.documentElement.setAttribute('data-accent', accent);
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => ({
      mode: 'light',
      accent: 'indigo',
      setMode: (mode) => {
        syncDom(mode, get().accent);
        set({ mode });
      },
      toggleMode: () => {
        const next: ThemeMode = get().mode === 'dark' ? 'light' : 'dark';
        syncDom(next, get().accent);
        set({ mode: next });
      },
      setAccent: (accent) => {
        syncDom(get().mode, accent);
        set({ accent });
      },
      applyToDom: () => {
        syncDom(get().mode, get().accent);
      },
    }),
    {
      name: 'syspro-pos-theme-v1',
      onRehydrateStorage: () => (state) => {
        if (state) syncDom(state.mode, state.accent);
      },
    },
  ),
);
