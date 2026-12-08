// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../core/config/app_config.dart';
import '../core/network/api_client.dart';
import '../models/pos_models.dart';
import '../services/auth_service.dart';

class LoginScreen extends StatefulWidget {
  final AppConfig config;
  final AuthService authService;
  final void Function(LoginSession session) onAuthenticated;

  const LoginScreen({
    super.key,
    required this.config,
    required this.authService,
    required this.onAuthenticated,
  });

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  bool _pinMode = true;
  bool _loading = false;
  String? _error;

  final _pinCtrl = TextEditingController();
  final _userCtrl = TextEditingController();
  final _passCtrl = TextEditingController();

  @override
  void dispose() {
    _pinCtrl.dispose();
    _userCtrl.dispose();
    _passCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final session = _pinMode
          ? await widget.authService.loginWithPin(pinCode: _pinCtrl.text)
          : await widget.authService.loginWithPassword(
              userName: _userCtrl.text,
              password: _passCtrl.text,
            );
      if (!mounted) return;
      widget.onAuthenticated(session);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _openServerSettings() async {
    final urlCtrl = TextEditingController(text: widget.config.baseUrl);
    final termCtrl = TextEditingController(text: widget.config.terminalId);

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Pengaturan Server & Terminal'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: urlCtrl,
              decoration: const InputDecoration(
                labelText: 'Backend API Base URL',
                hintText: 'http://192.168.x.x:8080',
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              children: [
                ActionChip(
                  label: const Text('Emulator DEV'),
                  onPressed: () => urlCtrl.text = AppConfig.defaultDevEmulatorUrl,
                ),
                ActionChip(
                  label: const Text('Produksi'),
                  onPressed: () => urlCtrl.text = AppConfig.defaultProdUrl,
                ),
              ],
            ),
            const SizedBox(height: 12),
            TextField(
              controller: termCtrl,
              decoration: const InputDecoration(labelText: 'Terminal ID'),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Batal'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Simpan'),
          ),
        ],
      ),
    );

    if (saved == true) {
      await widget.config.save(
        nextBaseUrl: urlCtrl.text,
        nextTerminalId: termCtrl.text,
      );
      widget.authService.api.updateBaseUrl(widget.config.baseUrl);
      final ok = await widget.authService.checkHealth();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            ok
                ? 'Terhubung ke ${widget.config.baseUrl}'
                : 'Pengaturan disimpan, namun server ${widget.config.baseUrl} belum merespons.',
          ),
        ),
      );
      setState(() {});
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('SYSPro Mobile POS'),
        actions: [
          IconButton(
            icon: const Icon(Icons.settings),
            tooltip: 'Pengaturan Server',
            onPressed: _openServerSettings,
          ),
        ],
      ),
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: Card(
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      'Masuk Kasir Pameran',
                      style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                            fontWeight: FontWeight.bold,
                          ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '${widget.config.terminalId} | ${widget.config.baseUrl}',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                    const SizedBox(height: 16),
                    SegmentedButton<bool>(
                      segments: const [
                        ButtonSegment(value: true, label: Text('PIN 6-Digit')),
                        ButtonSegment(value: false, label: Text('Username')),
                      ],
                      selected: {_pinMode},
                      onSelectionChanged: (s) => setState(() {
                        _pinMode = s.first;
                        _error = null;
                      }),
                    ),
                    const SizedBox(height: 16),
                    if (_pinMode)
                      TextField(
                        controller: _pinCtrl,
                        keyboardType: TextInputType.number,
                        obscureText: true,
                        maxLength: 6,
                        decoration: const InputDecoration(
                          labelText: 'PIN Kasir (6 Digit)',
                          border: OutlineInputBorder(),
                        ),
                        onSubmitted: (_) => _submit(),
                      )
                    else ...[
                      TextField(
                        controller: _userCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Username',
                          border: OutlineInputBorder(),
                        ),
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: _passCtrl,
                        obscureText: true,
                        decoration: const InputDecoration(
                          labelText: 'Password',
                          border: OutlineInputBorder(),
                        ),
                        onSubmitted: (_) => _submit(),
                      ),
                    ],
                    if (_error != null) ...[
                      const SizedBox(height: 12),
                      Text(
                        _error!,
                        style: TextStyle(
                          color: Theme.of(context).colorScheme.error,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                    const SizedBox(height: 16),
                    FilledButton.icon(
                      onPressed: _loading ? null : _submit,
                      icon: _loading
                          ? const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.login),
                      label: Text(_loading ? 'Memverifikasi...' : 'Masuk Kasir'),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}