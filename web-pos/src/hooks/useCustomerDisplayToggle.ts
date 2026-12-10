import { useCallback, useEffect, useState } from 'react';
import {
  closeCustomerDisplayWindow,
  detectSecondDisplay,
  getCFDOpenState,
  getSharedCFDPopupWindow,
  openCustomerDisplayWindow,
  publishCFDOpenState,
  subscribeCFDOpenState,
  type OpenCFDResult,
  type SecondDisplayStatus,
} from '../lib/cfdDisplay';
import { broadcastCFDClose } from '../lib/cfdMedia';
import { useAuthStore } from '../store/authStore';

export interface CFDToggleFeedback {
  type: 'ok' | 'warn' | 'err';
  text: string;
}

export function useCustomerDisplayToggle(explicitTerminalId?: string) {
  const storeTerminalId = useAuthStore((s) => s.terminalId);
  const terminalId = (explicitTerminalId || storeTerminalId || 'WEB-POS-01').trim();

  const [isOpen, setIsOpen] = useState<boolean>(() => getCFDOpenState(terminalId));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<SecondDisplayStatus | null>(null);

  const syncFromRuntime = useCallback(async () => {
    const res = await detectSecondDisplay(false);
    setStatus(res);
    const popupOpen = Boolean(getSharedCFDPopupWindow());

    if (res.bridgeAvailable && typeof res.cfdActive === 'boolean') {
      const nextOpen = res.cfdActive || popupOpen;
      setIsOpen(nextOpen);
      publishCFDOpenState(terminalId, nextOpen, false);
    } else if (popupOpen) {
      setIsOpen(true);
      publishCFDOpenState(terminalId, true, false);
    } else {
      setIsOpen(getCFDOpenState(terminalId));
    }
  }, [terminalId]);

  useEffect(() => {
    setIsOpen(getCFDOpenState(terminalId));
    void syncFromRuntime();

    const unsub = subscribeCFDOpenState(terminalId, (nextOpen) => {
      setIsOpen(nextOpen);
    });

    const onFocus = () => {
      void syncFromRuntime();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncFromRuntime();
      }
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsub();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [terminalId, syncFromRuntime]);

  useEffect(() => {
    if (!isOpen) return;
    const id = window.setInterval(() => {
      void syncFromRuntime();
    }, 4000);
    return () => window.clearInterval(id);
  }, [isOpen, syncFromRuntime]);

  const openDisplay = useCallback(async (): Promise<{
    result: OpenCFDResult;
    feedback: CFDToggleFeedback;
  }> => {
    setBusy(true);
    try {
      const result = await openCustomerDisplayWindow(terminalId, getSharedCFDPopupWindow(), {
        autoFullscreen: true,
      });
      setStatus(result.status);

      if (result.launchedViaBridge) {
        setIsOpen(true);
        if (result.status.hasSecondDisplay) {
          return {
            result,
            feedback: {
              type: 'ok',
              text: result.fullscreenEntered
                ? `CFD (${terminalId}) aktif Full Screen (F11) di layar kedua.`
                : `CFD (${terminalId}) dibuka sebagai jendela baru di layar kedua.`,
            },
          };
        }
        return {
          result,
          feedback: {
            type: 'warn',
            text: result.status.warning || 'Layar kedua belum terdeteksi — CFD dibuka sebagai jendela terpisah.',
          },
        };
      }

      if (!result.win) {
        setIsOpen(false);
        return {
          result,
          feedback: {
            type: 'err',
            text:
              result.error ||
              'Pop-up diblokir browser. Izinkan Pop-ups & Window management pada pengaturan situs.',
          },
        };
      }

      setIsOpen(true);
      if (result.status.hasSecondDisplay) {
        return {
          result,
          feedback: {
            type: 'ok',
            text: result.fullscreenEntered
              ? `CFD (${terminalId}) aktif Full Screen di layar kedua.`
              : `CFD (${terminalId}) dibuka sebagai jendela baru di layar kedua.`,
          },
        };
      }
      return {
        result,
        feedback: {
          type: 'warn',
          text:
            result.status.warning ||
            'Peringatan: Layar kedua belum terdeteksi — CFD dibuka sebagai jendela terpisah.',
        },
      };
    } finally {
      setBusy(false);
    }
  }, [terminalId]);

  const closeDisplay = useCallback(async (): Promise<CFDToggleFeedback> => {
    setBusy(true);
    try {
      await closeCustomerDisplayWindow(getSharedCFDPopupWindow(), undefined, terminalId);
      broadcastCFDClose(terminalId);
      publishCFDOpenState(terminalId, false);
      setIsOpen(false);

      try {
        const token = useAuthStore.getState().accessToken;
        await fetch(`/api/v1/pos/display/${encodeURIComponent(terminalId)}/command`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ command: 'CLOSE_DISPLAY' }),
        });
      } catch {
        // Abaikan jika offline
      }

      return {
        type: 'ok',
        text: `Customer Display (${terminalId}) dimatikan.`,
      };
    } finally {
      setBusy(false);
    }
  }, [terminalId]);

  const toggleDisplay = useCallback(async (): Promise<CFDToggleFeedback> => {
    if (isOpen || Boolean(getSharedCFDPopupWindow())) {
      return closeDisplay();
    }
    const { feedback } = await openDisplay();
    return feedback;
  }, [isOpen, closeDisplay, openDisplay]);

  return {
    terminalId,
    isOpen,
    busy,
    status,
    openDisplay,
    closeDisplay,
    toggleDisplay,
    refreshStatus: syncFromRuntime,
  };
}