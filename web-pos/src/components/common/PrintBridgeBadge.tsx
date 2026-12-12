import { getAppTodayIso } from '../../lib/regional';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Inbox,
  Printer,
  RefreshCw,
  Save,
  Settings,
  X,
} from 'lucide-react';
import {
  getCachedHardwareConfig,
  getPrintBridgeCandidates,
  getReceiptShowLogo,
  kickCashDrawer,
  listLocalBridgePrinters,
  printReceipt,
  resolveReceiptBranding,
} from '../../lib/printBridge';
import {
  FALLBACK_LATEST_BRIDGE_VERSION,
  fetchLatestBridgeManifest,
  formatShortBridgeVersion,
  isBridgeUpdateAvailable,
  isMacOSClient,
  triggerInstallerZipDownload,
} from '../../lib/printBridgeVersion';

export interface PrintBridgeBadgeProps {
  className?: string;
  compact?: boolean;
}

interface BridgeInfoState {
  state: 'checking' | 'on' | 'off';
  bridgeUrl: string;
  installedVersion: string;
  latestVersion: string;
  isLegacyNode: boolean;
  hasUpdate: boolean;
  windowsZip: string;
  macZip: string;
}

interface LocalPrinterSnapshot {
  terminalId: string;
  printerName: string;
  paperSize: '58mm' | '80mm';
  isAutoPrint: boolean;
}

