import 'dart:async';
import 'package:connectivity_plus/connectivity_plus.dart';
// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../models/pos_models.dart';
import '../services/auth_service.dart';
import '../services/pos_repository.dart';
import 'offline_queue_screen.dart';

class PosHomeScreen extends StatefulWidget {
  final LoginSession session;
  final AuthService authService;
  final PosRepository repository;
  final VoidCallback onLogout;

  const PosHomeScreen({
    super.key,
    required this.session,
    required this.authService,
    required this.repository,
    required this.onLogout,
  });

  @override
  State<PosHomeScreen> createState() => _PosHomeScreenState();
}

class _PosHomeScreenState extends State<PosHomeScreen> {
  final _scanCtrl = TextEditingController();
  final List<CartLine> _cart = [];

  List<ProductItem> _catalog = [];
  RepriceSummary _summary = RepriceSummary(subtotal: 0, totalDiscount: 0, grandTotal: 0);
  OfflineQueueStats _queueStats = const OfflineQueueStats();
  bool _isOnline = true;
  bool _loadingCatalog = false;
  bool _checkingOut = false;
  StreamSubscription<List<ConnectivityResult>>? _connSub;

  @override
  void initState() {
    super.initState();
    _refreshStats();
    _loadCatalog('');
    _connSub = Connectivity().onConnectivityChanged.listen((results) async {
      final online = results.any((r) => r != ConnectivityResult.none);
      if (mounted) setState(() => _isOnline = online);
      if (online) {
        final res = await widget.repository.syncOfflineQueue();
        await _refreshStats();
        if (mounted && res.synced > 0) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('${res.synced} transaksi offline otomatis tersinkron!')),
          );
        }
      }
    });
  }

  @override
  void dispose() {
    _connSub?.cancel();
    _scanCtrl.dispose();
    super.dispose();
  }

  Future<void> _refreshStats() async {
    final st = await widget.repository.db.getStats();
    if (mounted) setState(() => _queueStats = st);
  }

  Future<void> _loadCatalog(String query) async {
    setState(() => _loadingCatalog = true);
    try {
      final items = await widget.repository.searchProducts(
        query,
        widget.session.kodeCabang,
      );
      if (mounted) setState(() => _catalog = items);
      await _refreshStats();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Gagal memuat katalog: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _loadingCatalog = false);
    }
  }

  Future<void> _reprice() async {
    final res = await widget.repository.repriceCart(
      kodePameran: widget.session.kodePameran,
      kodeCabang: widget.session.kodeCabang,
      lines: _cart,
    );
    if (mounted) setState(() => _summary = res);
  }

  Future<void> _addProduct(ProductItem prod, {int qty = 1}) async {
    final idx = _cart.indexWhere((c) => c.kodeProduk == prod.kodeProduk);
    setState(() {
      if (idx >= 0) {
        _cart[idx].qty += qty;
      } else {
        _cart.add(
          CartLine(
            kodeProduk: prod.kodeProduk,
            namaProduk: prod.namaProduk,
            harga: prod.harga,
            qty: qty,
          ),
        );
      }
    });
    await _reprice();
  }

  Future<void> _handleScanSubmit(String raw) async {
    if (raw.trim().isEmpty) return;
    try {
      final (prod, qty) = await widget.repository.scanBarcode(
        raw,
        widget.session.kodeCabang,
      );
      if (prod != null) {
        _scanCtrl.clear();
        await _addProduct(prod, qty: qty);
      } else {
        await _loadCatalog(raw);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Scan gagal: $e')),
        );
      }
    }
  }

  Future<void> _markAllAsGift() async {
    if (_cart.isEmpty) return;
    String reason = 'HADIAH_EVENT';
    String bearer = 'INTERNAL';
    final pinCtrl = TextEditingController();

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          title: const Text('Semua Hadiah (1x PIN SPV)'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                initialValue: reason,
                decoration: const InputDecoration(labelText: 'Reason Code'),
                items: const [
                  DropdownMenuItem(value: 'HADIAH_EVENT', child: Text('HADIAH_EVENT')),
                  DropdownMenuItem(value: 'BONUS_VIP', child: Text('BONUS_VIP')),
                  DropdownMenuItem(value: 'PROMO_GWP', child: Text('PROMO_GWP')),
                  DropdownMenuItem(value: 'SPONSORSHIP', child: Text('SPONSORSHIP')),
                ],
                onChanged: (v) => setDlg(() => reason = v ?? 'HADIAH_EVENT'),
              ),
              const SizedBox(height: 8),
              DropdownButtonFormField<String>(
                initialValue: bearer,
                decoration: const InputDecoration(labelText: 'Cost Bearer'),
                items: const [
                  DropdownMenuItem(value: 'INTERNAL', child: Text('INTERNAL (Toko)')),
                  DropdownMenuItem(value: 'SUPPLIER', child: Text('SUPPLIER')),
                ],
                onChanged: (v) => setDlg(() => bearer = v ?? 'INTERNAL'),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: pinCtrl,
                keyboardType: TextInputType.number,
                obscureText: true,
                maxLength: 6,
                decoration: const InputDecoration(labelText: 'PIN 6-Digit Supervisor'),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Batal')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Otorisasi')),
          ],
        ),
      ),
    );

    if (ok != true || pinCtrl.text.trim().length != 6) return;
    try {
      final approver = await widget.authService.verifySupervisorPin(
        pinCode: pinCtrl.text.trim(),
      );
      setState(() {
        for (final line in _cart) {
          line.isComplimentary = true;
          line.complimentaryReason = reason;
          line.costBearer = bearer;
          line.complimentaryApprovedBy = approver;
        }
      });
      await _reprice();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Verifikasi PIN gagal: $e')),
        );
      }
    }
  }

  Future<void> _checkout() async {
    if (_cart.isEmpty || _checkingOut) return;
    setState(() => _checkingOut = true);
    try {
      final res = await widget.repository.checkout(
        session: widget.session,
        lines: _cart,
        paymentMethod: 'cash',
        grandTotal: _summary.grandTotal,
        cashReceived: _summary.grandTotal,
      );
      setState(() {
        _cart.clear();
        _summary = RepriceSummary(subtotal: 0, totalDiscount: 0, grandTotal: 0);
      });
      await _refreshStats();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: res.queuedOffline ? Colors.orange.shade800 : Colors.green.shade700,
          content: Text(
            res.queuedOffline
                ? 'Disimpan ke antrean offline SQLite (${res.referenceCode})'
                : 'Transaksi sukses: ${res.referenceCode} (${formatIdr(res.grandTotal)})',
          ),
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(backgroundColor: Colors.red.shade700, content: Text('Checkout gagal: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _checkingOut = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(widget.session.kodePameran, style: const TextStyle(fontSize: 16)),
            Text(
              '${widget.session.userName} | ${_isOnline ? "ONLINE" : "OFFLINE"} | Cache: ${_queueStats.catalogCount} SKU',
              style: const TextStyle(fontSize: 11),
            ),
          ],
        ),
        actions: [
          Badge(
            isLabelVisible: _queueStats.total > 0,
            backgroundColor: _queueStats.conflict > 0 ? Colors.red : Colors.orange,
            label: Text('${_queueStats.total}'),
            child: IconButton(
              tooltip: 'Antrean Offline & Konflik',
              icon: const Icon(Icons.cloud_sync),
              onPressed: () async {
                await Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => OfflineQueueScreen(
                      repository: widget.repository,
                      authService: widget.authService,
                    ),
                  ),
                );
                await _refreshStats();
              },
            ),
          ),
          IconButton(
            tooltip: 'Sync Katalog',
            icon: const Icon(Icons.refresh),
            onPressed: () => _loadCatalog(''),
          ),
          IconButton(
            tooltip: 'Keluar',
            icon: const Icon(Icons.logout),
            onPressed: () async {
              await widget.authService.logout();
              widget.onLogout();
            },
          ),
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(12),
            child: TextField(
              controller: _scanCtrl,
              decoration: InputDecoration(
                hintText: 'Scan barcode / qty*barcode / cari produk...',
                prefixIcon: const Icon(Icons.qr_code_scanner),
                suffixIcon: IconButton(
                  icon: const Icon(Icons.search),
                  onPressed: () => _handleScanSubmit(_scanCtrl.text),
                ),
                border: const OutlineInputBorder(),
              ),
              onSubmitted: _handleScanSubmit,
            ),
          ),
          Expanded(
            flex: 5,
            child: _loadingCatalog && _catalog.isEmpty
                ? const Center(child: CircularProgressIndicator())
                : ListView.builder(
                    itemCount: _catalog.length,
                    itemBuilder: (_, idx) {
                      final p = _catalog[idx];
                      return ListTile(
                        dense: true,
                        title: Text(p.namaProduk, maxLines: 1, overflow: TextOverflow.ellipsis),
                        subtitle: Text('${p.kodeProduk} | Stok: ${p.qtyAvailable.toStringAsFixed(0)}'),
                        trailing: Text(
                          formatIdr(p.harga),
                          style: const TextStyle(fontWeight: FontWeight.bold),
                        ),
                        onTap: () => _addProduct(p),
                      );
                    },
                  ),
          ),
          const Divider(height: 1),
          Expanded(
            flex: 4,
            child: Container(
              color: Theme.of(context).colorScheme.surfaceContainerLowest,
              child: Column(
                children: [
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                    child: Row(
                      children: [
                        Text(
                          'Keranjang (${_cart.length} SKU)',
                          style: const TextStyle(fontWeight: FontWeight.bold),
                        ),
                        const Spacer(),
                        if (_cart.isNotEmpty)
                          TextButton.icon(
                            onPressed: _markAllAsGift,
                            icon: const Icon(Icons.card_giftcard, size: 16),
                            label: const Text('Semua Hadiah'),
                          ),
                      ],
                    ),
                  ),
                  Expanded(
                    child: _cart.isEmpty
                        ? const Center(child: Text('Belum ada item di keranjang.'))
                        : ListView.builder(
                            itemCount: _cart.length,
                            itemBuilder: (_, idx) {
                              final line = _cart[idx];
                              return ListTile(
                                dense: true,
                                title: Text(
                                  line.isComplimentary
                                      ? '[HADIAH] ${line.namaProduk}'
                                      : line.namaProduk,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                                subtitle: Text('${line.qty} x ${formatIdr(line.isComplimentary ? 0 : line.harga)}'),
                                trailing: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    IconButton(
                                      icon: const Icon(Icons.remove_circle_outline, size: 18),
                                      onPressed: () async {
                                        setState(() {
                                          if (line.qty > 1) {
                                            line.qty--;
                                          } else {
                                            _cart.removeAt(idx);
                                          }
                                        });
                                        await _reprice();
                                      },
                                    ),
                                    Text('${line.qty}'),
                                    IconButton(
                                      icon: const Icon(Icons.add_circle_outline, size: 18),
                                      onPressed: () async {
                                        setState(() => line.qty++);
                                        await _reprice();
                                      },
                                    ),
                                  ],
                                ),
                              );
                            },
                          ),
                  ),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      border: Border(top: BorderSide(color: Colors.grey.shade300)),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                _summary.isOfflineEstimate
                                    ? 'Estimasi Offline (Tunai)'
                                    : 'Grand Total',
                                style: const TextStyle(fontSize: 11),
                              ),
                              Text(
                                formatIdr(_summary.grandTotal),
                                style: const TextStyle(
                                  fontSize: 18,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ],
                          ),
                        ),
                        FilledButton.icon(
                          onPressed: (_cart.isEmpty || _checkingOut) ? null : _checkout,
                          icon: const Icon(Icons.point_of_sale),
                          label: Text(_checkingOut ? 'Memproses...' : 'BAYAR'),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}