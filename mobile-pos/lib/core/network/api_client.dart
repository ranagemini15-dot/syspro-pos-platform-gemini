import 'package:dio/dio.dart';

class ApiException implements Exception {
  final int statusCode;
  final String code;
  final String message;

  ApiException(this.statusCode, this.code, this.message);

  /// Error 4xx bisnis (stok habis, validasi, otorisasi) ditandai sebagai konflik antrean.
  /// Error jaringan (statusCode == 0), timeout (408), rate limit (429), dan 5xx tetap retrying.
  bool get isBusinessConflict =>
      statusCode >= 400 &&
      statusCode < 500 &&
      statusCode != 408 &&
      statusCode != 429;

  bool get isNetworkError => statusCode == 0;

  @override
  String toString() => 'ApiException($statusCode, $code): $message';
}

class ApiClient {
  final Dio _dio;
  String? _accessToken;

  ApiClient({required String baseUrl})
      : _dio = Dio(
          BaseOptions(
            baseUrl: baseUrl,
            connectTimeout: const Duration(seconds: 10),
            receiveTimeout: const Duration(seconds: 15),
            headers: {'Content-Type': 'application/json'},
          ),
        );

  void updateBaseUrl(String baseUrl) {
    _dio.options.baseUrl = baseUrl;
  }

  void setAccessToken(String? token) {
    _accessToken = token;
  }

  Future<dynamic> get(
    String path, {
    Map<String, dynamic>? queryParameters,
    bool skipAuth = false,
  }) async {
    return _request(
      'GET',
      path,
      queryParameters: queryParameters,
      skipAuth: skipAuth,
    );
  }

  Future<dynamic> post(
    String path, {
    dynamic data,
    Map<String, String>? extraHeaders,
    bool skipAuth = false,
  }) async {
    return _request(
      'POST',
      path,
      data: data,
      extraHeaders: extraHeaders,
      skipAuth: skipAuth,
    );
  }

  Future<dynamic> _request(
    String method,
    String path, {
    dynamic data,
    Map<String, dynamic>? queryParameters,
    Map<String, String>? extraHeaders,
    bool skipAuth = false,
  }) async {
    final headers = <String, dynamic>{
      'Content-Type': 'application/json',
      if (!skipAuth && _accessToken != null && _accessToken!.isNotEmpty)
        'Authorization': 'Bearer $_accessToken',
      ...?extraHeaders,
    };

    try {
      final res = await _dio.request<dynamic>(
        path,
        data: data,
        queryParameters: queryParameters,
        options: Options(method: method, headers: headers),
      );
      final body = res.data;
      if (body is Map<String, dynamic> && body.containsKey('data')) {
        return body['data'];
      }
      return body;
    } on DioException catch (e) {
      final status = e.response?.statusCode ?? 0;
      final respData = e.response?.data;
      String code = 'NETWORK_ERROR';
      String msg = 'Tidak dapat terhubung ke server SYSPro POS.';

      if (respData is Map<String, dynamic>) {
        code = (respData['error'] ?? respData['code'] ?? 'API_ERROR').toString();
        final base = (respData['message'] ?? 'Permintaan gagal ($status)').toString();
        final detail = respData['detail']?.toString();
        msg = (detail != null && detail.isNotEmpty) ? '$base: $detail' : base;
      } else if (status > 0) {
        code = 'HTTP_$status';
        msg = 'Server mengembalikan status HTTP $status.';
      } else if (e.type == DioExceptionType.connectionTimeout ||
          e.type == DioExceptionType.receiveTimeout) {
        code = 'TIMEOUT';
        msg = 'Koneksi ke server melebihi batas waktu.';
      }
      throw ApiException(status, code, msg);
    }
  }
}