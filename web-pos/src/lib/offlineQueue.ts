import type { Product } from '../types/pos';
import { posApi } from './api';

const OFFLINE_TX_KEY = 'syspro_pos_offline_tx_queue_v1';
const OFFLINE_CATALOG_KEY = 'syspro_pos_offline_catalog_v1';

export interface QueuedOfflineTransaction {
  idempotency_key: string;
  created_at: string;
  payload: Parameters<typeof posApi.createTransaction>[1];
}

export function getOfflineQueue(): QueuedOfflineTransaction[] {
  try {
    const raw = localStorage.getItem(OFFLINE_TX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineTransaction(item: QueuedOfflineTransaction): QueuedOfflineTransaction[] {
  const queue = getOfflineQueue();
  const exists = queue.some((q) => q.idempotency_key === item.idempotency_key);
  const next = exists ? queue : [...queue, item];
  localStorage.setItem(OFFLINE_TX_KEY, JSON.stringify(next));
  return next;
}

export function removeOfflineTransaction(idempotencyKey: string): QueuedOfflineTransaction[] {
  const next = getOfflineQueue().filter((q) => q.idempotency_key !== idempotencyKey);
  localStorage.setItem(OFFLINE_TX_KEY, JSON.stringify(next));
  return next;
}

export async function syncOfflineQueue(): Promise<{ synced: number; failed: number; remaining: number }> {
  const queue = getOfflineQueue();
  if (queue.length === 0) return { synced: 0, failed: 0, remaining: 0 };

  let synced = 0;
  let failed = 0;
  for (const item of queue) {
    try {
      await posApi.createTransaction(item.idempotency_key, item.payload);
      removeOfflineTransaction(item.idempotency_key);
      synced++;
    } catch {
      failed++;
    }
  }
  return { synced, failed, remaining: getOfflineQueue().length };
}

export function cacheOfflineCatalog(products: Product[]): void {
  try {
    if (products.length > 0) {
      localStorage.setItem(OFFLINE_CATALOG_KEY, JSON.stringify(products.slice(0, 300)));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function getCachedOfflineCatalog(): Product[] {
  try {
    const raw = localStorage.getItem(OFFLINE_CATALOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
