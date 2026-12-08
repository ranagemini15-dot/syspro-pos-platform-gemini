import 'dart:convert';

typedef JsonMap = Map<String, dynamic>;

String formatIdr(num value) {
  final rounded = value.round();
  final neg = rounded < 0;
  final digits = rounded.abs().toString();
  final buf = StringBuffer();
  for (int i = 0; i < digits.length; i++) {
    final revIdx = digits.length - i;
    buf.write(digits[i]);
    if (revIdx > 1 && revIdx % 3 == 1) {
      buf.write('.');
    }
  }
  return '${neg ? "-" : ""}Rp ${buf.toString()}';
}

double _toDouble(dynamic v) {
  if (v == null) return 0;
  if (v is num) return v.toDouble();
  return double.tryParse(v.toString()) ?? 0;
}

int _toInt(dynamic v) {
  if (v == null) return 0;
  if (v is int) return v;
  if (v is num) return v.toInt();
  return int.tryParse(v.toString()) ?? 0;
}

class OutletInfo {
  final int outletId;
  final String outletCode;
  final String outletName;
  final bool useSesiKasir;

  OutletInfo({
    required this.outletId,
    required this.outletCode,
    required this.outletName,
    required this.useSesiKasir,
  });

  factory OutletInfo.fromJson(JsonMap j) => OutletInfo(
        outletId: _toInt(j['outlet_id']),
        outletCode: (j['outlet_code'] ?? '').toString(),
        outletName: (j['outlet_name'] ?? j['outlet_code'] ?? '').toString(),
        useSesiKasir: j['use_sesi_kasir'] == true,
      );

  JsonMap toJson() => {
        'outlet_id': outletId,
        'outlet_code': outletCode,
        'outlet_name': outletName,
        'use_sesi_kasir': useSesiKasir,
      };
}

class PameranInfo {
  final int? pameranId;
  final String kodePameran;
  final String namaPameran;
  final bool isCurrentEvent;

  PameranInfo({
    this.pameranId,
    required this.kodePameran,
    required this.namaPameran,
    required this.isCurrentEvent,
  });

  factory PameranInfo.fromJson(JsonMap j) => PameranInfo(
        pameranId: j['pameran_id'] != null ? _toInt(j['pameran_id']) : null,
        kodePameran: (j['kode_pameran'] ?? '').toString(),
        namaPameran: (j['nama_pameran'] ?? j['kode_pameran'] ?? '').toString(),
        isCurrentEvent: j['is_current_event'] == true ||
            j['is_current_event']?.toString().toUpperCase() == 'Y',
      );

  JsonMap toJson() => {
        'pameran_id': pameranId,
        'kode_pameran': kodePameran,
        'nama_pameran': namaPameran,
        'is_current_event': isCurrentEvent,
      };
}

class LoginSession {
  final String accessToken;
  final String refreshToken;
  final int userId;
  final String userName;
  final String fullName;
  final int roleId;
  final String roleName;
  final List<OutletInfo> outlets;
  final List<PameranInfo> pameranList;
  final OutletInfo? activeOutlet;
  final PameranInfo? activePameran;

  LoginSession({
    required this.accessToken,
    required this.refreshToken,
    required this.userId,
    required this.userName,
    required this.fullName,
    required this.roleId,
    required this.roleName,
    required this.outlets,
    required this.pameranList,
    this.activeOutlet,
    this.activePameran,
  });

  String get kodeCabang =>
      activeOutlet?.outletCode.isNotEmpty == true
          ? activeOutlet!.outletCode
          : (activePameran?.kodePameran ?? 'DEFAULT');

  String get kodePameran => activePameran?.kodePameran ?? kodeCabang;

  factory LoginSession.fromLoginResponse(JsonMap j) {
    final user = (j['user'] as JsonMap?) ?? {};
    final role = (j['role'] as JsonMap?) ?? {};

    final rawOutlets = (j['accessible_outlets'] as List?) ?? const [];
    final outlets = <OutletInfo>[
      for (final item in rawOutlets)
        if (item is JsonMap) OutletInfo.fromJson(item),
    ];

    final rawPameran = (j['accessible_pameran'] as List?) ?? const [];
    final pameranList = <PameranInfo>[
      for (final item in rawPameran)
        if (item is JsonMap) PameranInfo.fromJson(item),
    ];

    final defaultOutlet = outlets.isNotEmpty ? outlets.first : null;
    final defaultPameran = pameranList.firstWhere(
      (p) => p.isCurrentEvent,
      orElse: () => pameranList.isNotEmpty
          ? pameranList.first
          : PameranInfo(
              kodePameran: defaultOutlet?.outletCode ?? 'STORE',
              namaPameran: defaultOutlet?.outletName ?? 'Store',
              isCurrentEvent: false,
            ),
    );

    return LoginSession(
      accessToken: (j['access_token'] ?? '').toString(),
      refreshToken: (j['refresh_token'] ?? '').toString(),
      userId: _toInt(user['user_id']),
      userName: (user['user_name'] ?? '').toString(),
      fullName: (user['full_name'] ?? user['user_name'] ?? '').toString(),
      roleId: _toInt(role['role_id'] ?? user['role_id']),
      roleName: (role['role_name'] ?? '').toString(),
      outlets: outlets,
      pameranList: pameranList,
      activeOutlet: defaultOutlet,
      activePameran: defaultPameran,
    );
  }

