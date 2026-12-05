export const WEB_APP_VERSION = (
  (import.meta.env.VITE_APP_VERSION as string | undefined) ?? '2.8.0'
)
  .trim()
  .replace(/^v/i, '');

export function formatAppVersion(v?: string | null): string {
  const clean = (v ?? '').trim().replace(/^v/i, '');
  return clean ? `v${clean}` : `v${WEB_APP_VERSION}`;
}