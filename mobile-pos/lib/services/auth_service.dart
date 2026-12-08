import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/config/app_config.dart';
import '../core/network/api_client.dart';
import '../models/pos_models.dart';

class AuthService {
  static const _kSessionJson = 'syspro_mobile_session_v1';

  final ApiClient api;
  final AppConfig config;
  LoginSession? currentSession;

  AuthService({required this.api, required this.config});

  Future<LoginSession?> restoreSession() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_kSessionJson);
    if (raw == null || raw.isEmpty) return null;
    try {
      final map = jsonDecode(raw);
      if (map is Map<String, dynamic>) {
        final session = LoginSession.fromLoginResponse(map);
        if (session.accessToken.isNotEmpty) {
          currentSession = session;
          api.setAccessToken(session.accessToken);
          return session;
        }
      }
    } catch (_) {
      await prefs.remove(_kSessionJson);
    }
    return null;
  }

  Future<bool> checkHealth() async {
    try {
      await api.get('/api/v1/health', skipAuth: true);
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<LoginSession> loginWithPassword({
    required String userName,
    required String password,
  }) async {
    final data = await api.post(
      '/api/v1/auth/login',
      skipAuth: true,
      data: {
        'user_name': userName.trim(),
        'password': password,
        'terminal': config.terminalId,
      },
    );
    return _persistSession(data as Map<String, dynamic>);
  }

  Future<LoginSession> loginWithPin({required String pinCode}) async {
    final data = await api.post(
      '/api/v1/auth/login-pin',
      skipAuth: true,
      data: {
        'pin_code': pinCode.trim(),
        'terminal': config.terminalId,
      },
    );
    return _persistSession(data as Map<String, dynamic>);
  }

  Future<String> verifySupervisorPin({
    required String pinCode,
    String requiredPermission = 'can_cancel_transaction',
  }) async {
    final data = await api.post(
      '/api/v1/auth/verify-pin',
      data: {
        'pin_code': pinCode.trim(),
        'required_permission': requiredPermission,
      },
    );
    final map = data is Map<String, dynamic> ? data : <String, dynamic>{};
    if (map['authorized'] != true) {
      throw ApiException(403, 'FORBIDDEN', 'PIN Supervisor tidak memiliki izin.');
    }
    final sup = (map['supervisor'] as Map<String, dynamic>?) ?? {};
    return (sup['user_name'] ?? 'supervisor').toString();
  }

  Future<LoginSession> _persistSession(Map<String, dynamic> raw) async {
    final session = LoginSession.fromLoginResponse(raw);
    currentSession = session;
    api.setAccessToken(session.accessToken);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kSessionJson, jsonEncode(session.toJson()));
    return session;
  }

  Future<void> logout() async {
    currentSession = null;
    api.setAccessToken(null);
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_kSessionJson);
  }
}