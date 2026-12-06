/**
 * Single source of truth for public / no-auth routes that must NEVER trigger
 * internal POS/Backoffice login redirects, session heartbeats, or idle logouts.
 */
export function isPublicNoAuthPath(pathname: string): boolean {
  const clean = (pathname || '').trim().toLowerCase();
  return (
    clean === '/login' ||
    clean === '/supplier/login' ||
    clean === '/wisata-quran' ||
    clean.startsWith('/wisata-quran/') ||
    clean === '/display' ||
    clean.startsWith('/display/') ||
    clean === '/rate' ||
    clean.startsWith('/rate/') ||
    clean === '/help' ||
    clean.startsWith('/help/')
  );
}
