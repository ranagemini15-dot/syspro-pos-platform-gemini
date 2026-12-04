import { Check, Laptop, Maximize2, Minimize2, Moon, Palette, RotateCcw, Settings2, Sun } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { THEME_PRESETS, type ThemeMode, useThemeStore } from '../../store/themeStore';
import { useBrandingStore } from '../../store/brandingStore';
import { useAuthStore } from '../../store/authStore';
import { isDeveloperRole, resolveSessionRoleId, ROLE_ID_ADMIN } from '../../lib/roleAccess';

interface ThemeSelectorProps {
  onClose?: () => void;
}

const MODE_OPTIONS: { id: ThemeMode; label: string; icon: typeof Sun }[] = [
  { id: 'light', label: 'Terang', icon: Sun },
  { id: 'dark', label: 'Gelap', icon: Moon },
  { id: 'system', label: 'Otomatis', icon: Laptop },
];

export function ThemeSelector({ onClose }: ThemeSelectorProps) {
  const navigate = useNavigate();
  const {
    mode,
    accent,
    density,
    userCustomized,
    tenantDefaultAccent,
    setMode,
    setAccent,
    setDensity,
    resetToTenantDefault,
  } = useThemeStore();
  const { branding } = useBrandingStore();
  const { user, role, scopes } = useAuthStore();

  const roleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  const canEditTenantBranding = isDeveloperRole(roleId) || roleId === ROLE_ID_ADMIN;

  return (
    <div className="space-y-3.5 p-3.5 text-xs">
      {/* Mode Tampilan (Terang / Gelap / Otomatis OS) */}
      <div>
        <div className="font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px] mb-1.5">
          Mode Tampilan
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {MODE_OPTIONS.map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 font-semibold transition ${
                  active
                    ? 'border-indigo-500 bg-indigo-600 text-white shadow-xs'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Palet Tema Intuitif (6 Preset dengan Preview Warna Sidebar & Aksen) */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <div className="flex items-center gap-1 font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
            <Palette className="h-3 w-3" />
            Tema Warna &amp; Nuansa
          </div>
          {userCustomized && (
            <button
              type="button"
              onClick={() => resetToTenantDefault()}
              title={`Kembalikan ke default tenant (${branding.app_title})`}
              className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              Default Tenant
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {THEME_PRESETS.map((p) => {
            const active = accent === p.id;
            const isTenantDefault = tenantDefaultAccent === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setAccent(p.id)}
                title={p.tagline}
                className={`relative flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition ${
                  active
                    ? 'border-indigo-500 bg-slate-50 dark:bg-slate-800/90 ring-1 ring-indigo-500/40'
                    : 'border-slate-200 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                {/* Mini Dual-Tone Swatch (Sidebar + Accent) */}
                <span
                  className="relative h-6 w-6 rounded-lg shrink-0 flex items-center justify-center shadow-xs overflow-hidden border border-black/15"
                  style={{ backgroundColor: p.sidebarPreview }}
                >
                  <span
                    className="h-3.5 w-3.5 rounded-full"
                    style={{
                      background: `linear-gradient(135deg, ${p.swatch}, ${p.secondarySwatch})`,
                    }}
                  />
                  {active && (
                    <span className="absolute inset-0 bg-black/25 flex items-center justify-center">
                      <Check className="h-3 w-3 text-white stroke-[3]" />
                    </span>
                  )}
                </span>
                <div className="min-w-0 leading-tight">
                  <div className="font-bold text-[11px] text-slate-800 dark:text-slate-100 truncate">
                    {p.label}
                  </div>
                  <div className="text-[9px] text-slate-400 truncate">
                    {isTenantDefault ? 'Default Tenant' : p.tagline}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Kepadatan Grid & Tabel */}
      <div>
        <div className="font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px] mb-1.5">
          Kepadatan Tabel
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setDensity('comfortable')}
            className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 font-semibold transition ${
              density === 'comfortable'
                ? 'border-indigo-500 bg-indigo-600 text-white'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Maximize2 className="h-3 w-3" /> Nyaman
          </button>
          <button
            type="button"
            onClick={() => setDensity('compact')}
            className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 font-semibold transition ${
              density === 'compact'
                ? 'border-indigo-500 bg-indigo-600 text-white'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Minimize2 className="h-3 w-3" /> Ringkas
          </button>
        </div>
      </div>

      {/* Quick shortcut to Tenant Branding & Logo Settings (Admin / Developer) */}
      {canEditTenantBranding && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              onClose?.();
              navigate('/backoffice/company/tenant');
            }}
            className="w-full flex items-center justify-between rounded-xl px-2.5 py-2 text-[11px] font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition"
          >
            <span className="inline-flex items-center gap-1.5">
              <Settings2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              Atur Logo &amp; Tema Tenant
            </span>
            <span className="text-[10px] text-slate-400 truncate max-w-[90px]">{branding.tenant_code}</span>
          </button>
        </div>
      )}
    </div>
  );
}
