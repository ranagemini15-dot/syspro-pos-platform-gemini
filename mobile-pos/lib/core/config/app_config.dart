import 'package:shared_preferences/shared_preferences.dart';

class AppConfig {
  static const _kBaseUrl = 'syspro_mobile_base_url';
  static const _kTerminalId = 'syspro_mobile_terminal_id';

  static const String defaultDevEmulatorUrl = 'http://10.0.2.2:8080';
  static const String defaultProdUrl = 'https://syspropos.sygmacorp.com';

  String baseUrl;
  String terminalId;

  AppConfig({
    this.baseUrl = defaultDevEmulatorUrl,
    this.terminalId = 'MOB-POS-01',
  });

  static Future<AppConfig> load() async {
    final prefs = await SharedPreferences.getInstance();
    final savedUrl = prefs.getString(_kBaseUrl)?.trim();
    final savedTerm = prefs.getString(_kTerminalId)?.trim();
    return AppConfig(
      baseUrl: (savedUrl != null && savedUrl.isNotEmpty)
          ? _stripTrailingSlash(savedUrl)
          : defaultDevEmulatorUrl,
      terminalId: (savedTerm != null && savedTerm.isNotEmpty)
          ? savedTerm
          : 'MOB-POS-01',
    );
  }

  Future<void> save({String? nextBaseUrl, String? nextTerminalId}) async {
    final prefs = await SharedPreferences.getInstance();
    if (nextBaseUrl != null && nextBaseUrl.trim().isNotEmpty) {
      baseUrl = _stripTrailingSlash(nextBaseUrl.trim());
      await prefs.setString(_kBaseUrl, baseUrl);
    }
    if (nextTerminalId != null && nextTerminalId.trim().isNotEmpty) {
      terminalId = nextTerminalId.trim();
      await prefs.setString(_kTerminalId, terminalId);
    }
  }

  static String _stripTrailingSlash(String raw) {
    return raw.endsWith('/') ? raw.substring(0, raw.length - 1) : raw;
  }
}