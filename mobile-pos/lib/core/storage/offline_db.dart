import 'dart:convert';
import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';

import '../../models/pos_models.dart';

typedef DbRow = Map<String, Object?>;

class OfflineDb {
  static const _dbName = 'syspro_mobile_pos.db';
  static const _dbVersion = 1;

  Database? _db;

  Future<Database> get database async {
    if (_db != null) return _db!;
    final dbDir = await getDatabasesPath();
    final fullPath = p.join(dbDir, _dbName);
    _db = await openDatabase(
      fullPath,
      version: _dbVersion,
      onCreate: (db, version) async {
        await db.execute('''
          CREATE TABLE offline_catalog (
            kode_produk TEXT PRIMARY KEY,
            kode_barcode TEXT,
            nama_produk TEXT NOT NULL,
            harga REAL NOT NULL DEFAULT 0,
            diskon REAL NOT NULL DEFAULT 0,
            qty_available REAL NOT NULL DEFAULT 0,
            category TEXT,
            raw_json TEXT NOT NULL,
            updated_at TEXT NOT NULL
          )
        ''');
        await db.execute(
          'CREATE INDEX idx_catalog_barcode ON offline_catalog(kode_barcode)',
        );
        await db.execute('''
          CREATE TABLE offline_tx_queue (
            idempotency_key TEXT PRIMARY KEY,
            payload_json TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            attempts INTEGER NOT NULL DEFAULT 0,
            last_error TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          )
        ''');
        await db.execute(
          'CREATE INDEX idx_tx_queue_created ON offline_tx_queue(created_at)',
        );
      },
    );
    return _db!;
  }

  Future<void> replaceCatalog(List<ProductItem> products) async {
    final db = await database;
    final now = DateTime.now().toIso8601String();
    await db.transaction((txn) async {
      await txn.delete('offline_catalog');
      final batch = txn.batch();
      for (final prod in products) {
        batch.insert(
          'offline_catalog',
          {
            'kode_produk': prod.kodeProduk,
            'kode_barcode': prod.kodeBarcode,
            'nama_produk': prod.namaProduk,
            'harga': prod.harga,
            'diskon': prod.diskon,
            'qty_available': prod.qtyAvailable,
            'category': prod.category,
            'raw_json': jsonEncode(prod.toJson()),
            'updated_at': now,
          },
          conflictAlgorithm: ConflictAlgorithm.replace,
        );
      }
      await batch.commit(noResult: true);
    });
  }

  Future<List<ProductItem>> searchCatalog(String query, {int limit = 60}) async {
    final db = await database;
    final q = query.trim();
    final List<DbRow> rows;
    if (q.isEmpty) {
      rows = await db.query('offline_catalog', orderBy: 'nama_produk ASC', limit: limit);
    } else {
      final like = '%$q%';
      rows = await db.query(
        'offline_catalog',
        where: 'LOWER(nama_produk) LIKE LOWER(?) OR LOWER(kode_produk) LIKE LOWER(?) OR LOWER(COALESCE(kode_barcode, "")) LIKE LOWER(?)',
        whereArgs: [like, like, like],
        orderBy: 'nama_produk ASC',
        limit: limit,
      );
    }
    return rows.map((r) {
      final raw = jsonDecode((r['raw_json'] ?? '{}').toString());
      return ProductItem.fromJson(raw is JsonMap ? raw : JsonMap.from(r));
    }).toList();
  }

  Future<ProductItem?> findByScanCode(String code) async {
    final db = await database;
    final clean = code.trim();
    if (clean.isEmpty) return null;
    final rows = await db.query(
      'offline_catalog',
      where: 'LOWER(COALESCE(kode_barcode, "")) = LOWER(?) OR LOWER(kode_produk) = LOWER(?)',
      whereArgs: [clean, clean],
      limit: 1,
    );
    if (rows.isEmpty) return null;
    final raw = jsonDecode((rows.first['raw_json'] ?? '{}').toString());
    return ProductItem.fromJson(raw is JsonMap ? raw : JsonMap.from(rows.first));
  }

  Future<void> enqueueTx({
    required String idempotencyKey,
    required JsonMap payload,
  }) async {
    final db = await database;
    final now = DateTime.now().toIso8601String();
    await db.insert(
      'offline_tx_queue',
      {
        'idempotency_key': idempotencyKey,
        'payload_json': jsonEncode(payload),
        'status': 'pending',
        'attempts': 0,
        'last_error': null,
        'created_at': now,
        'updated_at': now,
      },
      conflictAlgorithm: ConflictAlgorithm.ignore,
    );
  }

  Future<List<QueuedOfflineTx>> getQueue() async {
    final db = await database;
    final rows = await db.query('offline_tx_queue', orderBy: 'created_at ASC');
    return rows.map(QueuedOfflineTx.fromDbRow).toList();
  }

  Future<void> updateTxStatus({
    required String idempotencyKey,
    required String status,
    required int attempts,
    String? lastError,
  }) async {
    final db = await database;
    await db.update(
      'offline_tx_queue',
      {
        'status': status,
        'attempts': attempts,
        'last_error': lastError,
        'updated_at': DateTime.now().toIso8601String(),
      },
      where: 'idempotency_key = ?',
      whereArgs: [idempotencyKey],
    );
  }

  Future<void> resetConflictsToPending() async {
    final db = await database;
    await db.update(
      'offline_tx_queue',
      {
        'status': 'pending',
        'last_error': null,
        'updated_at': DateTime.now().toIso8601String(),
      },
      where: 'status = ?',
      whereArgs: ['conflict'],
    );
  }

  Future<void> deleteTx(String idempotencyKey) async {
    final db = await database;
    await db.delete(
      'offline_tx_queue',
      where: 'idempotency_key = ?',
      whereArgs: [idempotencyKey],
    );
  }

  Future<OfflineQueueStats> getStats() async {
    final db = await database;
    final queue = await getQueue();
    final catCount = Sqflite.firstIntValue(
          await db.rawQuery('SELECT COUNT(*) FROM offline_catalog'),
        ) ??
        0;
    int pending = 0;
    int retrying = 0;
    int conflict = 0;
    for (final q in queue) {
      if (q.status == 'conflict') {
        conflict++;
      } else if (q.status == 'retrying') {
        retrying++;
      } else {
        pending++;
      }
    }
    return OfflineQueueStats(
      total: queue.length,
      pending: pending,
      retrying: retrying,
      conflict: conflict,
      catalogCount: catCount,
    );
  }
}