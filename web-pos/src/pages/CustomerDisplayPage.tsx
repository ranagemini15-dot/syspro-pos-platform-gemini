import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Gift,
  HardDriveDownload,
  Maximize2,
  Megaphone,
  Minimize2,
  Monitor,
  PlayCircle,
  Power,
  QrCode,
  ShieldCheck,
  Sparkles,
  Star,
  Store,
  Tag,
  Volume2,
  VolumeX,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { getDisplayWSUrl } from '../lib/api';
import type { CFDAdRow, CFDPromoShowcaseItem, CFDSignagePayload, CFDTemplateRow } from '../lib/backofficeApi';
import { publishCFDOpenState } from '../lib/cfdDisplay';
import { CFD_SYNC_CHANNEL, parseCFDMedia } from '../lib/cfdMedia';
import { mediaFitClassName, parseMediaFitMode } from '../lib/mediaFit';
import {
  loadCachedSignageSnapshot,
  resolveCachedCFDUrl,
  saveSignageSnapshot,
  syncOfflineMediaCache,
} from '../lib/cfdOfflineCache';
import { CFDTemplateOrnaments } from '../components/cfd/CFDTemplateOrnaments';
import { formatCurrency } from '../lib/format';
import type { DisplayWSMessage, PricedCartItem, QRISGenerateResult } from '../types/pos';

interface CFDMemberPayload {
  kode_customer: string;
  nama_customer: string;
  tier_name?: string;
  points?: number;
}

interface CFDPromoPromptItem {
  type?: string;
  kode_produk?: string;
  nama_produk?: string;
  title?: string;
  message?: string;
  action_label?: string;
  add_qty?: number;
}

interface CFDPromoProgressState {
  label: string;
  detail: string;
  percent: number;
  isBonusUnlocked: boolean;
}

function parseRupiahTarget(raw: string): number {
  const matches = raw.match(/(?:rp\.?\s*)([\d.]+)/gi);
  if (!matches || matches.length === 0) return 0;
  let best = 0;
  for (const token of matches) {
    const digits = token.replace(/[^\d]/g, '');
    const val = Number(digits);
    if (Number.isFinite(val) && val > best) {
      best = val;
    }
  }
  return best;
}

function computeCfdPromoProgress(
  cartPayload: (CartBroadcastPayload & { upsell_prompts?: CFDPromoPromptItem[] }) | null,
): CFDPromoProgressState | null {
  if (!cartPayload || !Array.isArray(cartPayload.items) || cartPayload.items.length === 0) {
    return null;
  }

  const bonusItems = cartPayload.items.filter((it) => Boolean(it.is_promo_bonus));
  const regularItems = cartPayload.items.filter((it) => !it.is_promo_bonus);
  const totalRegularQty = regularItems.reduce((sum, it) => sum + (Number(it.qty) || 0), 0);
  const subtotal = Number(cartPayload.subtotal) || 0;

  if (bonusItems.length > 0) {
    const bonusNames = bonusItems
      .map((b) => `${b.nama_produk}${b.qty > 1 ? ` (${b.qty}x)` : ''}`)
      .join(', ');
    return {
      label: 'Bonus Item / Promo Aktif!',
      detail: `Sudah termasuk di keranjang: ${bonusNames}`,
      percent: 100,
      isBonusUnlocked: true,
    };
  }

  const prompts = Array.isArray(cartPayload.upsell_prompts) ? cartPayload.upsell_prompts : [];
  if (prompts.length === 0) return null;

  const primary = prompts[0];
  const combinedText = `${primary.title ?? ''} ${primary.message ?? ''} ${primary.action_label ?? ''}`;
  const label = (primary.title || primary.action_label || 'Menuju Promo Spesial').trim();
  const detail = (primary.message || 'Lengkapi syarat belanja untuk mendapatkan benefit promo.').trim();

  const targetAmount = parseRupiahTarget(combinedText);
  if (targetAmount > 0 && subtotal > 0) {
    const pct = Math.max(8, Math.min(98, Math.round((subtotal / targetAmount) * 100)));
    return { label, detail, percent: pct, isBonusUnlocked: false };
  }

  const qtyMatch = combinedText.match(/(?:beli|tambah|minimal|min\.?)\s*(\d+)\s*(?:pcs|item|buah|paket)/i);
  const targetQty = qtyMatch
    ? Math.max(2, Number(qtyMatch[1]))
    : Number(primary.add_qty) > 0
      ? totalRegularQty + Number(primary.add_qty)
      : 0;
  if (targetQty > 0 && totalRegularQty > 0) {
    const pct = Math.max(10, Math.min(98, Math.round((totalRegularQty / targetQty) * 100)));
    return { label, detail, percent: pct, isBonusUnlocked: false };
  }

  return { label, detail, percent: 65, isBonusUnlocked: false };
}
interface CartBroadcastPayload {
  items: PricedCartItem[];
  subtotal: number;
  total_discount: number;
  tax_amount: number;
  service_charge: number;
  grand_total: number;
  total_saved: number;
}

interface TxDonePayload {
  kode_penjualan: string;
  grand_total: number;
  uang: number;
  kembalian: number;
}

