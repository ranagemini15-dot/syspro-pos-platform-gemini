import { TvDisplayPairingPage } from './pages/TvDisplayPairingPage';
import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from './store/authStore';
import {
  ROLE_ID_CASHIER,
  canRoleAccessBackoffice,
  canRoleAccessCashier,
  isAdminOrDeveloperRole,
  isSupplierRole,
  resolveSessionRoleId,
} from './lib/roleAccess';
import { LoginPage } from './pages/LoginPage';
import { LoadingSpinner } from './components/common/LoadingSpinner';
import { CommandPalette } from './components/common/CommandPalette';
import { PortalQuickSwitcher } from './components/common/PortalQuickSwitcher';
import { SessionHeartbeatGuard } from './components/common/SessionHeartbeatGuard';
import { ServiceWorkerUpdateGuard } from './components/common/ServiceWorkerUpdateGuard';
import { IdleSessionGuard } from './components/common/IdleSessionGuard';
import { POSDeviceAllowlistGuard } from './components/pos/POSDeviceAllowlistGuard';
import { HelpQuickLauncher } from './components/common/HelpQuickLauncher';

// Code-split POS Cashier, Backoffice & Display routes so mobile/WFA initial bundle stays tiny (< 90 kB gzip)
const POSCashierPage = lazy(() =>
  import('./pages/POSCashierPage').then((m) => ({ default: m.POSCashierPage })),
);
const CustomerDisplayPage = lazy(() =>
  import('./pages/CustomerDisplayPage').then((m) => ({ default: m.CustomerDisplayPage })),
);
const CustomerFeedbackPage = lazy(() =>
  import('./pages/CustomerFeedbackPage').then((m) => ({ default: m.CustomerFeedbackPage })),
);
const BackofficeLayout = lazy(() =>
  import('./components/BackofficeLayout').then((m) => ({ default: m.BackofficeLayout })),
);
const BackofficeDashboardPage = lazy(() =>
  import('./pages/backoffice/BackofficeDashboardPage').then((m) => ({ default: m.BackofficeDashboardPage })),
);
const PenjualanPameranPage = lazy(() =>
  import('./pages/backoffice/PenjualanPameranPage').then((m) => ({ default: m.PenjualanPameranPage })),
);
const MasterProductsPage = lazy(() =>
  import('./pages/backoffice/MasterProductsPage').then((m) => ({ default: m.MasterProductsPage })),
);
const OutletsPameranPage = lazy(() =>
  import('./pages/backoffice/OutletsPameranPage').then((m) => ({ default: m.OutletsPameranPage })),
);
const WarehouseManagementPage = lazy(() =>
  import('./pages/backoffice/WarehouseManagementPage').then((m) => ({ default: m.WarehouseManagementPage })),
);
const SCMHubPage = lazy(() =>
  import('./pages/backoffice/SCMHubPage').then((m) => ({ default: m.SCMHubPage })),
);
const ReleaseControlPage = lazy(() =>
  import('./pages/backoffice/ReleaseControlPage').then((m) => ({ default: m.ReleaseControlPage })),
);
const PromosEventsPage = lazy(() =>
  import('./pages/backoffice/PromosEventsPage').then((m) => ({ default: m.PromosEventsPage })),
);
const EventCalendarPage = lazy(() =>
  import('./pages/backoffice/EventCalendarPage').then((m) => ({ default: m.EventCalendarPage })),
);
const WisataQuranLandingPage = lazy(() =>
  import('./pages/WisataQuranLandingPage').then((m) => ({ default: m.WisataQuranLandingPage })),
);
const PublicReservationStatusPage = lazy(() =>
  import('./pages/PublicReservationStatusPage').then((m) => ({ default: m.PublicReservationStatusPage })),
);
const SupplierPortalPage = lazy(() =>
  import('./pages/SupplierPortalPage').then((m) => ({ default: m.SupplierPortalPage })),
);
const SupplierLoginPage = lazy(() =>
  import('./pages/SupplierLoginPage').then((m) => ({ default: m.SupplierLoginPage })),
);
const HelpCenterPage = lazy(() =>
  import('./pages/HelpCenterPage').then((m) => ({ default: m.HelpCenterPage })),
);
const UsersRbacPage = lazy(() =>
  import('./pages/backoffice/UsersRbacPage').then((m) => ({ default: m.UsersRbacPage })),
);
const ShiftMonitorEODPage = lazy(() =>
  import('./pages/backoffice/ShiftMonitorEODPage').then((m) => ({ default: m.ShiftMonitorEODPage })),
);
const SalesReportPage = lazy(() =>
  import('./pages/backoffice/SalesReportPage').then((m) => ({ default: m.SalesReportPage })),
);
const MasterMenuPage = lazy(() =>
  import('./pages/backoffice/MasterMenuPage').then((m) => ({ default: m.MasterMenuPage })),
);
const RoleAccessMatrixPage = lazy(() =>
  import('./pages/backoffice/RoleAccessMatrixPage').then((m) => ({ default: m.RoleAccessMatrixPage })),
);
const CompanySetupPage = lazy(() =>
  import('./pages/backoffice/CompanySetupPage').then((m) => ({ default: m.CompanySetupPage })),
);
const PrintTagPricePage = lazy(() =>
  import('./pages/backoffice/PrintTagPricePage').then((m) => ({ default: m.PrintTagPricePage })),
);
const MasterEntitiesPage = lazy(() =>
  import('./pages/backoffice/MasterEntitiesPage').then((m) => ({ default: m.MasterEntitiesPage })),
);
const InventoryOpsPage = lazy(() =>
  import('./pages/backoffice/InventoryOpsPage').then((m) => ({ default: m.InventoryOpsPage })),
);
const SettingsToolsPage = lazy(() =>
  import('./pages/backoffice/SettingsToolsPage').then((m) => ({ default: m.SettingsToolsPage })),
);
const DocumentDesignerPage = lazy(() =>
  import('./pages/backoffice/DocumentDesignerPage').then((m) => ({ default: m.DocumentDesignerPage })),
);

