import { useEffect, useState } from 'react';

/**
 * Breakpoint standar SYSPro (selaras Tailwind):
 * - phone   : < 768px  (HP)
 * - tablet  : 768px – 1023px (tablet portrait)
 * - desktop : >= 1024px (tablet landscape, laptop, PC kasir)
 */
export const BREAKPOINTS = {
  sm: '(min-width: 640px)',
  md: '(min-width: 768px)',
  lg: '(min-width: 1024px)',
  xl: '(min-width: 1280px)',
} as const;

function getMatch(query: string): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  return window.matchMedia(query).matches;
}

/** Reactive CSS media query hook (SSR-safe, listens to resize/orientation changes). */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => getMatch(query));

  useEffect(() => {
    if (!window.matchMedia) return;
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}

/** true pada layar >= 1024px (layout desktop 3 kolom). */
export function useIsDesktop(): boolean {
  return useMediaQuery(BREAKPOINTS.lg);
}

/** true pada layar < 768px (HP). */
export function useIsPhone(): boolean {
  return !useMediaQuery(BREAKPOINTS.md);
}

/** Non-reactive helper untuk dipakai di event handler / callback. */
export function isDesktopViewport(): boolean {
  return getMatch(BREAKPOINTS.lg);
}

/** true jika perangkat utama berbasis sentuh (HP/tablet). */
export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(pointer: coarse)').matches ?? 'ontouchstart' in window;
}
