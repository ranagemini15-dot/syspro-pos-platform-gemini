import type { AppliedDiscountLog, ReceiptPayload } from '../types/pos';
import { formatCurrency, formatDateTime } from './format';

export function normalizeWhatsAppPhone(raw: string): string {
  const digits = (raw || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('08')) return '62' + digits.slice(1);
  if (digits.startsWith('8')) return '62' + digits;
  return digits;
}

function methodLabel(m: string): string {
  switch (m.toLowerCase()) {
    case 'cash':
      return 'Tunai';
    case 'qris':
      return 'QRIS';
    case 'debit_card':
      return 'Kartu Debit';
    case 'credit_card':
      return 'Kartu Kredit';
    case 'transfer':
      return 'Transfer Bank';
    case 'deduksi':
      return 'Deduksi (Potong Gaji)';
    case 'ewallet':
      return 'E-Wallet';
    default:
      return m.toUpperCase();
  }
}

function formatSignedCurrency(amount: number): string {
  if (amount > 0) return `+${formatCurrency(amount)}`;
  if (amount < 0) return `-${formatCurrency(Math.abs(amount))}`;
  return formatCurrency(0);
}

/**
 * Formats a clean, CRM-friendly WhatsApp digital receipt message
 * with 2-stage compounding discount breakdown & cash-only rounding.
 */
export function buildWhatsAppReceiptText(receipt: ReceiptPayload): string {
  const storeName = receipt.header_lines?.[0] || 'SYSPro Point of Sales';
  const lines: string[] = [
    `*${storeName}*`,
    `Struk Digital Pembelian`,
    `--------------------------------`,
    `No. Faktur : ${receipt.kode_penjualan}`,
    `Waktu      : ${formatDateTime(receipt.waktu)}`,
    `Kasir      : ${receipt.cashier_name}`,
  ];

  if (receipt.customer_name || receipt.customer_code) {
    lines.push(
      `Pelanggan  : ${[receipt.customer_code, receipt.customer_name].filter(Boolean).join(' - ')}`,
    );
  }

  lines.push(`--------------------------------`);
  for (const item of receipt.items ?? []) {
    const qty = 'jumlah' in item ? item.jumlah : 1;
    const discTag = item.diskon_persen > 0 ? ` (-${item.diskon_persen}%)` : '';
    lines.push(`${item.nama_produk || item.kode_produk}`);
    lines.push(`  ${qty} x ${formatCurrency(item.harga)}${discTag} = *${formatCurrency(item.total)}*`);
  }

  const appliedDiscounts =
    (receipt as ReceiptPayload & { applied_discounts?: AppliedDiscountLog[] }).applied_discounts ?? [];
  const invoiceDiscounts = appliedDiscounts.filter(
    (d) => (d.apply_stage || '').toUpperCase() === 'INVOICE' && d.discount_amount > 0,
  );
  const itemDiscountSum = (receipt.items ?? []).reduce((sum, it) => sum + (it.diskon_angka || 0), 0);
  const rounding = receipt.rounding_amount ?? 0;

  lines.push(`--------------------------------`);
  lines.push(`Subtotal    : ${formatCurrency(receipt.subtotal)}`);

  if (invoiceDiscounts.length > 0) {
    if (itemDiscountSum > 0) {
      lines.push(`Diskon Item : -${formatCurrency(itemDiscountSum)}`);
    }
    for (const dl of invoiceDiscounts) {
      lines.push(`${dl.discount_name} : -${formatCurrency(dl.discount_amount)}`);
    }
  } else if (receipt.total_discount > 0) {
    lines.push(`Total Diskon: -${formatCurrency(receipt.total_discount)}`);
  }

  if (rounding !== 0) {
    lines.push(`Total       : ${formatCurrency(receipt.grand_total - rounding)}`);
    lines.push(`Pembulatan  : ${formatSignedCurrency(rounding)}`);
  }

  lines.push(`*GRAND TOTAL : ${formatCurrency(receipt.grand_total)}*`);

  for (const p of receipt.payments ?? []) {
    lines.push(`Bayar (${methodLabel(p.payment_method)}) : ${formatCurrency(p.amount)}`);
  }
  if (receipt.kembalian > 0) {
    lines.push(`Kembalian   : ${formatCurrency(receipt.kembalian)}`);
  }
  if (receipt.total_discount > 0) {
    lines.push(``);
    lines.push(`✨ Anda hemat *${formatCurrency(receipt.total_discount)}* hari ini!`);
  }
  lines.push(``);
  lines.push(receipt.footer_lines?.[0] || 'Terima kasih atas kunjungan Anda! 🙏');

  return lines.join('\n');
}

/**
 * Opens WhatsApp Web / App with a pre-filled digital receipt ready to send in 1 click.
 */
export function openWhatsAppReceipt(phone: string | null | undefined, receipt: ReceiptPayload): void {
  const cleanPhone = normalizeWhatsAppPhone(phone || '');
  const text = encodeURIComponent(buildWhatsAppReceiptText(receipt));
  const url = cleanPhone ? `https://wa.me/${cleanPhone}?text=${text}` : `https://wa.me/?text=${text}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}