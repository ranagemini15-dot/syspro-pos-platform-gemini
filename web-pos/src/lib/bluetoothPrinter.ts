import { formatAppTime } from './regional';
import { getCachedReceiptTemplate, getSeparatorChar, normalizeReceiptTemplate, type ReceiptTemplateConfig } from './receiptTemplate';
import { buildReceiptPaymentRows, formatThermalPaymentPairLines } from './receiptPaymentLabel';
import { buildClosingReceiptLines } from './closingReceiptLayout';
import type { AppliedDiscountLog, ClosingReceipt, ReceiptPayload } from '../types/pos';

/**
 * Web Bluetooth ESC/POS Thermal Printer Engine for SYSPro Mobile POS (Android / Tablet / Chrome).
 * Supports 58mm (32 cols) and 80mm (48 cols) portable Bluetooth thermal printers
 * (RPP02N, Eppos, Panda, VSC, Xprinter, Goojprt, BlueBamboo, iWare, etc.).
 */

const BT_PRINTER_PREF_KEY = 'syspro_bt_printer_pref';

export interface BluetoothPrinterPref {
  deviceName: string;
  paperSize: '58mm' | '80mm';
  autoCut: boolean;
  feedLines: number;
}

const KNOWN_THERMAL_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb', // Standard BLE Printer Service
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2', // Xprinter / Epson / Star BLE
  '49535343-fe7d-4ae5-8fa9-9fafd205e455', // Microchip ISSC Transparent UART (RPP02N / Panda / VSC)
  '0000ff00-0000-1000-8000-00805f9b34fb', // Generic Chinese BLE thermal printer
  '0000ffe0-0000-1000-8000-00805f9b34fb', // HM-10 / JDY BLE UART
  '0000ae30-0000-1000-8000-00805f9b34fb', // Portable mini thermal
];

interface GattCharacteristicLike {
  properties: { write?: boolean; writeWithoutResponse?: boolean };
  writeValueWithResponse?: (val: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (val: BufferSource) => Promise<void>;
  writeValue?: (val: BufferSource) => Promise<void>;
}

interface GattServiceLike {
  getCharacteristics: () => Promise<GattCharacteristicLike[]>;
}

interface GattServerLike {
  connected: boolean;
  connect: () => Promise<GattServerLike>;
  disconnect: () => void;
  getPrimaryServices: () => Promise<GattServiceLike[]>;
}

interface BluetoothDeviceLike {
  id: string;
  name?: string;
  gatt?: GattServerLike;
  addEventListener?: (type: string, listener: () => void) => void;
}

interface NavigatorWithBluetooth extends Navigator {
  bluetooth?: {
    requestDevice: (options: {
      acceptAllDevices?: boolean;
      optionalServices?: string[];
    }) => Promise<BluetoothDeviceLike>;
  };
}

let activeDevice: BluetoothDeviceLike | null = null;
let activeCharacteristic: GattCharacteristicLike | null = null;

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && Boolean((navigator as NavigatorWithBluetooth).bluetooth);
}

export function getBluetoothPrinterPref(): BluetoothPrinterPref {
  try {
    const raw = localStorage.getItem(BT_PRINTER_PREF_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BluetoothPrinterPref>;
      return {
        deviceName: parsed.deviceName ?? '',
        paperSize: parsed.paperSize === '80mm' ? '80mm' : '58mm',
        autoCut: parsed.autoCut ?? false,
        feedLines: typeof parsed.feedLines === 'number' ? parsed.feedLines : 3,
      };
    }
  } catch {
    // ignore
  }
  return { deviceName: '', paperSize: '58mm', autoCut: false, feedLines: 3 };
}

export function saveBluetoothPrinterPref(pref: Partial<BluetoothPrinterPref>): BluetoothPrinterPref {
  const merged: BluetoothPrinterPref = { ...getBluetoothPrinterPref(), ...pref };
  try {
    localStorage.setItem(BT_PRINTER_PREF_KEY, JSON.stringify(merged));
  } catch {
    // ignore
  }
  return merged;
}

export function getBluetoothConnectionStatus(): { connected: boolean; deviceName: string } {
  const connected = Boolean(activeDevice?.gatt?.connected && activeCharacteristic);
  return {
    connected,
    deviceName: activeDevice?.name || getBluetoothPrinterPref().deviceName || '',
  };
}

export function disconnectBluetoothPrinter(): void {
  try {
    activeDevice?.gatt?.disconnect();
  } catch {
    // ignore
  }
  activeCharacteristic = null;
}

