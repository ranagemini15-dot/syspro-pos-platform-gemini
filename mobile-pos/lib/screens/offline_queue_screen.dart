// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../models/pos_models.dart';
import '../services/auth_service.dart';
import '../services/pos_repository.dart';

class OfflineQueueScreen extends StatefulWidget {
  final PosRepository repository;
  final AuthService authService;

  const OfflineQueueScreen({
    super.key,
    required this.repository,
    required this.authService,
  });

  @override
  State<OfflineQueueScreen> createState() => _OfflineQueueScreenState();
}

class _OfflineQueueScreenState extends State<OfflineQueueScreen> {
  List<QueuedOfflineTx> _items = [];
  String _filter = 'all';
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final rows = await widget.repository.db.getQueue();
    if (!mounted) return;
    setState(() => _items = rows);
  }

  Future<void> _syncAll({required bool includeConflicts}) async {
    setState(() => _busy = true);
    try {
      final res = await widget.repository.syncOfflineQueue(
        includeConflicts: includeConflicts,
      );
      await _load();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Tersinkron: ${res.synced} | Konflik: ${res.conflicts} | Tertunda: ${res.failed}',
          ),
        ),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _retryOne(QueuedOfflineTx item) async {
    setState(() => _busy = true);
    try {
      final (ok, msg) = await widget.repository.retrySingleTx(item.idempotencyKey);
      await _load();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: ok ? Colors.green.shade700 : Colors.red.shade700,
          content: Text(msg),
        ),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _discardWithPin(QueuedOfflineTx item) async {
    final pinCtrl = TextEditingController();
    final pin = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Otorisasi PIN Supervisor'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text('Masukkan 6 digit PIN Supervisor untuk menghapus antrean transaksi ini secara permanen.'),
            const SizedBox(height: 12),
            TextField(
              controller: pinCtrl,
              keyboardType: TextInputType.number,
              obscureText: true,
              maxLength: 6,
              decoration: const InputDecoration(
                labelText: 'PIN 6-Digit SPV',
                border: OutlineInputBorder(),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Batal')),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, pinCtrl.text.trim()),
            child: const Text('Verifikasi & Hapus'),
          ),
        ],
      ),
    );
    if (pin == null || pin.length != 6) return;

    setState(() => _busy = true);
    try {
      await widget.authService.verifySupervisorPin(pinCode: pin);
      await widget.repository.db.deleteTx(item.idempotencyKey);
      await _load();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Antrean transaksi dihapus setelah otorisasi SPV.')),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Otorisasi gagal: $e')),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final filtered = _items.where((it) {
      if (_filter == 'conflict') return it.status == 'conflict';
      if (_filter == 'pending') return it.status != 'conflict';
      return true;
    }).toList();

    final conflictCount = _items.where((it) => it.status == 'conflict').length;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Antrean Offline (SQLite)'),
        actions: [
          IconButton(
            tooltip: 'Sync Antrean',
            onPressed: _busy ? null : () => _syncAll(includeConflicts: false),
            icon: const Icon(Icons.sync),
          ),
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(12),
            child: Row(
              children: [
                ChoiceChip(
                  label: Text('Semua (${_items.length})'),
                  selected: _filter == 'all',
                  onSelected: (_) => setState(() => _filter = 'all'),
                ),
                const SizedBox(width: 8),
                ChoiceChip(
                  label: Text('Konflik ($conflictCount)'),
                  selected: _filter == 'conflict',
                  onSelected: (_) => setState(() => _filter = 'conflict'),
                ),
                const SizedBox(width: 8),
                ChoiceChip(
                  label: Text('Menunggu (${_items.length - conflictCount})'),
                  selected: _filter == 'pending',
                  onSelected: (_) => setState(() => _filter = 'pending'),
                ),
                const Spacer(),
                if (conflictCount > 0)
                  FilledButton.tonal(
                    onPressed: _busy ? null : () => _syncAll(includeConflicts: true),
                    child: const Text('Ulangi Konflik'),
                  ),
              ],
            ),
          ),
          Expanded(
            child: filtered.isEmpty
                ? const Center(child: Text('Antrean offline kosong.'))
                : ListView.separated(
                    padding: const EdgeInsets.all(12),
                    itemCount: filtered.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 8),
                    itemBuilder: (_, idx) {
                      final item = filtered[idx];
                      final isConflict = item.status == 'conflict';
                      final rawItems = (item.payload['items'] as List?) ?? [];
                      final uang = (item.payload['uang'] as num?) ?? 0;

                      return Card(
                        color: isConflict ? Colors.red.shade50 : null,
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Chip(
                                    label: Text(item.status.toUpperCase()),
                                    backgroundColor:
                                        isConflict ? Colors.red.shade200 : Colors.amber.shade100,
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Text(
                                      'Key: ${item.idempotencyKey.substring(0, 12)}...',
                                      style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
                                    ),
                                  ),
                                  Text(
                                    formatIdr(uang),
                                    style: const TextStyle(fontWeight: FontWeight.bold),
                                  ),
                                ],
                              ),
                              Text('${rawItems.length} item | Percobaan: ${item.attempts}x | ${item.createdAt}'),
                              if (item.lastError != null && item.lastError!.isNotEmpty) ...[
                                const SizedBox(height: 6),
                                Text(
                                  'Error Server: ${item.lastError}',
                                  style: TextStyle(
                                    color: Colors.red.shade800,
                                    fontWeight: FontWeight.w600,
                                    fontSize: 12,
                                  ),
                                ),
                              ],
                              const SizedBox(height: 8),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.end,
                                children: [
                                  OutlinedButton.icon(
                                    onPressed: _busy ? null : () => _discardWithPin(item),
                                    icon: const Icon(Icons.delete_outline, size: 16),
                                    label: const Text('Buang (PIN SPV)'),
                                  ),
                                  const SizedBox(width: 8),
                                  FilledButton.icon(
                                    onPressed: _busy ? null : () => _retryOne(item),
                                    icon: const Icon(Icons.refresh, size: 16),
                                    label: const Text('Coba Sync'),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}