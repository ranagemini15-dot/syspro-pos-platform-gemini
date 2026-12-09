import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import {
  Building2,
  Image as ImageIcon,
  Lock,
  Monitor,
  QrCode,
  Receipt,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { APIError, type HardwareSettingConfig, type POSSettingsConfig } from '../../lib/api';
import { backofficeApi } from '../../lib/backofficeApi';
import { buildReceiptTextLines, getPaperCharWidth } from '../../lib/receiptLayout';
import {
  AUDIT_LOCKED_RECEIPT_ITEMS,
  DEFAULT_RECEIPT_TEMPLATE,
  normalizeReceiptTemplate,
  RECEIPT_TEMPLATE_PRESETS,
  type CustomerDisplayMode,
  type ReceiptPresetKey,
  type ReceiptTemplateConfig,
  type SeparatorStyle,
} from '../../lib/receiptTemplate';
import type { ReceiptPayload } from '../../types/pos';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

function resolveLogoUrl(url?: string | null): string {
  const trimmed = (url ?? '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:') || /^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `${API_BASE}${trimmed.startsWith('/') ? trimmed : `/${trimmed}`}`;
}

export interface StoreIdentityAndReceiptPanelProps {
  cfg: POSSettingsConfig;
  onChangeCfg: (next: POSSettingsConfig) => void;
  onFeedback: (fb: { type: 'ok' | 'err'; text: string } | null) => void;
}

type PreviewScenario = 'cc_cimb' | 'cash_round' | 'deduksi';

export function StoreIdentityAndReceiptPanel({
  cfg,
  onChangeCfg,
  onFeedback,
}: StoreIdentityAndReceiptPanelProps) {
  const globalLogoInputRef = useRef<HTMLInputElement | null>(null);
  const termLogoInputRef = useRef<HTMLInputElement | null>(null);

  const [paperSize, setPaperSize] = useState<'58mm' | '80mm'>('58mm');
  const [scenario, setScenario] = useState<PreviewScenario>('cc_cimb');
  const [localGlobalLogoPreview, setLocalGlobalLogoPreview] = useState('');
  const [uploadingGlobalLogo, setUploadingGlobalLogo] = useState(false);

  const [selectedTerminalName, setSelectedTerminalName] = useState('');
  const [termDraft, setTermDraft] = useState<HardwareSettingConfig | null>(null);
  const [localTermLogoPreview, setLocalTermLogoPreview] = useState('');
  const [uploadingTermLogo, setUploadingTermLogo] = useState(false);
  const [savingTermOverride, setSavingTermOverride] = useState(false);

  const hwListQ = useQuery({
    queryKey: ['bo-hw-settings-for-store-override'],
    queryFn: backofficeApi.listHardwareSettings,
    staleTime: 60_000,
  });

  const terminalItems = hwListQ.data?.items ?? [];
  const tpl = normalizeReceiptTemplate(cfg.receipt_template);
  const previewCols = getPaperCharWidth(paperSize);

  const hasTerminalOverrideValue = (item: HardwareSettingConfig): boolean =>
    Boolean(
      (item.logo_url ?? '').trim() ||
        (item.shop_name_header ?? '').trim() ||
        (item.shop_address_header ?? '').trim() ||
        (item.footer_message ?? '').trim(),
    );

  const handleSelectTerminal = (terminalName: string) => {
    setSelectedTerminalName(terminalName);
    setLocalTermLogoPreview('');
    if (!terminalName) {
      setTermDraft(null);
      return;
    }
    const found = terminalItems.find((t) => t.terminal_name === terminalName);
    setTermDraft(found ? { ...found } : null);
  };

  const handleUploadGlobalLogo = async (file?: File | null) => {
    if (!file) return;
    onFeedback(null);
    setUploadingGlobalLogo(true);
    let dataUrl = '';
    try {
      dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => resolve('');
        reader.readAsDataURL(file);
      });
      if (dataUrl) setLocalGlobalLogoPreview(dataUrl);

      const res = await backofficeApi.uploadReceiptLogo(file);
      onChangeCfg({ ...cfg, store_logo_url: res.logo_url });
      onFeedback({
        type: 'ok',
        text: `Logo default toko berhasil diunggah (${res.logo_url}). Klik "Simpan Pengaturan" di bawah untuk menyimpan permanen ke t_app_config.`,
      });
    } catch (err) {
      if (dataUrl && dataUrl.length <= 200_000) {
        onChangeCfg({ ...cfg, store_logo_url: dataUrl });
      }
      onFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal mengunggah logo default toko.',
      });
    } finally {
      setUploadingGlobalLogo(false);
      if (globalLogoInputRef.current) globalLogoInputRef.current.value = '';
    }
  };

  const handleUploadTermLogo = async (file?: File | null) => {
    if (!file || !termDraft) return;
    onFeedback(null);
    setUploadingTermLogo(true);
    let dataUrl = '';
    try {
      dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => resolve('');
        reader.readAsDataURL(file);
      });
      if (dataUrl) setLocalTermLogoPreview(dataUrl);

      const res = await backofficeApi.uploadReceiptLogo(file);
      setTermDraft((prev) => (prev ? { ...prev, logo_url: res.logo_url } : prev));
      onFeedback({
        type: 'ok',
        text: `Logo override untuk terminal "${termDraft.terminal_name}" siap (${res.logo_url}). Klik "Simpan Override Terminal".`,
      });
    } catch (err) {
      if (dataUrl && dataUrl.length <= 200_000) {
        setTermDraft((prev) => (prev ? { ...prev, logo_url: dataUrl } : prev));
      }
      onFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal mengunggah logo override terminal.',
      });
    } finally {
      setUploadingTermLogo(false);
      if (termLogoInputRef.current) termLogoInputRef.current.value = '';
    }
  };

  const syncLocalHwCacheIfSameTerminal = (saved: HardwareSettingConfig) => {
    try {
      const raw = localStorage.getItem('syspro_hardware_config');
      if (!raw) return;
      const cur = JSON.parse(raw) as Partial<HardwareSettingConfig>;
      if (
        (cur.terminal_name ?? '').trim().toLowerCase() ===
        (saved.terminal_name ?? '').trim().toLowerCase()
      ) {
        localStorage.setItem('syspro_hardware_config', JSON.stringify({ ...cur, ...saved }));
      }
    } catch {
      // ignore storage errors
    }
  };

  const handleSaveTerminalOverride = async (overrideDraft?: HardwareSettingConfig) => {
    const target = overrideDraft ?? termDraft;
    if (!target) return;
    setSavingTermOverride(true);
    onFeedback(null);
    try {
      const saved = await backofficeApi.saveHardwareSetting({
        ...target,
        logo_url: (target.logo_url ?? '').trim(),
        shop_name_header: (target.shop_name_header ?? '').trim(),
        shop_address_header: (target.shop_address_header ?? '').trim(),
        footer_message: (target.footer_message ?? '').trim(),
      });
      setTermDraft({ ...saved });
      syncLocalHwCacheIfSameTerminal(saved);
      void hwListQ.refetch();
      onFeedback({
        type: 'ok',
        text: `Override identitas & logo untuk terminal "${saved.terminal_name}" berhasil disimpan.`,
      });
    } catch (err) {
      onFeedback({
        type: 'err',
        text: err instanceof APIError ? err.message : 'Gagal menyimpan override terminal.',
      });
    } finally {
      setSavingTermOverride(false);
    }
  };

  const handleResetTerminalOverride = async () => {
    if (!termDraft) return;
    setLocalTermLogoPreview('');
    const cleared: HardwareSettingConfig = {
      ...termDraft,
      logo_url: '',
      shop_name_header: '',
      shop_address_header: '',
      footer_message: '',
    };
    setTermDraft(cleared);
    await handleSaveTerminalOverride(cleared);
  };

  const globalLogoSrc = localGlobalLogoPreview || resolveLogoUrl(cfg.store_logo_url);
  const termLogoSrc = localTermLogoPreview || resolveLogoUrl(termDraft?.logo_url);
  const effectiveLogoSrc = termDraft ? termLogoSrc || globalLogoSrc : globalLogoSrc;
  const isUsingTermOverride = Boolean(termDraft && hasTerminalOverrideValue(termDraft));

  const sampleReceipt = useMemo<ReceiptPayload>(() => {
    const globalHeaderLines: string[] = [
      (cfg.store_display_name || '').trim() || 'SYAAMIL STORE',
      ...(cfg.store_address
        ? cfg.store_address.split('\n').map((s) => s.trim()).filter(Boolean)
        : ['Jl. Babakan Sari I No. 71, Bandung']),
      ...((cfg.store_phone || '').trim() ? [`Telp: ${(cfg.store_phone || '').trim()}`] : []),
      ...((cfg.receipt_header || '').trim()
        ? cfg.receipt_header.split('\n').map((s) => s.trim()).filter(Boolean)
        : []),
    ];

    const termName = (termDraft?.shop_name_header ?? '').trim();
    const termAddr = (termDraft?.shop_address_header ?? '').trim();
    const termFooter = (termDraft?.footer_message ?? '').trim();

    let headerLines = globalHeaderLines;
    if (termDraft) {
      if (termName && termAddr) {
        headerLines = [
          termName,
          ...termAddr.split('\n').map((s) => s.trim()).filter(Boolean),
        ];
      } else if (termName) {
        headerLines = [termName, ...globalHeaderLines.slice(1)];
      } else if (termAddr) {
        headerLines = [
          globalHeaderLines[0],
          ...termAddr.split('\n').map((s) => s.trim()).filter(Boolean),
        ];
      }
    }

    const rawFooter = termFooter || (cfg.receipt_footer || '').trim();
    const footerLines = rawFooter
      ? rawFooter.split('\n').map((s) => s.trim()).filter(Boolean)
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
  }, [cfg, termDraft, scenario]);

  const previewLines = useMemo(
    () =>
      buildReceiptTextLines(sampleReceipt, {
        paperSize,
        template: tpl,
        payrollPeriod: scenario === 'deduksi' ? '2026-12' : '',
        payrollTenor: scenario === 'deduksi' ? 1 : 0,
      }),
    [sampleReceipt, paperSize, tpl, scenario],
  );

  const updateTemplate = (nextTpl: ReceiptTemplateConfig) => {
    onChangeCfg({ ...cfg, receipt_template: nextTpl });
  };

  const toggleTpl = (key: keyof ReceiptTemplateConfig) => {
    updateTemplate({ ...tpl, [key]: !tpl[key] });
  };

  const applyPreset = (presetKey: ReceiptPresetKey) => {
    updateTemplate({ ...RECEIPT_TEMPLATE_PRESETS[presetKey].config });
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
      { key: 'show_bundle_items', label: 'Rincian Isi Paket Bundling', desc: 'Tampilkan daftar produk isi paket (indentasi Rp 0) di bawah nama paket pada struk.' },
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
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* KOLOM KIRI (7 cols): Identitas Global + Override per Terminal + Template Audit */}
      <div className="lg:col-span-7 space-y-5">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-4 space-y-3.5">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Building2 className="h-4 w-4 text-indigo-600" />
              Identitas &amp; Logo Struk Global (Default Semua Terminal)
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Berlaku seragam untuk seluruh kasir via <code className="font-mono">t_app_config</code>, kecuali
              terminal yang diberi override opsional di bawah.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex flex-wrap items-center gap-3">
            <div className="h-14 w-28 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 flex items-center justify-center overflow-hidden shrink-0">
              {globalLogoSrc ? (
                <img src={globalLogoSrc} alt="Logo Toko" className="max-h-12 max-w-24 object-contain" />
              ) : (
                <div className="flex flex-col items-center text-[10px] text-slate-400">
                  <ImageIcon className="h-4 w-4 mb-0.5" />
                  <span>Belum ada logo</span>
                </div>
              )}
            </div>

            <div className="flex-1 min-w-[180px] space-y-1">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Logo Nota Default Toko
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                Format PNG/JPG kontras tinggi (monokrom lebih tajam pada printer thermal 58mm/80mm).
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <input
                  ref={globalLogoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => void handleUploadGlobalLogo(e.target.files?.[0])}
                />
                <button
                  type="button"
                  disabled={uploadingGlobalLogo}
                  onClick={() => globalLogoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 text-[11px] font-bold disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingGlobalLogo ? 'Mengunggah...' : 'Upload Logo Global'}
                </button>
                {(globalLogoSrc || cfg.store_logo_url) && (
                  <button
                    type="button"
                    onClick={() => {
                      setLocalGlobalLogoPreview('');
                      onChangeCfg({ ...cfg, store_logo_url: '' });
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 px-2.5 py-1.5 text-[11px] font-bold"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Hapus
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Nama Toko pada Header Struk
              </label>
              <input
                type="text"
                value={cfg.store_display_name}
                onChange={(e) => onChangeCfg({ ...cfg, store_display_name: e.target.value })}
                placeholder="SYAAMIL STORE"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-bold"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Nomor Telepon Toko
              </label>
              <input
                type="text"
                value={cfg.store_phone}
                onChange={(e) => onChangeCfg({ ...cfg, store_phone: e.target.value })}
                placeholder="022-7208298"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>
          </div>

          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300">
              Alamat Toko pada Struk
            </label>
            <textarea
              rows={2}
              value={cfg.store_address}
              onChange={(e) => onChangeCfg({ ...cfg, store_address: e.target.value })}
              placeholder="Jl. Babakan Sari I No. 71, Bandung"
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Catatan Sub-Header Struk (Opsional)
              </label>
              <input
                type="text"
                value={cfg.receipt_header}
                onChange={(e) => onChangeCfg({ ...cfg, receipt_header: e.target.value })}
                placeholder="Mis. Resmi & Terpercaya"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300">
                Catatan Footer Struk
              </label>
              <input
                type="text"
                value={cfg.receipt_footer}
                onChange={(e) => onChangeCfg({ ...cfg, receipt_footer: e.target.value })}
                placeholder="Terima kasih telah berbelanja!"
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
              />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900/80 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-indigo-950 dark:text-indigo-100 flex items-center gap-2">
                <Monitor className="h-4 w-4 text-indigo-600" />
                Identitas &amp; Logo Struk — Override Opsional per Terminal
              </h2>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Pilih terminal bila ingin memakai logo, nama header, alamat, atau footer khusus (mis. booth pameran).
                Biarkan kosong untuk mewarisi <b>Identitas Global</b> di atas.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void hwListQ.refetch()}
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50"
            >
              <RefreshCw className={`h-3 w-3 ${hwListQ.isFetching ? 'animate-spin' : ''}`} /> Muat Terminal
            </button>
          </div>

          <div className="space-y-2">
            <select
              value={selectedTerminalName}
              onChange={(e) => handleSelectTerminal(e.target.value)}
              className="w-full rounded-xl border border-indigo-300 dark:border-indigo-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold"
            >
              <option value="">-- Preview &amp; Edit Default Toko Global (Tanpa Override Terminal) --</option>
              {terminalItems.map((item) => (
                <option key={item.terminal_name} value={item.terminal_name}>
                  Terminal: {item.terminal_name}
                  {hasTerminalOverrideValue(item) ? ' • [Override Aktif]' : ' • [Ikut Default Global]'}
                </option>
              ))}
            </select>

            {terminalItems.some(hasTerminalOverrideValue) && (
              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                <span className="font-bold text-slate-500">Terminal dengan override aktif:</span>
                {terminalItems.filter(hasTerminalOverrideValue).map((item) => (
                  <button
                    key={item.terminal_name}
                    type="button"
                    onClick={() => handleSelectTerminal(item.terminal_name)}
                    className={`rounded-full px-2.5 py-0.5 font-bold border transition ${
                      selectedTerminalName === item.terminal_name
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50'
                    }`}
                  >
                    {item.terminal_name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {termDraft && (
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <div className="text-xs font-extrabold text-indigo-800 dark:text-indigo-200">
                  Konfigurasi Override Terminal: <span className="font-mono">{termDraft.terminal_name}</span>
                </div>
                <span className="text-[10px] text-slate-500">
                  Printer: <b>{termDraft.printer_name || 'Belum diset'}</b> ({termDraft.paper_size || '58mm'})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="h-12 w-24 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 flex items-center justify-center overflow-hidden shrink-0">
                  {termLogoSrc ? (
                    <img src={termLogoSrc} alt="Logo Terminal" className="max-h-10 max-w-20 object-contain" />
                  ) : (
                    <span className="text-[9px] text-slate-400 text-center px-1">Ikut Logo Global</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    ref={termLogoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => void handleUploadTermLogo(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    disabled={uploadingTermLogo}
                    onClick={() => termLogoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 text-indigo-800 dark:text-indigo-200 px-3 py-1.5 text-[11px] font-bold"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingTermLogo ? 'Mengunggah...' : 'Upload Logo Override'}
                  </button>
                  {(termLogoSrc || termDraft.logo_url) && (
                    <button
                      type="button"
                      onClick={() => {
                        setLocalTermLogoPreview('');
                        setTermDraft((prev) => (prev ? { ...prev, logo_url: '' } : prev));
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 px-2.5 py-1.5 text-[11px] font-bold"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Hapus Logo Override
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  Nama Toko Header Override (<code className="font-mono text-[10px]">shop_name_header</code>)
                </label>
                <input
                  type="text"
                  value={termDraft.shop_name_header ?? ''}
                  onChange={(e) =>
                    setTermDraft((prev) => (prev ? { ...prev, shop_name_header: e.target.value } : prev))
                  }
                  placeholder={`Kosongkan untuk ikut Global (${cfg.store_display_name || 'SYAAMIL STORE'})`}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-semibold"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  Alamat &amp; Telepon Override (<code className="font-mono text-[10px]">shop_address_header</code>)
                </label>
                <textarea
                  rows={2}
                  value={termDraft.shop_address_header ?? ''}
                  onChange={(e) =>
                    setTermDraft((prev) => (prev ? { ...prev, shop_address_header: e.target.value } : prev))
                  }
                  placeholder="Kosongkan untuk ikut Alamat & Telepon Default Toko Global"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  Pesan Footer Override (<code className="font-mono text-[10px]">footer_message</code>)
                </label>
                <input
                  type="text"
                  value={termDraft.footer_message ?? ''}
                  onChange={(e) =>
                    setTermDraft((prev) => (prev ? { ...prev, footer_message: e.target.value } : prev))
                  }
                  placeholder="Kosongkan untuk ikut Footer Default Toko Global"
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  disabled={savingTermOverride}
                  onClick={() => void handleResetTerminalOverride()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-slate-700 dark:text-slate-200 px-3 py-2 text-[11px] font-bold disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset ke Default Global
                </button>
                <button
                  type="button"
                  disabled={savingTermOverride}
                  onClick={() => void handleSaveTerminalOverride()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingTermOverride ? 'Menyimpan...' : `Simpan Override (${termDraft.terminal_name})`}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-indigo-600" />
                Kustomisasi Template Struk Global (Standar Audit)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Seragam untuk seluruh kasir, Print Bridge, Bluetooth ESC/POS, dan PDF struk.
              </p>
            </div>
            <button
              type="button"
              onClick={() => updateTemplate({ ...DEFAULT_RECEIPT_TEMPLATE })}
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
                value={tpl.customer_display_mode}
                onChange={(e) =>
                  updateTemplate({ ...tpl, customer_display_mode: e.target.value as CustomerDisplayMode })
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
                value={tpl.separator_style}
                onChange={(e) =>
                  updateTemplate({ ...tpl, separator_style: e.target.value as SeparatorStyle })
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
                  const checked = Boolean(tpl[item.key]);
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
                        onChange={() => toggleTpl(item.key)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 shrink-0"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* KOLOM KANAN (5 cols, Sticky): 1 UNIFIED LIVE THERMAL RECEIPT PREVIEW 1:1 */}
      <div className="lg:col-span-5 lg:sticky lg:top-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-950/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800 dark:text-slate-100">
            <Receipt className="h-4 w-4 text-indigo-600" />
            <span>Live Preview 1:1 ({paperSize})</span>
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

        <div
          className={`rounded-xl border px-3 py-1.5 text-[11px] font-bold flex items-center justify-between gap-2 ${
            termDraft
              ? isUsingTermOverride
                ? 'border-indigo-300 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200'
                : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
              : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          <span>
            {termDraft
              ? isUsingTermOverride
                ? `Mode: Override Terminal "${termDraft.terminal_name}"`
                : `Terminal "${termDraft.terminal_name}" (Ikut Default Global)`
              : 'Mode: Default Toko Global (Semua Terminal)'}
          </span>
          <span className="font-mono text-[10px] opacity-80">{previewCols} col</span>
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
          <div className="bg-white text-slate-900 border border-dashed border-slate-300 rounded-2xl p-4 shadow-md font-mono text-[11px] leading-[1.35] select-none">
            {tpl.show_logo && (
              <div className="mb-2 flex justify-center">
                {effectiveLogoSrc ? (
                  <img
                    src={effectiveLogoSrc}
                    alt="Logo Struk Preview"
                    style={{ width: `${previewCols}ch` }}
                    className="max-h-16 object-contain"
                  />
                ) : (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-1.5 text-[10px] font-sans font-bold text-slate-400">
                    [ LOGO TOKO BELUM DIUNGGAH ]
                  </div>
                )}
              </div>
            )}

            <div style={{ width: `${previewCols}ch` }} className="space-y-0">
              {previewLines.map((ln, idx) => (
                <div
                  key={idx}
                  className={`whitespace-pre ${ln.align === 'center' ? 'text-center' : 'text-left'} ${
                    ln.bold ? 'font-bold' : ''
                  }`}
                >
                  {ln.text || ' '}
                </div>
              ))}
            </div>

            {tpl.show_ereceipt_qr && (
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

        <p className="text-[10px] text-center text-slate-500 dark:text-slate-400">
          Klik <b>Simpan Pengaturan</b> di bawah untuk menyimpan identitas global &amp; template ke{' '}
          <code className="font-mono">t_app_config</code>. Override terminal disimpan lewat tombol simpan di panel
          terminal.
        </p>
      </div>
    </div>
  );
}