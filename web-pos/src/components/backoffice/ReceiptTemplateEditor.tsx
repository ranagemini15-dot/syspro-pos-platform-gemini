import { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Lock,
  QrCode,
  Receipt,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { buildReceiptTextLines, getPaperCharWidth } from '../../lib/receiptLayout';
import {
  AUDIT_LOCKED_RECEIPT_ITEMS,
  DEFAULT_RECEIPT_TEMPLATE,
  RECEIPT_TEMPLATE_PRESETS,
  type CustomerDisplayMode,
  type ReceiptPresetKey,
  type ReceiptTemplateConfig,
  type SeparatorStyle,
} from '../../lib/receiptTemplate';
import type { ReceiptPayload } from '../../types/pos';

export interface ReceiptTemplateEditorProps {
  value: ReceiptTemplateConfig;
  onChange: (next: ReceiptTemplateConfig) => void;
  storeName?: string;
  storeAddress?: string;
  storePhone?: string;
  receiptHeader?: string;
  receiptFooter?: string;
}

type PreviewScenario = 'cc_cimb' | 'cash_round' | 'deduksi';

export function ReceiptTemplateEditor({
  value,
  onChange,
  storeName,
  storeAddress,
  storePhone,
  receiptHeader,
  receiptFooter,
}: ReceiptTemplateEditorProps) {
  const [paperSize, setPaperSize] = useState<'58mm' | '80mm'>('58mm');
  const [scenario, setScenario] = useState<PreviewScenario>('cc_cimb');

  const previewCols = getPaperCharWidth(paperSize);

  const sampleReceipt = useMemo<ReceiptPayload>(() => {
    const headerLines = [
      (storeName || '').trim() || 'SYAAMIL STORE',
      ...(storeAddress ? storeAddress.split('\n').map((s) => s.trim()).filter(Boolean) : ['Jl. Babakan Sari I No. 71, Bandung']),
      ...((storePhone || '').trim() ? [`Telp: ${(storePhone || '').trim()}`] : []),
      ...((receiptHeader || '').trim() ? [(receiptHeader || '').trim()] : []),
    ];
    const footerLines = (receiptFooter || '').trim()
      ? (receiptFooter || '').split('\n').map((s) => s.trim()).filter(Boolean)
      : ['Terima kasih telah berbelanja!'];

    const baseItems = [
      {
        kode_penjualan: 'PJL-261200086',
        seq: 1,
        kode_produk: 'AQ-MINA-HC',
        nama_produk: 'Al Quran Mina Tilawah Sedang HC',
        jumlah: 1,
        harga: 84900,
        diskon_persen: 10,
        diskon_angka: 8490,
        harga_net: 76410,
        total: 76410,
        payment_method: scenario === 'cc_cimb' ? 'credit_card' : scenario === 'deduksi' ? 'deduksi' : 'cash',
      },
      {
        kode_penjualan: 'PJL-261200086',
        seq: 2,
        kode_produk: 'BK-BUMI-01',
        nama_produk: 'Ada Apa Saja di Bumi?',
        jumlah: 1,
        harga: 40000,
        diskon_persen: 0,
        diskon_angka: 0,
        harga_net: 40000,
        total: 40000,
        payment_method: scenario === 'cc_cimb' ? 'credit_card' : scenario === 'deduksi' ? 'deduksi' : 'cash',
      },
    ];

    if (scenario === 'cc_cimb') {
      return {
        kode_penjualan: 'PJL-261200086',
        tanggal: new Date().toISOString().slice(0, 10),
        waktu: new Date().toISOString(),
        status: 'N',
        cashier_name: 'Rana (Kasir 1)',
        kode_pameran: 'PMR-007',
        currency_symbol: 'Rp',
        header_lines: headerLines,
        footer_lines: footerLines,
        customer_code: '5.20.0666',
        customer_name: 'Adam Bati Permana',
        nama_bank: 'BANK CIMB NIAGA',
        items: baseItems,
        applied_discounts: [
          {
            apply_stage: 'INVOICE',
            priority: 3,
            discount_name: 'Tambahan +5% CC CIMB',
            base_amount: 116410,
            discount_amount: 5821,
          },
        ],
        subtotal: 124900,
        total_discount: 14311,
        rounding_amount: 0,
        grand_total: 110589,
        uang_diterima: 110589,
        kembalian: 0,
        payments: [{ payment_method: 'credit_card', amount: 110589, nama_bank: 'BANK CIMB NIAGA' }],
      };
    }

    if (scenario === 'deduksi') {
      return {
        kode_penjualan: 'PJL-261200087',
        tanggal: new Date().toISOString().slice(0, 10),
        waktu: new Date().toISOString(),
        status: 'N',
        cashier_name: 'Rana (Kasir 1)',
        kode_pameran: 'PMR-007',
        currency_symbol: 'Rp',
        header_lines: headerLines,
        footer_lines: footerLines,
        customer_code: 'NIK-2024011',
        customer_name: 'Budi Santoso',
        nama_bank: null,
        items: baseItems,
        applied_discounts: [],
        subtotal: 124900,
        total_discount: 8490,
        rounding_amount: 0,
        grand_total: 116410,
        uang_diterima: 116410,
        kembalian: 0,
        payments: [{ payment_method: 'deduksi', amount: 116410 }],
      };
    }

    return {
      kode_penjualan: 'PJL-261200088',
      tanggal: new Date().toISOString().slice(0, 10),
      waktu: new Date().toISOString(),
      status: 'N',
      cashier_name: 'Rana (Kasir 1)',
      kode_pameran: 'PMR-007',
      currency_symbol: 'Rp',
      header_lines: headerLines,
      footer_lines: footerLines,
      customer_code: '5.20.0666',
      customer_name: 'Adam Bati Permana',
      nama_bank: null,
      items: baseItems,
      applied_discounts: [],
      subtotal: 124900,
      total_discount: 8490,
      rounding_amount: -10,
      grand_total: 116400,
      uang_diterima: 150000,
      kembalian: 33600,
      payments: [{ payment_method: 'cash', amount: 150000 }],
    };
  }, [storeName, storeAddress, storePhone, receiptHeader, receiptFooter, scenario]);

  const previewLines = useMemo(
    () =>
      buildReceiptTextLines(sampleReceipt, {
        paperSize,
        template: value,
        payrollPeriod: scenario === 'deduksi' ? '2026-12' : '',
        payrollTenor: scenario === 'deduksi' ? 1 : 0,
      }),
    [sampleReceipt, paperSize, value, scenario],
  );

  const toggle = (key: keyof ReceiptTemplateConfig) => {
    onChange({ ...value, [key]: !value[key] });
  };

  const applyPreset = (presetKey: ReceiptPresetKey) => {
    onChange({ ...RECEIPT_TEMPLATE_PRESETS[presetKey].config });
  };

  const optionalToggles: Array<{
    group: string;
    items: Array<{ key: keyof ReceiptTemplateConfig; label: string; desc: string }>;
  }> = [
    {
      group: 'Header & Identitas Tambahan',
      items: [
        { key: 'show_logo', label: 'Tampilkan Logo Toko', desc: 'Cetak logo raster toko di bagian paling atas struk.' },
        { key: 'show_store_address', label: 'Alamat, Telepon & Sub-Header', desc: 'Baris alamat/tagline di bawah nama toko.' },
      ],
    },
    {
      group: 'Info Transaksi & Detail Item',
      items: [
        { key: 'show_cashier_name', label: 'Nama Kasir', desc: 'Menampilkan baris Kasir pada header nota.' },
        { key: 'show_product_code', label: 'Kode Produk / SKU', desc: 'Menampilkan baris SKU di bawah nama produk.' },
        { key: 'show_item_discount_pct', label: 'Label Persentase Diskon Item', desc: 'Menampilkan tanda (-10%) di samping harga satuan.' },
        { key: 'show_total_item_qty', label: 'Baris Total Qty Item', desc: 'Menampilkan ringkasan jumlah pcs (Total Item).' },
      ],
    },
    {
      group: 'Ringkasan Diskon, Bank & Footer',
      items: [
        {
          key: 'show_discount_breakdown',
          label: 'Rincian Diskon per Layer Promo',
          desc: 'Jika mati, seluruh potongan tetap tampil diringkas menjadi satu baris Total Diskon.',
        },
        {
          key: 'show_payment_bank_name',
          label: 'Nama Bank pada Metode Pembayaran',
          desc: 'Tampilkan CC (BANK CIMB NIAGA) / Debit (BCA). Disarankan ON untuk rekonsiliasi EDC.',
        },
        { key: 'show_footer_message', label: 'Pesan Penutup (Footer)', desc: 'Ucapan terima kasih / kebijakan retur di bawah nota.' },
        { key: 'show_ereceipt_qr', label: 'QR / Tautan E-Receipt di Kertas', desc: 'Tambahkan QR & referensi struk digital di ujung nota.' },
      ],
    },
  ];

  return (
    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-indigo-600" />
            Kustomisasi Template Struk Global (Standar Audit)
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Disimpan terpusat di <code className="font-mono">t_app_config</code> agar seluruh terminal kasir, Print
            Bridge, Bluetooth, dan PDF mencetak struktur dokumen yang seragam.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_RECEIPT_TEMPLATE })}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reset Default
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        {(Object.keys(RECEIPT_TEMPLATE_PRESETS) as ReceiptPresetKey[]).map((key) => {
          const p = RECEIPT_TEMPLATE_PRESETS[key];
          return (
            <button
              key={key}
              type="button"
              onClick={() => applyPreset(key)}
              className="text-left rounded-xl border border-indigo-200/80 dark:border-indigo-900/70 bg-indigo-50/50 dark:bg-indigo-950/30 hover:bg-indigo-100/70 dark:hover:bg-indigo-950/60 p-3 transition"
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-800 dark:text-indigo-200">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Preset: {p.label}</span>
              </div>
              <p className="mt-1 text-[10px] text-slate-600 dark:text-slate-400 leading-snug">{p.desc}</p>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                <span>Elemen Wajib Audit (Terkunci ON)</span>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 text-white px-2 py-0.5 text-[10px] font-bold">
                <Lock className="h-2.5 w-2.5" /> Tidak Dapat Dimatikan
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {AUDIT_LOCKED_RECEIPT_ITEMS.map((item) => (
                <div
                  key={item.label}
                  className="flex items-start gap-2 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-emerald-200/70 dark:border-emerald-900/60 px-2.5 py-1.5"
                >
                  <Lock className="h-3 w-3 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100 leading-tight">
                      {item.label}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                      {item.reason}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-slate-50/50 dark:bg-slate-900/40">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                Tampilan Info Pelanggan
              </label>
              <select
                value={value.customer_display_mode}
                onChange={(e) =>
                  onChange({ ...value, customer_display_mode: e.target.value as CustomerDisplayMode })
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs"
              >
                <option value="hidden">Sembunyikan (kecuali Deduksi)</option>
                <option value="name_only">Nama Saja (default)</option>
                <option value="code_and_name">Kode + Nama Pelanggan</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
                Gaya Garis Pemisah
              </label>
              <select
                value={value.separator_style}
                onChange={(e) =>
                  onChange({ ...value, separator_style: e.target.value as SeparatorStyle })
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs font-mono"
              >
                <option value="dash">Strip (----------)</option>
                <option value="equals">Ganda (==========)</option>
                <option value="dot">Titik (..........)</option>
              </select>
            </div>
          </div>

          {optionalToggles.map((grp) => (
            <div key={grp.group} className="space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {grp.group}
              </div>
              <div className="space-y-1.5">
                {grp.items.map((item) => {
                  const checked = Boolean(value[item.key]);
                  return (
                    <label
                      key={item.key}
                      className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 cursor-pointer hover:border-indigo-300 dark:hover:border-indigo-700 transition"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          {item.label}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {item.desc}
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggle(item.key)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 shrink-0"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="lg:col-span-5 lg:sticky lg:top-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-950/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800 dark:text-slate-100">
              <Receipt className="h-4 w-4 text-indigo-600" />
              <span>Live Preview Struk ({paperSize})</span>
            </div>
            <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-[10px] font-bold">
              {(['58mm', '80mm'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setPaperSize(sz)}
                  className={`px-2 py-0.5 rounded-md transition ${
                    paperSize === sz
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-1">
            {(
              [
                { id: 'cc_cimb', label: 'CC CIMB (+5%)' },
                { id: 'cash_round', label: 'Tunai + Pembulatan' },
                { id: 'deduksi', label: 'Deduksi Karyawan' },
              ] as const
            ).map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => setScenario(sc.id)}
                className={`rounded-lg px-2 py-1 text-[10px] font-bold border transition ${
                  scenario === sc.id
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-600'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto flex justify-center py-2">
            <div
              className="bg-white text-slate-900 border border-dashed border-slate-300 rounded-xl p-4 shadow-md font-mono leading-snug select-none"
              style={{
                width: paperSize === '58mm' ? '265px' : '355px',
                fontSize: paperSize === '58mm' ? '10.5px' : '11px',
              }}
            >
              {value.show_logo && (
                <div className="mb-2 flex justify-center">
                  <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-1.5 text-[10px] font-sans font-bold text-slate-500">
                    [ LOGO TOKO ]
                  </div>
                </div>
              )}

              <div className="whitespace-pre">
                {previewLines.map((ln, idx) => (
                  <div
                    key={idx}
                    className={`${ln.bold ? 'font-bold' : ''} ${
                      ln.align === 'center' ? 'text-center' : 'text-left'
                    }`}
                  >
                    {ln.text}
                  </div>
                ))}
              </div>

              {value.show_ereceipt_qr && (
                <div className="mt-2 pt-2 border-t border-dashed border-slate-200 flex flex-col items-center gap-1">
                  <QRCodeSVG
                    level="M"
                    size={76}
                    value={`https://syspropos.sygmacorp.com/e-receipt/${sampleReceipt.kode_penjualan}`}
                  />
                  <div className="flex items-center gap-1 text-[9px] text-slate-500 font-sans">
                    <QrCode className="h-3 w-3" /> Scan Struk Digital &amp; Rating
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="text-[10px] text-center text-slate-500 dark:text-slate-400">
            Lebar cetak: <b>{previewCols} kolom</b> • Perubahan berlaku global setelah klik <b>Simpan Pengaturan</b>.
          </div>
        </div>
      </div>
    </div>
  );
}