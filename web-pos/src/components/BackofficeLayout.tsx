import { MainLayout } from './layout/MainLayout';

/**
 * BackofficeLayout delegates directly to the standardized enterprise MainLayout
 * (README §7: hierarchical sidebar, multi-document tabs, Light/Dark theme, numeric role_id isolation).
 */
export function BackofficeLayout() {
  return <MainLayout />;
}
