import { create } from 'zustand';
import { backofficeApi, type TenantBranding } from '../lib/backofficeApi';
import { useThemeStore } from './themeStore';

export const DEFAULT_SYAAMIL_BRANDING: TenantBranding = {
  tenant_id: 1,
  tenant_code: 'SYAAMIL',
  tenant_name: 'Syaamil Group',
  brand_name: 'Syaamil Group',
  app_title: 'Syaamil Group',
  app_subtitle: 'SYSPro Point of Sales',
  logo_url: '/syaamil-group-logo.svg',
  default_theme_mode: 'dark',
  default_theme_preset: 'syaamil',
};

function syncDocumentBranding(b: TenantBranding) {
  if (typeof document === 'undefined') return;
  const title = b.app_title?.trim() || b.brand_name?.trim() || b.tenant_name?.trim() || 'Syaamil Group';
  document.title = `${title} — POS & Backoffice`;

  const logo = b.logo_url?.trim() || '/syaamil-group-logo.svg';
  let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.href = logo;
}

interface BrandingState {
  branding: TenantBranding;
  loaded: boolean;
  setBranding: (b: TenantBranding, forceApplyTheme?: boolean) => void;
  loadPublicBranding: () => Promise<void>;
  loadSessionBranding: () => Promise<void>;
}

export const useBrandingStore = create<BrandingState>((set) => ({
  branding: DEFAULT_SYAAMIL_BRANDING,
  loaded: false,
  setBranding: (b, forceApplyTheme = false) => {
    const merged: TenantBranding = {
      ...DEFAULT_SYAAMIL_BRANDING,
      ...b,
      logo_url: b.logo_url?.trim() || '/syaamil-group-logo.svg',
      app_title: b.app_title?.trim() || b.brand_name?.trim() || b.tenant_name?.trim() || 'Syaamil Group',
      app_subtitle: b.app_subtitle?.trim() || 'SYSPro Point of Sales',
    };
    syncDocumentBranding(merged);
    const theme = useThemeStore.getState();
    theme.applyTenantDefault(merged.default_theme_mode, merged.default_theme_preset);
    if (forceApplyTheme) {
      theme.resetToTenantDefault();
    }
    set({ branding: merged, loaded: true });
  },
  loadPublicBranding: async () => {
    try {
      const b = await backofficeApi.getPublicBranding();
      useBrandingStore.getState().setBranding(b);
    } catch {
      syncDocumentBranding(DEFAULT_SYAAMIL_BRANDING);
      set({ loaded: true });
    }
  },
  loadSessionBranding: async () => {
    try {
      const b = await backofficeApi.getSessionBranding();
      useBrandingStore.getState().setBranding(b);
    } catch {
      // Fallback to public branding if session endpoint fails
      await useBrandingStore.getState().loadPublicBranding();
    }
  },
}));
