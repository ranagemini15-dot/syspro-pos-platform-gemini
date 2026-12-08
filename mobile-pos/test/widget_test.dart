import 'package:flutter_test/flutter_test.dart';
import 'package:syspro_pos_mobile/models/pos_models.dart';

void main() {
  test('formatIdr memformat angka positif dan negatif dengan pemisah ribuan', () {
    expect(formatIdr(0), 'Rp 0');
    expect(formatIdr(97100), 'Rp 97.100');
    expect(formatIdr(1250000), 'Rp 1.250.000');
    expect(formatIdr(-5000), '-Rp 5.000');
  });

  test('CartLine menghitung subtotal normal dan Rp 0 untuk item Hadiah (Complimentary)', () {
    final normal = CartLine(
      kodeProduk: 'SKU-001',
      namaProduk: 'Mushaf Yasmina A6',
      harga: 65000,
      qty: 2,
    );
    expect(normal.lineTotal, 130000);

    final gift = CartLine(
      kodeProduk: 'SKU-001',
      namaProduk: 'Mushaf Yasmina A6',
      harga: 65000,
      qty: 2,
      isComplimentary: true,
      complimentaryReason: 'HADIAH_EVENT',
      costBearer: 'INTERNAL',
      complimentaryApprovedBy: 'spv_demo',
    );
    expect(gift.lineTotal, 0);
    expect(gift.toApiItem()['is_complimentary'], true);
    expect(gift.toApiItem()['complimentary_reason'], 'HADIAH_EVENT');
  });
}