export function CustomerDisplayPage() {
  const { terminalId = 'WEB-POS-01' } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const previewTemplateId = searchParams.get('previewTemplateId') || searchParams.get('preview_template_id') || '';
  const autoFullscreen = searchParams.get('autofs') === '1';
  const isTvMode = searchParams.get('tv') === '1' || /SmartTV|Tizen|Web0S|WebOS|BRAVIA|AFTB|AFTM|AFTS|Apple TV|Roku/i.test(typeof navigator !== 'undefined' ? navigator.userAgent || '' : '');
  const isEmbeddedPreview = typeof window !== 'undefined' && window.self !== window.top;

  const [connected, setConnected] = useState(false);
  const [displayClosed, setDisplayClosed] = useState(false);
  const [cart, setCart] = useState<CartBroadcastPayload | null>(null);
  const [cfdMember, setCfdMember] = useState<CFDMemberPayload | null>(null);
  const [qrisRemainingSec, setQrisRemainingSec] = useState(300);
  const [qris, setQris] = useState<QRISGenerateResult | null>(null);
  const [txDone, setTxDone] = useState<TxDonePayload | null>(null);
  const [signage, setSignage] = useState<CFDSignagePayload | null>(() =>
    previewTemplateId ? null : loadCachedSignageSnapshot(),
  );
  const [cachedMediaMap, setCachedMediaMap] = useState<Record<string, string>>({});
  const [cachedMediaCount, setCachedMediaCount] = useState<number>(0);
  const [idleIdx, setIdleIdx] = useState(0);
  const [sideIdx, setSideIdx] = useState(0);
  const [bcIdx, setBcIdx] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [videoMuted, setVideoMuted] = useState(true);
  const clearTimerRef = useRef<number | null>(null);
  const cartEndRef = useRef<HTMLDivElement | null>(null);
  const ytIframeRef = useRef<HTMLIFrameElement | null>(null);
  const blobMapRef = useRef<Record<string, string>>({});

  const checkFullscreenState = useCallback(() => {
    const byApi = Boolean(document.fullscreenElement);
    const byF11 =
      !isEmbeddedPreview &&
      typeof window !== 'undefined' &&
      Math.abs(window.innerHeight - window.screen.height) <= 4 &&
      Math.abs(window.innerWidth - window.screen.width) <= 4;
    setIsFullscreen(byApi || byF11);
  }, [isEmbeddedPreview]);

  const enterDisplayFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Browser butuh gestur klik langsung bila dibuka tanpa Print Bridge (--start-fullscreen)
    } finally {
      checkFullscreenState();
    }
  }, [checkFullscreenState]);

  // Keyframes animasi Ken Burns, item belanja baru, & countdown QRIS
  useEffect(() => {
    const styleId = 'syspro-cfd-motion-keyframes';
    if (document.getElementById(styleId)) return;
    const el = document.createElement('style');
    el.id = styleId;
    el.textContent = `
      @keyframes cfdKenBurns {
        0% { transform: scale(1) translate3d(0, 0, 0); }
        50% { transform: scale(1.06) translate3d(-1%, -1%, 0); }
        100% { transform: scale(1.03) translate3d(1%, 0.5%, 0); }
      }
      @keyframes cfdItemSlideIn {
        0% { opacity: 0; transform: translateY(10px) scale(0.985); }
        100% { opacity: 1; transform: translateY(0) scale(1); }
      }
      @keyframes cfdLatestFlash {
        0% { background-color: rgba(99, 102, 241, 0.24); }
        100% { background-color: transparent; }
      }
      @keyframes cfdQrisCountdown {
        from { transform: scaleX(1); }
        to { transform: scaleX(0); }
      }
      .cfd-ken-burns {
        animation: cfdKenBurns 18s ease-in-out infinite alternate;
        will-change: transform;
      }
      .cfd-item-enter {
        animation: cfdItemSlideIn 0.28s cubic-bezier(0.16, 1, 0.3, 1) both;
      }
      .cfd-item-latest {
        animation: cfdLatestFlash 1.4s ease-out forwards;
      }
      .cfd-qris-bar {
        transform-origin: left center;
        animation: cfdQrisCountdown 300s linear forwards;
      }
    `;
    document.head.appendChild(el);
  }, []);

  useEffect(() => {
    if (!qris) {
      setQrisRemainingSec(300);
      return;
    }
    setQrisRemainingSec(300);
    const interval = window.setInterval(() => {
      setQrisRemainingSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [qris]);
  const handleCloseDisplay = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => { });
    }
    if (!isEmbeddedPreview) { publishCFDOpenState(terminalId, false); }
    setDisplayClosed(true);
    try {
      window.close();
    } catch {
      // Browser may block closing tabs not opened via script; closed overlay handles fallback cleanly
    }
  }, []);

  // Laporkan lifecycle buka/tutup jendela CFD agar tombol toggle POS & Backoffice selalu sinkron
  useEffect(() => {
    if (isEmbeddedPreview) return;
    publishCFDOpenState(terminalId, true);
    const markClosed = () => publishCFDOpenState(terminalId, false);
    window.addEventListener('beforeunload', markClosed);
    window.addEventListener('pagehide', markClosed);
    return () => {
      window.removeEventListener('beforeunload', markClosed);
      window.removeEventListener('pagehide', markClosed);
    };
  }, [terminalId, isEmbeddedPreview]);

  // Keyboard shortcut Alt+W to close display quickly on kiosk monitor
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        handleCloseDisplay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleCloseDisplay]);

  // Live digital clock & Indonesian date (legacy frmDisplayCustomer tmr_Clock)
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  // Deteksi Fullscreen API & F11/kiosk serta coba auto-fullscreen bila dipicu dengan ?autofs=1
  useEffect(() => {
    checkFullscreenState();
    if (autoFullscreen && !isEmbeddedPreview) {
      void enterDisplayFullscreen();
    }
    document.addEventListener('fullscreenchange', checkFullscreenState);
    window.addEventListener('resize', checkFullscreenState);
    return () => {
      document.removeEventListener('fullscreenchange', checkFullscreenState);
      window.removeEventListener('resize', checkFullscreenState);
    };
  }, [autoFullscreen, isEmbeddedPreview, checkFullscreenState, enterDisplayFullscreen]);

  // Keep customer monitor awake while CFD is displayed (Screen Wake Lock API)
  useEffect(() => {
    let sentinel: { release?: () => Promise<void> } | null = null;
    const requestWakeLock = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<{ release?: () => Promise<void> }> };
        };
        if (nav.wakeLock && document.visibilityState === 'visible') {
          sentinel = await nav.wakeLock.request('screen');
        }
      } catch {
        // Wake Lock not supported or blocked
      }
    };
    void requestWakeLock();
    const onVis = () => {
      if (document.visibilityState === 'visible') void requestWakeLock();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      void sentinel?.release?.().catch(() => { });
    };
  }, []);

  const loadSignage = useCallback(async () => {
    try {
      const qs = previewTemplateId ? `?preview_template_id=${encodeURIComponent(previewTemplateId)}` : '';
      const res = await fetch(`/api/v1/pos/cfd-signage${qs}`);
      if (res.ok) {
        const json = await res.json();
        const data = (json.data ?? json) as CFDSignagePayload;
        setSignage(data);
        if (!previewTemplateId) {
          saveSignageSnapshot(data);
        }
        const { blobMap, cachedCount } = await syncOfflineMediaCache(data);
        // Revoke stale Object URLs before swapping
        Object.values(blobMapRef.current).forEach((u) => URL.revokeObjectURL(u));
        blobMapRef.current = blobMap;
        setCachedMediaMap(blobMap);
        setCachedMediaCount(cachedCount);
      }
    } catch {
      // Offline: hydrate from last snapshot + Cache API blobs if not yet loaded
      if (!previewTemplateId) {
        const snap = loadCachedSignageSnapshot();
        if (snap && Object.keys(blobMapRef.current).length === 0) {
          setSignage(snap);
          const { blobMap, cachedCount } = await syncOfflineMediaCache(snap);
          blobMapRef.current = blobMap;
          setCachedMediaMap(blobMap);
          setCachedMediaCount(cachedCount);
        }
      }
    }
  }, [previewTemplateId]);

  useEffect(() => {
    return () => {
      Object.values(blobMapRef.current).forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  // Initial load + 30s fallback polling + instant BroadcastChannel sync & remote close from Backoffice / Cashier
  useEffect(() => {
    void loadSignage();
    const poll = window.setInterval(() => void loadSignage(), 30_000);
    let ch: BroadcastChannel | null = null;
    if ('BroadcastChannel' in window) {
      try {
        ch = new BroadcastChannel(CFD_SYNC_CHANNEL);
        ch.onmessage = (ev) => {
          const payload = ev.data as { type?: string; terminalId?: string } | null;
          const rawMsg = ev.data as { type?: string; terminalId?: string; payload?: CFDMemberPayload | null } | null;
          if (rawMsg?.type === 'UPDATE_CUSTOMER' && (!rawMsg.terminalId || rawMsg.terminalId === terminalId)) {
            setCfdMember(rawMsg.payload && rawMsg.payload.nama_customer ? rawMsg.payload : null);
            return;
          }
          if (payload?.type === 'CLOSE_DISPLAY') {
            if (!isEmbeddedPreview && (!payload.terminalId || payload.terminalId === terminalId)) {
              handleCloseDisplay();
            }
            return;
          }
          void loadSignage();
        };
      } catch {
        // ignore
      }
    }
    return () => {
      window.clearInterval(poll);
      ch?.close();
    };
  }, [loadSignage, handleCloseDisplay, terminalId, isEmbeddedPreview]);

  const promoShowcases = signage?.promo_showcases ?? [];

  type CFDSlideItem = CFDAdRow & { promoShowcase?: CFDPromoShowcaseItem };

  const promoVirtualSlides = useMemo<CFDSlideItem[]>(
    () =>
      promoShowcases.map((ps, idx) => ({
        id: -(10000 + idx),
        slot_name: ps.badge ? `${ps.badge} — ${ps.title}` : ps.title,
        target_level: 'ALL',
        target_id: 'PROMO_FEED',
        file_name: '',
        media_url: ps.banner_url || '',
        is_active: true,
        show_idle: true,
        show_side: true,
        sort_order: 9000 + idx,
        promoShowcase: ps,
      })),
    [promoShowcases],
  );

  const idleAds = useMemo<CFDSlideItem[]>(() => {
    const all = signage?.ads ?? [];
    const filtered = all.filter((a) => a.show_idle);
    const manualSlides: CFDSlideItem[] = filtered.length > 0 ? filtered : all;
    return [...manualSlides, ...promoVirtualSlides];
  }, [signage?.ads, promoVirtualSlides]);

  const sideAds = useMemo<CFDSlideItem[]>(() => {
    const all = signage?.ads ?? [];
    const manualSide: CFDSlideItem[] = all.filter((a) => a.show_side);
    return [...manualSide, ...promoVirtualSlides];
  }, [signage?.ads, promoVirtualSlides]);

  const broadcasts = signage?.broadcasts ?? [];
  const tickers = signage?.tickers ?? [];
  const activePromos = signage?.active_promos ?? [];
  const slideMs = Math.max(2000, (signage?.idle_interval_sec ?? 6) * 1000);

  const currentIdleAd = idleAds.length > 0 ? idleAds[idleIdx % idleAds.length] : null;
  const currentIdleMedia = useMemo(
    () =>
      parseCFDMedia(currentIdleAd?.media_url, {
        muted: true, // Always start muted for guaranteed autoplay; live unmute handled via state/postMessage
        loop: idleAds.length <= 1,
        controls: false,
      }),
    [currentIdleAd?.media_url, idleAds.length],
  );
  const currentIdleIsStream =
    currentIdleMedia.kind === 'video' ||
    currentIdleMedia.kind === 'youtube' ||
    currentIdleMedia.kind === 'youtube_playlist' ||
    currentIdleMedia.kind === 'vimeo' ||
    currentIdleMedia.kind === 'iframe';

  const advanceIdle = useCallback(
    (delta = 1) => {
      if (idleAds.length <= 1) return;
      setIdleIdx((i) => (i + delta + idleAds.length) % idleAds.length);
    },
    [idleAds.length],
  );

  // Preload next image slide for zero-flicker transition
  useEffect(() => {
    if (idleAds.length <= 1) return;
    const nextAd = idleAds[(idleIdx + 1) % idleAds.length];
    const parsed = parseCFDMedia(nextAd?.media_url);
    if (parsed.kind === 'image' && parsed.rawUrl) {
      const img = new Image();
      img.src = resolveCachedCFDUrl(parsed.rawUrl, cachedMediaMap);
    }
  }, [idleAds, idleIdx, cachedMediaMap]);

  // Rotate idle image slides automatically (native videos advance via onEnded, YouTube via postMessage ENDED)
  useEffect(() => {
    if (idleAds.length <= 1) return;
    if (
      currentIdleMedia.kind === 'video' ||
      currentIdleMedia.kind === 'youtube' ||
      currentIdleMedia.kind === 'youtube_playlist'
    ) {
      return;
    }
    // For Vimeo/Google Drive embeds without ended event, rotate after max(slideMs, 45s)
    const duration = currentIdleMedia.kind === 'image' ? slideMs : Math.max(slideMs, 45_000);
    const t = window.setInterval(() => advanceIdle(1), duration);
    return () => window.clearInterval(t);
  }, [idleAds.length, slideMs, currentIdleMedia.kind, advanceIdle]);

  // Listen to YouTube IFrame API postMessage events so multi-slide playlists auto-advance when a YouTube video ends
  useEffect(() => {
    if (currentIdleMedia.kind !== 'youtube' && currentIdleMedia.kind !== 'youtube_playlist') return;
    const onMessage = (event: MessageEvent) => {
      if (typeof event.origin !== 'string' || !event.origin.includes('youtube')) return;
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        const playerState =
          data?.event === 'onStateChange'
            ? data?.info
            : data?.event === 'infoDelivery'
              ? data?.info?.playerState
              : undefined;
        // YouTube YT.PlayerState.ENDED === 0
        if (playerState === 0 && idleAds.length > 1) {
          advanceIdle(1);
        }
      } catch {
        // ignore non-JSON messages
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [currentIdleMedia.kind, idleAds.length, advanceIdle]);

  // Sync mute/unmute state to active YouTube iframe without restarting playback
  useEffect(() => {
    if (currentIdleMedia.kind !== 'youtube' && currentIdleMedia.kind !== 'youtube_playlist') return;
    const win = ytIframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(JSON.stringify({ event: 'command', func: videoMuted ? 'mute' : 'unMute', args: '' }), '*');
    } catch {
      // ignore cross-origin restrictions
    }
  }, [videoMuted, currentIdleMedia.kind]);

  useEffect(() => {
    if (sideAds.length <= 1) return;
    const t = window.setInterval(() => setSideIdx((i) => (i + 1) % sideAds.length), slideMs);
    return () => window.clearInterval(t);
  }, [sideAds.length, slideMs]);

  useEffect(() => {
    if (broadcasts.length <= 1) return;
    const t = window.setInterval(() => setBcIdx((i) => (i + 1) % broadcasts.length), 7000);
    return () => window.clearInterval(t);
  }, [broadcasts.length]);

  // Auto-scroll cart list to the newest item scanned
  useEffect(() => {
    if (cart?.items?.length) {
      cartEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [cart?.items?.length]);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      ws = new WebSocket(getDisplayWSUrl(terminalId));

      ws.onopen = () => {
        if (!unmounted) setConnected(true);
      };

      ws.onclose = () => {
        if (!unmounted) {
          setConnected(false);
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };

      ws.onerror = () => {
        ws?.close();
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as DisplayWSMessage;
          switch (msg.type) {
            case 'UPDATE_CART': {
              setTxDone(null);
              const nextCart = (msg.payload as CartBroadcastPayload) ?? null;
              setCart(nextCart && nextCart.items && nextCart.items.length > 0 ? nextCart : null);
              break;
            }
            case 'SHOW_QRIS':
              setQris((msg.payload as QRISGenerateResult) ?? null);
              break;
            case 'HIDE_QRIS':
              setQris(null);
              break;
            case 'TX_DONE':
              setQris(null);
              setTxDone((msg.payload as TxDonePayload) ?? null);
              if (clearTimerRef.current) window.clearTimeout(clearTimerRef.current);
              clearTimerRef.current = window.setTimeout(() => {
                setTxDone(null);
                setCart(null);
                setCfdMember(null);
              }, 12000);
              break;
            case 'CLOSE_DISPLAY':
              if (!isEmbeddedPreview) {
                handleCloseDisplay();
              }
              break;
            case 'REFRESH_SIGNAGE':
              void loadSignage();
              break;
          }
        } catch {
          // Ignore malformed non-JSON messages
        }
      };
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (clearTimerRef.current) window.clearTimeout(clearTimerRef.current);
      ws?.close();
    };
  }, [terminalId, handleCloseDisplay, loadSignage, isEmbeddedPreview]);

  const hasItems = Boolean(cart && cart.items && cart.items.length > 0);
  const cfdPromoProgress = useMemo(() => computeCfdPromoProgress(cart as (CartBroadcastPayload & { upsell_prompts?: CFDPromoPromptItem[] }) | null), [cart]);
  const storeName = signage?.store_name || 'SYAAMIL STORE';
  const storeAddress = signage?.store_address || '';
  const logoSrc = signage?.logo_url ? resolveCachedCFDUrl(signage.logo_url, cachedMediaMap) : '';
  const showThankYouQR = signage?.show_thankyou_qr !== false;

  const thankYouQRUrl = useMemo(() => {
    if (!txDone?.kode_penjualan) return '';
    const customBase = (signage?.feedback_base_url ?? '').trim();
    if (customBase) {
      return customBase.includes('{kode}')
        ? customBase.replace('{kode}', encodeURIComponent(txDone.kode_penjualan))
        : `${customBase.replace(/\/+$/, '')}${customBase.includes('?') ? '&' : '?'}kode=${encodeURIComponent(txDone.kode_penjualan)}`;
    }
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/rate/${encodeURIComponent(txDone.kode_penjualan)}?terminal=${encodeURIComponent(terminalId)}`;
  }, [txDone?.kode_penjualan, signage?.feedback_base_url, terminalId]);

  const smartUpsellItems = useMemo(() => {
    const all = signage?.upsell_products ?? [];
    if (all.length === 0) return [];
    const inCart = new Set((cart?.items ?? []).map((i) => i.kode_produk));
    return all.filter((p) => !inCart.has(p.kode_produk)).slice(0, 3);
  }, [signage?.upsell_products, cart?.items]);

  const timeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const dateStr = now.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const currentSideAd = sideAds.length > 0 ? sideAds[sideIdx % sideAds.length] : null;
  const currentSideMedia = useMemo(
    () => parseCFDMedia(currentSideAd?.media_url, { muted: true, loop: true, controls: false }),
    [currentSideAd?.media_url],
  );
  const currentBroadcast = broadcasts.length > 0 ? broadcasts[bcIdx % broadcasts.length] : null;

  // Active Visual Signage Template (resolved automatically by schedule date or default)
  const tpl: CFDTemplateRow = useMemo(
    () =>
      signage?.active_template ?? {
        id: 0,
        template_code: 'default-retail-modern',
        template_name: 'Retail Modern Elegan',
        category: 'DEFAULT',
        layout_mode: 'split_right',
        bg_from: '#020617',
        bg_via: '#0f172a',
        bg_to: '#020617',
        accent_color: '#6366f1',
        ornament: 'none',
        greeting_badge: 'Siap Melayani Anda',
        headline: 'Selamat Datang di {store}',
        subheadline:
          'Rincian belanja, potongan promo otomatis, dan kode QRIS pembayaran Anda akan tampil real-time di layar ini.',
        ticker_override: '',
        show_clock: true,
        show_promos: true,
        show_broadcast: true,
        show_payment_badges: true,
        show_ticker: true,
        is_default: true,
        is_active: true,
      },
    [signage?.active_template],
  );

  const fmtTemplateText = (raw: string) => raw.replace(/\{store\}/gi, storeName);
  const tplHeadline = fmtTemplateText(tpl.headline || `Selamat Datang di ${storeName}`);
  const tplSubheadline = fmtTemplateText(
    tpl.subheadline ||
    'Rincian belanja, potongan promo otomatis, dan kode QRIS pembayaran Anda akan tampil real-time di layar ini.',
  );
  const tplBadge = fmtTemplateText(tpl.greeting_badge || 'Siap Melayani Anda');
  const effectiveTickers = useMemo(() => {
    const promoTickers = promoShowcases.map((ps, idx) => ({
      id: -(20000 + idx),
      message: `${ps.badge ? `[${ps.badge}] ` : ''}${ps.title}${ps.benefit_summary ? ` — ${ps.benefit_summary}` : ''}${ps.period_text ? ` (${ps.period_text})` : ''}`,
      target_level: 'ALL',
      target_id: 'PROMO_FEED',
      is_active: true,
    }));
    const override = fmtTemplateText(tpl.ticker_override || '').trim();
    if (override) {
      return [
        { id: -1, message: override, target_level: 'ALL', target_id: 'ALL', is_active: true },
        ...promoTickers,
        ...tickers,
      ];
    }
    return [...promoTickers, ...tickers];
  }, [tpl.ticker_override, tickers, promoShowcases, storeName]);

  if (displayClosed) {
    return (
      <div className="h-screen w-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-3xl border border-white/10 bg-slate-900/90 p-8 text-center space-y-5 shadow-2xl">
          <div className="h-16 w-16 rounded-2xl bg-rose-500/15 border border-rose-400/30 flex items-center justify-center mx-auto">
            <Power className="h-8 w-8 text-rose-400" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold">Customer Display Ditutup</h1>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Layar pelanggan untuk terminal <span className="font-mono text-white">{terminalId}</span> telah dinonaktifkan. Anda dapat menutup tab browser ini atau membukanya kembali kapan saja.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-1">
            <button
              type="button"
              onClick={() => setDisplayClosed(false)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 text-xs font-bold"
            >
              <Monitor className="h-4 w-4" /> Buka Kembali Display
            </button>
            <button
              type="button"
              onClick={() => navigate('/pos')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 px-4 py-2.5 text-xs font-semibold"
            >
              Kembali ke Kasir POS
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="h-screen w-screen overflow-hidden text-white flex flex-col select-none relative"
      style={{
        backgroundImage: `linear-gradient(135deg, ${tpl.bg_from} 0%, ${tpl.bg_via} 52%, ${tpl.bg_to} 100%)`,
      }}
    >
      {/* Ambient Theme Glow + Seasonal Ornaments */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute -top-32 -left-32 h-96 w-96 rounded-full blur-3xl opacity-25"
          style={{ backgroundColor: tpl.accent_color }}
        />
        <div
          className="absolute -bottom-32 -right-32 h-96 w-96 rounded-full blur-3xl opacity-20"
          style={{ backgroundColor: tpl.accent_color }}
        />
      </div>
      <CFDTemplateOrnaments ornament={tpl.ornament} accentColor={tpl.accent_color} />

      {/* Header */}
      <header className="relative z-10 px-6 lg:px-8 py-3.5 border-b border-white/10 bg-slate-950/60 backdrop-blur-md flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3.5 min-w-0">
          {logoSrc ? (
            <div className="h-11 px-2.5 rounded-xl bg-white/95 flex items-center justify-center shadow-lg shrink-0">
              <img src={logoSrc} alt={storeName} className="max-h-8 max-w-[110px] object-contain" />
            </div>
          ) : (
            <div
              className="h-11 w-11 rounded-2xl flex items-center justify-center shadow-lg shrink-0"
              style={{ backgroundColor: tpl.accent_color }}
            >
              <Store className="h-6 w-6 text-white" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-lg lg:text-xl font-extrabold tracking-tight truncate">{storeName}</h1>
              {signage?.active_schedule_name && (
                <span
                  className="hidden md:inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold border border-white/20 text-white shrink-0"
                  style={{ backgroundColor: `${tpl.accent_color}33` }}
                >
                  <Calendar className="h-3 w-3" /> {signage.active_schedule_name}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-300/80 truncate">
              {storeAddress || `Customer Facing Display • Terminal ${terminalId}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {tpl.show_clock && (
            <div className="hidden sm:flex flex-col items-end leading-tight pr-1">
              <span className="text-base font-extrabold font-mono tabular-nums tracking-wide text-white">{timeStr}</span>
              <span className="text-[11px] text-slate-300/80">{dateStr}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setVideoMuted((m) => !m)}
            title={videoMuted ? 'Aktifkan Suara Video Promo' : 'Bisukan Suara Video Promo'}
            className="p-2 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-slate-300 transition"
          >
            {videoMuted ? <VolumeX className="h-4 w-4 text-slate-400" /> : <Volume2 className="h-4 w-4 text-emerald-400" />}
          </button>

          <button
            type="button"
            onClick={() => {
              if (!document.fullscreenElement) {
                void enterDisplayFullscreen();
              } else {
                void document.exitFullscreen().catch(() => { });
              }
            }}
            title={isFullscreen ? 'Keluar Layar Penuh' : 'Mode Layar Penuh (F11 / Kiosk)'}
            className="p-2 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-slate-300 transition"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4 text-amber-400" /> : <Maximize2 className="h-4 w-4" />}
          </button>

          {cachedMediaCount > 0 && (
            <div
              title={`${cachedMediaCount} media lokal tersimpan di Offline Cache browser`}
              className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[10px] font-bold bg-white/10 text-slate-200 border border-white/15"
            >
              <HardDriveDownload className="h-3 w-3" />
              <span>Cache ({cachedMediaCount})</span>
            </div>
          )}

          <div
            className={`px-3 py-1.5 rounded-full text-[11px] font-bold flex items-center gap-1.5 ${connected
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
              }`}
          >
            {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            <span className="hidden md:inline">{connected ? 'Online' : 'Reconnecting...'}</span>
          </div>

          {!isEmbeddedPreview && !isTvMode && (
            <button
              type="button"
              onClick={handleCloseDisplay}
              title="Tutup Customer Display (Alt+W)"
              className="p-2 rounded-xl bg-rose-500/15 border border-rose-400/30 hover:bg-rose-600 text-rose-300 hover:text-white transition"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 flex items-center justify-center p-5 lg:p-7 overflow-hidden">
        {txDone ? (
          /* THANK YOU, CHANGE & QR E-RECEIPT / RATING SCREEN */
          <div className="max-w-4xl w-full rounded-3xl bg-gradient-to-br from-emerald-900/70 via-slate-900 to-slate-950 border border-emerald-500/30 p-8 lg:p-10 shadow-2xl grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
            <div className={`${showThankYouQR && thankYouQRUrl ? 'md:col-span-8 text-center md:text-left' : 'md:col-span-12 text-center'} space-y-5`}>
              <div className={`flex items-center gap-4 ${showThankYouQR && thankYouQRUrl ? 'justify-center md:justify-start' : 'justify-center flex-col'}`}>
                <div className="h-16 w-16 rounded-full bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="h-10 w-10 text-emerald-400" />
                </div>
                <div>
                  <h2 className="text-3xl lg:text-4xl font-extrabold tracking-tight">Terima Kasih!</h2>
                  <p className="text-slate-300 mt-1 font-mono text-sm">Faktur: {txDone.kode_penjualan}</p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3 bg-slate-950/70 border border-white/10 rounded-2xl p-5 tabular-nums text-center">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-slate-400">Total Belanja</div>
                  <div className="text-lg lg:text-xl font-bold mt-1">{formatCurrency(txDone.grand_total)}</div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-slate-400">Dibayar</div>
                  <div className="text-lg lg:text-xl font-bold mt-1">{formatCurrency(txDone.uang)}</div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-emerald-400">Kembalian</div>
                  <div className="text-2xl lg:text-3xl font-extrabold text-emerald-300 mt-0.5">
                    {formatCurrency(txDone.kembalian)}
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-400">Sampai jumpa kembali di {storeName}</p>
            </div>

            {showThankYouQR && thankYouQRUrl && (
              <div className="md:col-span-4 rounded-2xl bg-slate-950/80 border border-white/15 p-5 flex flex-col items-center text-center space-y-3">
                <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-300">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                  Struk Digital &amp; Rating
                </div>
                <div className="rounded-2xl bg-white p-3 shadow-lg">
                  <QRCodeSVG value={thankYouQRUrl} size={156} level="M" />
                </div>
                <p className="text-[11px] text-slate-300 leading-snug">
                  Scan QR dengan kamera HP untuk melihat <strong>E-Receipt</strong> &amp; beri penilaian layanan kami.
                </p>
              </div>
            )}
          </div>
        ) : !hasItems ? (
          /* STANDBY / IDLE MODE — TEMPLATE-DRIVEN DIGITAL SIGNAGE SHOWCASE */
          currentIdleAd && tpl.layout_mode === 'cinema_full' ? (
            /* LAYOUT: CINEMA FULLSCREEN STAGE */
            <div className="group w-full h-full relative rounded-3xl border border-white/15 bg-slate-950/80 overflow-hidden shadow-2xl flex items-center justify-center">
              {currentIdleMedia.kind === 'video' ? (
                <video
                  key={`${currentIdleAd.id}-${currentIdleAd.media_url}`}
                  src={resolveCachedCFDUrl(currentIdleAd.media_url, cachedMediaMap)}
                  muted={videoMuted}
                  autoPlay
                  loop={idleAds.length <= 1}
                  playsInline
                  onEnded={() => advanceIdle(1)}
                  onError={() => advanceIdle(1)}
                  className="w-full h-full object-contain bg-black"
                />
              ) : currentIdleMedia.kind === 'youtube' ||
                currentIdleMedia.kind === 'youtube_playlist' ||
                currentIdleMedia.kind === 'vimeo' ||
                currentIdleMedia.kind === 'iframe' ? (
                <iframe
                  ref={ytIframeRef}
                  key={`${currentIdleAd.id}-${currentIdleMedia.embedUrl}`}
                  src={currentIdleMedia.embedUrl}
                  title={currentIdleAd.slot_name}
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                  referrerPolicy="strict-origin-when-cross-origin"
                  onLoad={() => {
                    if (currentIdleMedia.kind === 'youtube' || currentIdleMedia.kind === 'youtube_playlist') {
                      try {
                        ytIframeRef.current?.contentWindow?.postMessage(
                          JSON.stringify({ event: 'listening', id: currentIdleAd.id }),
                          '*',
                        );
                        if (!videoMuted) {
                          ytIframeRef.current?.contentWindow?.postMessage(
                            JSON.stringify({ event: 'command', func: 'unMute', args: '' }),
                            '*',
                          );
                        }
                      } catch {
                        // ignore
                      }
                    }
                  }}
                  className="w-full h-full border-0 bg-black"
                />
              ) : (() => {
                const idleFit = parseMediaFitMode(currentIdleAd.media_url, 'contain');
                const idleSrc = resolveCachedCFDUrl(currentIdleAd.media_url, cachedMediaMap);
                return (
                  <>
                    {idleFit === 'contain' && (
                      <img
                        src={idleSrc}
                        alt=""
                        aria-hidden="true"
                        className="absolute inset-0 w-full h-full object-cover opacity-30 blur-2xl scale-110"
                      />
                    )}
                    <img
                      key={currentIdleAd.id}
                      src={idleSrc}
                      alt={currentIdleAd.slot_name}
                      className={`relative z-10 w-full h-full ${mediaFitClassName(idleFit)} ${idleFit === 'contain' ? 'p-4' : ''}`}
                    />
                  </>
                );
              })()}

              {/* Top Floating Greeting Overlay */}
              <div className="absolute top-4 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
                <div className="inline-flex items-center gap-2 rounded-2xl bg-slate-950/75 backdrop-blur-md border border-white/15 px-4 py-2 shadow-lg">
                  <Sparkles className="h-4 w-4 shrink-0" style={{ color: tpl.accent_color }} />
                  <span className="text-xs font-extrabold uppercase tracking-wider text-white">{tplBadge}</span>
                  <span className="text-xs text-slate-300">• {tplHeadline}</span>
                </div>
                {tpl.show_broadcast && currentBroadcast && (
                  <div className="inline-flex items-center gap-2 rounded-2xl bg-amber-500/20 backdrop-blur-md border border-amber-400/40 px-4 py-2 text-xs font-bold text-amber-100 shadow-lg max-w-md truncate">
                    <Megaphone className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                    <span className="truncate">{currentBroadcast.message_text}</span>
                  </div>
                )}
              </div>

              {idleAds.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => advanceIdle(-1)}
                    className="opacity-0 group-hover:opacity-100 transition absolute left-3 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-slate-950/75 hover:bg-slate-900 border border-white/15 text-white shadow-lg"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => advanceIdle(1)}
                    className="opacity-0 group-hover:opacity-100 transition absolute right-3 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-slate-950/75 hover:bg-slate-900 border border-white/15 text-white shadow-lg"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}

              <div className="absolute bottom-4 inset-x-4 z-20 flex items-center justify-between gap-3 pointer-events-none">
                <div className="inline-flex items-center gap-2 rounded-2xl bg-slate-950/80 backdrop-blur-md border border-white/15 px-4 py-2 shadow-lg max-w-[70%]">
                  {currentIdleIsStream ? (
                    <PlayCircle className="h-4 w-4 text-rose-400 shrink-0" />
                  ) : (
                    <Sparkles className="h-4 w-4 shrink-0" style={{ color: tpl.accent_color }} />
                  )}
                  <span className="text-sm font-bold text-white truncate">{currentIdleAd.slot_name}</span>
                </div>
                {idleAds.length > 1 && (
                  <div className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-slate-950/75 backdrop-blur px-3 py-1.5 border border-white/10">
                    {idleAds.map((ad, idx) => (
                      <button
                        type="button"
                        key={ad.id}
                        onClick={() => setIdleIdx(idx)}
                        className={`h-2 rounded-full transition-all ${idx === idleIdx % idleAds.length ? 'w-6 bg-white' : 'w-2 bg-white/35 hover:bg-white/60'
                          }`}
                        style={idx === idleIdx % idleAds.length ? { backgroundColor: tpl.accent_color } : undefined}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : currentIdleAd && tpl.layout_mode !== 'spotlight_center' ? (
            /* LAYOUT: SPLIT_RIGHT (Media Left, Info Right) OR SPLIT_LEFT (Info Left, Media Right) */
            <div className="w-full h-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Main Cinematic Promo Stage (8 cols) */}
              <div
                className={`group lg:col-span-8 ${tpl.layout_mode === 'split_left' ? 'lg:order-2' : 'lg:order-1'
                  } relative rounded-3xl border border-white/15 bg-slate-950/70 overflow-hidden shadow-2xl flex items-center justify-center`}
              >
                {currentIdleAd.promoShowcase && !currentIdleAd.media_url ? (
                  <div
                    key={currentIdleAd.id}
                    className="w-full h-full flex flex-col justify-between p-8 lg:p-12 bg-gradient-to-br from-indigo-950 via-slate-900 to-emerald-950 text-white relative overflow-hidden"
                  >
                    <div
                      className="absolute -right-24 -top-24 w-96 h-96 rounded-full blur-3xl opacity-25 pointer-events-none"
                      style={{ backgroundColor: tpl.accent_color }}
                    />
                    <div className="relative z-10 flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                        <Sparkles className="h-4 w-4" />
                        {currentIdleAd.promoShowcase.badge || currentIdleAd.promoShowcase.source_type}
                      </span>
                      {currentIdleAd.promoShowcase.period_text && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3.5 py-1 text-xs font-bold text-slate-200">
                          <Calendar className="h-3.5 w-3.5 text-indigo-300" />
                          {currentIdleAd.promoShowcase.period_text}
                        </span>
                      )}
                    </div>
                    <div className="relative z-10 my-auto py-4 space-y-4">
                      <h3 className="text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight">
                        {currentIdleAd.promoShowcase.title}
                      </h3>
                      {currentIdleAd.promoShowcase.benefit_summary && (
                        <div className="inline-flex items-center gap-2 rounded-2xl bg-amber-400/20 border border-amber-300/40 px-5 py-2.5 text-lg lg:text-xl font-extrabold text-amber-200">
                          <Tag className="h-5 w-5" />
                          {currentIdleAd.promoShowcase.benefit_summary}
                        </div>
                      )}
                      {currentIdleAd.promoShowcase.summary && (
                        <p className="text-base lg:text-lg text-slate-200/90 max-w-2xl leading-relaxed">
                          {currentIdleAd.promoShowcase.summary}
                        </p>
                      )}
                    </div>
                    <div className="relative z-10 pb-10 flex items-center gap-2 text-xs font-bold text-emerald-300">
                      <Gift className="h-4 w-4" />
                      {currentIdleAd.promoShowcase.cta_label || 'Tanyakan Promo Ini ke Kasir'}
                    </div>
                  </div>
                ) : currentIdleMedia.kind === 'video' ? (
                  <video
                    key={`${currentIdleAd.id}-${currentIdleAd.media_url}`}
                    src={resolveCachedCFDUrl(currentIdleAd.media_url, cachedMediaMap)}
                    muted={videoMuted}
                    autoPlay
                    loop={idleAds.length <= 1}
                    playsInline
                    onEnded={() => advanceIdle(1)}
                    onError={() => advanceIdle(1)}
                    className="w-full h-full object-contain bg-black"
                  />
                ) : currentIdleMedia.kind === 'youtube' ||
                  currentIdleMedia.kind === 'youtube_playlist' ||
                  currentIdleMedia.kind === 'vimeo' ||
                  currentIdleMedia.kind === 'iframe' ? (
                  <iframe
                    ref={ytIframeRef}
                    key={`${currentIdleAd.id}-${currentIdleMedia.embedUrl}`}
                    src={currentIdleMedia.embedUrl}
                    title={currentIdleAd.slot_name}
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                    referrerPolicy="strict-origin-when-cross-origin"
                    onLoad={() => {
                      if (currentIdleMedia.kind === 'youtube' || currentIdleMedia.kind === 'youtube_playlist') {
                        try {
                          ytIframeRef.current?.contentWindow?.postMessage(
                            JSON.stringify({ event: 'listening', id: currentIdleAd.id }),
                            '*',
                          );
                          if (!videoMuted) {
                            ytIframeRef.current?.contentWindow?.postMessage(
                              JSON.stringify({ event: 'command', func: 'unMute', args: '' }),
                              '*',
                            );
                          }
                        } catch {
                          // ignore
                        }
                      }
                    }}
                    className="w-full h-full border-0 bg-black"
                  />
                ) : (() => {
                  const splitFit = parseMediaFitMode(currentIdleAd.media_url, 'contain');
                  const splitSrc = resolveCachedCFDUrl(currentIdleAd.media_url, cachedMediaMap);
                  return (
                    <>
                      {splitFit === 'contain' && (
                        <img
                          src={splitSrc}
                          alt=""
                          aria-hidden="true"
                          className="absolute inset-0 w-full h-full object-cover opacity-25 blur-2xl scale-110"
                        />
                      )}
                      <img
                        key={currentIdleAd.id}
                        src={splitSrc}
                        alt={currentIdleAd.slot_name}
                        className={`relative z-10 w-full h-full ${mediaFitClassName(splitFit)} ${splitFit === 'contain' ? 'p-3' : ''} transition-all duration-700`}
                      />
                    </>
                  );
                })()}

                {idleAds.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => advanceIdle(-1)}
                      title="Slide Sebelumnya"
                      className="opacity-0 group-hover:opacity-100 transition absolute left-3 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-slate-950/75 hover:bg-slate-900 border border-white/15 text-white shadow-lg"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => advanceIdle(1)}
                      title="Slide Berikutnya"
                      className="opacity-0 group-hover:opacity-100 transition absolute right-3 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-slate-950/75 hover:bg-slate-900 border border-white/15 text-white shadow-lg"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                  </>
                )}

                <div className="absolute bottom-4 inset-x-4 z-20 flex items-center justify-between gap-3 pointer-events-none">
                  <div className="inline-flex items-center gap-2 rounded-2xl bg-slate-950/80 backdrop-blur-md border border-white/15 px-4 py-2 shadow-lg max-w-[75%]">
                    {currentIdleIsStream ? (
                      <PlayCircle className="h-4 w-4 text-rose-400 shrink-0" />
                    ) : (
                      <Sparkles className="h-4 w-4 shrink-0" style={{ color: tpl.accent_color }} />
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">{currentIdleAd.slot_name}</div>
                      {currentIdleAd.promoShowcase && (
                        <div className="text-[11px] text-emerald-300 font-semibold truncate">
                          {[currentIdleAd.promoShowcase.benefit_summary, currentIdleAd.promoShowcase.period_text]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </div>
                    {currentIdleIsStream && (
                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-white/10 text-slate-200 shrink-0">
                        {currentIdleMedia.label}
                      </span>
                    )}
                  </div>
                  {idleAds.length > 1 && (
                    <div className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-slate-950/75 backdrop-blur px-3 py-1.5 border border-white/10">
                      {idleAds.map((ad, idx) => (
                        <button
                          type="button"
                          key={ad.id}
                          onClick={() => setIdleIdx(idx)}
                          title={ad.slot_name}
                          className={`h-2 rounded-full transition-all ${idx === idleIdx % idleAds.length ? 'w-6' : 'w-2 bg-white/30 hover:bg-white/60'
                            }`}
                          style={idx === idleIdx % idleAds.length ? { backgroundColor: tpl.accent_color } : undefined}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Thematic Welcome & Info Sidebar (4 cols) */}
              <div
                className={`lg:col-span-4 ${tpl.layout_mode === 'split_left' ? 'lg:order-1' : 'lg:order-2'
                  } flex flex-col justify-between gap-4 rounded-3xl border border-white/15 bg-slate-950/65 backdrop-blur-md p-6 shadow-2xl`}
              >
                <div className="space-y-4">
                  <div
                    className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-xs font-bold"
                    style={{
                      backgroundColor: `${tpl.accent_color}22`,
                      borderColor: `${tpl.accent_color}55`,
                      color: tpl.accent_color,
                    }}
                  >
                    <Clock className="h-3.5 w-3.5" /> {tplBadge}
                  </div>
                  <div>
                    <h2 className="text-3xl font-extrabold tracking-tight leading-tight text-white">
                      {tplHeadline}
                    </h2>
                    <p className="text-sm text-slate-300/85 mt-2 leading-relaxed">{tplSubheadline}</p>
                  </div>

                  {tpl.show_broadcast && currentBroadcast && (
                    <div className="rounded-2xl bg-amber-500/10 border border-amber-400/30 p-4 space-y-1.5">
                      <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-300">
                        <Megaphone className="h-3.5 w-3.5" /> Info &amp; Pengumuman
                      </div>
                      <p className="text-sm font-semibold text-amber-100 leading-snug">
                        {currentBroadcast.message_text}
                      </p>
                    </div>
                  )}

                  {tpl.show_promos && activePromos.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300/80 flex items-center gap-1.5">
                        <Tag className="h-3.5 w-3.5 text-emerald-400" /> Program Promo Aktif
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {activePromos.slice(0, 4).map((promo) => (
                          <span
                            key={promo}
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/15 border border-emerald-500/25 px-3 py-1.5 text-xs font-bold text-emerald-300"
                          >
                            <Sparkles className="h-3 w-3" /> {promo}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {tpl.show_payment_badges && (
                  <div className="pt-4 border-t border-white/10 space-y-2">
                    <div className="text-[10px] uppercase tracking-wider text-slate-300/75 font-semibold">
                      Metode Pembayaran Tersedia
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[11px] font-bold">
                      <div className="rounded-xl bg-white/5 border border-white/10 px-2.5 py-2 flex items-center justify-center gap-1.5 text-indigo-300">
                        <QrCode className="h-3.5 w-3.5" /> QRIS
                      </div>
                      <div className="rounded-xl bg-white/5 border border-white/10 px-2.5 py-2 flex items-center justify-center gap-1.5 text-emerald-300">
                        <Wallet className="h-3.5 w-3.5" /> Tunai
                      </div>
                      <div className="rounded-xl bg-white/5 border border-white/10 px-2.5 py-2 flex items-center justify-center gap-1.5 text-sky-300">
                        <CreditCard className="h-3.5 w-3.5" /> Kartu
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* LAYOUT: SPOTLIGHT CENTER (Festive / Seasonal Hero Showcase or Zero-Asset Branded Welcome) */
            <div className="w-full max-w-6xl rounded-3xl border border-white/15 bg-slate-950/55 backdrop-blur-md p-8 lg:p-12 shadow-2xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-5 text-center lg:text-left">
                {logoSrc && (
                  <div className="inline-flex rounded-2xl bg-white p-3 shadow-lg">
                    <img src={logoSrc} alt={storeName} className="max-h-14 max-w-[180px] object-contain" />
                  </div>
                )}
                <div>
                  <div
                    className="inline-flex items-center gap-2 rounded-full border px-4 py-1 text-xs font-bold mb-3"
                    style={{
                      backgroundColor: `${tpl.accent_color}22`,
                      borderColor: `${tpl.accent_color}55`,
                      color: tpl.accent_color,
                    }}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" /> {tplBadge}
                  </div>
                  <h2 className="text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight text-white">
                    {tplHeadline}
                  </h2>
                  <p className="text-slate-200/85 text-base mt-3 leading-relaxed">{tplSubheadline}</p>
                </div>

                {tpl.show_broadcast && currentBroadcast && (
                  <div className="rounded-2xl bg-amber-500/15 border border-amber-400/30 px-5 py-3.5 flex items-center gap-3 text-left">
                    <Megaphone className="h-5 w-5 text-amber-400 shrink-0" />
                    <span className="text-sm font-semibold text-amber-100">{currentBroadcast.message_text}</span>
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 space-y-4">
                {currentIdleAd && currentIdleMedia.kind === 'image' && (() => {
                  const spotFit = parseMediaFitMode(currentIdleAd.media_url, 'contain');
                  return (
                    <div className="rounded-2xl overflow-hidden border border-white/15 bg-slate-950/70 h-44 flex items-center justify-center shadow-lg">
                      <img
                        src={resolveCachedCFDUrl(currentIdleAd.media_url, cachedMediaMap)}
                        alt={currentIdleAd.slot_name}
                        className={`w-full h-full ${mediaFitClassName(spotFit)} ${spotFit === 'contain' ? 'p-2' : ''}`}
                      />
                    </div>
                  );
                })()}

                {tpl.show_clock && (
                  <div className="rounded-3xl bg-slate-950/75 border border-white/15 p-6 text-center space-y-1">
                    <div className="text-5xl font-extrabold font-mono tabular-nums tracking-tight text-white">
                      {now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                    </div>
                    <div className="text-xs font-semibold" style={{ color: tpl.accent_color }}>
                      {dateStr}
                    </div>
                  </div>
                )}

                {tpl.show_promos && activePromos.length > 0 && (
                  <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 p-4 space-y-2">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5" /> Promo Berlangsung
                    </div>
                    <ul className="space-y-1 text-sm font-semibold text-emerald-100">
                      {activePromos.slice(0, 4).map((p) => (
                        <li key={p} className="flex items-center gap-2">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> {p}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {tpl.show_payment_badges && (
                  <div className="grid grid-cols-3 gap-2 text-xs font-bold">
                    <div className="rounded-xl bg-white/5 border border-white/10 py-2.5 flex items-center justify-center gap-1.5 text-indigo-300">
                      <QrCode className="h-4 w-4" /> QRIS
                    </div>
                    <div className="rounded-xl bg-white/5 border border-white/10 py-2.5 flex items-center justify-center gap-1.5 text-emerald-300">
                      <Wallet className="h-4 w-4" /> Tunai
                    </div>
                    <div className="rounded-xl bg-white/5 border border-white/10 py-2.5 flex items-center justify-center gap-1.5 text-sky-300">
                      <CreditCard className="h-4 w-4" /> Debit/Kredit
                    </div>
                  </div>
                )}
              </div>
            </div>
          )
        ) : (
          /* ACTIVE TRANSACTION MODE — SPLIT SCREEN */
          <div className="w-full h-full max-w-7xl grid grid-cols-1 lg:grid-cols-12 [@media(orientation:portrait)]:grid-cols-1 gap-4 sm:gap-6 items-stretch overflow-y-auto lg:overflow-hidden">
            {/* Itemized List */}
            <div className="lg:col-span-8 bg-slate-900/90 border border-white/10 rounded-3xl overflow-hidden shadow-2xl flex flex-col">
              <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between text-xs uppercase tracking-wider text-slate-400 font-bold shrink-0">
                <span>Daftar Belanja Anda</span>
                <span>{cart?.items.length ?? 0} Baris Item</span>
              </div>
              <div className="divide-y divide-white/5 flex-1 overflow-y-auto tabular-nums">
                {cart?.items.map((item) => (
                  <div
                    key={`${item.seq}-${item.kode_produk}-${item.is_promo_bonus ? 'b' : 'p'}`}
                    className={`px-6 py-4 flex items-center justify-between gap-4 ${item.is_promo_bonus ? 'bg-emerald-950/50' : ''
                      }`}
                  >
                    <div className="min-w-0">
                      <div className="text-lg font-semibold flex items-center gap-2 flex-wrap">
                        <span>{item.nama_produk}</span>
                        {item.is_promo_bonus && (
                          <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-500 text-slate-950">
                            <Gift className="h-3.5 w-3.5" /> {item.promo_label || 'GRATIS'}
                          </span>
                        )}
                      </div>
                      <div className="text-sm text-slate-400 mt-0.5">
                        {item.qty} × {formatCurrency(item.harga)}
                        {item.diskon_persen > 0 && !item.is_promo_bonus && (
                          <span className="ml-2 text-emerald-400 font-semibold">Diskon {item.diskon_persen}%</span>
                        )}
                      </div>
                    </div>
                    <div className="text-xl font-extrabold shrink-0">{formatCurrency(item.total)}</div>
                  </div>
                ))}
                <div ref={cartEndRef} />
              </div>

              {/* Smart Upsell / Promo Recommendations Strip */}
              {smartUpsellItems.length > 0 && (
                <div className="border-t border-white/10 bg-indigo-950/40 px-5 py-3 shrink-0 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                    <Sparkles className="h-3.5 w-3.5" /> Rekomendasi &amp; Promo Spesial Hari Ini
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {smartUpsellItems.map((up) => (
                      <div
                        key={up.kode_produk}
                        className="rounded-xl bg-slate-950/75 border border-white/10 px-3 py-2 flex items-center gap-2.5 min-w-0"
                      >
                        {up.image_url ? (
                          <img
                            src={resolveCachedCFDUrl(up.image_url, cachedMediaMap)}
                            alt={up.nama_produk}
                            className="h-10 w-10 rounded-lg object-cover bg-white/5 shrink-0"
                          />
                        ) : (
                          <div className="h-10 w-10 rounded-lg bg-indigo-500/20 flex items-center justify-center shrink-0">
                            <Tag className="h-4 w-4 text-indigo-300" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-white truncate">{up.nama_produk}</div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="text-xs font-extrabold text-emerald-300 tabular-nums">
                              {formatCurrency(up.harga)}
                            </span>
                            {up.promo_badge && (
                              <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 shrink-0">
                                {up.promo_badge}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right Panel: Totals + Side Promo */}
            <div className="lg:col-span-4 flex flex-col justify-between gap-4">
              {cfdMember && cfdMember.nama_customer && (
                <div className="rounded-3xl bg-gradient-to-r from-indigo-950/90 via-slate-900 to-indigo-950/80 border border-indigo-400/30 px-5 py-4 shadow-xl flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                      Pelanggan Member
                    </div>
                    <div className="text-lg font-extrabold text-white truncate mt-0.5">
                      {cfdMember.nama_customer}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1.5">
                      {cfdMember.tier_name && (
                        <span className="inline-flex items-center rounded-full bg-amber-400/20 border border-amber-300/40 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-200">
                          Tier: {cfdMember.tier_name}
                        </span>
                      )}
                      {cfdMember.kode_customer && (
                        <span className="text-[11px] font-mono text-slate-400">
                          {cfdMember.kode_customer}
                        </span>
                      )}
                    </div>
                  </div>
                  {typeof cfdMember.points === 'number' && (
                    <div className="rounded-2xl bg-slate-950/80 border border-white/10 px-3.5 py-2.5 text-right shrink-0 tabular-nums">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Poin Loyalitas
                      </div>
                      <div className="text-xl font-extrabold text-emerald-300 mt-0.5">
                        {cfdMember.points.toLocaleString('id-ID')}
                      </div>
                    </div>
                  )}
                </div>
              )}
              <div className="bg-slate-900/95 border border-white/10 rounded-3xl p-7 space-y-4 shadow-2xl tabular-nums">
                <div className="flex justify-between text-slate-300">
                  <span>Subtotal</span>
                  <span className="font-semibold">{formatCurrency(cart?.subtotal ?? 0)}</span>
                </div>
                {(cart?.total_discount ?? 0) > 0 && (
                  <div className="flex justify-between text-emerald-400">
                    <span>Diskon</span>
                    <span className="font-semibold">-{formatCurrency(cart?.total_discount ?? 0)}</span>
                  </div>
                )}
                {(cart?.tax_amount ?? 0) > 0 && (
                  <div className="flex justify-between text-slate-300">
                    <span>Pajak</span>
                    <span>{formatCurrency(cart?.tax_amount ?? 0)}</span>
                  </div>
                )}
                <div className="border-t border-white/10 pt-5">
                  <div className="text-xs uppercase tracking-wider text-slate-400 font-bold">Total Pembayaran</div>
                  <div className="text-5xl font-extrabold text-white mt-2">
                    {formatCurrency(cart?.grand_total ?? 0)}
                  </div>
                </div>
                {(cart?.total_saved ?? 0) > 0 && (
                  <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/30 px-4 py-3 flex items-center gap-2 text-emerald-300 text-sm font-bold">
                    <Sparkles className="h-5 w-5 shrink-0" />
                    Anda hemat {formatCurrency(cart?.total_saved ?? 0)}!
                  </div>
                )}
                {cfdPromoProgress && (
                  <div
                    className={`rounded-2xl border p-4 space-y-2 transition-all ${
                      cfdPromoProgress.isBonusUnlocked
                        ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-100'
                        : 'bg-indigo-500/10 border-indigo-400/30 text-indigo-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-extrabold">
                      <span className="inline-flex items-center gap-1.5 truncate">
                        {cfdPromoProgress.isBonusUnlocked ? (
                          <Gift className="h-4 w-4 text-emerald-300 shrink-0" />
                        ) : (
                          <Sparkles className="h-4 w-4 text-amber-300 shrink-0" />
                        )}
                        <span className="truncate">{cfdPromoProgress.label}</span>
                      </span>
                      <span className="font-mono tabular-nums shrink-0 text-white">
                        {cfdPromoProgress.percent}%
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-950/75 border border-white/10">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          cfdPromoProgress.isBonusUnlocked
                            ? 'bg-gradient-to-r from-emerald-400 to-teal-300'
                            : 'bg-gradient-to-r from-indigo-500 via-sky-400 to-emerald-400'
                        }`}
                        style={{ width: `${cfdPromoProgress.percent}%` }}
                      />
                    </div>
                    <p className="text-[11px] leading-snug text-slate-200/90">
                      {cfdPromoProgress.detail}
                    </p>
                  </div>
                )}
              </div>

              {currentSideAd && (
                <div className="flex-1 min-h-[150px] rounded-3xl border border-white/10 bg-slate-900/90 overflow-hidden shadow-xl flex flex-col">
                  <div className="flex-1 relative bg-slate-950 flex items-center justify-center overflow-hidden">
                    {currentSideAd.promoShowcase && !currentSideAd.media_url ? (
                      <div className="w-full h-full p-4 flex flex-col justify-center gap-2 bg-gradient-to-br from-indigo-950 via-slate-900 to-emerald-950 text-left">
                        <span className="inline-flex self-start items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-emerald-300">
                          <Sparkles className="h-3 w-3" />
                          {currentSideAd.promoShowcase.badge || currentSideAd.promoShowcase.source_type}
                        </span>
                        <div className="text-sm font-extrabold text-white leading-snug line-clamp-2">
                          {currentSideAd.promoShowcase.title}
                        </div>
                        {currentSideAd.promoShowcase.benefit_summary && (
                          <div className="text-xs font-bold text-amber-300">
                            {currentSideAd.promoShowcase.benefit_summary}
                          </div>
                        )}
                        {currentSideAd.promoShowcase.period_text && (
                          <div className="text-[10px] text-slate-300/80">
                            {currentSideAd.promoShowcase.period_text}
                          </div>
                        )}
                      </div>
                    ) : currentSideMedia.kind === 'video' ? (
                      <video
                        key={currentSideAd.id}
                        src={resolveCachedCFDUrl(currentSideAd.media_url, cachedMediaMap)}
                        muted
                        autoPlay
                        loop
                        playsInline
                        className="w-full h-full object-contain"
                      />
                    ) : currentSideMedia.kind === 'youtube' ||
                      currentSideMedia.kind === 'youtube_playlist' ||
                      currentSideMedia.kind === 'vimeo' ||
                      currentSideMedia.kind === 'iframe' ? (
                      <iframe
                        key={`${currentSideAd.id}-${currentSideMedia.embedUrl}`}
                        src={currentSideMedia.embedUrl}
                        title={currentSideAd.slot_name}
                        allow="autoplay; encrypted-media; picture-in-picture"
                        referrerPolicy="strict-origin-when-cross-origin"
                        className="w-full h-full border-0 bg-black pointer-events-none"
                      />
                    ) : (() => {
                      const sideFit = parseMediaFitMode(currentSideAd.media_url, 'contain');
                      return (
                        <img
                          src={resolveCachedCFDUrl(currentSideAd.media_url, cachedMediaMap)}
                          alt={currentSideAd.slot_name}
                          className={`w-full h-full ${mediaFitClassName(sideFit)} ${sideFit === 'contain' ? 'p-2' : ''}`}
                        />
                      );
                    })()}
                  </div>
                  <div className="px-4 py-2 bg-indigo-950/60 border-t border-white/10 text-xs font-bold text-indigo-200 truncate text-center">
                    {currentSideAd.slot_name}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Dynamic QRIS Fullscreen Overlay */}
        {qris && (
          <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-6">
            <div className="bg-white text-slate-900 rounded-3xl p-10 max-w-md w-full text-center space-y-5 shadow-2xl">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-indigo-100 text-indigo-800 text-xs font-bold uppercase tracking-wider">
                <QrCode className="h-4 w-4" /> Scan QRIS untuk Membayar
              </div>
              <div className="text-4xl font-extrabold tabular-nums text-slate-900">
                {formatCurrency(qris.amount)}
              </div>
              <div className="space-y-1.5 text-left">
                <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                  <span>Batas Waktu Pembayaran QRIS</span>
                  <span className="font-mono tabular-nums text-indigo-700">
                    {String(Math.floor(qrisRemainingSec / 60)).padStart(2, '0')}:{String(qrisRemainingSec % 60).padStart(2, '0')}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    key={qris.payload}
                    className="cfd-qris-bar h-full rounded-full bg-gradient-to-r from-indigo-600 to-emerald-500"
                  />
                </div>
              </div>
              <div className="p-4 bg-white rounded-2xl border-2 border-slate-200 inline-block shadow-inner">
                <QRCodeSVG value={qris.payload} size={260} level="M" />
              </div>
              <p className="text-xs text-slate-500">
                Mendukung seluruh aplikasi m-Banking &amp; e-Wallet (QRIS Standar Nasional).
              </p>
            </div>
          </div>
        )}
      </main>

      {/* Fallback 1-Klik Full Screen (hanya muncul bila browser menahan auto-fullscreen / bukan mode F11) */}
      {!isFullscreen && !isEmbeddedPreview && !isTvMode && (
        <button
          type="button"
          onClick={() => void enterDisplayFullscreen()}
          className="fixed bottom-14 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-slate-900/90 hover:bg-indigo-600 border border-white/20 px-4 py-2 text-xs font-bold text-white shadow-xl backdrop-blur transition"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          Klik untuk Full Screen (F11)
        </button>
      )}

      {/* Smooth Continuous Marquee Running Text Ticker (t_cfd_ticker + template ticker_override) */}
      {tpl.show_ticker && effectiveTickers.length > 0 && (
        <footer
          className="relative z-10 py-2.5 border-t border-white/15 text-sm font-semibold text-white overflow-hidden shrink-0 backdrop-blur-md"
          style={{ backgroundColor: `${tpl.bg_from}dd` }}
        >
          <div className="cfd-marquee-track flex items-center gap-10 whitespace-nowrap w-max">
            {[...effectiveTickers, ...effectiveTickers].map((tk, i) => (
              <span key={`${tk.id}-${i}`} className="inline-flex items-center gap-2.5">
                <Sparkles className="h-4 w-4 shrink-0" style={{ color: tpl.accent_color }} />
                <span>{tk.message}</span>
              </span>
            ))}
          </div>
        </footer>
      )}
    </div>
  );
}