const AccountingHubPage = lazy(() =>
  import('./pages/backoffice/AccountingHubPage').then((m) => ({ default: m.AccountingHubPage })),
);
const ERPApprovalsPage = lazy(() =>
  import('./pages/backoffice/ERPApprovalsPage').then((m) => ({ default: m.ERPApprovalsPage })),
);
const SalesO2CHubPage = lazy(() =>
  import('./pages/backoffice/SalesO2CHubPage').then((m) => ({ default: m.SalesO2CHubPage })),
);
const ProcurementP2PHubPage = lazy(() =>
  import('./pages/backoffice/ProcurementP2PHubPage').then((m) => ({ default: m.ProcurementP2PHubPage })),
);
const WMSEnterpriseHubPage = lazy(() =>
  import('./pages/backoffice/WMSEnterpriseHubPage').then((m) => ({ default: m.WMSEnterpriseHubPage })),
);
const FinanceControllingHubPage = lazy(() =>
  import('./pages/backoffice/FinanceControllingHubPage').then((m) => ({ default: m.FinanceControllingHubPage })),
);
const ExecutiveBIHubPage = lazy(() =>
  import('./pages/backoffice/ExecutiveBIHubPage').then((m) => ({ default: m.ExecutiveBIHubPage })),
);
const ERPCoreDNAHubPage = lazy(() =>
  import('./pages/backoffice/ERPCoreDNAHubPage').then((m) => ({ default: m.ERPCoreDNAHubPage })),
);
const ERPCommercialHubPage = lazy(() =>
  import('./pages/backoffice/ERPCommercialHubPage').then((m) => ({ default: m.ERPCommercialHubPage })),
);
const ERPPrintingOpsHubPage = lazy(() =>
  import('./pages/backoffice/ERPPrintingOpsHubPage').then((m) => ({ default: m.ERPPrintingOpsHubPage })),
);
const ERPManufacturingHubPage = lazy(() =>
  import('./pages/backoffice/ERPManufacturingHubPage').then((m) => ({ default: m.ERPManufacturingHubPage })),
);
const ERPPlanningDMSHubPage = lazy(() =>
  import('./pages/backoffice/ERPPlanningDMSHubPage').then((m) => ({ default: m.ERPPlanningDMSHubPage })),
);
const ERPFinanceEnterpriseHubPage = lazy(() =>
  import('./pages/backoffice/ERPFinanceEnterpriseHubPage').then((m) => ({ default: m.ERPFinanceEnterpriseHubPage })),
);
const ERPMfgQualityHubPage = lazy(() =>
  import('./pages/backoffice/ERPMfgQualityHubPage').then((m) => ({ default: m.ERPMfgQualityHubPage })),
);
const ERPCommercialGrowthHubPage = lazy(() =>
  import('./pages/backoffice/ERPCommercialGrowthHubPage').then((m) => ({ default: m.ERPCommercialGrowthHubPage })),
);

