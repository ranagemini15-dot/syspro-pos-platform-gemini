import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Barcode,
  CheckCircle2,
  Copy,
  Download,
  ImagePlus,
  Inbox,
  Monitor,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
} from 'lucide-react';
import { APIError, posApi, type HardwareSettingConfig } from '../../lib/api';
import { backofficeApi } from '../../lib/backofficeApi';
import {
  cacheHardwareConfig,
  getPrintBridgeCandidates,
  kickCashDrawer,
  listLocalBridgePrinters,
  getReceiptShowLogo,
  printReceipt,
  resolveReceiptBranding,
  setReceiptShowLogo,
  testPrintClosingZReport,
} from '../../lib/printBridge';
import { mergeWithLocalPrinterConfig, saveLocalPrinterConfig } from '../../lib/printBridge';
import {
  FALLBACK_LATEST_BRIDGE_VERSION,
  fetchLatestBridgeManifest,
  formatShortBridgeVersion,
  isBridgeUpdateAvailable,
  isMacOSClient,
  triggerInstallerZipDownload,
} from '../../lib/printBridgeVersion';
import {
  buildReceiptTextLines,
  getPaperCharWidth,
  normalizePaperSize,
} from '../../lib/receiptLayout';
import type { ReceiptPayload } from '../../types/pos';
import { useAuthStore } from '../../store/authStore';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
const INSTALLER_URL_STORAGE_KEY = 'syspro_print_bridge_installer_url';

function resolveMacInstallerUrl(winUrl: string): string {
  const clean = (winUrl ?? '').trim();
  if (clean && /SYSPro-PrintBridge-Setup\.(zip|exe)$/i.test(clean)) {
    return clean.replace(/SYSPro-PrintBridge-Setup\.(zip|exe)$/i, 'SYSPro-PrintBridge-Mac.zip');
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/downloads/SYSPro-PrintBridge-Mac.zip`;
  }
  return 'https://syspropos.sygmacorp.com/downloads/SYSPro-PrintBridge-Mac.zip';
}

function getDefaultInstallerUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/downloads/SYSPro-PrintBridge-Setup.zip`;
  }
  return 'https://syspropos.sygmacorp.com/downloads/SYSPro-PrintBridge-Setup.zip';
}

function resolveLogoUrl(url?: string | null): string {
  const trimmed = (url ?? '').trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }
  if (trimmed.startsWith('/uploads/') && API_BASE) {
    return `${API_BASE}${trimmed}`;
  }
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

function buildPrinterOptions(currentVal: string, installed: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const p of installed) {
    const t = p.trim();
    if (t && !seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  }
  const cur = currentVal.trim();
  if (cur && !seen.has(cur)) {
    out.unshift(cur);
  }
  return out;
}

type HardwareTabKey = 'cfd' | 'printer' | 'label' | 'drawer';

interface LabelPreset {
  name: string;
  sensor: 'GAP' | 'BLACKMARK' | 'CONTINUOUS';
  cols: number;
  width: number;
  height: number;
  gapCol: number;
  gapRow: number;
  bmOffset: number;
  darkness: number;
  barcodeHeight: number;
}

const LABEL_PRESETS: LabelPreset[] = [
  { name: '33 x 15 mm (2 Kolom - Xprinter)', sensor: 'GAP', cols: 2, width: 33, height: 15, gapCol: 2, gapRow: 2, bmOffset: 0, darkness: 8, barcodeHeight: 40 },
  { name: '33 x 15 mm (3 Kolom - XP-420B)', sensor: 'GAP', cols: 3, width: 33, height: 15, gapCol: 2, gapRow: 2, bmOffset: 0, darkness: 8, barcodeHeight: 40 },
  { name: '40 x 30 mm (2 Kolom)', sensor: 'GAP', cols: 2, width: 40, height: 30, gapCol: 2, gapRow: 2, bmOffset: 0, darkness: 8, barcodeHeight: 64 },
  { name: '50 x 30 mm (1 Kolom)', sensor: 'GAP', cols: 1, width: 50, height: 30, gapCol: 0, gapRow: 2, bmOffset: 0, darkness: 8, barcodeHeight: 72 },
  { name: '60 x 40 mm (1 Kolom - Karton Selip Rak Black Mark)', sensor: 'BLACKMARK', cols: 1, width: 60, height: 40, gapCol: 0, gapRow: 3, bmOffset: 0, darkness: 10, barcodeHeight: 76 },
  { name: '40 x 60 mm (1 Kolom - Hang Tag Black Mark)', sensor: 'BLACKMARK', cols: 1, width: 40, height: 60, gapCol: 0, gapRow: 3, bmOffset: 0, darkness: 10, barcodeHeight: 84 },
  { name: '100 x 150 mm (Resi Pengiriman)', sensor: 'GAP', cols: 1, width: 100, height: 150, gapCol: 0, gapRow: 3, bmOffset: 0, darkness: 8, barcodeHeight: 100 },
  { name: 'Custom (Atur Manual)', sensor: 'GAP', cols: 2, width: 33, height: 15, gapCol: 2, gapRow: 2, bmOffset: 0, darkness: 8, barcodeHeight: 44 },
];

function createDefaultHardware(terminalId: string): HardwareSettingConfig {
  const term = terminalId || 'TERM-01';
  return {
    setting_id: 0,
    terminal_name: term,
    display_mode: 'Universal Web/HDMI',
    customer_display_port: `/display/${term}`,
    display_pairing_code: `SEC-${Math.floor(1000 + Math.random() * 9000)}`,
    is_show_display: true,
    is_show_ads: true,
    printer_name: 'Default Thermal Printer',
    report_printer_name: '',
    paper_size: '80mm',
    print_mode: 1,
    printer_connection_type: 0,
    is_auto_cut: true,
    is_auto_print: true,
    raw_print_line_count: 4,
    footer_message: '',
    shop_name_header: '',
    shop_address_header: '',
    logo_url: '',
    label_printer_name: '',
    label_protocol: 'TSPL',
    label_media_sensor: 'GAP',
    label_preset_name: '33 x 15 mm (2 Kolom - Xprinter)',
    label_cols: 2,
    label_width_mm: 33,
    label_height_mm: 15,
    label_gap_col_mm: 2,
    label_gap_row_mm: 2,
    label_bm_offset_mm: 0,
    label_offset_x_mm: 1.5,
    label_offset_y_mm: 1.0,
    label_dpi: 203,
    label_darkness: 8,
    label_speed: 4,
    label_barcode_height: 44,
    label_show_name: true,
    label_show_price: true,
    cash_drawer_port: 'Printer Driven',
    is_auto_open_drawer: true,
  };
}

