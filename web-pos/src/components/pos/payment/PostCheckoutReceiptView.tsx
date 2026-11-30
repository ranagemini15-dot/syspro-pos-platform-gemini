import { QRCodeSVG } from 'qrcode.react';
import { Bluetooth, CheckCircle2, MessageCircle, Printer, QrCode, Share2, X } from 'lucide-react';
import { formatCurrency, formatDateTime } from '../../../lib/format';
import { getEReceiptUrl } from '../../../lib/printBridge';
import { openWhatsAppReceipt } from '../../../lib/whatsappReceipt';
import type { AppliedDiscountLog, PricedCartItem, ReceiptPayload } from '../../../types/pos';
import { formatSignedCurrency, getMethodDisplayLabel } from './paymentHelpers';

interface PostCheckoutReceiptViewProps {
    receipt: ReceiptPayload;
    receiptHasDeduksi: boolean;
    payrollPeriod: string;
    payrollTenor: number;
    printMessage: string | null;
    waPhone: string;
    onChangeWaPhone: (phone: string) => void;
    onPrint: (forceChannel?: 'bluetooth' | 'bridge') => void;
    onShareReceipt: () => void;
    onCompleted: () => void;
}

export function PostCheckoutReceiptView({
    receipt,
    receiptHasDeduksi,
    payrollPeriod,
    payrollTenor,
    printMessage,
    waPhone,
    onChangeWaPhone,
    onPrint,
    onShareReceipt,
    onCompleted,
}: PostCheckoutReceiptViewProps) {
    const receiptDiscounts =
        (receipt as ReceiptPayload & { applied_discounts?: AppliedDiscountLog[] }).applied_discounts ?? [];
    const receiptInvoiceDiscounts = receiptDiscounts.filter(
        (d) => (d.apply_stage || '').toUpperCase() === 'INVOICE' && d.discount_amount > 0,
    );
    const receiptItemDiscountSum = receipt.items.reduce((sum, it) => sum + (it.diskon_angka || 0), 0);
    const receiptRounding = receipt.rounding_amount ?? 0;

    return (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
                <div
                    className={`px-6 py-4 text-white flex items-center justify-between ${receiptHasDeduksi
                            ? 'bg-gradient-to-r from-violet-600 to-indigo-600'
                            : 'bg-gradient-to-r from-emerald-600 to-teal-600'
                        }`}
                >
                    <div className="flex items-center gap-3">
                        <CheckCircle2 className="w-7 h-7" />
                        <div>
                            <h2 className="font-bold text-lg">
                                {receiptHasDeduksi ? 'Transaksi Deduksi (Potong Gaji) Berhasil' : 'Transaksi Berhasil'}
                            </h2>
                            <p className="text-xs text-white/85 font-mono">{receipt.kode_penjualan}</p>
                        </div>
                    </div>
                    <button type="button" onClick={onCompleted} className="rounded-lg p-1.5 hover:bg-white/15">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-6 max-h-[68vh] overflow-y-auto bg-slate-50 dark:bg-slate-950">
                    <div className="mx-auto max-w-[320px] bg-white text-slate-900 border border-dashed border-slate-300 rounded-xl p-4 font-mono text-xs shadow-sm print:border-0 print:shadow-none">
                        <div className="text-center border-b border-dashed border-slate-300 pb-2 mb-2">
                            {(receipt.header_lines.length > 0 ? receipt.header_lines : ['SYSPro Point of Sales']).map(
                                (line, i) => (
                                    <div key={i} className={i === 0 ? 'font-bold text-sm' : 'text-[11px] text-slate-600'}>
                                        {line}
                                    </div>
                                ),
                            )}
                        </div>

                        <div className="space-y-0.5 text-[11px] border-b border-dashed border-slate-300 pb-2 mb-2">
                            <div className="flex justify-between">
                                <span>No. Faktur</span>
                                <span className="font-semibold">{receipt.kode_penjualan}</span>
                            </div>
                            <div className="flex justify-between">
                                <span>Waktu</span>
                                <span>{formatDateTime(receipt.waktu)}</span>
                            </div>
                            <div className="flex justify-between">
                                <span>Kasir</span>
                                <span>{receipt.cashier_name}</span>
                            </div>
                            {(receipt.customer_name || receipt.customer_code) && (
                                <div className="flex justify-between gap-2">
                                    <span>{receiptHasDeduksi ? 'Karyawan' : 'Pelanggan'}</span>
                                    <span className="truncate font-semibold">
                                        {[receipt.customer_code, receipt.customer_name].filter(Boolean).join(' - ')}
                                    </span>
                                </div>
                            )}
                        </div>

                        <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-2 mb-2">
                            {receipt.items.map((item: PricedCartItem | ReceiptPayload['items'][number], idx: number) => {
                                const qty = 'jumlah' in item ? item.jumlah : item.qty;
                                return (
                                    <div key={idx}>
                                        <div className="font-semibold leading-tight">{item.nama_produk || item.kode_produk}</div>
                                        <div className="flex justify-between text-[11px] text-slate-600">
                                            <span>
                                                {qty} x {formatCurrency(item.harga)}
                                                {item.diskon_persen > 0 ? ` (-${item.diskon_persen}%)` : ''}
                                            </span>
                                            <span className="text-slate-900 font-medium">{formatCurrency(item.total)}</span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        <div className="space-y-1 text-[11px]">
                            <div className="flex justify-between">
                                <span>Subtotal</span>
                                <span>{formatCurrency(receipt.subtotal)}</span>
                            </div>
                            {receiptInvoiceDiscounts.length > 0 ? (
                                <>
                                    {receiptItemDiscountSum > 0 && (
                                        <div className="flex justify-between text-emerald-700">
                                            <span>Diskon Produk</span>
                                            <span>-{formatCurrency(receiptItemDiscountSum)}</span>
                                        </div>
                                    )}
                                    {receiptInvoiceDiscounts.map((dl, idx) => (
                                        <div key={idx} className="flex justify-between gap-2 text-emerald-700">
                                            <span className="truncate">{dl.discount_name}</span>
                                            <span className="shrink-0">-{formatCurrency(dl.discount_amount)}</span>
                                        </div>
                                    ))}
                                </>
                            ) : (
                                receipt.total_discount > 0 && (
                                    <div className="flex justify-between text-emerald-700">
                                        <span>Total Diskon</span>
                                        <span>-{formatCurrency(receipt.total_discount)}</span>
                                    </div>
                                )
                            )}
                            {receiptRounding !== 0 && (
                                <>
                                    <div className="flex justify-between font-semibold text-slate-800 pt-0.5 border-t border-dashed border-slate-200">
                                        <span>Total</span>
                                        <span>{formatCurrency(receipt.grand_total - receiptRounding)}</span>
                                    </div>
                                    <div className="flex justify-between text-slate-700">
                                        <span>Pembulatan Tunai</span>
                                        <span>{formatSignedCurrency(receiptRounding)}</span>
                                    </div>
                                </>
                            )}
                            <div className="flex justify-between font-bold text-sm pt-1 border-t border-dashed border-slate-300">
                                <span>GRAND TOTAL</span>
                                <span>{formatCurrency(receipt.grand_total)}</span>
                            </div>
                            {receipt.payments?.map((p, idx) => (
                                <div key={idx} className="flex justify-between text-[11px] text-slate-700 font-semibold">
                                    <span>{getMethodDisplayLabel(p.payment_method)}</span>
                                    <span>{formatCurrency(p.amount)}</span>
                                </div>
                            ))}
                            <div className="flex justify-between">
                                <span>Bayar</span>
                                <span>{formatCurrency(receipt.uang_diterima)}</span>
                            </div>
                            <div className="flex justify-between font-bold text-emerald-700">
                                <span>Kembalian</span>
                                <span>{formatCurrency(receipt.kembalian)}</span>
                            </div>
                        </div>

                        {receiptHasDeduksi && (
                            <div className="mt-3 pt-2.5 border-t border-dashed border-slate-400 text-[10px]">
                                <div className="text-center font-bold uppercase tracking-wider text-slate-800">
                                    Bukti Potong Gaji Karyawan
                                </div>
                                <div className="mt-1 flex justify-between text-slate-600">
                                    <span>Periode: {payrollPeriod}</span>
                                    <span>Skema: {payrollTenor}x</span>
                                </div>
                                <div className="mt-4 pt-6 border-t border-slate-400 text-center text-slate-600">
                                    Tanda Tangan Karyawan ({receipt.customer_name || receipt.customer_code})
                                </div>
                            </div>
                        )}

                        <div className="mt-3 pt-2 border-t border-dashed border-slate-300 text-center text-[11px] text-slate-600">
                            {(receipt.footer_lines.length > 0 ? receipt.footer_lines : ['Terima kasih!']).map((line, i) => (
                                <div key={i}>{line}</div>
                            ))}
                        </div>
                    </div>

                    {printMessage && (
                        <p className="mt-3 text-center text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg py-2 px-3">
                            {printMessage}
                        </p>
                    )}

                    {/* QR E-Receipt & Rating Pelanggan */}
                    <div className="mt-4 rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/70 dark:bg-indigo-950/30 p-3 flex items-center gap-3">
                        <div className="bg-white p-2 rounded-xl border border-indigo-100 shrink-0">
                            <QRCodeSVG value={getEReceiptUrl(receipt.kode_penjualan)} size={72} level="M" />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                            <div className="text-xs font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                                <QrCode className="w-3.5 h-3.5" /> QR E-Receipt &amp; Rating Pelanggan
                            </div>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                                Tunjukkan ke pelanggan untuk scan struk digital &amp; penilaian layanan, atau bagikan langsung.
                            </p>
                            <button
                                type="button"
                                onClick={onShareReceipt}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-3 py-1.5 text-[11px] transition"
                            >
                                <Share2 className="w-3.5 h-3.5" />
                                Bagikan / Salin E-Receipt
                            </button>
                        </div>
                    </div>

                    {/* 1-Click WhatsApp E-Receipt */}
                    <div className="mt-3 rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold text-emerald-800 dark:text-emerald-300">
                            <span className="inline-flex items-center gap-1.5">
                                <MessageCircle className="w-4 h-4" /> Struk Digital WhatsApp (1-Klik)
                            </span>
                            <span className="text-[10px] font-normal text-emerald-700/80 dark:text-emerald-400">
                                wa.me/62...
                            </span>
                        </div>
                        <div className="flex items-center gap-2">
                            <input
                                type="tel"
                                value={waPhone}
                                onChange={(e) => onChangeWaPhone(e.target.value)}
                                placeholder="No. WA pelanggan (mis. 081234567890)"
                                className="flex-1 min-w-0 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                            <button
                                type="button"
                                onClick={() => openWhatsAppReceipt(waPhone, receipt)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3.5 py-2 text-xs shrink-0 transition"
                            >
                                <MessageCircle className="w-3.5 h-3.5" />
                                Kirim WA
                            </button>
                        </div>
                    </div>
                </div>

                <div className="px-4 sm:px-6 py-3.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 space-y-2 pb-safe">
                    <div className="grid grid-cols-2 gap-2">
                        <button
                            type="button"
                            onClick={() => onPrint('bridge')}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold py-2.5 px-3 text-xs sm:text-sm"
                        >
                            <Printer className="w-4 h-4 shrink-0 text-emerald-600" />
                            <span className="truncate">{receiptHasDeduksi ? 'Print Bridge + HRD' : 'Print Bridge'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => onPrint('bluetooth')}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-sky-800 dark:text-sky-200 font-semibold py-2.5 px-3 text-xs sm:text-sm"
                        >
                            <Bluetooth className="w-4 h-4 shrink-0 text-sky-500" />
                            <span className="truncate">Cetak Bluetooth</span>
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={onCompleted}
                        className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 px-4 text-sm shadow-sm"
                    >
                        Transaksi Baru (Esc)
                    </button>
                </div>
            </div>
        </div>
    );
}