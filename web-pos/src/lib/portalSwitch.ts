export const PORTAL_SWITCH_SHORTCUT = 'Alt+P';

const LAST_BACKOFFICE_ROUTE_KEY = 'syspro-last-backoffice-route';

/**
 * Remembers the last visited Backoffice route (including query tabs such as
 * `/backoffice/reports?tab=sales`) so a supervisor who jumps to Cashier POS
 * to serve a customer can return to the exact same report with one shortcut.
 */
export function saveLastBackofficeRoute(pathname: string, search = ''): void {
  if (typeof window === 'undefined') return;
  if (!pathname.startsWith('/backoffice')) return;
  try {
    window.sessionStorage.setItem(LAST_BACKOFFICE_ROUTE_KEY, `${pathname}${search}`);
  } catch {
    // ignore storage quota errors
  }
}

export function getLastBackofficeRoute(): string {
  if (typeof window === 'undefined') return '/backoffice';
  try {
    const saved = window.sessionStorage.getItem(LAST_BACKOFFICE_ROUTE_KEY);
    if (saved && saved.startsWith('/backoffice')) {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return '/backoffice';
}

/**
 * Matches Alt+P (Windows/Linux) / Option+P (macOS via e.code === 'KeyP')
 * without colliding with browser shortcuts or POS F-keys.
 */
export function isPortalSwitchShortcut(e: KeyboardEvent): boolean {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return false;
  return e.code === 'KeyP' || e.key.toLowerCase() === 'p';
}
