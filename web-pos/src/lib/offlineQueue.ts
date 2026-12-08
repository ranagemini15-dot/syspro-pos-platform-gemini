import type { Product } from '../types/pos';
import { APIError, posApi } from './api';

const LEGACY_OFFLINE_TX_KEY = 'syspro_pos_offline_tx_queue_v1';
const LEGACY_OFFLINE_CATALOG_KEY = 'syspro_pos_offline_catalog_v1';

const IDB_NAME = 'syspro_pos_offline_db';
const IDB_VERSION = 1;
const STORE_TX = 'tx_queue';
const STORE_CATALOG = 'catalog';
const MAX_CACHED_PRODUCTS = 10_000;

export type OfflineTxStatus = 'pending' | 'retrying' | 'conflict';

export interface QueuedOfflineTransaction {
  idempotency_key: string;
  created_at: string;
  payload: Parameters<typeof posApi.createTransaction>[1];
  status?: OfflineTxStatus;
  attempts?: number;
  last_error?: string;
  updated_at?: string;
}

export interface OfflineSyncResult {
  synced: number;
  failed: number;
  conflicts: number;
  remaining: number;
}

export interface OfflineQueueStats {
  total: number;
  pending: number;
  retrying: number;
  conflict: number;
  catalogCount: number;
}

// Mirror memori agar pemanggil sinkron eksisting tetap 100% kompatibel tanpa race/break
let txMemoryCache: QueuedOfflineTransaction[] = readLegacyLocalStorageTx();
let catalogMemoryCache: Product[] = readLegacyLocalStorageCatalog();
let dbPromise: Promise<IDBDatabase | null> | null = null;
let hydratePromise: Promise<void> | null = null;
let syncInFlight: Promise<OfflineSyncResult> | null = null;

function notifyQueueChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('syspro:offline-queue-changed'));
  }
}

function readLegacyLocalStorageTx(): QueuedOfflineTransaction[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LEGACY_OFFLINE_TX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readLegacyLocalStorageCatalog(): Product[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LEGACY_OFFLINE_CATALOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLegacyFallbackTx(items: QueuedOfflineTransaction[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LEGACY_OFFLINE_TX_KEY, JSON.stringify(items));
    }
  } catch {
    // Abaikan jika quota localStorage penuh; IndexedDB tetap menjadi sumber utama
  }
}

function openOfflineDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_TX)) {
          const txStore = db.createObjectStore(STORE_TX, { keyPath: 'idempotency_key' });
          txStore.createIndex('created_at', 'created_at', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_CATALOG)) {
          db.createObjectStore(STORE_CATALOG, { keyPath: 'kode_produk' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function idbGetAll<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

function idbPut<T>(db: IDBDatabase, storeName: string, value: T): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function idbDelete(db: IDBDatabase, storeName: string, key: IDBValidKey): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function idbReplaceCatalog(db: IDBDatabase, products: Product[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CATALOG, 'readwrite');
    const store = tx.objectStore(STORE_CATALOG);
    store.clear();
    for (const prod of products) {
      if (prod?.kode_produk) {
        store.put(prod);
      }
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function sortQueue(items: QueuedOfflineTransaction[]): QueuedOfflineTransaction[] {
  return [...items].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

function isPermanentConflictError(err: unknown): boolean {
  if (err instanceof APIError) {
    return err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429;
  }
  return false;
}

/**
 * Menghidrasi mirror memori dari IndexedDB serta memigrasikan antrean/katalog lama dari localStorage.
 * Otomatis dipanggil saat modul dimuat dan aman dipanggil ulang.
 */
export function initOfflineQueue(): Promise<void> {
  if (hydratePromise) return hydratePromise;

  hydratePromise = (async () => {
    const db = await openOfflineDB();
    if (!db) return;

    try {
      const [idbTx, idbCatalog] = await Promise.all([
        idbGetAll<QueuedOfflineTransaction>(db, STORE_TX),
        idbGetAll<Product>(db, STORE_CATALOG),
      ]);

      // Migrasi satu kali data lama dari localStorage ke IndexedDB tanpa menimpa record yang sudah ada
      const mergedMap = new Map<string, QueuedOfflineTransaction>();
      for (const item of idbTx) {
        mergedMap.set(item.idempotency_key, item);
      }
      const legacyTx = readLegacyLocalStorageTx();
      for (const item of legacyTx) {
        if (item?.idempotency_key && !mergedMap.has(item.idempotency_key)) {
          const normalized: QueuedOfflineTransaction = {
            ...item,
            status: item.status ?? 'pending',
            attempts: item.attempts ?? 0,
          };
          mergedMap.set(item.idempotency_key, normalized);
          await idbPut(db, STORE_TX, normalized);
        }
      }
      if (legacyTx.length > 0 && typeof localStorage !== 'undefined') {
        localStorage.removeItem(LEGACY_OFFLINE_TX_KEY);
      }

      txMemoryCache = sortQueue(Array.from(mergedMap.values()));

      if (idbCatalog.length > 0) {
        catalogMemoryCache = idbCatalog;
      } else {
        const legacyCatalog = readLegacyLocalStorageCatalog();
        if (legacyCatalog.length > 0) {
          catalogMemoryCache = legacyCatalog;
          await idbReplaceCatalog(db, legacyCatalog);
          if (typeof localStorage !== 'undefined') {
            localStorage.removeItem(LEGACY_OFFLINE_CATALOG_KEY);
          }
        }
      }

      notifyQueueChanged();
    } catch {
      // Pertahankan cache memori jika browser membatasi akses IDB
    }
  })();

  return hydratePromise;
}

// Auto-hydrate segera saat modul dimuat di browser
if (typeof window !== 'undefined') {
  void initOfflineQueue();
}

export function getOfflineQueue(): QueuedOfflineTransaction[] {
  return sortQueue(txMemoryCache);
}

export async function getOfflineQueueAsync(): Promise<QueuedOfflineTransaction[]> {
  await initOfflineQueue();
  const db = await openOfflineDB();
  if (!db) return getOfflineQueue();
  try {
    const all = sortQueue(await idbGetAll<QueuedOfflineTransaction>(db, STORE_TX));
    txMemoryCache = all;
    return all;
  } catch {
    return getOfflineQueue();
  }
}

export function enqueueOfflineTransaction(item: QueuedOfflineTransaction): QueuedOfflineTransaction[] {
  const normalized: QueuedOfflineTransaction = {
    ...item,
    status: item.status ?? 'pending',
    attempts: item.attempts ?? 0,
    updated_at: new Date().toISOString(),
  };

  const exists = txMemoryCache.some((q) => q.idempotency_key === normalized.idempotency_key);
  if (!exists) {
    txMemoryCache = sortQueue([...txMemoryCache, normalized]);
    notifyQueueChanged();
    void openOfflineDB().then((db) => {
      if (db) {
        void idbPut(db, STORE_TX, normalized);
      } else {
        writeLegacyFallbackTx(txMemoryCache);
      }
    });
  }
  return getOfflineQueue();
}

export async function enqueueOfflineTransactionAsync(
  item: QueuedOfflineTransaction,
): Promise<QueuedOfflineTransaction[]> {
  await initOfflineQueue();
  const normalized: QueuedOfflineTransaction = {
    ...item,
    status: item.status ?? 'pending',
    attempts: item.attempts ?? 0,
    updated_at: new Date().toISOString(),
  };
  if (!txMemoryCache.some((q) => q.idempotency_key === normalized.idempotency_key)) {
    txMemoryCache = sortQueue([...txMemoryCache, normalized]);
    const db = await openOfflineDB();
    if (db) {
      await idbPut(db, STORE_TX, normalized);
    } else {
      writeLegacyFallbackTx(txMemoryCache);
    }
    notifyQueueChanged();
  }
  return getOfflineQueue();
}

export function removeOfflineTransaction(idempotencyKey: string): QueuedOfflineTransaction[] {
  txMemoryCache = txMemoryCache.filter((q) => q.idempotency_key !== idempotencyKey);
  notifyQueueChanged();
  void openOfflineDB().then((db) => {
    if (db) {
      void idbDelete(db, STORE_TX, idempotencyKey);
    } else {
      writeLegacyFallbackTx(txMemoryCache);
    }
  });
  return getOfflineQueue();
}

export async function removeOfflineTransactionAsync(idempotencyKey: string): Promise<QueuedOfflineTransaction[]> {
  await initOfflineQueue();
  txMemoryCache = txMemoryCache.filter((q) => q.idempotency_key !== idempotencyKey);
  const db = await openOfflineDB();
  if (db) {
    await idbDelete(db, STORE_TX, idempotencyKey);
  } else {
    writeLegacyFallbackTx(txMemoryCache);
  }
  notifyQueueChanged();
  return getOfflineQueue();
}

async function updateQueuedItem(updated: QueuedOfflineTransaction): Promise<void> {
  txMemoryCache = sortQueue(
    txMemoryCache.map((q) => (q.idempotency_key === updated.idempotency_key ? updated : q)),
  );
  const db = await openOfflineDB();
  if (db) {
    await idbPut(db, STORE_TX, updated);
  } else {
    writeLegacyFallbackTx(txMemoryCache);
  }
  notifyQueueChanged();
}

/**
 * Mengubah ulang seluruh transaksi berstatus 'conflict' menjadi 'pending' agar ikut dicoba sync ulang
 * setelah kasir/admin membereskan penyebab konflik (mis. tambah stok / aktifkan promo).
 */
export async function retryConflictTransactions(): Promise<number> {
  await initOfflineQueue();
  let resetCount = 0;
  for (const item of txMemoryCache) {
    if (item.status === 'conflict') {
      resetCount++;
      await updateQueuedItem({
        ...item,
        status: 'pending',
        last_error: undefined,
        updated_at: new Date().toISOString(),
      });
    }
  }
  return resetCount;
}

/**
 * Menyelaraskan antrean transaksi offline ke server secara serial (FIFO) dengan mutex anti-balapan.
 * - Error 4xx bisnis ditandai 'conflict' (berhenti diulang otomatis sampai ditindaklanjuti).
 * - Error jaringan / 5xx ditandai 'retrying' dan tetap antre untuk percobaan berikutnya.
 */
export async function syncOfflineQueue(opts?: { includeConflicts?: boolean }): Promise<OfflineSyncResult> {
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async (): Promise<OfflineSyncResult> => {
    const queue = await getOfflineQueueAsync();
    if (queue.length === 0) {
      return { synced: 0, failed: 0, conflicts: 0, remaining: 0 };
    }

    let synced = 0;
    let failed = 0;
    let conflicts = 0;

    for (const item of queue) {
      if (item.status === 'conflict' && !opts?.includeConflicts) {
        conflicts++;
        continue;
      }

      try {
        await posApi.createTransaction(item.idempotency_key, item.payload);
        await removeOfflineTransactionAsync(item.idempotency_key);
        synced++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal sinkronisasi transaksi offline';
        const isConflict = isPermanentConflictError(err);
        await updateQueuedItem({
          ...item,
          status: isConflict ? 'conflict' : 'retrying',
          attempts: (item.attempts ?? 0) + 1,
          last_error: msg,
          updated_at: new Date().toISOString(),
        });
        if (isConflict) {
          conflicts++;
        } else {
          failed++;
        }
      }
    }

    return {
      synced,
      failed,
      conflicts,
      remaining: txMemoryCache.length,
    };
  })();

  try {
    return await syncInFlight;
  } finally {
    syncInFlight = null;
  }
}

export function cacheOfflineCatalog(products: Product[]): void {
  if (!Array.isArray(products) || products.length === 0) return;
  const bounded = products.slice(0, MAX_CACHED_PRODUCTS);
  catalogMemoryCache = bounded;
  void openOfflineDB().then((db) => {
    if (db) {
      void idbReplaceCatalog(db, bounded);
    } else {
      try {
        localStorage.setItem(LEGACY_OFFLINE_CATALOG_KEY, JSON.stringify(bounded.slice(0, 300)));
      } catch {
        // ignore quota errors on fallback
      }
    }
  });
}

export function getCachedOfflineCatalog(): Product[] {
  return catalogMemoryCache;
}

export async function getCachedOfflineCatalogAsync(): Promise<Product[]> {
  await initOfflineQueue();
  const db = await openOfflineDB();
  if (!db) return catalogMemoryCache;
  try {
    const items = await idbGetAll<Product>(db, STORE_CATALOG);
    if (items.length > 0) {
      catalogMemoryCache = items;
    }
    return catalogMemoryCache;
  } catch {
    return catalogMemoryCache;
  }
}

export function getOfflineQueueStats(): OfflineQueueStats {
  let pending = 0;
  let retrying = 0;
  let conflict = 0;
  for (const item of txMemoryCache) {
    if (item.status === 'conflict') conflict++;
    else if (item.status === 'retrying') retrying++;
    else pending++;
  }
  return {
    total: txMemoryCache.length,
    pending,
    retrying,
    conflict,
    catalogCount: catalogMemoryCache.length,
  };
}

export function subscribeOfflineQueue(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => { };
  window.addEventListener('syspro:offline-queue-changed', listener);
  return () => window.removeEventListener('syspro:offline-queue-changed', listener);
}

export interface SingleRetryResult {
  ok: boolean;
  status: 'synced' | 'conflict' | 'retrying' | 'not_found';
  error?: string;
}

/**
 * Mencoba sinkronisasi satu transaksi offline tertentu berdasarkan idempotencyKey.
 */
export async function retrySingleOfflineTransaction(
  idempotencyKey: string,
): Promise<SingleRetryResult> {
  await initOfflineQueue();
  if (syncInFlight) {
    await syncInFlight;
  }
  const queue = await getOfflineQueueAsync();
  const target = queue.find((q) => q.idempotency_key === idempotencyKey);
  if (!target) {
    return { ok: false, status: 'not_found', error: 'Transaksi tidak ditemukan di antrean.' };
  }

  try {
    await posApi.createTransaction(target.idempotency_key, target.payload);
    await removeOfflineTransactionAsync(target.idempotency_key);
    return { ok: true, status: 'synced' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal sinkronisasi transaksi offline';
    const isConflict = isPermanentConflictError(err);
    await updateQueuedItem({
      ...target,
      status: isConflict ? 'conflict' : 'retrying',
      attempts: (target.attempts ?? 0) + 1,
      last_error: msg,
      updated_at: new Date().toISOString(),
    });
    return {
      ok: false,
      status: isConflict ? 'conflict' : 'retrying',
      error: msg,
    };
  }
}