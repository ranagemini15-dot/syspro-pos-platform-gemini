const injectedVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '';
const injectedBuildTime = typeof __BUILD_TIME__ !== 'undefined' ? __BUILD_TIME__ : '';

export const WEB_APP_VERSION = (
  (import.meta.env.VITE_APP_VERSION as string | undefined) ||
  injectedVersion ||
  '2.9.0'
)
  .trim()
  .replace(/^v/i, '');

export const WEB_BUILD_TIME = injectedBuildTime.trim();

export function formatAppVersion(v?: string | null): string {
  const clean = (v ?? '').trim().replace(/^v/i, '');
  return clean ? `v${clean}` : `v${WEB_APP_VERSION}`;
}
