// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import 'core/config/app_config.dart';
import 'core/network/api_client.dart';
import 'core/storage/offline_db.dart';
import 'models/pos_models.dart';
import 'screens/login_screen.dart';
import 'screens/pos_home_screen.dart';
import 'services/auth_service.dart';
import 'services/pos_repository.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final config = await AppConfig.load();
  final apiClient = ApiClient(baseUrl: config.baseUrl);
  final offlineDb = OfflineDb();
  final authService = AuthService(api: apiClient, config: config);
  final restored = await authService.restoreSession();
  final repository = PosRepository(api: apiClient, db: offlineDb, config: config);

  runApp(
    SysproMobilePosApp(
      config: config,
      authService: authService,
      repository: repository,
      initialSession: restored,
    ),
  );
}

class SysproMobilePosApp extends StatefulWidget {
  final AppConfig config;
  final AuthService authService;
  final PosRepository repository;
  final LoginSession? initialSession;

  const SysproMobilePosApp({
    super.key,
    required this.config,
    required this.authService,
    required this.repository,
    this.initialSession,
  });

  @override
  State<SysproMobilePosApp> createState() => _SysproMobilePosAppState();
}

class _SysproMobilePosAppState extends State<SysproMobilePosApp> {
  LoginSession? _session;

  @override
  void initState() {
    super.initState();
    _session = widget.initialSession;
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'SYSPro Mobile POS',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: Colors.indigo),
        useMaterial3: true,
      ),
      home: _session == null
          ? LoginScreen(
              config: widget.config,
              authService: widget.authService,
              onAuthenticated: (s) => setState(() => _session = s),
            )
          : PosHomeScreen(
              session: _session!,
              authService: widget.authService,
              repository: widget.repository,
              onLogout: () => setState(() => _session = null),
            ),
    );
  }
}