async function resolveWritableCharacteristic(server: GattServerLike): Promise<GattCharacteristicLike> {
  const services = await server.getPrimaryServices();
  for (const svc of services) {
    const chars = await svc.getCharacteristics().catch(() => []);
    for (const ch of chars) {
      if (ch.properties?.writeWithoutResponse || ch.properties?.write) {
        return ch;
      }
    }
  }
  throw new Error('Karakteristik cetak ESC/POS tidak ditemukan pada perangkat Bluetooth ini.');
}

export async function connectBluetoothPrinter(): Promise<{ deviceName: string }> {
  const nav = navigator as NavigatorWithBluetooth;
  if (!nav.bluetooth) {
    throw new Error('Web Bluetooth tidak didukung di browser ini. Gunakan Google Chrome di Android / Tablet / Desktop.');
  }

  const device = await nav.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: KNOWN_THERMAL_SERVICES,
  });

  if (!device.gatt) {
    throw new Error('Perangkat Bluetooth tidak mendukung GATT BLE.');
  }

  const server = await device.gatt.connect();
  const ch = await resolveWritableCharacteristic(server);

  activeDevice = device;
  activeCharacteristic = ch;
  device.addEventListener?.('gattserverdisconnected', () => {
    activeCharacteristic = null;
  });

  const name = device.name || 'Bluetooth Thermal Printer';
  saveBluetoothPrinterPref({ deviceName: name });
  return { deviceName: name };
}

async function ensureCharacteristic(allowPrompt: boolean): Promise<GattCharacteristicLike> {
  if (activeDevice?.gatt?.connected && activeCharacteristic) {
    return activeCharacteristic;
  }
  if (activeDevice?.gatt) {
    try {
      const reconnected = await activeDevice.gatt.connect();
      const ch = await resolveWritableCharacteristic(reconnected);
      activeCharacteristic = ch;
      return ch;
    } catch {
      activeCharacteristic = null;
    }
  }
  if (!allowPrompt) {
    throw new Error('Printer Bluetooth belum terhubung.');
  }
  await connectBluetoothPrinter();
  if (!activeCharacteristic) {
    throw new Error('Gagal menghubungkan karakteristik printer Bluetooth.');
  }
  return activeCharacteristic;
}

async function writeEscPosBytes(bytes: Uint8Array, allowPrompt = true): Promise<string> {
  const ch = await ensureCharacteristic(allowPrompt);
  // Chunk into 100-byte packets so mobile BLE printers never overflow their UART buffer
  const CHUNK_SIZE = 100;
  for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
    const slice = bytes.slice(offset, offset + CHUNK_SIZE);
    if (ch.properties.writeWithoutResponse && ch.writeValueWithoutResponse) {
      await ch.writeValueWithoutResponse(slice);
    } else if (ch.writeValueWithResponse) {
      await ch.writeValueWithResponse(slice);
    } else if (ch.writeValue) {
      await ch.writeValue(slice);
    }
    if (offset + CHUNK_SIZE < bytes.length) {
      await new Promise((r) => setTimeout(r, 18));
    }
  }
  return activeDevice?.name || getBluetoothPrinterPref().deviceName || 'Printer Bluetooth';
}

// --- ESC/POS Byte Builder ---
const ESC = 0x1b;
const GS = 0x1d;

function encodeAscii(str: string): number[] {
  // Normalize common Indonesian/Unicode chars to safe CP437/ASCII for thermal printers
  const safe = str
    .replace(/[•·]/g, '-')
    .replace(/[—–]/g, '-')
    .replace(/[^\x20-\x7E\n]/g, '');
  const out: number[] = [];
  for (let i = 0; i < safe.length; i++) {
    out.push(safe.charCodeAt(i));
  }
  return out;
}

function fmtRp(n: number): string {
  return 'Rp ' + Math.round(n || 0).toLocaleString('id-ID');
}

function fmtSignedRp(n: number): string {
  if (n > 0) return '+' + fmtRp(n);
  if (n < 0) return '-' + fmtRp(Math.abs(n));
  return fmtRp(0);
}

function padLR(left: string, right: string, width: number): string {
  const r = right.trim();
  const maxLeft = Math.max(1, width - r.length - 1);
  const l = left.length > maxLeft ? left.slice(0, maxLeft) : left;
  const spaces = Math.max(1, width - l.length - r.length);
  return l + ' '.repeat(spaces) + r + '\n';
}

