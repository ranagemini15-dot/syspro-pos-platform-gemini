import { boFetch } from './backoffice/client';

export interface WildcardSearchHit {
  type: 'product' | 'transaction' | 'customer' | 'supplier' | 'event' | string;
  code: string;
  title: string;
  subtitle: string;
  badge?: string;
  meta?: string;
  amount?: number;
  qty_available?: number | null;
  route: string;
}

export interface WildcardSearchResult {
  query: string;
  normalized: string;
  total_count: number;
  elapsed_ms: number;
  products: WildcardSearchHit[];
  transactions: WildcardSearchHit[];
  customers: WildcardSearchHit[];
  suppliers: WildcardSearchHit[];
  events: WildcardSearchHit[];
}

export const SPOTLIGHT_OPEN_EVENT = 'syspro:open-spotlight';
export const SPOTLIGHT_POS_ADD_PRODUCT_EVENT = 'syspro:pos-spotlight-add-product';

export interface SpotlightPosAddProductDetail {
  kode_produk: string;
  nama_produk: string;
  qty_available?: number | null;
}

export function openSpotlightSearch(initialQuery = ''): void {
  window.dispatchEvent(new CustomEvent(SPOTLIGHT_OPEN_EVENT, { detail: { query: initialQuery } }));
}

export function dispatchSpotlightPosAddProduct(detail: SpotlightPosAddProductDetail): void {
  window.dispatchEvent(new CustomEvent(SPOTLIGHT_POS_ADD_PRODUCT_EVENT, { detail }));
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Matches haystack against a wildcard query supporting:
 * - `*` (zero or more arbitrary characters)
 * - `?` (any single character)
 * - space-separated multi-token AND matching (order-independent)
 */
export function matchesWildcardQuery(query: string, ...fields: Array<string | null | undefined>): boolean {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;

  const normalizedFields = fields
    .map((f) => (f ?? '').toLowerCase())
    .filter((f) => f.length > 0);
  if (normalizedFields.length === 0) return false;
  const combined = normalizedFields.join(' ');

  return tokens.every((tok) => {
    const hasExplicitWildcard = tok.includes('*') || tok.includes('?');
    if (!hasExplicitWildcard) {
      return combined.includes(tok);
    }
    const pattern = escapeRegex(tok).replace(/\\\*/g, '.*').replace(/\\\?/g, '.');
    const anchored = new RegExp(`^${pattern}$`, 'i');
    const partial = new RegExp(pattern, 'i');
    // Explicit anchored wildcard matches any individual field OR substring wildcard if user wrote *foo*
    return normalizedFields.some((f) => anchored.test(f)) || partial.test(combined);
  });
}

export function globalWildcardSearch(
  query: string,
  opts?: { limit?: number; scope?: 'all' | 'products'; kodeCabang?: string },
): Promise<WildcardSearchResult> {
  const qs = new URLSearchParams();
  qs.set('q', query.trim());
  qs.set('limit', String(opts?.limit ?? (opts?.scope === 'products' ? 15 : 8)));
  if (opts?.scope === 'products') qs.set('scope', 'products');
  if (opts?.kodeCabang?.trim()) qs.set('kode_cabang', opts.kodeCabang.trim());
  return boFetch<WildcardSearchResult>(`/api/v1/pos/search/wildcard?${qs.toString()}`);
}
