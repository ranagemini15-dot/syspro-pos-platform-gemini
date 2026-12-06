import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  ClipboardCheck,
  Command,
  LayoutDashboard,
  Monitor,
  Package,
  PackagePlus,
  ReceiptText,
  RotateCcw,
  ScrollText,
  Search,
  ShoppingCart,
  Sparkles,
  Tag,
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

interface PaletteAction {
  id: string;
  label: string;
  hint: string;
  category: 'POS' | 'Backoffice' | 'Laporan' | 'Pengaturan';
  route: string;
  adminOnly?: boolean;
  icon: typeof ShoppingCart;
}

export function CommandPalette() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { user, role, scopes, menus, terminalId, accessToken } = useAuthStore();
  const isPublicRoute = isPublicNoAuthPath(pathname);
  const roleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  const menusCount = menus?.length ?? 0;
  const canAccessBackoffice = canRoleAccessBackoffice(roleId, role, menusCount);
  const canAccessCashier = canRoleAccessCashier(roleId, role, menusCount);
  const isSupplier = isSupplierRole(roleId);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);

  const actions: PaletteAction[] = useMemo(() => {
    const list: PaletteAction[] = [
      { id: 'pos', label: 'Layar Kasir Web POS', hint: '/pos', category: 'POS', route: '/pos', icon: ShoppingCart },
      { id: 'display', label: `Buka Customer Display (${terminalId})`, hint: `/display/${terminalId}`, category: 'POS', route: `/display/${encodeURIComponent(terminalId)}`, icon: Monitor },
      { id: 'bo-dash', label: 'Dashboard Eksekutif Backoffice', hint: '/backoffice', category: 'Backoffice', route: '/backoffice', adminOnly: true, icon: LayoutDashboard },
      { id: 'bo-sales', label: 'Daftar Penjualan Pameran', hint: '/backoffice/penjualan-pameran', category: 'Backoffice', route: '/backoffice/penjualan-pameran', adminOnly: true, icon: ReceiptText },
      { id: 'bo-prod', label: 'Master Produk & Foto (frmProduk)', hint: '/backoffice/produk', category: 'Backoffice', route: '/backoffice/produk', adminOnly: true, icon: Package },
      { id: 'bo-paket', label: 'Paket Bundling (t_paket)', hint: '/backoffice/transaksi/paket', category: 'Backoffice', route: '/backoffice/transaksi/paket', adminOnly: true, icon: Sparkles },
      { id: 'bo-promo', label: 'Promo 6-Tabel & Event Pameran', hint: '/backoffice/promos', category: 'Backoffice', route: '/backoffice/promos', adminOnly: true, icon: Tag },
      { id: 'bo-retur', label: 'Retur Penjualan (frmReturPameran)', hint: '/backoffice/transaksi/retur', category: 'Backoffice', route: '/backoffice/transaksi/retur', adminOnly: true, icon: RotateCcw },
      { id: 'bo-opn', label: 'Stok Opname & Audit Fisik', hint: '/backoffice/transaksi/stok-opname', category: 'Backoffice', route: '/backoffice/transaksi/stok-opname', adminOnly: true, icon: ClipboardCheck },
      { id: 'bo-beli', label: 'Pembelian / Stok Masuk', hint: '/backoffice/transaksi/pembelian', category: 'Backoffice', route: '/backoffice/transaksi/pembelian', adminOnly: true, icon: PackagePlus },
      { id: 'bo-rep', label: 'Laporan Penjualan, Deduksi HRD & Komisi PIC', hint: '/backoffice/reports', category: 'Laporan', route: '/backoffice/reports', adminOnly: true, icon: BarChart3 },
      { id: 'bo-stok', label: 'Laporan Stok Lokasi & History Mutasi', hint: '/backoffice/reports/stok', category: 'Laporan', route: '/backoffice/reports/stok', adminOnly: true, icon: Package },
      { id: 'bo-cust', label: 'Data Pelanggan & Member (Umum + Karyawan)', hint: '/backoffice/master/pelanggan', category: 'Backoffice', route: '/backoffice/master/pelanggan', adminOnly: true, icon: Users },
      { id: 'bo-mem', label: 'Master Membership & Loyalty Rules (t_membership)', hint: '/backoffice/master/membership', category: 'Backoffice', route: '/backoffice/master/membership', adminOnly: true, icon: Sparkles },
      { id: 'bo-emp', label: 'Data Karyawan & Wiraniaga (HRIS & Sales)', hint: '/backoffice/master/karyawan', category: 'Backoffice', route: '/backoffice/master/karyawan', adminOnly: true, icon: Users },
      { id: 'bo-pics', label: 'Master PIC & Pembawa Rombongan (t_sales)', hint: '/backoffice/promos?tab=pics', category: 'Backoffice', route: '/backoffice/promos?tab=pics', adminOnly: true, icon: Users },
      { id: 'bo-cfd', label: 'Smart CFD Signage & Broadcast Pusat', hint: '/backoffice/settings/cfd', category: 'Pengaturan', route: '/backoffice/settings/cfd', adminOnly: true, icon: Monitor },
      { id: 'bo-int', label: 'Open Integration Hub & API Key HRIS', hint: '/backoffice/settings/integrations', category: 'Pengaturan', route: '/backoffice/settings/integrations', adminOnly: true, icon: Sparkles },
      { id: 'bo-audit', label: 'Audit Trail Operasional (t_audit_log)', hint: '/backoffice/settings/audit', category: 'Pengaturan', route: '/backoffice/settings/audit', adminOnly: true, icon: ScrollText },
    ];
    return list.filter((a) => {
      if (a.adminOnly) return canAccessBackoffice;
      if (a.id === 'pos') return canAccessCashier;
      return true;
    });
  }, [canAccessBackoffice, canAccessCashier, terminalId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.hint.toLowerCase().includes(q),
    );
  }, [actions, query]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query, open]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!accessToken || isSupplier || isPublicRoute) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
        setQuery('');
        return;
      }
      if (!open) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIdx((i) => Math.min(Math.max(0, filtered.length - 1), i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && filtered[selectedIdx]) {
        e.preventDefault();
        const picked = filtered[selectedIdx];
        setOpen(false);
        navigate(picked.route);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [accessToken, isSupplier, isPublicRoute, open, filtered, selectedIdx, navigate]);

  if (!open || isPublicRoute) return null;

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-950/70 backdrop-blur-xs flex items-start justify-center pt-[12vh] p-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
          <Search className="h-4 w-4 text-indigo-500 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ketik nama modul, laporan, atau rute (Ctrl+K)..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white focus:outline-none"
          />
          <button type="button" onClick={() => setOpen(false)} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-4 w-4 text-slate-400" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">Modul tidak ditemukan.</div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === selectedIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => {
                    setOpen(false);
                    navigate(item.route);
                  }}
                  className={`w-full px-4 py-2.5 flex items-center justify-between text-left transition ${
                    active ? 'bg-indigo-50 dark:bg-indigo-950/60' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400'}`} />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{item.label}</div>
                      <div className="text-[10px] font-mono text-slate-400">{item.hint}</div>
                    </div>
                  </div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 shrink-0">
                    {item.category}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[10px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <Command className="h-3 w-3" /> ↑ ↓ Enter buka modul
            {canAccessBackoffice && canAccessCashier && (
              <span className="ml-2 text-indigo-500 dark:text-indigo-400 font-semibold">
                • {PORTAL_SWITCH_SHORTCUT} pindah cepat Kasir ↔ Backoffice
              </span>
            )}
          </span>
          <span>Esc tutup</span>
        </div>
      </div>
    </div>
  );
}