  JsonMap toJson() => {
        'access_token': accessToken,
        'refresh_token': refreshToken,
        'user': {
          'user_id': userId,
          'user_name': userName,
          'full_name': fullName,
          'role_id': roleId,
        },
        'role': {'role_id': roleId, 'role_name': roleName},
        'accessible_outlets': outlets.map((e) => e.toJson()).toList(),
        'accessible_pameran': pameranList.map((e) => e.toJson()).toList(),
      };
}

class ProductItem {
  final String kodeProduk;
  final String? kodeBarcode;
  final String namaProduk;
  final double harga;
  final double diskon;
  final double qtyAvailable;
  final String? category;

  ProductItem({
    required this.kodeProduk,
    this.kodeBarcode,
    required this.namaProduk,
    required this.harga,
    this.diskon = 0,
    this.qtyAvailable = 0,
    this.category,
  });

  factory ProductItem.fromJson(JsonMap j) => ProductItem(
        kodeProduk: (j['kode_produk'] ?? '').toString(),
        kodeBarcode: j['kode_barcode']?.toString(),
        namaProduk: (j['nama_produk'] ?? j['kode_produk'] ?? '').toString(),
        harga: _toDouble(j['harga']),
        diskon: _toDouble(j['diskon']),
        qtyAvailable: _toDouble(j['qty_available'] ?? j['stok'] ?? j['qty_fisik']),
        category: j['category']?.toString(),
      );

  JsonMap toJson() => {
        'kode_produk': kodeProduk,
        'kode_barcode': kodeBarcode,
        'nama_produk': namaProduk,
        'harga': harga,
        'diskon': diskon,
        'qty_available': qtyAvailable,
        'category': category,
      };
}

class CartLine {
  final String kodeProduk;
  final String namaProduk;
  final double harga;
  int qty;
  bool isComplimentary;
  String? complimentaryReason;
  String? costBearer;
  String? complimentaryApprovedBy;
  String? complimentaryNote;

  CartLine({
    required this.kodeProduk,
    required this.namaProduk,
    required this.harga,
    this.qty = 1,
    this.isComplimentary = false,
    this.complimentaryReason,
    this.costBearer,
    this.complimentaryApprovedBy,
    this.complimentaryNote,
  });

  double get lineTotal => isComplimentary ? 0 : harga * qty;

  JsonMap toApiItem() => {
        'kode_produk': kodeProduk,
        'qty': qty,
        if (isComplimentary) 'is_complimentary': true,
        if (isComplimentary && complimentaryReason != null)
          'complimentary_reason': complimentaryReason,
        if (isComplimentary && costBearer != null) 'cost_bearer': costBearer,
        if (isComplimentary && complimentaryApprovedBy != null)
          'complimentary_approved_by': complimentaryApprovedBy,
        if (isComplimentary && complimentaryNote != null)
          'complimentary_note': complimentaryNote,
      };
}

class RepriceSummary {
  final double subtotal;
  final double totalDiscount;
  final double grandTotal;
  final bool isOfflineEstimate;

  RepriceSummary({
    required this.subtotal,
    required this.totalDiscount,
    required this.grandTotal,
    this.isOfflineEstimate = false,
  });

  factory RepriceSummary.fromJson(JsonMap j) => RepriceSummary(
        subtotal: _toDouble(j['subtotal']),
        totalDiscount: _toDouble(j['total_discount']),
        grandTotal: _toDouble(j['grand_total']),
        isOfflineEstimate: false,
      );
}

class QueuedOfflineTx {
  final String idempotencyKey;
  final JsonMap payload;
  final String status; // pending | retrying | conflict
  final int attempts;
  final String? lastError;
  final String createdAt;
  final String updatedAt;

  QueuedOfflineTx({
    required this.idempotencyKey,
    required this.payload,
    required this.status,
    required this.attempts,
    this.lastError,
    required this.createdAt,
    required this.updatedAt,
  });

  factory QueuedOfflineTx.fromDbRow(Map<String, Object?> row) {
    final decoded = jsonDecode((row['payload_json'] ?? '{}').toString());
    return QueuedOfflineTx(
      idempotencyKey: (row['idempotency_key'] ?? '').toString(),
      payload: decoded is JsonMap ? decoded : <String, dynamic>{},
      status: (row['status'] ?? 'pending').toString(),
      attempts: _toInt(row['attempts']),
      lastError: row['last_error']?.toString(),
      createdAt: (row['created_at'] ?? '').toString(),
      updatedAt: (row['updated_at'] ?? '').toString(),
    );
  }
}

class OfflineQueueStats {
  final int total;
  final int pending;
  final int retrying;
  final int conflict;
  final int catalogCount;

  const OfflineQueueStats({
    this.total = 0,
    this.pending = 0,
    this.retrying = 0,
    this.conflict = 0,
    this.catalogCount = 0,
  });
}

class SyncSummary {
  final int synced;
  final int failed;
  final int conflicts;
  final int remaining;

  const SyncSummary({
    required this.synced,
    required this.failed,
    required this.conflicts,
    required this.remaining,
  });
}