import type { CFDSignagePayload } from './backofficeApi';
import { parseCFDMedia } from './cfdMedia';
import { stripMediaFitHash } from './mediaFit';
import { resolveProductImageUrl } from '../components/common/ProductImage';

const SIGNAGE_STORAGE_KEY = 'syspro_cfd_signage_snapshot_v1';
const MEDIA_CACHE_NAME = 'syspro-cfd-media-v1';

/**
 * Loads the last known CFDSignagePayload from localStorage so Customer Display
 * renders immediately on boot or during transient LAN / backend restarts.
 */
export function loadCachedSignageSnapshot(): CFDSignagePayload | null {
  try {
    const raw = localStorage.getItem(SIGNAGE_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as CFDSignagePayload;
  } catch {
    return null;
  }
}

export function saveSignageSnapshot(payload: CFDSignagePayload): void {
  try {
    localStorage.setItem(SIGNAGE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota exceeded
  }
}

function isCacheableLocalMedia(rawUrl?: string | null): boolean {
  if (!rawUrl) return false;
  const cleanUrl = stripMediaFitHash(rawUrl);
  const parsed = parseCFDMedia(cleanUrl);
  if (parsed.kind !== 'image' && parsed.kind !== 'video') return false;
  // Cache same-origin /uploads/* assets and local static media reliably without CORS failure
  const resolved = resolveProductImageUrl(cleanUrl);
  return resolved.startsWith('/') || (typeof window !== 'undefined' && resolved.startsWith(window.location.origin));
}

/**
 * Warms the browser Cache API with all local CFD images, promo videos, logo, and upsell thumbnails,
 * pruning stale URLs so storage stays compact, and returns a map of original media_url -> cached Object URL.
 */
export async function syncOfflineMediaCache(
  payload: CFDSignagePayload,
): Promise<{ blobMap: Record<string, string>; cachedCount: number }> {
  const blobMap: Record<string, string> = {};
  if (typeof window === 'undefined' || !('caches' in window)) {
    return { blobMap, cachedCount: 0 };
  }

  const rawUrls = new Set<string>();
  if (payload.logo_url) rawUrls.add(payload.logo_url);
  for (const ad of payload.ads ?? []) {
    if (ad.media_url) rawUrls.add(ad.media_url);
  }
  for (const ps of payload.promo_showcases ?? []) {
    if (ps.banner_url) rawUrls.add(ps.banner_url);
  }
  for (const up of payload.upsell_products ?? []) {
    if (up.image_url) rawUrls.add(up.image_url);
  }

  const cacheablePairs: Array<{ raw: string; resolved: string }> = [];
  for (const raw of rawUrls) {
    if (isCacheableLocalMedia(raw)) {
      cacheablePairs.push({ raw, resolved: resolveProductImageUrl(stripMediaFitHash(raw)) });
    }
  }

  try {
    const cache = await caches.open(MEDIA_CACHE_NAME);
    const keepAbsolute = new Set(cacheablePairs.map((p) => new URL(p.resolved, window.location.origin).href));

    await Promise.all(
      cacheablePairs.map(async ({ raw, resolved }) => {
        try {
          let resp = await cache.match(resolved);
          if (!resp) {
            const fetched = await fetch(resolved, { cache: 'no-cache' });
            if (fetched.ok) {
              await cache.put(resolved, fetched.clone());
              resp = fetched;
            }
          }
          if (resp) {
            const blob = await resp.blob();
            blobMap[raw] = URL.createObjectURL(blob);
          }
        } catch {
          // Offline or unreachable; try fallback match from existing cache
          const fallback = await cache.match(resolved);
          if (fallback) {
            const blob = await fallback.blob();
            blobMap[raw] = URL.createObjectURL(blob);
          }
        }
      }),
    );

    // Prune deleted / unused CFD media from browser cache
    const keys = await cache.keys();
    await Promise.all(
      keys.map((req) => (!keepAbsolute.has(req.url) ? cache.delete(req) : Promise.resolve(false))),
    );

    return { blobMap, cachedCount: Object.keys(blobMap).length };
  } catch {
    return { blobMap, cachedCount: 0 };
  }
}

/**
 * Helper to resolve a CFD media URL through the offline Blob cache first, falling back to server path.
 */
export function resolveCachedCFDUrl(rawUrl: string | undefined | null, blobMap: Record<string, string>): string {
  if (!rawUrl) return '';
  if (blobMap[rawUrl]) return blobMap[rawUrl];
  const clean = stripMediaFitHash(rawUrl);
  if (blobMap[clean]) return blobMap[clean];
  return resolveProductImageUrl(clean);
}
