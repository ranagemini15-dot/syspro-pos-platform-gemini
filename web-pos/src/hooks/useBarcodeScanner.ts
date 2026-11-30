import { useEffect, useRef } from 'react';

interface UseBarcodeScannerOptions {
  enabled: boolean;
  onScan: (rawCode: string) => void;
  onShortcut?: (key: string) => void;
}

/**
 * Global keyboard-first listener for USB/HID barcode scanners and POS function shortcuts (Blueprint §2.B).
 * - Captures fast burst keystrokes (< 45ms between chars) ending with Enter, supporting `qty*barcode` (e.g. `5*20004224`).
 * - Dispatches F2, F3, F6..F12 shortcuts cleanly without triggering browser defaults.
 */
export function useBarcodeScanner({ enabled, onScan, onShortcut }: UseBarcodeScannerOptions) {
  const bufferRef = useRef('');
  const lastTimeRef = useRef(0);

  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Handle POS function keys globally
      if (/^F(2|3|4|6|7|8|9|10|11|12)$/.test(e.key)) {
        e.preventDefault();
        onShortcut?.(e.key);
        return;
      }

      // Skip barcode burst capture when typing inside an input/textarea/select
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isEditable) return;

      const now = Date.now();
      const delta = now - lastTimeRef.current;

      if (e.key === 'Enter') {
        const scanned = bufferRef.current.trim();
        bufferRef.current = '';
        lastTimeRef.current = 0;
        if (scanned.length >= 3) {
          e.preventDefault();
          onScan(scanned);
        }
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (delta > 80) {
          bufferRef.current = '';
        }
        bufferRef.current += e.key;
        lastTimeRef.current = now;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, onScan, onShortcut]);
}
