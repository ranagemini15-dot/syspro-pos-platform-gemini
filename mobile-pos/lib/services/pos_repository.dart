import 'package:uuid/uuid.dart';

import '../core/config/app_config.dart';
import '../core/network/api_client.dart';
import '../core/storage/offline_db.dart';
import '../models/pos_models.dart';

class CheckoutResult {
  final bool queuedOffline;
  final String referenceCode;
  final double grandTotal;

  CheckoutResult({
    required this.queuedOffline,
    required this.referenceCode,
    required this.grandTotal,
  });
}

class PosRepository {
  final ApiClient api;
  final OfflineDb db;
  final AppConfig config;
  final Uuid _uuid = const Uuid();
  bool _syncing = false;

  PosRepository({
    required this.api,
    required this.db,
    required this.config,
  });

  List<ProductItem> _parseProductList(dynamic data) {
    final map = data is JsonMap ? data : <String, dynamic>{};
    final rawItems = (map['items'] as List?) ?? const [];
    return <ProductItem>[
      for (final item in rawItems)
        if (item is JsonMap) ProductItem.fromJson(item),
    ];
  }

  Future<int> syncCatalog(String kodeCabang) async {
    final data = await api.get(
      '/api/v1/pos/products/search',
      queryParameters: {
        'q': '',
        'kode_cabang': kodeCabang,
        'limit': 300,
      },
    );
    final items = _parseProductList(data);
    await db.replaceCatalog(items);
    return items.length;
  }

  Future<List<ProductItem>> searchProducts(String query, String kodeCabang) async {
    try {
      final data = await api.get(
        '/api/v1/pos/products/search',
        queryParameters: {
          'q': query.trim(),
          'kode_cabang': kodeCabang,
          'limit': 60,
        },
      );
      final items = _parseProductList(data);
      if (query.trim().isEmpty && items.isNotEmpty) {
        await db.replaceCatalog(items);
      }
      return items;
    } on ApiException catch (e) {
      if (e.isNetworkError || e.statusCode >= 500) {
        return db.searchCatalog(query);
      }
      rethrow;
    }
  }

  Future<(ProductItem?, int)> scanBarcode(String rawInput, String kodeCabang) async {
    int qty = 1;
    String code = rawInput.trim();
    if (code.contains('*')) {
      final parts = code.split('*');
      if (parts.length == 2) {
        final parsedQty = int.tryParse(parts[0].trim());
        if (parsedQty != null && parsedQty > 0) {
          qty = parsedQty;
          code = parts[1].trim();
        }
      }
    }
    if (code.isEmpty) return (null, qty);

    try {
      final data = await api.get(
        '/api/v1/pos/products/scan',
        queryParameters: {'code': code, 'kode_cabang': kodeCabang},
      );
      if (data is JsonMap) {
        final prodMap = (data['product'] is JsonMap)
            ? data['product'] as JsonMap
            : data;
        return (ProductItem.fromJson(prodMap), qty);
      }
    } on ApiException catch (e) {
      if (!e.isNetworkError && e.statusCode < 500) {
        rethrow;
      }
    }
    final offlineProd = await db.findByScanCode(code);
    return (offlineProd, qty);
  }

  Future<RepriceSummary> repriceCart({
    required String kodePameran,
    required String kodeCabang,
    required List<CartLine> lines,
  }) async {
    if (lines.isEmpty) {
      return RepriceSummary(subtotal: 0, totalDiscount: 0, grandTotal: 0);
    }
    try {
      final data = await api.post(
        '/api/v1/pos/cart/reprice',
        data: {
          'kode_pameran': kodePameran,
          'kode_cabang': kodeCabang,
          'items': lines.map((l) => l.toApiItem()).toList(),
        },
      );
      if (data is JsonMap) {
        return RepriceSummary.fromJson(data);
      }
    } catch (_) {
      // Fallback ke estimasi offline saat koneksi tidak tersedia
    }

    double subtotal = 0;
    for (final line in lines) {
      subtotal += line.lineTotal;
    }
    return RepriceSummary(
      subtotal: subtotal,
      totalDiscount: 0,
      grandTotal: subtotal,
      isOfflineEstimate: true,
    );
  }

