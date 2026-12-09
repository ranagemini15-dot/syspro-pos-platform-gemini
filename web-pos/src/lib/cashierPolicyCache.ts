export interface CachedCashierPolicy {
  allow_negative_stock: boolean;
  require_shift_open: boolean;
  auto_print_receipt: boolean;
  auto_kick_drawer: boolean;
  allow_manual_discount: boolean;
  max_cashier_discount_pct: number;
}

export const CASHIER_POLICY_CACHE_KEY = 'syspro_cashier_policy_v1';

export const DEFAULT_CASHIER_POLICY: CachedCashierPolicy = {
  allow_negative_stock: true,
  require_shift_open: false,
  auto_print_receipt: true,
  auto_kick_drawer: true,
  allow_manual_discount: true,
  max_cashier_discount_pct: 100,
};

export function getCachedCashierPolicy(): CachedCashierPolicy {
  try {
    const raw = localStorage.getItem(CASHIER_POLICY_CACHE_KEY);
    if (!raw) return { ...DEFAULT_CASHIER_POLICY };
    const p = JSON.parse(raw) as Partial<CachedCashierPolicy>;
    return {
      allow_negative_stock:
        typeof p.allow_negative_stock === 'boolean'
          ? p.allow_negative_stock
          : DEFAULT_CASHIER_POLICY.allow_negative_stock,
      require_shift_open:
        typeof p.require_shift_open === 'boolean'
          ? p.require_shift_open
          : DEFAULT_CASHIER_POLICY.require_shift_open,
      auto_print_receipt:
        typeof p.auto_print_receipt === 'boolean'
          ? p.auto_print_receipt
          : DEFAULT_CASHIER_POLICY.auto_print_receipt,
      auto_kick_drawer:
        typeof p.auto_kick_drawer === 'boolean'
          ? p.auto_kick_drawer
          : DEFAULT_CASHIER_POLICY.auto_kick_drawer,
      allow_manual_discount:
        typeof p.allow_manual_discount === 'boolean'
          ? p.allow_manual_discount
          : DEFAULT_CASHIER_POLICY.allow_manual_discount,
      max_cashier_discount_pct:
        typeof p.max_cashier_discount_pct === 'number' && Number.isFinite(p.max_cashier_discount_pct)
          ? Math.max(0, Math.min(100, p.max_cashier_discount_pct))
          : DEFAULT_CASHIER_POLICY.max_cashier_discount_pct,
    };
  } catch {
    return { ...DEFAULT_CASHIER_POLICY };
  }
}

export function saveCachedCashierPolicy(raw?: Partial<CachedCashierPolicy> | null): CachedCashierPolicy {
  const next: CachedCashierPolicy = {
    allow_negative_stock:
      typeof raw?.allow_negative_stock === 'boolean'
        ? raw.allow_negative_stock
        : DEFAULT_CASHIER_POLICY.allow_negative_stock,
    require_shift_open:
      typeof raw?.require_shift_open === 'boolean'
        ? raw.require_shift_open
        : DEFAULT_CASHIER_POLICY.require_shift_open,
    auto_print_receipt:
      typeof raw?.auto_print_receipt === 'boolean'
        ? raw.auto_print_receipt
        : DEFAULT_CASHIER_POLICY.auto_print_receipt,
    auto_kick_drawer:
      typeof raw?.auto_kick_drawer === 'boolean'
        ? raw.auto_kick_drawer
        : DEFAULT_CASHIER_POLICY.auto_kick_drawer,
    allow_manual_discount:
      typeof raw?.allow_manual_discount === 'boolean'
        ? raw.allow_manual_discount
        : DEFAULT_CASHIER_POLICY.allow_manual_discount,
    max_cashier_discount_pct:
      typeof raw?.max_cashier_discount_pct === 'number' && Number.isFinite(raw.max_cashier_discount_pct)
        ? Math.max(0, Math.min(100, raw.max_cashier_discount_pct))
        : DEFAULT_CASHIER_POLICY.max_cashier_discount_pct,
  };
  try {
    localStorage.setItem(CASHIER_POLICY_CACHE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}