export function HardwareSettingsPanel() {
  const navigate = useNavigate();
  const { terminalId, setTerminalId } = useAuthStore();
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<HardwareTabKey>('printer');
  const [hwDraft, setHwDraft] = useState<HardwareSettingConfig>(() => createDefaultHardware(terminalId));
  const [localLogoPreview, setLocalLogoPreview] = useState<string>('');
  const [showLogoOnReceipt, setShowLogoOnReceipt] = useState<boolean>(() => getReceiptShowLogo());
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [testingZReport, setTestingZReport] = useState<'58mm' | '80mm' | null>(null);

  const handleTestPrintZReport = async (paperSize: '58mm' | '80mm') => {
    setTestingZReport(paperSize);
    setFeedback(null);
    try {
      const draftAny = hwDraft as typeof hwDraft & {
        receipt_printer_name?: string;
        printer_name?: string;
      };
      const targetPrinter = (draftAny.receipt_printer_name ?? draftAny.printer_name ?? '').trim();
      const res = await testPrintClosingZReport({
        paperSize,
        printerName: targetPrinter,
        isAutoCut: hwDraft.is_auto_cut,
        rawPrintLineCount: hwDraft.raw_print_line_count,
        kodeCabang: hwDraft.terminal_name || 'PMR-007',
        cashierName: 'Kasir Uji',
      });
      setFeedback({ type: res.ok ? 'ok' : 'err', text: res.message });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : `Gagal Test Print Z-Report (${paperSize}).`,
      });
    } finally {
      setTestingZReport(null);
    }
  };

  // Status Print Bridge (ON / OFF), Versi Aktif, & Alamat Downloader Installer
  const [bridgeStatus, setBridgeStatus] = useState<'checking' | 'on' | 'off'>('checking');
  const [activeBridgeUrl, setActiveBridgeUrl] = useState<string>('http://127.0.0.1:9100');
  const [bridgeVersionInfo, setBridgeVersionInfo] = useState<{
    service: string;
    version: string;
    isLegacyNode: boolean;
  }>({ service: '', version: '', isLegacyNode: false });
  const [latestBridgeVersion, setLatestBridgeVersion] = useState<string>(FALLBACK_LATEST_BRIDGE_VERSION);

  const [installerUrl, setInstallerUrl] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(INSTALLER_URL_STORAGE_KEY)?.trim();
      if (saved && !saved.endsWith('SYSPro-PrintBridge-Setup.exe')) {
        return saved;
      }
      return getDefaultInstallerUrl();
    } catch {
      return getDefaultInstallerUrl();
    }
  });

  const hwSettingQ = useQuery({
    queryKey: ['pos-hardware-setting', terminalId],
    queryFn: () => posApi.getHardwareSetting(terminalId),
  });

  const hwListQ = useQuery({
    queryKey: ['bo-hardware-settings'],
    queryFn: backofficeApi.listHardwareSettings,
  });

  const printersQ = useQuery({
    queryKey: ['bo-system-printers'],
    queryFn: async (): Promise<{ printers: string[]; source: string }> => {
      const localPrinters = await listLocalBridgePrinters();
      if (localPrinters && localPrinters.length > 0) {
        return { printers: localPrinters, source: 'Local Terminal (Print Bridge)' };
      }
      const res = await backofficeApi.listSystemPrinters();
      const serverPrinters = res.printers ?? [];
      if (serverPrinters.length > 0) {
        return {
          printers: serverPrinters,
          source: res.os === 'windows' ? 'Windows Spooler (Server)' : 'CUPS Spooler (Server)',
        };
      }
      return {
        printers: [],
        source: res.os === 'windows' ? 'Windows Spooler (0 driver)' : 'Print Bridge Tidak Terjangkau',
      };
    },
    staleTime: 30_000,
  });

  const installedPrinters = printersQ.data?.printers ?? [];
  const printerSource = printersQ.data?.source ?? '';
  const resolvedBranding = resolveReceiptBranding(hwDraft);
  const effectiveLogoSrc = localLogoPreview || resolveLogoUrl(resolvedBranding.logoUrl);
  const resolvedPreviewHeaders = resolvedBranding.headerLines;

  // Single Source of Truth 1:1 untuk Live Preview & Test Print (identik dengan Preview Kasir)
  const previewPaper = normalizePaperSize(hwDraft.paper_size);
  const previewCols = getPaperCharWidth(previewPaper);
  const headersKey = resolvedPreviewHeaders.join('\n');
  const footersKey = resolvedBranding.footerLines.join('\n');

  const samplePreviewReceipt = useMemo<ReceiptPayload>(
    () => ({
      kode_penjualan: 'PJL-261200086',
      tanggal: new Date().toISOString().slice(0, 10),
      waktu: new Date().toISOString(),
      status: 'N',
      cashier_name: 'tearans',
      currency_symbol: 'Rp',
      header_lines: headersKey ? headersKey.split('\n') : ['SYSPro Point of Sales'],
      footer_lines: footersKey ? footersKey.split('\n') : ['Terima kasih telah berbelanja!'],
      customer_code: '5.20.0666',
      customer_name: 'Adam Bati Permana',
      items: [
        {
          kode_penjualan: 'PJL-261200086',
          seq: 1,
          kode_produk: 'PRD001',
          nama_produk: 'Ada Apa Saja di Bumi ?',
          jumlah: 1,
          harga: 67000,
          diskon_persen: 40,
          diskon_angka: 26800,
          harga_net: 40200,
          total: 40200,
          payment_method: 'cash',
        },
        {
          kode_penjualan: 'PJL-261200086',
          seq: 2,
          kode_produk: 'PRD002',
          nama_produk: 'Al Quran (New) Mina Tilawah Sedang HC - Hijau',
          jumlah: 2,
          harga: 62000,
          diskon_persen: 40,
          diskon_angka: 49600,
          harga_net: 37200,
          total: 74400,
          payment_method: 'cash',
        },
        {
          kode_penjualan: 'PJL-261200086',
          seq: 3,
          kode_produk: 'PRD002',
          nama_produk: 'Al Quran (New) Mina Tilawah Sedang HC - Hijau',
          jumlah: 1,
          harga: 62000,
          diskon_persen: 30,
          diskon_angka: 18600,
          harga_net: 43400,
          total: 43400,
          payment_method: 'cash',
        },
      ],
      subtotal: 253000,
      total_discount: 95000,
      grand_total: 158000,
      uang_diterima: 158000,
      kembalian: 0,
      payments: [{ payment_method: 'cash', amount: 158000 }],
    }),
    [headersKey, footersKey],
  );

  const livePreviewLines = useMemo(
    () => buildReceiptTextLines(samplePreviewReceipt, { paperSize: previewPaper }),
    [samplePreviewReceipt, previewPaper],
  );

  const checkLocalBridgeStatus = async (autoRefreshDrivers = false) => {
    const manifest = await fetchLatestBridgeManifest(autoRefreshDrivers);
    setLatestBridgeVersion(manifest.version);
    const candidates = getPrintBridgeCandidates();
    for (const baseUrl of candidates) {
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 1400);
        const res = await fetch(`${baseUrl}/health`, { signal: controller.signal });
        window.clearTimeout(timer);
        if (res.ok) {
          const json = (await res.json().catch(() => ({}))) as {
            service?: string;
            version?: string;
            printer_host?: string;
          };
          const service = (json?.service ?? '').trim();
          const version = (json?.version ?? '').trim();
          const isLegacyNode = Boolean(json?.printer_host) || (service !== '' && service !== 'syspro-print-bridge');
          setBridgeStatus('on');
          setActiveBridgeUrl(baseUrl);
          setBridgeVersionInfo({
            service: service || json?.printer_host || 'unknown',
            version,
            isLegacyNode,
          });
          if (autoRefreshDrivers) {
            void printersQ.refetch();
          }
          return;
        }
      } catch {
        // coba kandidat berikutnya
      }
    }
    setBridgeStatus('off');
    setBridgeVersionInfo({ service: '', version: '', isLegacyNode: false });
  };

  useEffect(() => {
    void checkLocalBridgeStatus(true);
    const timer = window.setInterval(() => {
      void checkLocalBridgeStatus(false);
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (hwSettingQ.data) {
      const _activeTerm = (hwSettingQ.data.terminal_name || terminalId || 'TERM-01').trim() || 'TERM-01';
      const _merged = mergeWithLocalPrinterConfig(hwSettingQ.data, _activeTerm);
      setHwDraft(_merged);
      setLocalLogoPreview('');
      cacheHardwareConfig(_merged);
    }
  }, [hwSettingQ.data]);

  const totalRollWidthMM = useMemo(() => {
    const cols = Math.max(1, hwDraft.label_cols || 1);
    const w = Math.max(10, hwDraft.label_width_mm || 33);
    const gap = cols > 1 ? Math.max(0, hwDraft.label_gap_col_mm || 0) : 0;
    return cols * w + (cols - 1) * gap;
  }, [hwDraft.label_cols, hwDraft.label_width_mm, hwDraft.label_gap_col_mm]);

  const isLabelRaw = hwDraft.label_protocol !== 'WINDOWS';
  const isLabelBlackMark = hwDraft.label_media_sensor === 'BLACKMARK';
  const isLabelContinuous = hwDraft.label_media_sensor === 'CONTINUOUS';

  const handleApplyLabelPreset = (presetName: string) => {
    const preset = LABEL_PRESETS.find((p) => p.name === presetName);
    if (!preset || presetName === 'Custom (Atur Manual)') {
      setHwDraft((prev) => ({ ...prev, label_preset_name: presetName }));
      return;
    }
    setHwDraft((prev) => ({
      ...prev,
      label_preset_name: preset.name,
      label_media_sensor: preset.sensor,
      label_cols: preset.cols,
      label_width_mm: preset.width,
      label_height_mm: preset.height,
      label_gap_col_mm: preset.gapCol,
      label_gap_row_mm: preset.gapRow,
      label_bm_offset_mm: preset.bmOffset,
      label_darkness: preset.darkness,
      label_barcode_height: preset.barcodeHeight,
    }));
  };

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
    if (dataUrl) {
      setLocalLogoPreview(dataUrl);
    }

    setUploadingLogo(true);
    setFeedback(null);
    try {
      const res = await backofficeApi.uploadReceiptLogo(file);
      const nextDraft: HardwareSettingConfig = {
        ...hwDraft,
        logo_url: res.logo_url,
        terminal_name: hwDraft.terminal_name.trim() || terminalId || 'TERM-01',
      };
      setHwDraft(nextDraft);
      const saved = await backofficeApi.saveHardwareSetting({ ...(nextDraft), printer_name: '', report_printer_name: '', label_printer_name: '' });
      setHwDraft(saved);
      void hwSettingQ.refetch();
      void hwListQ.refetch();
      setFeedback({ type: 'ok', text: `Logo nota berhasil diunggah (${res.logo_url}) dan disimpan ke database!` });
    } catch (err) {
      if (dataUrl && dataUrl.length <= 200_000) {
        setHwDraft((prev) => ({ ...prev, logo_url: dataUrl }));
      }
      setFeedback({
        type: 'err',
        text:
          err instanceof APIError
            ? `Upload ke server gagal (${err.message}).`
            : 'Gagal mengunggah logo ke server. Preview lokal tetap ditampilkan.',
      });
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) logoInputRef.current.value = '';
    }
  };

  const handleSave = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const cleanInstallerUrl = installerUrl.trim() || getDefaultInstallerUrl();
      setInstallerUrl(cleanInstallerUrl);
      try {
        localStorage.setItem(INSTALLER_URL_STORAGE_KEY, cleanInstallerUrl);
      } catch {
        // ignore
      }

            const _localTerm = (hwDraft.terminal_name || terminalId || 'TERM-01').trim() || 'TERM-01';
      const _savedLocalPrn = saveLocalPrinterConfig(_localTerm, hwDraft);
      const _localOnlyDraft: HardwareSettingConfig = {
        ...hwDraft,
        ..._savedLocalPrn,
        terminal_name: _localTerm,
      };
      cacheHardwareConfig(_localOnlyDraft);
      try {
        localStorage.setItem('syspro_paper_width', _savedLocalPrn.paper_size === '58mm' ? '58mm' : '80mm');
      } catch {
        // ignore
      }
      if (/printer|label/i.test(String(activeTab))) {
        setHwDraft(_localOnlyDraft);
        setTerminalId(_localTerm);
        setFeedback({
          type: 'ok',
          text: `Konfigurasi printer lokal (${_savedLocalPrn.printer_name || _savedLocalPrn.label_printer_name || '-'}) tersimpan di cache perangkat (tidak ditulis ke database).`,
        });
        return;
      }
      const _dbPayload: HardwareSettingConfig = {
        ...({
        ...hwDraft,
        terminal_name: hwDraft.terminal_name.trim() || terminalId || 'TERM-01',
      }),
        printer_name: '',
        report_printer_name: '',
        label_printer_name: '',
      };
      const _savedFromDb = await backofficeApi.saveHardwareSetting(_dbPayload);
      const saved: HardwareSettingConfig = { ..._savedFromDb, ..._savedLocalPrn };
      setHwDraft(saved);
      setTerminalId(saved.terminal_name);
      cacheHardwareConfig(saved);
      localStorage.setItem('syspro_paper_width', saved.paper_size === '58mm' ? '58mm' : '80mm');
      void hwSettingQ.refetch();
      void hwListQ.refetch();
      setFeedback({
        type: 'ok',
        text: `Pengaturan Hardware & Alamat Installer Print Bridge untuk "${saved.terminal_name}" tersimpan!`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof APIError ? err.message : 'Gagal menyimpan pengaturan hardware.' });
    } finally {
      setSaving(false);
    }
  };

  const handleTestReceiptPrint = async () => {
    if (!hwDraft.printer_name.trim()) {
      setFeedback({ type: 'err', text: 'Pilih Printer Kasir Utama (Driver Windows) terlebih dahulu sebelum Test Print.' });
      return;
    }
    // Cetak payload yang 100% sama dengan Live Preview di layar
    const res = await printReceipt(
      {
        ...samplePreviewReceipt,
        tanggal: new Date().toISOString().slice(0, 10),
        waktu: new Date().toISOString(),
      },
      {
        openDrawer: false,
        printerName: hwDraft.printer_name,
        paperSize: hwDraft.paper_size,
        printMode: hwDraft.print_mode,
        isAutoCut: hwDraft.is_auto_cut,
        rawPrintLineCount: hwDraft.raw_print_line_count,
        logoUrl: showLogoOnReceipt ? (effectiveLogoSrc || hwDraft.logo_url) : '',
        allowBrowserFallback: false,
      },
    );
    setFeedback({
      type: res.message.startsWith('Gagal') || res.message.includes('tidak aktif') || res.message.includes('belum terjangkau') ? 'err' : 'ok',
      text: res.message,
    });
  };

  const handleTestLabelPrint = async () => {
    if (!hwDraft.label_printer_name.trim()) {
      setFeedback({ type: 'err', text: 'Pilih Printer Label (Driver Windows) terlebih dahulu.' });
      return;
    }
    const cols = Math.max(1, hwDraft.label_cols || 2);
    const labelW = hwDraft.label_width_mm || 33;
    const labelH = hwDraft.label_height_mm || 15;
    const gapCol = cols > 1 ? hwDraft.label_gap_col_mm || 2 : 0;
    const gapRow = hwDraft.label_gap_row_mm || 2;
    const rollW = cols * labelW + (cols - 1) * gapCol;
    const dpm = hwDraft.label_dpi === 300 ? 12 : 8;
    const labelWDots = Math.round(labelW * dpm);
    const gapColDots = Math.round(gapCol * dpm);

    const lines = [
      `SIZE ${rollW} mm,${labelH} mm`,
      hwDraft.label_media_sensor === 'BLACKMARK'
        ? `BLINE ${Math.max(1, gapRow)} mm,${hwDraft.label_bm_offset_mm || 0} mm`
        : hwDraft.label_media_sensor === 'CONTINUOUS'
          ? 'GAP 0 mm,0 mm'
          : `GAP ${gapRow} mm,0 mm`,
      'OFFSET 0 mm',
      `SPEED ${hwDraft.label_speed || 4}`,
      `DENSITY ${hwDraft.label_darkness || 8}`,
      'DIRECTION 1,0',
      'SET TEAR ON',
      'REFERENCE 0,0',
      'CLS',
    ];
    for (let c = 0; c < cols; c++) {
      const xBase = c * (labelWDots + gapColDots);
      lines.push(`TEXT ${xBase + 16},14,"1",0,1,1,"TEST LABEL SYSPRO"`);
      lines.push(`BARCODE ${xBase + 22},30,"128",${hwDraft.label_barcode_height || 40},0,0,2,4,"12345678"`);
      lines.push(`TEXT ${xBase + 40},74,"1",0,1,1,"12345678"`);
      lines.push(`TEXT ${xBase + 28},90,"2",0,1,1,"Rp 10.000"`);
    }
    lines.push('PRINT 1,1');

    try {
      const res = await fetch(`${activeBridgeUrl}/print/label`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          printer_name: hwDraft.label_printer_name,
          raw_text: lines.join('\r\n') + '\r\n',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      setFeedback({ type: 'ok', text: `Test Print Label TSPL berhasil dikirim ke "${hwDraft.label_printer_name}".` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: `Gagal Test Print Label ke "${hwDraft.label_printer_name}": ${err instanceof Error ? err.message : 'Pastikan Print Bridge ON'}`,
      });
    }
  };

  const hasBridgeUpdate =
    bridgeStatus === 'on' &&
    isBridgeUpdateAvailable(bridgeVersionInfo.version, latestBridgeVersion, bridgeVersionInfo.isLegacyNode);
  const installedShortVer = formatShortBridgeVersion(bridgeVersionInfo.version);
  const latestShortVer = formatShortBridgeVersion(latestBridgeVersion);
  const handleDownloadLatestZip = () => {
    if (isMacOSClient()) {
      triggerInstallerZipDownload(resolveMacInstallerUrl(installerUrl), 'SYSPro-PrintBridge-Mac.zip');
    } else {
      triggerInstallerZipDownload(installerUrl, 'SYSPro-PrintBridge-Setup.zip');
    }
  };

  const tabs: Array<{ key: HardwareTabKey; label: string; icon: typeof Printer }> = [
    { key: 'cfd', label: '1. Customer Display (CFD)', icon: Monitor },
    { key: 'printer', label: '2. Printer Kasir (Nota & Logo)', icon: Printer },
    { key: 'label', label: '3. Printer Label / Barcode', icon: Barcode },
    { key: 'drawer', label: '4. Cash Drawer', icon: Inbox },
  ];

  return (
    <div className="max-w-6xl space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold flex items-center gap-2 text-slate-900 dark:text-white">
            <Printer className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            Pengaturan Hardware &amp; Perangkat Kasir (frmSettingHardware)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Konfigurasi lokal per terminal kasir (<code className="font-mono">t_terminal_setting</code>): Customer Display, Printer Nota + Identitas &amp; Logo Toko, Printer Label Barcode, dan Cash Drawer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs">
            <span className="font-semibold text-slate-500 dark:text-slate-400">Terminal:</span>
            <input
              value={hwDraft.terminal_name}
              onChange={(e) => setHwDraft((p) => ({ ...p, terminal_name: e.target.value }))}
              className="w-28 bg-transparent font-mono font-bold text-indigo-600 dark:text-indigo-400 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 text-xs font-bold shadow-sm"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Menyimpan...' : 'Simpan Semua Tab'}
          </button>
        </div>
      </div>

      {/* Status Local Print Bridge (ON/OFF) & Alamat Downloader Installer */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm text-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <button
              type="button"
              onClick={hasBridgeUpdate || bridgeStatus === 'off' ? handleDownloadLatestZip : undefined}
              title={
                hasBridgeUpdate
                  ? `Update Print Bridge ${latestShortVer} tersedia. Klik untuk unduh installer (.ZIP)`
                  : bridgeStatus === 'off'
                    ? 'Klik untuk mengunduh installer Print Bridge (.ZIP)'
                    : `Print Bridge aktif (${bridgeVersionInfo.version || latestShortVer})`
              }
              className={`mt-0.5 sm:mt-0 inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-extrabold border shrink-0 transition ${bridgeStatus === 'on' && !hasBridgeUpdate
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                  : bridgeStatus === 'on' && hasBridgeUpdate
                    ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-400 dark:border-amber-600 hover:bg-amber-100 dark:hover:bg-amber-900/60 cursor-pointer ring-1 ring-amber-400/40'
                    : bridgeStatus === 'off'
                      ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700 cursor-pointer'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                }`}
            >
              <span
                className={`h-2.5 w-2.5 rounded-full ${bridgeStatus === 'on' && !hasBridgeUpdate
                    ? 'bg-emerald-500 animate-pulse'
                    : bridgeStatus === 'on' && hasBridgeUpdate
                      ? 'bg-amber-500 animate-pulse'
                      : bridgeStatus === 'off'
                        ? 'bg-rose-500'
                        : 'bg-slate-400'
                  }`}
              />
              {hasBridgeUpdate && <Download className="h-3.5 w-3.5 shrink-0" />}
              <span>
                Print Bridge:{' '}
                {bridgeStatus === 'on'
                  ? bridgeVersionInfo.isLegacyNode
                    ? 'VERSI LAMA (NODE)'
                    : hasBridgeUpdate
                      ? `ON ${installedShortVer || 'Lama'} · UPDATE ${latestShortVer}`
                      : `ON (${bridgeVersionInfo.version || latestShortVer})`
                  : bridgeStatus === 'off'
                    ? 'OFF'
                    : 'MEMERIKSA...'}
              </span>
            </button>

            <div>
              <div className="font-bold text-slate-900 dark:text-white">
                {bridgeStatus === 'on'
                  ? bridgeVersionInfo.isLegacyNode
                    ? `Port 9100 masih dipegang Print Bridge lama (${bridgeVersionInfo.service})`
                    : `Terhubung ke ${activeBridgeUrl} (${bridgeVersionInfo.service || 'syspro-print-bridge'})`
                  : 'Layanan Print Bridge Belum Terpasang / Tidak Aktif di PC Kasir Ini'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {bridgeStatus === 'on' && !bridgeVersionInfo.isLegacyNode
                  ? 'Printer Kasir (1:1 ESC/POS + Logo Full-Width), Printer Label Barcode (TSPL), dan Cash Drawer siap digunakan.'
                  : bridgeStatus === 'on' && bridgeVersionInfo.isLegacyNode
                    ? 'Matikan proses Node.js lama di port 9100 lalu jalankan ulang installer SYSPro-PrintBridge-Setup.zip terbaru agar hasil cetak 1:1 dengan Preview.'
                    : 'Unduh file ZIP sesuai OS, ekstrak, lalu jalankan SYSPro-PrintBridge-Setup.exe (Windows) atau klik kanan -> Open pada Install-SYSPro-PrintBridge.command (macOS).'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5">
              <span className="text-[11px] font-semibold text-slate-500 mr-1.5">Installer:</span>
              <input
                value={installerUrl}
                onChange={(e) => {
                  const val = e.target.value;
                  setInstallerUrl(val);
                  try {
                    localStorage.setItem(INSTALLER_URL_STORAGE_KEY, val);
                  } catch {
                    // ignore
                  }
                }}
                className="w-64 sm:w-80 bg-transparent font-mono text-[11px] text-slate-800 dark:text-slate-200 focus:outline-none"
                placeholder="https://syspropos.sygmacorp.com/downloads/SYSPro-PrintBridge-Setup.zip"
              />
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(installerUrl);
                  setFeedback({ type: 'ok', text: `Alamat installer disalin: ${installerUrl}` });
                }}
                title="Salin Link Download Installer (.ZIP)"
                className="ml-1.5 rounded-lg p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="inline-flex flex-wrap items-center gap-2">
              <a
                href={installerUrl}
                download="SYSPro-PrintBridge-Setup.zip"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 font-bold shadow-sm"
              >
                <Download className="h-3.5 w-3.5" />
                Download Windows (.ZIP)
              </a>
              <a
                href={resolveMacInstallerUrl(installerUrl)}
                download="SYSPro-PrintBridge-Mac.zip"
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white px-3.5 py-2 font-bold shadow-sm"
              >
                <Download className="h-3.5 w-3.5" />
                Download macOS (.ZIP)
              </a>
            </div>

            <button
              type="button"
              onClick={() => {
                setBridgeStatus('checking');
                void checkLocalBridgeStatus(true);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${bridgeStatus === 'checking' ? 'animate-spin' : ''}`} />
              Cek Status
            </button>
          </div>
        </div>

        {bridgeStatus === 'on' && bridgeVersionInfo.isLegacyNode && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2 text-[11px] text-amber-900 dark:text-amber-200 flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            <span>
              Terdeteksi agen lama (<code className="font-mono">{bridgeVersionInfo.service}</code>) pada{' '}
              <code className="font-mono">{activeBridgeUrl}</code>. Agen ini tidak mendukung layout 1:1 dan mencetak format lama tanpa baris Waktu. Hentikan proses <code className="font-mono">node.exe</code> di port 9100 lalu jalankan <code className="font-mono">C:\SYSPro-PrintBridge\print-bridge.exe</code>.
            </span>
          </div>
        )}

        {bridgeStatus === 'on' && hasBridgeUpdate && !bridgeVersionInfo.isLegacyNode && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-[11px] text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2 font-semibold">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
              <span>
                Update Print Bridge tersedia: terpasang{' '}
                <code className="font-mono">{bridgeVersionInfo.version || 'lama'}</code>, terbaru{' '}
                <code className="font-mono">{latestBridgeVersion}</code>. Unduh ZIP, ekstrak, lalu jalankan installer
                (versi lama otomatis di-uninstall &amp; diganti versi baru).
              </span>
            </div>
            <button
              type="button"
              onClick={handleDownloadLatestZip}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 px-3 py-1.5 font-extrabold shrink-0"
            >
              <Download className="h-3.5 w-3.5" /> Download Update {latestShortVer} (.ZIP)
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center gap-2 ${feedback.type === 'ok'
            ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
            : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
            }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* 4-Tab Bar */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900 p-1.5">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold transition ${active
                ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm ring-1 ring-slate-200 dark:ring-slate-700'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSave} className="space-y-4 text-xs">
        {/* TAB 1: CUSTOMER DISPLAY (CFD) */}
        {activeTab === 'cfd' && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">Pengaturan Customer Display (CFD)</h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pilih mode layar kedua (Universal Web/HDMI via WebSocket atau VFD Serial COM) serta kode pairing dan iklan idle.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-3 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  ● WebSocket Siap: /ws/display/{hwDraft.terminal_name || terminalId}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Mode Display</label>
                <select
                  value={hwDraft.display_mode}
                  onChange={(e) => {
                    const mode = e.target.value;
                    setHwDraft((p) => ({
                      ...p,
                      display_mode: mode,
                      customer_display_port: mode === 'VFD Customer Display' ? 'COM2' : `/display/${p.terminal_name || terminalId}`,
                    }));
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                >
                  <option value="Universal Web/HDMI">Universal Web/HDMI (Dual Screen / Tablet)</option>
                  <option value="VFD Customer Display">VFD Customer Display (Pole Display Serial)</option>
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">
                  {hwDraft.display_mode === 'VFD Customer Display' ? 'Port Serial (COM)' : 'Endpoint / Port Display'}
                </label>
                <input
                  value={hwDraft.customer_display_port}
                  onChange={(e) => setHwDraft((p) => ({ ...p, customer_display_port: e.target.value }))}
                  placeholder={hwDraft.display_mode === 'VFD Customer Display' ? 'COM2' : `/display/${hwDraft.terminal_name}`}
                  className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Kode Pairing Display</label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    disabled={hwDraft.display_mode === 'VFD Customer Display'}
                    value={hwDraft.display_pairing_code}
                    onChange={(e) => setHwDraft((p) => ({ ...p, display_pairing_code: e.target.value }))}
                    placeholder="SEC-1024"
                    className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-50 px-3 py-2 font-mono"
                  />
                  <button
                    type="button"
                    disabled={hwDraft.display_mode === 'VFD Customer Display'}
                    onClick={() =>
                      setHwDraft((p) => ({ ...p, display_pairing_code: `SEC-${Math.floor(1000 + Math.random() * 9000)}` }))
                    }
                    title="Generate Kode Pairing Baru"
                    className="rounded-xl border border-slate-300 dark:border-slate-700 px-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <div>
                  <div className="font-bold">Aktifkan Customer Display (`is_show_display`)</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Tampilkan rincian keranjang, QRIS, dan kembalian secara real-time di layar pelanggan.</div>
                </div>
                <input
                  type="checkbox"
                  checked={hwDraft.is_show_display}
                  onChange={(e) => setHwDraft((p) => ({ ...p, is_show_display: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
              </label>
              <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <div>
                  <div className="font-bold">Tampilkan Iklan &amp; Promo saat Idle (`is_show_ads`)</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Putar carousel banner iklan (`t_cfd_ads`) dan running text saat kasir standby.</div>
                </div>
                <input
                  type="checkbox"
                  checked={hwDraft.is_show_ads}
                  onChange={(e) => setHwDraft((p) => ({ ...p, is_show_ads: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() =>
                  window.open(
                    `/display/${encodeURIComponent(hwDraft.terminal_name || terminalId)}`,
                    `syspro-display-${hwDraft.terminal_name || terminalId}`,
                    'noopener',
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 font-bold"
              >
                <Monitor className="h-3.5 w-3.5" /> Buka &amp; Test Customer Display
              </button>
              <button
                type="button"
                onClick={() => navigate('/backoffice/settings/cfd')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-500" /> Kelola Konten Iklan &amp; Ticker CFD
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: PRINTER KASIR (PRINTER NOTA) + IDENTITAS TOKO & LOGO NOTA */}
        {activeTab === 'printer' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 space-y-4">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                  <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Konfigurasi Printer Kasir (Printer Nota)
                  </h2>
                  <button
                    type="button"
                    onClick={() => void printersQ.refetch()}
                    title={printerSource ? `Sumber: ${printerSource}` : 'Muat ulang daftar driver printer Windows'}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className={`h-3 w-3 ${printersQ.isFetching ? 'animate-spin' : ''}`} />
                    Segarkan Driver ({installedPrinters.length}{printerSource ? ` · ${printerSource}` : ''})
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-300">Printer Kasir Utama (Driver Windows)</label>
                    <select
                      value={hwDraft.printer_name}
                      onChange={(e) => setHwDraft((p) => ({ ...p, printer_name: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                    >
                      <option value="">-- Pilih Printer Kasir Windows --</option>
                      {buildPrinterOptions(hwDraft.printer_name, installedPrinters).map((prn) => (
                        <option key={prn} value={prn}>
                          {prn}
                          {!installedPrinters.includes(prn) ? ' (Tersimpan)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-300">Printer Laporan (Driver Windows / Opsional)</label>
                    <select
                      value={hwDraft.report_printer_name}
                      onChange={(e) => setHwDraft((p) => ({ ...p, report_printer_name: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                    >
                      <option value="">-- Tidak Dipilih (Default Browser/PDF) --</option>
                      {buildPrinterOptions(hwDraft.report_printer_name, installedPrinters).map((prn) => (
                        <option key={prn} value={prn}>
                          {prn}
                          {!installedPrinters.includes(prn) ? ' (Tersimpan)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-300">Ukuran Kertas</label>
                    <select
                      value={hwDraft.paper_size}
                      onChange={(e) => setHwDraft((p) => ({ ...p, paper_size: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                    >
                      <option value="58mm">58mm (Mini Thermal)</option>
                      <option value="76mm">76mm (Dot Matrix / Thermal)</option>
                      <option value="78mm">78mm (Dot Matrix / 40 Kolom)</option>
                      <option value="80mm">80mm (Standar Retail)</option>
                      <option value="A4">A4</option>
                      <option value="Letter">Letter</option>
                      <option value="Continuous Form">Continuous Form</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-300">Mode Cetak (`print_mode`)</label>
                    <select
                      value={hwDraft.print_mode}
                      onChange={(e) => setHwDraft((p) => ({ ...p, print_mode: Number(e.target.value) }))}
                      className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                    >
                      <option value={1}>1 — RAW ESC/POS (Thermal Cepat + Logo)</option>
                      <option value={2}>2 — Graphic / Windows Driver (Dengan Logo)</option>
                      <option value={3}>3 — Hybrid</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-300">Koneksi Printer</label>
                    <select
                      value={hwDraft.printer_connection_type}
                      onChange={(e) => setHwDraft((p) => ({ ...p, printer_connection_type: Number(e.target.value) }))}
                      className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                    >
                      <option value={0}>USB / Local Print Bridge (127.0.0.1:9100)</option>
                      <option value={1}>LAN / TCP-IP</option>
                      <option value={2}>Bluetooth / Serial</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-semibold text-slate-600 dark:text-slate-300">Jumlah Baris Feed Akhir (`raw_print_line_count`)</label>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={hwDraft.raw_print_line_count}
                      onChange={(e) => setHwDraft((p) => ({ ...p, raw_print_line_count: Number(e.target.value) || 0 }))}
                      className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-5 pt-1">
                  <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hwDraft.is_auto_cut}
                      onChange={(e) => setHwDraft((p) => ({ ...p, is_auto_cut: e.target.checked }))}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    Auto Cutter Kertas (`chk_AutoCut`)
                  </label>
                  <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hwDraft.is_auto_print}
                      onChange={(e) => setHwDraft((p) => ({ ...p, is_auto_print: e.target.checked }))}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    Cetak Nota Otomatis Setelah Bayar
                  </label>
                </div>
              </div>

              {/* Group B: Override Identitas Toko & Logo pada Nota (Cascading Inheritance) */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      Identitas &amp; Logo Struk — Override Opsional per Terminal
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Kosongkan kolom di bawah agar struk <strong>otomatis mewarisi</strong> dari hierarki organisasi:
                      <span className="font-semibold text-slate-700 dark:text-slate-200"> Outlet/Store → Entitas/PT → Holding/Tenant</span>.
                      Isi hanya jika terminal ini memerlukan teks/logo khusus sementara.
                    </p>
                  </div>
                  {(hwDraft.logo_url || hwDraft.shop_name_header || hwDraft.shop_address_header || hwDraft.footer_message) && (
                    <button
                      type="button"
                      onClick={() => {
                        setLocalLogoPreview('');
                        setHwDraft((p) => ({
                          ...p,
                          logo_url: '',
                          shop_name_header: '',
                          shop_address_header: '',
                          footer_message: '',
                        }));
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 px-3 py-1.5 text-[11px] font-bold shrink-0"
                    >
                      <RefreshCw className="h-3 w-3" /> Ikuti Master Organisasi
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-1">
                      <label className="font-semibold text-slate-600 dark:text-slate-300 block">Logo Nota</label>
                      <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 truncate max-w-[140px]">
                        {hwDraft.logo_url ? 'Override' : resolvedBranding.logoSource}
                      </span>
                    </div>
                    <div className="h-28 w-full rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-center overflow-hidden p-2">
                      {effectiveLogoSrc ? (
                        <img src={effectiveLogoSrc} alt="Logo Nota" className="max-h-full max-w-full object-contain" />
                      ) : (
                        <span className="text-[11px] text-slate-400 text-center">Belum ada logo</span>
                      )}
                    </div>
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/bmp,image/svg+xml"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={uploadingLogo}
                        onClick={() => logoInputRef.current?.click()}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 text-white py-1.5 font-semibold"
                      >
                        <ImagePlus className="h-3.5 w-3.5" />
                        {uploadingLogo ? 'Mengunggah...' : 'Override Logo'}
                      </button>
                      <button
                        type="button"
                        disabled={!hwDraft.logo_url && !localLogoPreview}
                        onClick={() => {
                          setLocalLogoPreview('');
                          setHwDraft((p) => ({ ...p, logo_url: '' }));
                        }}
                        title="Hapus Override (Kembali Warisi Logo Default Store/PT/Holding)"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 transition shrink-0"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Reset Default
                      </button>
                    </div>
                    <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={showLogoOnReceipt}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setShowLogoOnReceipt(checked);
                          setReceiptShowLogo(checked);
                        }}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      Tampilkan Logo di Nota
                    </label>
                  </div>

                  <div className="md:col-span-2 space-y-3">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Override Nama Toko Header (Opsional)</label>
                        <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                          Aktif: {resolvedBranding.shopNameSource}
                        </span>
                      </div>
                      <input
                        value={hwDraft.shop_name_header}
                        onChange={(e) => setHwDraft((p) => ({ ...p, shop_name_header: e.target.value }))}
                        placeholder={`Kosong = otomatis pakai "${resolvedBranding.shopName}"`}
                        className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-bold"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Override Alamat &amp; Telepon Nota (Opsional)</label>
                        <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                          Aktif: {resolvedBranding.addressSource}
                        </span>
                      </div>
                      <textarea
                        rows={2}
                        value={hwDraft.shop_address_header}
                        onChange={(e) => setHwDraft((p) => ({ ...p, shop_address_header: e.target.value }))}
                        placeholder="Kosong = otomatis warisi alamat & telepon dari Master Outlet (→ PT jika kosong)"
                        className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <label className="font-semibold text-slate-600 dark:text-slate-300">Override Pesan Footer Nota (Opsional)</label>
                        <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                          Aktif: {resolvedBranding.footerSource}
                        </span>
                      </div>
                      <textarea
                        rows={2}
                        value={hwDraft.footer_message}
                        onChange={(e) => setHwDraft((p) => ({ ...p, footer_message: e.target.value }))}
                        placeholder={`Kosong = otomatis warisi "${resolvedBranding.footerLines[0] ?? 'Terima kasih telah berbelanja!'}"`}
                        className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => void handleTestReceiptPrint()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950 px-4 py-2 font-bold"
                  >
                    <Printer className="h-3.5 w-3.5" /> Test Print Printer Kasir (1:1 Preview)
                  </button>
                  <button
                    type="button"
                    disabled={testingZReport !== null}
                    onClick={() => void handleTestPrintZReport('58mm')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-50 text-amber-800 dark:text-amber-200 px-3 py-2 text-xs font-bold transition"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    {testingZReport === '58mm' ? 'Mencetak 58mm...' : 'Test Z-Report (58mm)'}
                  </button>
                  <button
                    type="button"
                    disabled={testingZReport !== null}
                    onClick={() => void handleTestPrintZReport('80mm')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 disabled:opacity-50 text-indigo-800 dark:text-indigo-200 px-3 py-2 text-xs font-bold transition"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    {testingZReport === '80mm' ? 'Mencetak 80mm...' : 'Test Z-Report (80mm)'}
                  </button>
                </div>
              </div>
            </div>

            {/* Live Thermal Receipt Preview — 1:1 Single Source of Truth dengan Kasir & Printout */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 p-4 flex flex-col items-center">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-200/80 dark:bg-slate-800 px-3 py-1 text-[10px] font-bold text-slate-600 dark:text-slate-300 mb-3">
                Preview 1:1 Printout · {previewPaper} {previewPaper === '78mm' ? 'Dot Matrix' : 'Thermal'} · {previewCols} Kolom
              </div>
              <div className="bg-white text-slate-900 rounded-2xl shadow-md border border-slate-200 p-4 font-mono text-[11px] leading-[1.35] max-w-full overflow-x-auto">
                {showLogoOnReceipt && effectiveLogoSrc && previewPaper !== '78mm' && (
                  <div className="mb-2 flex justify-center">
                    <img
                      src={effectiveLogoSrc}
                      alt="Logo Preview"
                      style={{ width: `${previewCols}ch` }}
                      className="max-h-16 object-contain"
                    />
                  </div>
                )}
                <div style={{ width: `${previewCols}ch` }}>
                  {livePreviewLines.map((ln, idx) => (
                    <div
                      key={idx}
                      className={`whitespace-pre ${ln.align === 'center' ? 'text-center' : 'text-left'
                        } ${ln.bold ? 'font-bold' : ''}`}
                    >
                      {ln.text || ' '}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: PRINTER LABEL / BARCODE */}
        {activeTab === 'label' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-sm">
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
                1. Perangkat Printer, Format Stiker &amp; Sensor Media
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div>
                  <div className="flex items-center justify-between">
                    <label className="font-semibold text-slate-600 dark:text-slate-300">Printer Label (Driver Windows)</label>
                    <button
                      type="button"
                      onClick={() => void printersQ.refetch()}
                      className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      Segarkan
                    </button>
                  </div>
                  <select
                    value={hwDraft.label_printer_name}
                    onChange={(e) => setHwDraft((p) => ({ ...p, label_printer_name: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  >
                    <option value="">-- Pilih Printer Label Windows --</option>
                    {buildPrinterOptions(hwDraft.label_printer_name, installedPrinters).map((prn) => (
                      <option key={prn} value={prn}>
                        {prn}
                        {!installedPrinters.includes(prn) ? ' (Tersimpan)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Protokol / Tipe</label>
                  <select
                    value={hwDraft.label_protocol}
                    onChange={(e) => setHwDraft((p) => ({ ...p, label_protocol: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  >
                    <option value="TSPL">TSPL (Xprinter / TSC / Blueprint / Gprinter)</option>
                    <option value="ZPL">ZPL (Zebra / Honeywell)</option>
                    <option value="WINDOWS">WINDOWS (Universal Driver / A4 / Lainnya)</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Preset Stiker</label>
                  <select
                    value={hwDraft.label_preset_name}
                    onChange={(e) => handleApplyLabelPreset(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  >
                    {LABEL_PRESETS.map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Sensor Media</label>
                  <select
                    disabled={!isLabelRaw}
                    value={hwDraft.label_media_sensor}
                    onChange={(e) => setHwDraft((p) => ({ ...p, label_media_sensor: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-50 px-3 py-2"
                  >
                    <option value="GAP">GAP (Stiker Tempel / Celah)</option>
                    <option value="BLACKMARK">BLACKMARK (Garis Hitam / Karton Selip Rak)</option>
                    <option value="CONTINUOUS">CONTINUOUS (Kertas Roll Polos)</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Jumlah Kolom (1–5)</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={hwDraft.label_cols}
                    onChange={(e) => setHwDraft((p) => ({ ...p, label_cols: Math.max(1, Math.min(5, Number(e.target.value) || 1)) }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Resolusi DPI</label>
                  <select
                    disabled={!isLabelRaw}
                    value={hwDraft.label_dpi}
                    onChange={(e) => setHwDraft((p) => ({ ...p, label_dpi: Number(e.target.value) }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-50 px-3 py-2"
                  >
                    <option value={203}>203 DPI (8 dots/mm)</option>
                    <option value={300}>300 DPI (12 dots/mm)</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-sm">
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
                2. Dimensi Label (mm), Kalibrasi &amp; Tampilan
              </h2>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Lebar (mm)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={10}
                    max={200}
                    value={hwDraft.label_width_mm}
                    onChange={(e) => setHwDraft((p) => ({ ...p, label_width_mm: Number(e.target.value) || 33 }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Tinggi (mm)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={8}
                    max={200}
                    value={hwDraft.label_height_mm}
                    onChange={(e) => setHwDraft((p) => ({ ...p, label_height_mm: Number(e.target.value) || 15 }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Gap Kolom (mm)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={30}
                    disabled={hwDraft.label_cols <= 1}
                    value={hwDraft.label_gap_col_mm}
                    onChange={(e) => setHwDraft((p) => ({ ...p, label_gap_col_mm: Number(e.target.value) || 0 }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-50 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">
                    {isLabelBlackMark ? 'Tebal Mark (mm)' : 'Gap Baris (mm)'}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={30}
                    disabled={isLabelContinuous}
                    value={hwDraft.label_gap_row_mm}
                    onChange={(e) => setHwDraft((p) => ({ ...p, label_gap_row_mm: Number(e.target.value) || 0 }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-50 px-3 py-2 font-mono"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Offset X (mm)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={-10}
                    max={30}
                    value={hwDraft.label_offset_x_mm}
                    onChange={(e) => setHwDraft((p) => ({ ...p, label_offset_x_mm: Number(e.target.value) || 0 }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Offset Y (mm)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={-10}
                    max={30}
                    value={hwDraft.label_offset_y_mm}
                    onChange={(e) => setHwDraft((p) => ({ ...p, label_offset_y_mm: Number(e.target.value) || 0 }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Kepekatan (1–15)</label>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    disabled={!isLabelRaw}
                    value={hwDraft.label_darkness}
                    onChange={(e) => setHwDraft((p) => ({ ...p, label_darkness: Number(e.target.value) || 8 }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-50 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Speed (1–5)</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    disabled={!isLabelRaw}
                    value={hwDraft.label_speed}
                    onChange={(e) => setHwDraft((p) => ({ ...p, label_speed: Number(e.target.value) || 4 }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-50 px-3 py-2 font-mono"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Tinggi Barcode (dots)</label>
                  <input
                    type="number"
                    min={20}
                    max={150}
                    value={hwDraft.label_barcode_height}
                    onChange={(e) => setHwDraft((p) => ({ ...p, label_barcode_height: Number(e.target.value) || 44 }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Offset BlackMark (mm)</label>
                  <input
                    type="number"
                    step="0.5"
                    disabled={!isLabelBlackMark || !isLabelRaw}
                    value={hwDraft.label_bm_offset_mm}
                    onChange={(e) => setHwDraft((p) => ({ ...p, label_bm_offset_mm: Number(e.target.value) || 0 }))}
                    className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-50 px-3 py-2 font-mono"
                  />
                </div>
                <div className="col-span-2 flex flex-wrap items-center gap-5 pt-4">
                  <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hwDraft.label_show_name}
                      onChange={(e) => setHwDraft((p) => ({ ...p, label_show_name: e.target.checked }))}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    Tampilkan Nama Produk
                  </label>
                  <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hwDraft.label_show_price}
                      onChange={(e) => setHwDraft((p) => ({ ...p, label_show_price: e.target.checked }))}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    Tampilkan Harga Jual
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 px-4 py-2.5">
                <div className="font-bold text-indigo-700 dark:text-indigo-300">
                  Ringkasan: {hwDraft.label_protocol} | Sensor: {hwDraft.label_media_sensor} | {hwDraft.label_cols} Kolom (
                  {hwDraft.label_width_mm} × {hwDraft.label_height_mm} mm) | Lebar Roll: {totalRollWidthMM.toFixed(1)} mm |{' '}
                  {hwDraft.label_dpi} DPI
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleTestLabelPrint()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-400 dark:border-indigo-600 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 px-3 py-1.5 font-bold"
                  >
                    <Barcode className="h-3.5 w-3.5" /> Test Print Label (TSPL)
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/backoffice/print-tag-price')}
                    className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-1.5 font-bold"
                  >
                    Buka Cetak Label Barcode
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: CASH DRAWER */}
        {activeTab === 'drawer' && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-sm max-w-2xl">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">Pengaturan Cash Drawer (Laci Uang)</h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Hubungkan laci kasir RJ11 lewat Printer Nota (Printer Driven / Local Print Bridge) atau port Serial COM langsung.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="font-semibold text-slate-600 dark:text-slate-300">Port / Jalur Cash Drawer (`cash_drawer_port`)</label>
                <div className="mt-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={['Printer Driven', 'http://127.0.0.1:9100', 'COM1', 'COM2', 'COM3', 'COM4'].includes(hwDraft.cash_drawer_port) ? hwDraft.cash_drawer_port : 'CUSTOM'}
                    onChange={(e) => {
                      if (e.target.value !== 'CUSTOM') setHwDraft((p) => ({ ...p, cash_drawer_port: e.target.value }));
                    }}
                    className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"
                  >
                    <option value="Printer Driven">Printer Driven (RJ11 via Printer Nota)</option>
                    <option value="http://127.0.0.1:9100">Local Print Bridge (127.0.0.1:9100)</option>
                    <option value="COM1">Serial COM1</option>
                    <option value="COM2">Serial COM2</option>
                    <option value="COM3">Serial COM3</option>
                    <option value="COM4">Serial COM4</option>
                    <option value="CUSTOM">Custom Port / URL...</option>
                  </select>
                  <input
                    value={hwDraft.cash_drawer_port}
                    onChange={(e) => setHwDraft((p) => ({ ...p, cash_drawer_port: e.target.value }))}
                    placeholder="Printer Driven / COM1 / http://..."
                    className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <div>
                  <div className="font-bold">Buka Laci Kasir Otomatis (`is_auto_open_drawer`)</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Kirim pulsa ESC/POS pembuka laci secara otomatis setiap kali pembayaran tunai selesai.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={hwDraft.is_auto_open_drawer}
                  onChange={(e) => setHwDraft((p) => ({ ...p, is_auto_open_drawer: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
              </label>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  const ok = await kickCashDrawer(hwDraft.printer_name);
                  setFeedback({
                    type: ok ? 'ok' : 'err',
                    text: ok
                      ? `Sinyal buka Cash Drawer terkirim ke ${hwDraft.cash_drawer_port || 'Local Print Bridge (127.0.0.1:9100)'}.`
                      : 'Local Print Bridge (127.0.0.1:9100) belum aktif di PC ini.',
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 font-bold"
              >
                <Inbox className="h-3.5 w-3.5" /> Test Buka Laci Kasir (ESC/POS)
              </button>
            </div>
          </div>
        )}
      </form>

      {/* Daftar Terminal Hardware Terkonfigurasi */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm text-xs">
        <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 font-bold text-slate-600 dark:text-slate-300">
          TERMINAL HARDWARE TERKONFIGURASI (`public.t_terminal_setting`: {hwListQ.data?.count ?? 0})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-50/70 dark:bg-slate-800/50 text-[11px] uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2 pl-4 text-left">Terminal</th>
                <th className="py-2 text-left">Identitas Toko Nota</th>
                <th className="py-2 text-left">Printer Nota</th>
                <th className="py-2 text-left">Printer Label</th>
                <th className="py-2 text-center">CFD / Drawer</th>
                <th className="py-2 pr-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(hwListQ.data?.items ?? []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-5 text-center text-slate-400">
                    Belum ada terminal tersimpan di `t_terminal_setting`. Klik Simpan Semua Tab untuk menyimpan konfigurasi terminal ini.
                  </td>
                </tr>
              ) : (
                hwListQ.data!.items.map((item) => (
                  <tr key={item.setting_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2 pl-4 font-mono font-bold text-indigo-600 dark:text-indigo-400">{item.terminal_name}</td>
                    <td className="py-2">
                      <div className="flex items-center gap-2">
                        {item.logo_url && (
                          <img
                            src={resolveLogoUrl(item.logo_url)}
                            alt=""
                            className="h-5 w-5 rounded object-contain bg-white border border-slate-200"
                          />
                        )}
                        <span className="font-semibold">{item.shop_name_header || '-'}</span>
                      </div>
                    </td>
                    <td className="py-2">
                      {item.printer_name || '-'} <span className="text-slate-400">({item.paper_size})</span>
                    </td>
                    <td className="py-2">
                      {item.label_printer_name || '-'} <span className="text-slate-400">({item.label_protocol})</span>
                    </td>
                    <td className="py-2 text-center text-[11px]">
                      {item.is_show_display ? 'CFD On' : 'CFD Off'} · {item.cash_drawer_port || '-'}
                    </td>
                    <td className="py-2 pr-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setLocalLogoPreview('');
                          setHwDraft(mergeWithLocalPrinterConfig(item, item.terminal_name));
                          setTerminalId(item.terminal_name);
                        }}
                        className="rounded-lg px-2.5 py-1 font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950"
                      >
                        Muat &amp; Edit
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}