  Future<CheckoutResult> checkout({
    required LoginSession session,
    required List<CartLine> lines,
    required String paymentMethod,
    required double grandTotal,
    required double cashReceived,
    String custName = '',
    String notes = '',
  }) async {
    final idempotencyKey = _uuid.v4();
    final isZeroGift = grandTotal <= 0;
    final effMethod = isZeroGift ? 'cash' : paymentMethod;
    final effAmount = isZeroGift ? 0.0 : grandTotal;
    final effUang = isZeroGift ? 0.0 : (effMethod == 'cash' ? cashReceived : grandTotal);

    final payload = <String, dynamic>{
      'kode_pameran': session.kodePameran,
      'kode_cabang': session.kodeCabang,
      'terminal_id': config.terminalId,
      'device_id': config.terminalId,
      'cust_name': custName.trim(),
      'payment_method': effMethod,
      'keterangan': notes.trim(),
      'uang': effUang,
      'items': lines.map((l) => l.toApiItem()).toList(),
      'payments': [
        {'payment_method': effMethod, 'amount': effAmount},
      ],
    };

    try {
      final data = await api.post(
        '/api/v1/pos/transactions',
        data: payload,
        extraHeaders: {'X-Idempotency-Key': idempotencyKey},
      );
      final map = data is JsonMap ? data : <String, dynamic>{};
      final master = (map['master'] as JsonMap?) ?? map;
      final invoiceNo = (master['kode_penjualan'] ?? idempotencyKey.substring(0, 8)).toString();
      return CheckoutResult(
        queuedOffline: false,
        referenceCode: invoiceNo,
        grandTotal: effAmount,
      );
    } on ApiException catch (e) {
      if (e.isNetworkError || e.statusCode >= 500 || e.statusCode == 408) {
        await db.enqueueTx(idempotencyKey: idempotencyKey, payload: payload);
        return CheckoutResult(
          queuedOffline: true,
          referenceCode: 'OFFLINE-${idempotencyKey.substring(0, 8).toUpperCase()}',
          grandTotal: effAmount,
        );
      }
      rethrow;
    }
  }

  Future<SyncSummary> syncOfflineQueue({bool includeConflicts = false}) async {
    if (_syncing) {
      final st = await db.getStats();
      return SyncSummary(synced: 0, failed: 0, conflicts: st.conflict, remaining: st.total);
    }
    _syncing = true;
    try {
      if (includeConflicts) {
        await db.resetConflictsToPending();
      }
      final queue = await db.getQueue();
      int synced = 0;
      int failed = 0;
      int conflicts = 0;

      for (final item in queue) {
        if (item.status == 'conflict' && !includeConflicts) {
          conflicts++;
          continue;
        }
        try {
          await api.post(
            '/api/v1/pos/transactions',
            data: item.payload,
            extraHeaders: {'X-Idempotency-Key': item.idempotencyKey},
          );
          await db.deleteTx(item.idempotencyKey);
          synced++;
        } on ApiException catch (e) {
          final nextStatus = e.isBusinessConflict ? 'conflict' : 'retrying';
          await db.updateTxStatus(
            idempotencyKey: item.idempotencyKey,
            status: nextStatus,
            attempts: item.attempts + 1,
            lastError: e.message,
          );
          if (e.isBusinessConflict) {
            conflicts++;
          } else {
            failed++;
          }
        }
      }

      final stats = await db.getStats();
      return SyncSummary(
        synced: synced,
        failed: failed,
        conflicts: conflicts,
        remaining: stats.total,
      );
    } finally {
      _syncing = false;
    }
  }

  Future<(bool, String)> retrySingleTx(String idempotencyKey) async {
    final queue = await db.getQueue();
    final idx = queue.indexWhere((q) => q.idempotencyKey == idempotencyKey);
    if (idx < 0) return (false, 'Transaksi tidak ditemukan di antrean.');
    final item = queue[idx];

    try {
      await api.post(
        '/api/v1/pos/transactions',
        data: item.payload,
        extraHeaders: {'X-Idempotency-Key': item.idempotencyKey},
      );
      await db.deleteTx(item.idempotencyKey);
      return (true, 'Transaksi berhasil disinkronkan ke server.');
    } on ApiException catch (e) {
      final nextStatus = e.isBusinessConflict ? 'conflict' : 'retrying';
      await db.updateTxStatus(
        idempotencyKey: item.idempotencyKey,
        status: nextStatus,
        attempts: item.attempts + 1,
        lastError: e.message,
      );
      return (false, e.message);
    }
  }
}