interface PopupFeedback {
  type: 'ok' | 'err';
  text: string;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
const LOCAL_PRINTER_CACHE_KEY = 'syspro_local_printer_cache';
const HW_CACHE_KEY = 'syspro_hardware_config';
const HARDWARE_SETTINGS_ROUTE = '/backoffice/settings/hardware';
const LOCAL_PRINTER_SYNC_EVENT = 'syspro:local-printer-updated';

function resolveBadgeLogoUrl(url?: string | null): string {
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

function readLocalPrinterSnapshot(): LocalPrinterSnapshot {
  let terminalId = 'TERM-01';
  let printerName = '';
  let paperSize: '58mm' | '80mm' = '58mm';
  let isAutoPrint = true;

  try {
    const hwRaw = localStorage.getItem(HW_CACHE_KEY);
    if (hwRaw) {
      const hw = JSON.parse(hwRaw) as {
        terminal_name?: string;
        printer_name?: string;
        paper_size?: string;
        is_auto_print?: boolean;
      };
      if (hw?.terminal_name?.trim()) terminalId = hw.terminal_name.trim();
      if (hw?.printer_name?.trim() && hw.printer_name.trim() !== 'Default Thermal Printer') {
        printerName = hw.printer_name.trim();
      }
      if (hw?.paper_size === '80mm') paperSize = '80mm';
      if (typeof hw?.is_auto_print === 'boolean') isAutoPrint = hw.is_auto_print;
    }

    const localRaw = localStorage.getItem(LOCAL_PRINTER_CACHE_KEY);
    if (localRaw) {
      const map = JSON.parse(localRaw) as Record<
        string,
        { printer_name?: string; paper_size?: string; is_auto_print?: boolean }
      >;
      if (map && typeof map === 'object') {
        const direct = map[terminalId];
        const fallbackTerm = map['TERM-01'];
        const firstNamed = Object.values(map).find(
          (v) => v && typeof v === 'object' && Boolean(v.printer_name?.trim()),
        );
        const picked =
          (direct?.printer_name?.trim() ? direct : null) ??
          (fallbackTerm?.printer_name?.trim() ? fallbackTerm : null) ??
          firstNamed ??
          direct ??
          fallbackTerm;

        if (picked) {
          const pickedName = (picked.printer_name ?? '').trim();
          if (pickedName && pickedName !== 'Default Thermal Printer') {
            printerName = pickedName;
          }
          if (picked.paper_size === '80mm' || picked.paper_size === '58mm') {
            paperSize = picked.paper_size;
          }
          if (typeof picked.is_auto_print === 'boolean') {
            isAutoPrint = picked.is_auto_print;
          }
        }
      }
    } else {
      const savedWidth = localStorage.getItem('syspro_paper_width');
      if (savedWidth === '80mm') paperSize = '80mm';
    }
  } catch {
    // ignore storage errors
  }

  return { terminalId, printerName, paperSize, isAutoPrint };
}

function writeLocalPrinterSnapshot(next: LocalPrinterSnapshot): void {
  const termKey = (next.terminalId || 'TERM-01').trim() || 'TERM-01';
  const cleanPrinter = next.printerName.trim();
  const cleanPaper: '58mm' | '80mm' = next.paperSize === '80mm' ? '80mm' : '58mm';

  try {
    const rawMap = localStorage.getItem(LOCAL_PRINTER_CACHE_KEY);
    const parsedMap = rawMap
      ? (JSON.parse(rawMap) as Record<string, Record<string, unknown>>)
      : {};
    const safeMap = parsedMap && typeof parsedMap === 'object' ? parsedMap : {};
    const prevEntry =
      safeMap[termKey] && typeof safeMap[termKey] === 'object' ? safeMap[termKey] : {};

    safeMap[termKey] = {
      ...prevEntry,
      printer_name: cleanPrinter,
      paper_size: cleanPaper,
      is_auto_print: next.isAutoPrint,
    };
    localStorage.setItem(LOCAL_PRINTER_CACHE_KEY, JSON.stringify(safeMap));

    const rawHw = localStorage.getItem(HW_CACHE_KEY);
    const parsedHw = rawHw ? (JSON.parse(rawHw) as Record<string, unknown>) : {};
    const safeHw = parsedHw && typeof parsedHw === 'object' ? parsedHw : {};
    localStorage.setItem(
      HW_CACHE_KEY,
      JSON.stringify({
        terminal_name: termKey,
        print_mode: 1,
        is_auto_cut: true,
        raw_print_line_count: 4,
        ...safeHw,
        printer_name: cleanPrinter,
        paper_size: cleanPaper,
        is_auto_print: next.isAutoPrint,
      }),
    );

    localStorage.setItem('syspro_paper_width', cleanPaper);
    window.dispatchEvent(new Event(LOCAL_PRINTER_SYNC_EVENT));
  } catch {
    // ignore storage quota errors
  }
}

export function PrintBridgeBadge({ className = '', compact = false }: PrintBridgeBadgeProps) {
  const navigate = useNavigate();

  const [modalOpen, setModalOpen] = useState(false);
  const [info, setInfo] = useState<BridgeInfoState>({
    state: 'checking',
    bridgeUrl: 'http://127.0.0.1:9100',
    installedVersion: '',
    latestVersion: FALLBACK_LATEST_BRIDGE_VERSION,
    isLegacyNode: false,
    hasUpdate: false,
    windowsZip: '/downloads/SYSPro-PrintBridge-Setup.zip',
    macZip: '/downloads/SYSPro-PrintBridge-Mac.zip',
  });

  const [localCfg, setLocalCfg] = useState<LocalPrinterSnapshot>(() => readLocalPrinterSnapshot());
  const [draftPrinter, setDraftPrinter] = useState<string>(() => readLocalPrinterSnapshot().printerName);
  const [draftPaper, setDraftPaper] = useState<'58mm' | '80mm'>(() => readLocalPrinterSnapshot().paperSize);
  const [draftAutoPrint, setDraftAutoPrint] = useState<boolean>(() => readLocalPrinterSnapshot().isAutoPrint);

  const [printers, setPrinters] = useState<string[]>([]);
  const [loadingPrinters, setLoadingPrinters] = useState(false);
  const [testingPrint, setTestingPrint] = useState(false);
  const [testingDrawer, setTestingDrawer] = useState(false);
  const [feedback, setFeedback] = useState<PopupFeedback | null>(null);

  const syncLocalState = useCallback(() => {
    setLocalCfg(readLocalPrinterSnapshot());
  }, []);

  const refreshBridgeStatus = useCallback(async (forceManifest = false) => {
    let latestVersion = FALLBACK_LATEST_BRIDGE_VERSION;
    let windowsZip = '/downloads/SYSPro-PrintBridge-Setup.zip';
    let macZip = '/downloads/SYSPro-PrintBridge-Mac.zip';

    try {
      const manifest = await fetchLatestBridgeManifest(forceManifest);
      if (manifest?.version) latestVersion = manifest.version;
      if (manifest?.windows_zip) windowsZip = manifest.windows_zip;
      if (manifest?.mac_zip) macZip = manifest.mac_zip;
    } catch {
      // gunakan fallback default
    }

    const candidates = getPrintBridgeCandidates();
    for (const baseUrl of candidates) {
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 2200);
        const res = await fetch(`${baseUrl}/health`, { signal: controller.signal });
        window.clearTimeout(timer);

        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as {
            service?: string;
            version?: string;
            printer_host?: string;
          };
          const service = String(data?.service ?? '');
          const installedVersion = String(data?.version ?? '');
          const isLegacyNode =
            data?.printer_host === 'winspool_direct' ||
            (service !== '' && service !== 'syspro-print-bridge');
          const hasUpdate = isBridgeUpdateAvailable(installedVersion, latestVersion, isLegacyNode);

          setInfo({
            state: 'on',
            bridgeUrl: baseUrl,
            installedVersion,
            latestVersion,
            isLegacyNode,
            hasUpdate,
            windowsZip,
            macZip,
          });
          return true;
        }
      } catch {
        // coba kandidat berikutnya
      }
    }

    setInfo({
      state: 'off',
      bridgeUrl: candidates[0] || 'http://127.0.0.1:9100',
      installedVersion: '',
      latestVersion,
      isLegacyNode: false,
      hasUpdate: false,
      windowsZip,
      macZip,
    });
    return false;
  }, []);

  const refreshPrintersList = useCallback(async () => {
    setLoadingPrinters(true);
    try {
      const list = await listLocalBridgePrinters();
      setPrinters(Array.isArray(list) ? list : []);
    } catch {
      setPrinters([]);
    } finally {
      setLoadingPrinters(false);
    }
  }, []);

  useEffect(() => {
    void refreshBridgeStatus(false);
    syncLocalState();

    const onSync = () => syncLocalState();
    window.addEventListener('storage', onSync);
    window.addEventListener('focus', onSync);
    window.addEventListener(LOCAL_PRINTER_SYNC_EVENT, onSync);

    const statusTimer = window.setInterval(() => {
      void refreshBridgeStatus(false);
    }, 15_000);
    const localTimer = window.setInterval(syncLocalState, 3_000);

    return () => {
      window.removeEventListener('storage', onSync);
      window.removeEventListener('focus', onSync);
      window.removeEventListener(LOCAL_PRINTER_SYNC_EVENT, onSync);
      window.clearInterval(statusTimer);
      window.clearInterval(localTimer);
    };
  }, [refreshBridgeStatus, syncLocalState]);

  const handleOpenPopup = () => {
    const snap = readLocalPrinterSnapshot();
    setLocalCfg(snap);
    setDraftPrinter(snap.printerName);
    setDraftPaper(snap.paperSize);
    setDraftAutoPrint(snap.isAutoPrint);
    setFeedback(null);
    setModalOpen(true);

    void refreshBridgeStatus(true).then((online) => {
      if (online) {
        void refreshPrintersList();
      } else {
        setPrinters([]);
      }
    });
  };

  const handleSaveLocalPrinter = () => {
    const updated: LocalPrinterSnapshot = {
      terminalId: localCfg.terminalId || 'TERM-01',
      printerName: draftPrinter.trim(),
      paperSize: draftPaper,
      isAutoPrint: draftAutoPrint,
    };
    writeLocalPrinterSnapshot(updated);
    setLocalCfg(updated);
    setFeedback({
      type: 'ok',
      text: updated.printerName
        ? `Tersimpan di cache lokal: ${updated.printerName} (${updated.paperSize}).`
        : 'Pilihan printer lokal dikosongkan di cache perangkat.',
    });
  };

  const handleTestPrint = async () => {
    const targetPrinter = draftPrinter.trim();
    if (!targetPrinter) {
      setFeedback({
        type: 'err',
        text: 'Pilih Printer Kasir Utama (Driver Lokal) terlebih dahulu sebelum Test Print.',
      });
      return;
    }

    setTestingPrint(true);
    setFeedback(null);

    try {
      const updated: LocalPrinterSnapshot = {
        terminalId: localCfg.terminalId || 'TERM-01',
        printerName: targetPrinter,
        paperSize: draftPaper,
        isAutoPrint: draftAutoPrint,
      };
      writeLocalPrinterSnapshot(updated);
      setLocalCfg(updated);

      const cachedHw = getCachedHardwareConfig();
      const branding = cachedHw ? resolveReceiptBranding(cachedHw) : null;
      const showLogo = getReceiptShowLogo();
      const logoUrl = showLogo ? resolveBadgeLogoUrl(branding?.logoUrl || cachedHw?.logo_url) : '';
      const headerLines =
        branding && branding.headerLines.length > 0
          ? branding.headerLines
          : ['SYSPro Point of Sales'];
      const footerLines =
        branding && branding.footerLines.length > 0
          ? branding.footerLines
          : ['Test Print Printer Lokal Berhasil!'];

      const res = await printReceipt(
        {
          kode_penjualan: 'TEST-KASIR-001',
          tanggal: getAppTodayIso(),
          waktu: new Date().toISOString(),
          status: 'N',
          cashier_name: 'TEST PRINT KASIR',
          currency_symbol: 'Rp',
          header_lines: headerLines,
          footer_lines: footerLines,
          customer_name: 'Uji Printer Lokal',
          items: [
            {
              kode_penjualan: 'TEST-KASIR-001',
              seq: 1,
              kode_produk: 'TEST01',
              nama_produk: `Test ${targetPrinter} (${draftPaper})`,
              jumlah: 1,
              harga: 10000,
              diskon_persen: 0,
              diskon_angka: 0,
              harga_net: 10000,
              total: 10000,
              payment_method: 'cash',
            },
          ],
          subtotal: 10000,
          total_discount: 0,
          grand_total: 10000,
          uang_diterima: 10000,
          kembalian: 0,
          payments: [{ payment_method: 'cash', amount: 10000 }],
        },
        {
          openDrawer: false,
          printerName: targetPrinter,
          paperSize: draftPaper,
          printMode: cachedHw?.print_mode ?? 1,
          isAutoCut: cachedHw?.is_auto_cut ?? true,
          rawPrintLineCount: cachedHw?.raw_print_line_count ?? 4,
          logoUrl,
          allowBrowserFallback: false,
          forceChannel: 'bridge',
        },
      );

      const msg = (res?.message || '').trim() || `Test print dikirim ke ${targetPrinter}.`;
      const isErr = /gagal|error|tidak aktif|belum terjangkau|tidak merespons|offline|timeout/i.test(msg);
      setFeedback({ type: isErr ? 'err' : 'ok', text: msg });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: `Gagal Test Print ke "${targetPrinter}": ${
          err instanceof Error ? err.message : 'Pastikan Print Bridge lokal aktif.'
        }`,
      });
    } finally {
      setTestingPrint(false);
    }
  };

  const handleTestDrawer = async () => {
    const targetPrinter = draftPrinter.trim();
    setTestingDrawer(true);
    setFeedback(null);

    try {
      if (targetPrinter) {
        const updated: LocalPrinterSnapshot = {
          terminalId: localCfg.terminalId || 'TERM-01',
          printerName: targetPrinter,
          paperSize: draftPaper,
          isAutoPrint: draftAutoPrint,
        };
        writeLocalPrinterSnapshot(updated);
        setLocalCfg(updated);
      }

      const ok = await kickCashDrawer(targetPrinter || undefined);
      if (ok) {
        setFeedback({
          type: 'ok',
          text: targetPrinter
            ? `Sinyal buka laci kasir berhasil dikirim ke "${targetPrinter}".`
            : 'Sinyal buka laci kasir berhasil dikirim ke Print Bridge lokal.',
        });
      } else {
        setFeedback({
          type: 'err',
          text: 'Gagal membuka laci kasir. Pastikan Print Bridge lokal aktif dan kabel RJ-11 laci terhubung ke printer.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: `Gagal membuka laci kasir: ${
          err instanceof Error ? err.message : 'Print Bridge lokal tidak merespons.'
        }`,
      });
    } finally {
      setTestingDrawer(false);
    }
  };

  const handleDownloadInstaller = (targetOs: 'win' | 'mac') => {
    const origin = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
    const rawPath = targetOs === 'mac' ? info.macZip : info.windowsZip;
    const fullUrl = rawPath.startsWith('http') ? rawPath : `${origin}${rawPath}`;
    const filename =
      targetOs === 'mac' ? 'SYSPro-PrintBridge-Mac.zip' : 'SYSPro-PrintBridge-Setup.zip';
    triggerInstallerZipDownload(fullUrl, filename);
  };

  const installedShort = formatShortBridgeVersion(info.installedVersion);
  const latestShort = formatShortBridgeVersion(info.latestVersion);
  const hasLocalPrinter = Boolean(localCfg.printerName);
  const maxPrinterChars = compact ? 18 : 22;
  const shortPrinter =
    localCfg.printerName.length > maxPrinterChars
      ? `${localCfg.printerName.slice(0, maxPrinterChars - 1)}...`
      : localCfg.printerName;
  const needsPrinterSelection = info.state === 'on' && !info.hasUpdate && !hasLocalPrinter;
  const isAmberState = info.state === 'on' && (info.hasUpdate || needsPrinterSelection);

  const labelText =
    info.state === 'checking'
      ? 'Bridge: ...'
      : info.state === 'off'
        ? `Bridge: OFF · Install ${latestShort}`
        : info.hasUpdate
          ? `Bridge: ON ${installedShort || 'Lama'} · Update ${latestShort}`
          : needsPrinterSelection
            ? 'Bridge: ON · Pilih Printer'
            : `Bridge: ON · ${shortPrinter}`;

  // Kontras tinggi untuk Mode Terang & Mode Gelap
  const badgeToneClass =
    info.state === 'checking'
      ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:bg-slate-200 dark:hover:bg-slate-700'
      : info.state === 'off'
        ? 'bg-rose-50 dark:bg-rose-950/75 text-rose-800 dark:text-rose-200 border-rose-300 dark:border-rose-700 hover:bg-rose-100 dark:hover:bg-rose-900/75'
        : isAmberState
          ? 'bg-amber-50 dark:bg-amber-950/75 text-amber-900 dark:text-amber-200 border-amber-400 dark:border-amber-600 hover:bg-amber-100 dark:hover:bg-amber-900/75'
          : 'bg-emerald-50 dark:bg-emerald-950/75 text-emerald-800 dark:text-emerald-200 border-emerald-400 dark:border-emerald-700 hover:bg-emerald-100 dark:hover:bg-emerald-900/75';

  const dotToneClass =
    info.state === 'checking'
      ? 'bg-slate-500 dark:bg-slate-400'
      : info.state === 'off'
        ? 'bg-rose-600 dark:bg-rose-400'
        : isAmberState
          ? 'bg-amber-500 dark:bg-amber-400 animate-pulse'
          : 'bg-emerald-600 dark:bg-emerald-400';

  const printerOptions = Array.from(
    new Set([
      ...printers.filter((p) => Boolean(p && p.trim())),
      ...(draftPrinter.trim() ? [draftPrinter.trim()] : []),
    ]),
  );

  const modalContent =
    modalOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[120] bg-slate-950/65 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => setModalOpen(false)}
          >
            <div
              className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${
                      info.state === 'on'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    <Printer className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold truncate">
                      Printer Lokal &amp; Print Bridge
                    </div>
                    <div className="text-[11px] text-slate-300 font-mono truncate">
                      {info.state === 'on'
                        ? `ON (${info.installedVersion || latestShort}) · ${info.bridgeUrl}`
                        : `OFF · ${info.bridgeUrl} tidak terjangkau`}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Tutup pop-up Print Bridge"
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 space-y-4 max-h-[78vh] overflow-y-auto">
                {/* Panel Pilih Printer Lokal (Cache Perangkat Saja) */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                        Pilih Printer Kasir Lokal (Cache Browser Ini)
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Hanya disimpan di perangkat ini — tidak menulis ke database server.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void refreshBridgeStatus(true).then((ok) => {
                          if (ok) void refreshPrintersList();
                        });
                      }}
                      disabled={loadingPrinters}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 shrink-0 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${loadingPrinters ? 'animate-spin' : ''}`} />
                      Segarkan
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        Printer Kasir Utama (Driver Lokal)
                      </label>
                      <select
                        value={draftPrinter}
                        onChange={(e) => {
                          setDraftPrinter(e.target.value);
                          setFeedback(null);
                        }}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-500"
                      >
                        <option value="">-- Pilih Printer Thermal Lokal --</option>
                        {printerOptions.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                      {info.state === 'on' && !loadingPrinters && printers.length === 0 && (
                        <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                          Daftar driver belum terdeteksi. Klik <strong>Segarkan</strong> atau cek driver Windows/macOS.
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          Ukuran Kertas
                        </label>
                        <select
                          value={draftPaper}
                          onChange={(e) => {
                            setDraftPaper(e.target.value === '80mm' ? '80mm' : '58mm');
                            setFeedback(null);
                          }}
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-500"
                        >
                          <option value="58mm">58mm (Mini Thermal)</option>
                          <option value="80mm">80mm (Thermal Besar)</option>
                        </select>
                      </div>

                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer pt-4">
                        <input
                          type="checkbox"
                          checked={draftAutoPrint}
                          onChange={(e) => {
                            setDraftAutoPrint(e.target.checked);
                            setFeedback(null);
                          }}
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span>Cetak otomatis setelah bayar</span>
                      </label>
                    </div>
                  </div>

                  {feedback && (
                    <div
                      className={`rounded-lg border px-3 py-2 text-[11px] font-semibold flex items-start gap-1.5 ${
                        feedback.type === 'ok'
                          ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200'
                          : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200'
                      }`}
                    >
                      {feedback.type === 'ok' ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                      )}
                      <span>{feedback.text}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleSaveLocalPrinter}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 text-xs font-bold shadow-xs transition"
                    >
                      <Save className="h-3.5 w-3.5 shrink-0" />
                      Simpan Lokal
                    </button>

                    <button
                      type="button"
                      disabled={testingPrint || info.state !== 'on' || !draftPrinter.trim()}
                      onClick={() => void handleTestPrint()}
                      title={
                        info.state !== 'on'
                          ? 'Print Bridge lokal belum aktif'
                          : !draftPrinter.trim()
                            ? 'Pilih printer terlebih dahulu'
                            : `Kirim struk uji ke ${draftPrinter}`
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 disabled:opacity-50 px-3 py-2 text-xs font-bold shadow-xs transition"
                    >
                      <Printer className={`h-3.5 w-3.5 shrink-0 ${testingPrint ? 'animate-pulse' : ''}`} />
                      {testingPrint ? 'Mencetak...' : 'Test Print'}
                    </button>

                    <button
                      type="button"
                      disabled={testingDrawer || info.state !== 'on'}
                      onClick={() => void handleTestDrawer()}
                      title={
                        info.state !== 'on'
                          ? 'Print Bridge lokal belum aktif'
                          : 'Kirim perintah ESC/POS untuk membuka laci kasir (Cash Drawer)'
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400 dark:border-amber-700 bg-white dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-amber-950/60 text-amber-800 dark:text-amber-300 disabled:opacity-50 px-3 py-2 text-xs font-bold shadow-xs transition"
                    >
                      <Inbox className={`h-3.5 w-3.5 shrink-0 ${testingDrawer ? 'animate-pulse' : ''}`} />
                      {testingDrawer ? 'Membuka...' : 'Test Laci'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setModalOpen(false);
                        navigate(HARDWARE_SETTINGS_ROUTE);
                      }}
                      className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 text-xs font-bold shadow-xs transition"
                    >
                      <Settings className="h-3.5 w-3.5 shrink-0" />
                      Hardware
                    </button>
                  </div>
                </div>

                {/* Panel Status / Update / Installer Print Bridge */}
                {info.state === 'off' || info.hasUpdate || info.isLegacyNode ? (
                  <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3.5 space-y-2.5 text-xs text-amber-950 dark:text-amber-100">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <div className="font-extrabold">
                          {info.state === 'off'
                            ? 'Print Bridge Lokal Belum Aktif'
                            : info.isLegacyNode
                              ? 'Print Bridge Versi Lama (Node) Terdeteksi'
                              : `Update Print Bridge ${latestShort} Tersedia`}
                        </div>
                        <p className="text-[11px] leading-relaxed text-amber-900/90 dark:text-amber-200/90">
                          Unduh paket ZIP sesuai OS, ekstrak, lalu jalankan installer (versi lama otomatis dibersihkan &amp; diganti{' '}
                          <strong className="font-mono">{info.latestVersion}</strong>).
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleDownloadInstaller(isMacOSClient() ? 'mac' : 'win')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 px-3 py-1.5 text-[11px] font-extrabold transition"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download {isMacOSClient() ? 'macOS' : 'Windows'} ({latestShort})
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadInstaller(isMacOSClient() ? 'win' : 'mac')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 dark:border-amber-600 px-3 py-1.5 text-[11px] font-bold hover:bg-amber-100 dark:hover:bg-amber-900/40 transition"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Versi {isMacOSClient() ? 'Windows' : 'macOS'} (.ZIP)
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-900 dark:text-emerald-200">
                    <span>
                      Print Bridge aktif versi <strong className="font-mono">{info.installedVersion || info.latestVersion}</strong> (terbaru).
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDownloadInstaller(isMacOSClient() ? 'mac' : 'win')}
                      className="inline-flex items-center gap-1 font-bold underline hover:opacity-80"
                    >
                      <Download className="h-3.5 w-3.5 shrink-0" />
                      Unduh ulang installer
                    </button>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="px-5 py-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-4 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 transition"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        type="button"
        onClick={handleOpenPopup}
        title={
          hasLocalPrinter
            ? `Print Bridge ${info.state.toUpperCase()} • Printer lokal: ${localCfg.printerName} (${localCfg.paperSize}). Klik untuk ganti printer, Test Print, Test Laci, atau buka Pengaturan Hardware.`
            : 'Klik untuk memilih printer lokal perangkat ini, Test Print, Test Laci, atau membuka Pengaturan Hardware.'
        }
        className={`inline-flex items-center gap-1.5 rounded-full border font-extrabold transition cursor-pointer ${
          compact ? 'px-2.5 py-0.5 text-[11px]' : 'px-3 py-1 text-xs'
        } ${badgeToneClass} ${className}`}
      >
        <span className={`h-2 w-2 rounded-full shrink-0 ${dotToneClass}`} />
        <Printer className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate max-w-[210px]">{labelText}</span>
      </button>
      {modalContent}
    </>
  );
}