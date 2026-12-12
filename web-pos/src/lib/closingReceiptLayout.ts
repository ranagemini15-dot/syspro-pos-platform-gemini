import { formatAppDateTime } from './regional';
import type { ClosingReceipt } from '../types/pos';

export interface RenderedThermalLine {
  text: string;
  align: 'left' | 'center' | 'right';
  bold: boolean;
}

function fmtRp(n: number): string {
  return 'Rp ' + Math.round(n || 0).toLocaleString('id-ID');
}

function fmtSignedRp(n: number): string {
  const val = Math.round(n || 0);
  if (val > 0) return '+' + fmtRp(val);
  if (val < 0) return '-' + fmtRp(Math.abs(val));
  return fmtRp(0);
}

function padLR(left: string, right: string, width: number): string {
  const r = right.trim();
  const maxLeft = Math.max(1, width - r.length - 1);
  const l = left.length > maxLeft ? left.slice(0, maxLeft) : left;
  const spaces = Math.max(1, width - l.length - r.length);
  return l + ' '.repeat(spaces) + r;
}

function wrapText(raw: string, width: number): string[] {
  const clean = (raw || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const out: string[] = [];
  let line = '';
  for (const w of words) {
    if (!line) {
      if (w.length <= width) {
        line = w;
      } else {
        for (let i = 0; i < w.length; i += width) {
          out.push(w.slice(i, i + width));
        }
      }
      continue;
    }
    if (line.length + 1 + w.length <= width) {
      line += ' ' + w;
    } else {
      out.push(line);
      if (w.length <= width) {
        line = w;
      } else {
        for (let i = 0; i < w.length; i += width) {
          out.push(w.slice(i, i + width));
        }
        line = '';
      }
    }
  }
  if (line) out.push(line);
  return out;
}

function payMethodLabel(m: string): string {
  switch ((m || '').toLowerCase()) {
    case 'cash':
      return 'Tunai';
    case 'qris':
      return 'QRIS';
    case 'debit_card':
      return 'Debit';
    case 'credit_card':
      return 'Kredit';
    case 'transfer':
      return 'Transfer';
    case 'deduksi':
      return 'Deduksi';
    case 'ewallet':
      return 'E-Wallet';
    default:
      return (m || 'LAINNYA').toUpperCase();
  }
}

function formatShortDateTime(iso?: string): string {
  if (!iso) return formatAppDateTime(new Date(), true);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

/**
 * Menghasilkan daftar baris Z-Report Closing Shift 1:1 untuk 58mm (32 kolom) dan 80mm (48 kolom),
 * dipakai bersama oleh Print Bridge Windows/macOS (rendered_lines) dan Web Bluetooth ESC/POS.
 */
export function buildClosingReceiptLines(
  closing: ClosingReceipt,
  paperSize?: string,
): RenderedThermalLine[] {
  const width = (paperSize || '').includes('80') ? 48 : 32;
  const sep = '-'.repeat(width);
  const lines: RenderedThermalLine[] = [];

  const push = (text: string, align: 'left' | 'center' | 'right' = 'left', bold = false) => {
    lines.push({ text, align, bold });
  };

  push('Z-REPORT CLOSING SHIFT', 'center', true);
  push(
    `${closing.kode_cabang || '-'} - Sesi #${closing.id_sesi}${closing.blind_closing_used ? ' (BLIND)' : ''}`,
    'center',
    false,
  );
  push(formatShortDateTime(closing.waktu_tutup), 'center', false);
  push(sep);

  push(`Kasir : ${closing.cashier_user_name || closing.cashier_user_id || '-'}`);
  if (closing.waktu_buka) {
    push(`Buka  : ${formatShortDateTime(closing.waktu_buka)}`);
  }
  push(sep);

  push(padLR('Modal Awal', fmtRp(closing.modal_awal), width));
  push(
    padLR(
      'Penjualan Tunai',
      fmtRp(closing.cash_sales_total ?? closing.total_penjualan_sistem),
      width,
    ),
  );
  if ((closing.non_cash_total ?? 0) > 0) {
    push(padLR('Penjualan Non-Tunai', fmtRp(closing.non_cash_total ?? 0), width));
  }
  if ((closing.cash_in_total ?? 0) > 0) {
    push(padLR('Kas Masuk Shift', '+' + fmtRp(closing.cash_in_total ?? 0), width));
  }
  if ((closing.cash_out_total ?? 0) > 0) {
    push(padLR('Kas Keluar/Drop', '-' + fmtRp(closing.cash_out_total ?? 0), width));
  }
  if ((closing.safe_drop_total ?? 0) > 0) {
    push(padLR('  (Termasuk Safe Drop)', fmtRp(closing.safe_drop_total ?? 0), width));
  }

  if (closing.payment_breakdown && closing.payment_breakdown.length > 0) {
    push(sep);
    push('RINCIAN METODE BAYAR', 'left', true);
    for (const pb of closing.payment_breakdown) {
      push(
        padLR(
          `${payMethodLabel(pb.payment_method)} (${pb.tx_count})`,
          fmtRp(pb.total_amount),
          width,
        ),
      );
    }
  }

  push(sep);
  push(padLR('Kas Seharusnya', fmtRp(closing.expected_cash), width));
  push(padLR('Uang Fisik', fmtRp(closing.total_uang_fisik), width));
  push(
    padLR(
      `Selisih (${closing.variance_status || 'BALANCED'})`,
      fmtSignedRp(closing.selisih),
      width,
    ),
    'left',
    true,
  );

  // Pemisahan Modal Tinggalan Laci & Setoran Brankas (ERP Paket 1)
  const retained = Math.max(0, Number(closing.retained_float ?? 0) || 0);
  const deposit =
    typeof closing.cash_to_deposit === 'number' && Number.isFinite(closing.cash_to_deposit)
      ? closing.cash_to_deposit
      : Math.max(0, (closing.total_uang_fisik || 0) - retained);

  push(sep);
  push(padLR('Modal Laci Next', fmtRp(retained), width));
  push(padLR('SETORAN BRANKAS', fmtRp(deposit), width), 'left', true);

  // Rekonsiliasi Non-Tunai (EDC / QRIS / Transfer / Deduksi)
  const ncItems = closing.non_cash_reconciliation ?? [];
  if (ncItems.length > 0) {
    push(sep);
    push('REKONSILIASI NON-TUNAI', 'left', true);
    for (const nc of ncItems) {
      push(
        padLR(
          `${payMethodLabel(nc.payment_method)} Akt/Sys`,
          `${fmtRp(nc.actual_amount)}`,
          width,
        ),
      );
      if (Math.abs(nc.variance) > 0) {
        push(padLR('  Selisih Non-Tunai', fmtSignedRp(nc.variance), width), 'left', true);
      }
      if (nc.ref_note) {
        push(`  Ref: ${nc.ref_note.slice(0, Math.max(8, width - 7))}`);
      }
    }
  }
  // Rincian Pecahan Fisik (bila diisi via Kalkulator Pecahan)
  const denoms = (closing.closing_denominations ?? []).filter((d) => d.qty > 0);
  if (denoms.length > 0) {
    push(sep);
    push('PECAHAN UANG FISIK', 'left', true);
    for (const d of denoms) {
      push(padLR(`${fmtRp(d.denom)} x${d.qty}`, fmtRp(d.subtotal), width));
    }
  }

  // Audit Alasan Selisih & Otorisasi Supervisor
  const reason = (closing.variance_reason || '').trim();
  const verifier = (closing.verified_by || '').trim();
  if (reason || verifier) {
    push(sep);
    if (reason) {
      push('Alasan Selisih:', 'left', true);
      for (const wrapped of wrapText(reason, width)) {
        push(wrapped);
      }
    }
    if (verifier) {
      const spvText = `Otorisasi SPV: ${verifier}`;
      if (spvText.length <= width) {
        push(spvText, 'left', true);
      } else {
        push('Otorisasi SPV:', 'left', true);
        for (const wrapped of wrapText(verifier, width)) {
          push(wrapped);
        }
      }
    }
  }

  // Blok Paraf Kasir & Supervisor
  push(sep);
  push(padLR('  Kasir', 'Supervisor  ', width));
  push('');
  push('');
  push(padLR('(...........)', '(...........)', width));

  return lines;
}
/**
 * Menghasilkan payload ClosingReceipt contoh (ERP Paket 1) untuk pengujian cetak 58mm & 80mm
 * dari Pengaturan Hardware tanpa perlu membuka/menutup shift kasir aktif.
 */
export function buildSampleClosingReceipt(
  kodeCabang = 'PMR-007',
  cashierName = 'Kasir Uji',
): ClosingReceipt {
  const now = new Date();
  const opened = new Date(now.getTime() - 4 * 60 * 60 * 1000);
  return {
    id_sesi: 999,
    kode_cabang: kodeCabang || 'PMR-007',
    cashier_user_id: '1',
    cashier_user_name: cashierName || 'Kasir Uji',
    waktu_buka: opened.toISOString(),
    waktu_tutup: now.toISOString(),
    modal_awal: 500000,
    total_penjualan_sistem: 1670000,
    cash_sales_total: 1250000,
    non_cash_total: 420000,
    cash_in_total: 100000,
    cash_out_total: 200000,
    expected_cash: 1650000,
    total_uang_fisik: 1630000,
    selisih: -20000,
    variance_status: 'SHORT',
    variance_reason: 'Contoh uji: salah pilih metode bayar QRIS terklik Tunai pada faktur terakhir',
    verified_by: 'Supervisor Uji (SPV)',
    retained_float: 500000,
    cash_to_deposit: 1130000,
    blind_closing_used: true,
    closing_denominations: [
      { denom: 100000, qty: 12, subtotal: 1200000 },
      { denom: 50000, qty: 7, subtotal: 350000 },
      { denom: 20000, qty: 4, subtotal: 80000 },
    ],
    payment_breakdown: [
      { payment_method: 'cash', tx_count: 14, total_amount: 1250000 },
      { payment_method: 'qris', tx_count: 5, total_amount: 320000 },
      { payment_method: 'debit_card', tx_count: 1, total_amount: 100000 },
    ],
  };
}