export function buildBluetoothReceiptBytes(
  receipt: ReceiptPayload,
  pref = getBluetoothPrinterPref(),
  templateOverride?: Partial<ReceiptTemplateConfig>,
): Uint8Array {
  const tpl = normalizeReceiptTemplate(templateOverride ?? getCachedReceiptTemplate());
  const width = pref.paperSize === '80mm' ? 48 : 32;
  const sep = getSeparatorChar(tpl.separator_style).repeat(width) + '\n';
  const buf: number[] = [];

  const pushCmd = (...b: number[]) => buf.push(...b);
  const pushText = (t: string) => buf.push(...encodeAscii(t));

  pushCmd(ESC, 0x40);
  pushCmd(ESC, 0x61, 1);
  const headers = receipt.header_lines?.length ? receipt.header_lines : ['SYSPro Point of Sales'];
  headers.forEach((line, idx) => {
    if (idx > 0 && !tpl.show_store_address) return;
    if (idx === 0) pushCmd(ESC, 0x45, 1);
    pushText(line.trim() + '\n');
    if (idx === 0) pushCmd(ESC, 0x45, 0);
  });
  pushText(sep);

  const hasDeduksi = receipt.payments?.some((p) => p.payment_method.toLowerCase() === 'deduksi');
  pushCmd(ESC, 0x61, 0);
  pushText(`Faktur : ${receipt.kode_penjualan}\n`);
  pushText(`Waktu  : ${new Date(receipt.waktu || Date.now()).toLocaleString('id-ID')}\n`);
  if (tpl.show_cashier_name) {
    pushText(`Kasir  : ${receipt.cashier_name || '-'}\n`);
  }
  if (receipt.customer_name || receipt.customer_code) {
    if (hasDeduksi || tpl.customer_display_mode !== 'hidden') {
      const custText =
        hasDeduksi || tpl.customer_display_mode === 'code_and_name'
          ? [receipt.customer_code, receipt.customer_name].filter(Boolean).join(' - ')
          : receipt.customer_name || receipt.customer_code || '';
      if (custText) {
        pushText(`Cust   : ${custText.slice(0, width - 9)}\n`);
      }
    }
  }
  pushText(sep);

  let totalQty = 0;
  for (const item of receipt.items ?? []) {
    const qty = 'jumlah' in item ? item.jumlah : 1;
    totalQty += qty;
    const title = (item.nama_produk || item.kode_produk || '').slice(0, width);
    pushText(title + '\n');
    if (tpl.show_product_code && item.kode_produk) {
      pushText(`SKU: ${item.kode_produk}\n`.slice(0, width + 1));
    }
    const disc = tpl.show_item_discount_pct && item.diskon_persen > 0 ? ` -${item.diskon_persen}%` : '';
    pushText(padLR(`  ${qty}x ${fmtRp(item.harga)}${disc}`, fmtRp(item.total), width));
  }
  pushText(sep);

  if (tpl.show_total_item_qty && totalQty > 0) {
    pushText(padLR('Total Item', `${totalQty} pcs`, width));
  }

  const appliedDiscounts =
    (receipt as ReceiptPayload & { applied_discounts?: AppliedDiscountLog[] }).applied_discounts ?? [];
  const invoiceDiscounts = appliedDiscounts.filter(
    (d) => (d.apply_stage || '').toUpperCase() === 'INVOICE' && d.discount_amount > 0,
  );
  const itemDiscountSum = (receipt.items ?? []).reduce((sum, it) => sum + (it.diskon_angka || 0), 0);
  const rounding = receipt.rounding_amount ?? 0;

  pushText(padLR('Subtotal', fmtRp(receipt.subtotal), width));
  if (tpl.show_discount_breakdown && invoiceDiscounts.length > 0) {
    if (itemDiscountSum > 0) {
      pushText(padLR('Diskon Produk', '-' + fmtRp(itemDiscountSum), width));
    }
    for (const dl of invoiceDiscounts) {
      pushText(padLR(dl.discount_name || 'Diskon Invoice', '-' + fmtRp(dl.discount_amount), width));
    }
  } else if (receipt.total_discount > 0) {
    pushText(padLR('Total Diskon', '-' + fmtRp(receipt.total_discount), width));
  }

  if (rounding !== 0) {
    pushText(padLR(width <= 32 ? 'Pembulatan' : 'Pembulatan Tunai', fmtSignedRp(rounding), width));
  }

  pushCmd(ESC, 0x45, 1);
  pushText(padLR('GRAND TOTAL', fmtRp(receipt.grand_total), width));
  pushCmd(ESC, 0x45, 0);

  const payRows = buildReceiptPaymentRows(receipt, { includeBankName: tpl.show_payment_bank_name });
  const hasCashPay = payRows.some((r) => r.isCash);
  for (const row of payRows) {
    for (const ln of formatThermalPaymentPairLines(row.label, fmtRp(row.amount), width)) {
      pushText(ln + '\n');
    }
  }
  if (payRows.length > 1) {
    pushText(padLR('Total Bayar', fmtRp(receipt.uang_diterima), width));
  }
  if (hasCashPay || (receipt.kembalian || 0) > 0) {
    pushText(padLR('Kembali', fmtRp(receipt.kembalian), width));
  }

  if (hasDeduksi) {
    pushText(sep);
    pushCmd(ESC, 0x61, 1);
    pushText('BUKTI POTONG GAJI KARYAWAN\n\n\n');
    pushText(`( ${receipt.customer_name || receipt.customer_code || 'Karyawan'} )\n`);
  }

  if (tpl.show_footer_message || tpl.show_ereceipt_qr) {
    pushText(sep);
    pushCmd(ESC, 0x61, 1);
    if (tpl.show_footer_message) {
      const footers = receipt.footer_lines?.length ? receipt.footer_lines : ['Terima kasih atas kunjungan Anda!'];
      footers.forEach((f) => pushText(f.trim() + '\n'));
    }
    if (tpl.show_ereceipt_qr && receipt.kode_penjualan) {
      pushText('Struk Digital / Rating:\n');
      pushText(`/wisata-quran/struk/${receipt.kode_penjualan}\n`.slice(0, width + 1));
    }
  }

  pushText('\n'.repeat(Math.max(2, pref.feedLines)));
  if (pref.autoCut) {
    pushCmd(GS, 0x56, 0x41, 0x03);
  }

  return new Uint8Array(buf);
}