const SupplierSalesReportPage = lazy(() =>
  import('./pages/backoffice/SupplierSalesReportPage').then((m) => ({
    default: m.SupplierSalesReportPage,
  })),
);

const MasterLookupPage = lazy(() =>
  import('./pages/backoffice/MasterLookupPage').then((m) => ({ default: m.MasterLookupPage })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 45_000,
      gcTime: 1000 * 60 * 30,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      networkMode: 'offlineFirst',
      retry: 1,
    },
  },
});

function RequireNonCashier({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const role = useAuthStore((s) => s.role);
  const scopes = useAuthStore((s) => s.scopes);
  const roleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  if (roleId === ROLE_ID_CASHIER) {
    return <Navigate to="/pos" replace />;
  }
  return <>{children}</>;
}

function RequireAuth({ children }: { children: ReactNode }) {
  const token = useAuthStore((s) => s.accessToken);
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function RequireCashierPortal({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const role = useAuthStore((s) => s.role);
  const scopes = useAuthStore((s) => s.scopes);
  const menus = useAuthStore((s) => s.menus);
  const roleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  if (isSupplierRole(roleId)) {
    return <Navigate to="/supplier" replace />;
  }
  if (!canRoleAccessCashier(roleId, role, menus?.length ?? 0)) {
    return <Navigate to="/backoffice" replace />;
  }
  return <>{children}</>;
}

function RequireBackofficePortal({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const role = useAuthStore((s) => s.role);
  const scopes = useAuthStore((s) => s.scopes);
  const menus = useAuthStore((s) => s.menus);
  const roleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  if (isSupplierRole(roleId)) {
    return <Navigate to="/supplier" replace />;
  }
  if (!canRoleAccessBackoffice(roleId, role, menus?.length ?? 0)) {
    return <Navigate to="/pos" replace />;
  }
  return <>{children}</>;
}

function RequireSupplierPortal({ children }: { children: ReactNode }) {
  const token = useAuthStore((s) => s.accessToken);
  const user = useAuthStore((s) => s.user);
  const role = useAuthStore((s) => s.role);
  const scopes = useAuthStore((s) => s.scopes);
  if (!token) {
    return <Navigate to="/supplier/login" replace />;
  }
  const roleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  if (!isSupplierRole(roleId)) {
    return <Navigate to="/backoffice" replace />;
  }
  return <>{children}</>;
}

function BackofficeHomeRoute() {
  const user = useAuthStore((s) => s.user);
  const role = useAuthStore((s) => s.role);
  const scopes = useAuthStore((s) => s.scopes);
  const roleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);
  if (roleId === ROLE_ID_CASHIER) {
    return <Navigate to="/backoffice/settings/hardware" replace />;
  }
  return <BackofficeDashboardPage />;
}

/**
 * Strict numeric role_id guard per README §3 (Role Isolation):
 * Cashier (role_id = 2) and non-admin roles are strictly denied access to User/Role/Menu/Org management.
 */
function RequireAdminOrDeveloper({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const role = useAuthStore((s) => s.role);
  const scopes = useAuthStore((s) => s.scopes);
  const roleId = resolveSessionRoleId(user?.role_id, role?.role_id, scopes);

  if (!isAdminOrDeveloperRole(roleId)) {
    return <Navigate to="/pos" replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <CommandPalette />
        <PortalQuickSwitcher />
        <HelpQuickLauncher />
        <SessionHeartbeatGuard />
        <ServiceWorkerUpdateGuard />
        <IdleSessionGuard />
        <Suspense fallback={<LoadingSpinner fullscreen label="Memuat modul SYSPro POS..." />}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/pos"
              element={
                <RequireAuth>
                  <RequireCashierPortal>
                    <POSDeviceAllowlistGuard>
                      <POSCashierPage />
                    </POSDeviceAllowlistGuard>
                  </RequireCashierPortal>
                </RequireAuth>
              }
            />
            <Route
              path="/backoffice"
              element={
                <RequireAuth>
                  <RequireBackofficePortal>
                    <BackofficeLayout />
                  </RequireBackofficePortal>
                </RequireAuth>
              }
            >
              <Route index element={<BackofficeHomeRoute />} />
              <Route path="produk" element={<MasterProductsPage />} />
              <Route path="print-tag-price" element={<PrintTagPricePage />} />
              <Route path="master/:entity" element={<MasterEntitiesPage />} />

              <Route
                path="company/:level"
                element={
                  <RequireAdminOrDeveloper>
                    <CompanySetupPage />
                  </RequireAdminOrDeveloper>
                }
              />
              <Route
                path="outlets"
                element={
                  <RequireAdminOrDeveloper>
                    <OutletsPameranPage />
                  </RequireAdminOrDeveloper>
                }
              />
              <Route path="warehouses" element={<WarehouseManagementPage />} />

              <Route path="promos" element={<PromosEventsPage />} />
              <Route path="event-calendar" element={<EventCalendarPage />} />
              <Route
                path="release-control"
                element={
                  <RequireAdminOrDeveloper>
                    <ReleaseControlPage />
                  </RequireAdminOrDeveloper>
                }
              />
              <Route path="scm" element={<SCMHubPage />} />
              <Route path="penjualan-pameran" element={<PenjualanPameranPage />} />
              <Route path="transaksi/pembelian" element={<InventoryOpsPage view="pembelian" />} />
              <Route path="transaksi/retur" element={<InventoryOpsPage view="retur" />} />
              <Route path="transaksi/stok-opname" element={<InventoryOpsPage view="stok-opname" />} />
              <Route path="transaksi/paket" element={<InventoryOpsPage view="paket" />} />
          <Route path="accounting" element={<RequireNonCashier><AccountingHubPage /></RequireNonCashier>} />
          <Route path="master/lookup" element={<RequireNonCashier><MasterLookupPage /></RequireNonCashier>} />

              <Route path="reports" element={<SalesReportPage />} />
          <Route path="reports/shifts" element={<ShiftMonitorEODPage />} />
              <Route path="reports/supplier-sales" element={<SupplierSalesReportPage />} />
              <Route path="reports/stok" element={<InventoryOpsPage view="stok" />} />
              <Route path="reports/history-stok" element={<InventoryOpsPage view="history-stok" />} />

              <Route
                path="menus"
                element={
                  <RequireAdminOrDeveloper>
                    <MasterMenuPage />
                  </RequireAdminOrDeveloper>
                }
              />
              <Route
                path="users"
                element={
                  <RequireAdminOrDeveloper>
                    <UsersRbacPage />
                  </RequireAdminOrDeveloper>
                }
              />
              <Route
                path="role-access"
                element={
                  <RequireAdminOrDeveloper>
                    <RoleAccessMatrixPage />
                  </RequireAdminOrDeveloper>
                }
              />
              <Route
                path="document-designer"
                element={
                  <RequireAdminOrDeveloper>
                    <DocumentDesignerPage />
                  </RequireAdminOrDeveloper>
                }
              />
              <Route path="approvals" element={<RequireNonCashier><ERPApprovalsPage /></RequireNonCashier>} />
              <Route path="sales-o2c" element={<RequireNonCashier><SalesO2CHubPage /></RequireNonCashier>} />
              <Route path="procurement-p2p" element={<RequireNonCashier><ProcurementP2PHubPage /></RequireNonCashier>} />
              <Route path="wms-enterprise" element={<RequireNonCashier><WMSEnterpriseHubPage /></RequireNonCashier>} />
              <Route path="finance-controlling" element={<RequireNonCashier><FinanceControllingHubPage /></RequireNonCashier>} />
              <Route path="executive-bi" element={<RequireNonCashier><ExecutiveBIHubPage /></RequireNonCashier>} />
              <Route path="erp-core-dna" element={<RequireNonCashier><ERPCoreDNAHubPage /></RequireNonCashier>} />
              <Route path="erp-commercial" element={<RequireNonCashier><ERPCommercialHubPage /></RequireNonCashier>} />
              <Route path="erp-printing-ops" element={<RequireNonCashier><ERPPrintingOpsHubPage /></RequireNonCashier>} />
              <Route path="erp-manufacturing" element={<RequireNonCashier><ERPManufacturingHubPage /></RequireNonCashier>} />
              <Route path="erp-planning-dms" element={<RequireNonCashier><ERPPlanningDMSHubPage /></RequireNonCashier>} />
              <Route path="erp-finance-enterprise" element={<RequireNonCashier><ERPFinanceEnterpriseHubPage /></RequireNonCashier>} />
              <Route path="erp-mfg-quality" element={<RequireNonCashier><ERPMfgQualityHubPage /></RequireNonCashier>} />
              <Route path="erp-commercial-growth" element={<RequireNonCashier><ERPCommercialGrowthHubPage /></RequireNonCashier>} />
              <Route path="settings/:section" element={<SettingsToolsPage />} />
              <Route path="*" element={<Navigate to="/backoffice" replace />} />
            </Route>
            <Route path="/supplier/login" element={<SupplierLoginPage />} />
            <Route
              path="/supplier"
              element={
                <RequireSupplierPortal>
                  <SupplierPortalPage />
                </RequireSupplierPortal>
              }
            />
            <Route path="/tv" element={<TvDisplayPairingPage />} />
            <Route path="/display/:terminalId" element={<CustomerDisplayPage />} />
            <Route path="/rate/:kodePenjualan" element={<CustomerFeedbackPage />} />
            <Route path="/rate" element={<CustomerFeedbackPage />} />
          <Route path="/e-receipt/:kodePenjualan" element={<CustomerFeedbackPage />} />
          <Route path="/e-receipt" element={<CustomerFeedbackPage />} />
          <Route path="/wisata-quran/struk/:kodePenjualan" element={<CustomerFeedbackPage />} />
          <Route path="/wisata-quran/struk" element={<CustomerFeedbackPage />} />
            <Route path="/wisata-quran" element={<WisataQuranLandingPage />} />
            <Route path="/wisata-quran/:reservSlug" element={<PublicReservationStatusPage />} />
            <Route path="/wisata-quran/*" element={<Navigate to="/wisata-quran" replace />} />
            <Route path="/help" element={<HelpCenterPage />} />
            <Route path="/help/:slug" element={<HelpCenterPage />} />
            <Route path="*" element={<Navigate to="/pos" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