export async function printBluetoothReceipt(
  receipt: ReceiptPayload,
  allowPrompt = true,
): Promise<{ ok: boolean; deviceName: string; message: string }> {
  const pref = getBluetoothPrinterPref();
  const bytes = buildBluetoothReceiptBytes(receipt, pref);
  const deviceName = await writeEscPosBytes(bytes, allowPrompt);
  return {
    ok: true,
    deviceName,
    message: `Struk tercetak via Bluetooth ke "${deviceName}" (${pref.paperSize}).`,
  };
}

export async function printBluetoothClosing(
  closing: ClosingReceipt,
  allowPrompt = true,
): Promise<{ ok: boolean; deviceName: string; message: string }> {
  const pref = getBluetoothPrinterPref();
  const lines = buildClosingReceiptLines(closing, pref.paperSize);
  const buf: number[] = [ESC, 0x40];

  for (const ln of lines) {
    if (ln.align === 'center') buf.push(ESC, 0x61, 1);
    else if (ln.align === 'right') buf.push(ESC, 0x61, 2);
    else buf.push(ESC, 0x61, 0);

    buf.push(ESC, 0x45, ln.bold ? 1 : 0);
    buf.push(...encodeAscii(ln.text + '\n'));
  }

  buf.push(ESC, 0x45, 0, ESC, 0x61, 0);
  buf.push(...encodeAscii('\n'.repeat(Math.max(3, pref.feedLines))));
  if (pref.autoCut) buf.push(GS, 0x56, 0x41, 0x03);

  const deviceName = await writeEscPosBytes(new Uint8Array(buf), allowPrompt);
  return {
    ok: true,
    deviceName,
    message: `Z-Report ERP tercetak via Bluetooth ke "${deviceName}" (${pref.paperSize}).`,
  };
}
export async function printBluetoothTestPage(): Promise<string> {
  const pref = getBluetoothPrinterPref();
  const width = pref.paperSize === '80mm' ? 48 : 32;
  const buf: number[] = [ESC, 0x40, ESC, 0x61, 1, ESC, 0x45, 1];
  const pushText = (t: string) => buf.push(...encodeAscii(t));
  pushText('SYSPro MOBILE POS\n');
  buf.push(ESC, 0x45, 0);
  pushText('Test Printer Bluetooth Berhasil!\n');
  pushText('-'.repeat(width) + '\n');
  pushText(`Ukuran Kertas : ${pref.paperSize}\n`);
  pushText(`Waktu         : ${formatAppTime(new Date(), true)}\n`);
  pushText('\n'.repeat(Math.max(3, pref.feedLines)));
  if (pref.autoCut) buf.push(GS, 0x56, 0x41, 0x03);
  return writeEscPosBytes(new Uint8Array(buf), true);
}
