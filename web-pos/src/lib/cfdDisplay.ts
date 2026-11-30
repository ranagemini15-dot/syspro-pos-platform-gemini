export interface SecondDisplayStatus {
    hasSecondDisplay: boolean;
    screenCount: number;
    targetBounds?: {
        left: number;
        top: number;
        width: number;
        height: number;
    };
    reason: string;
    warning?: string;
}

interface ScreenDetailedLike {
    left: number;
    top: number;
    width: number;
    height: number;
    isPrimary?: boolean;
}

interface ScreenDetailsLike {
    screens: ScreenDetailedLike[];
}

declare global {
    interface Window {
        getScreenDetails?: () => Promise<ScreenDetailsLike>;
    }
}

const NO_SECOND_DISPLAY_WARNING =
    'Peringatan: Layar kedua / HDMI tidak terdeteksi. CFD tetap bisa dibuka; pindahkan jendela ke layar pelanggan jika tersedia.';

export async function detectSecondDisplay(): Promise<SecondDisplayStatus> {
    if (typeof window === 'undefined') {
        return {
            hasSecondDisplay: false,
            screenCount: 1,
            reason: 'Lingkungan non-browser',
            warning: NO_SECOND_DISPLAY_WARNING,
        };
    }

    if (typeof window.getScreenDetails === 'function') {
        try {
            const details = await window.getScreenDetails();
            const screens = details?.screens ?? [];
            if (screens.length > 1) {
                const external = screens.find((s) => !s.isPrimary) ?? screens[1];
                return {
                    hasSecondDisplay: true,
                    screenCount: screens.length,
                    targetBounds: {
                        left: external.left,
                        top: external.top,
                        width: external.width,
                        height: external.height,
                    },
                    reason: `Terdeteksi ${screens.length} layar aktif`,
                };
            }
            return {
                hasSecondDisplay: false,
                screenCount: Math.max(1, screens.length),
                reason: 'Hanya 1 layar terdeteksi',
                warning: NO_SECOND_DISPLAY_WARNING,
            };
        } catch {
            // Lanjut ke fallback screen.isExtended jika izin ditolak / belum tersedia
        }
    }

    const screenWithExt = window.screen as Screen & { isExtended?: boolean };
    if (typeof screenWithExt?.isExtended === 'boolean') {
        return {
            hasSecondDisplay: screenWithExt.isExtended,
            screenCount: screenWithExt.isExtended ? 2 : 1,
            reason: screenWithExt.isExtended ? 'Layar tambahan aktif (screen.isExtended)' : 'Layar tunggal',
            warning: screenWithExt.isExtended ? undefined : NO_SECOND_DISPLAY_WARNING,
        };
    }

    return {
        hasSecondDisplay: false,
        screenCount: 1,
        reason: 'Status layar ganda tidak terdeteksi oleh browser',
        warning: NO_SECOND_DISPLAY_WARNING,
    };
}

export async function requestTargetFullscreen(targetWin: Window | null): Promise<boolean> {
    if (!targetWin || targetWin.closed) return false;
    try {
        targetWin.focus();
        const docEl = targetWin.document?.documentElement as
            | (HTMLElement & {
                webkitRequestFullscreen?: () => Promise<void> | void;
            })
            | null;

        if (!docEl) return false;
        if (targetWin.document.fullscreenElement) return true;

        if (typeof docEl.requestFullscreen === 'function') {
            await docEl.requestFullscreen();
            return true;
        }
        if (typeof docEl.webkitRequestFullscreen === 'function') {
            await docEl.webkitRequestFullscreen();
            return true;
        }
    } catch {
        // Jika diblokir kebijakan browser lintas-window, ukuran popup sudah memenuhi layar target
    }
    return false;
}

export async function openCustomerDisplayWindow(
    terminalId: string,
    existingWin?: Window | null,
    options?: { autoFullscreen?: boolean },
): Promise<{ win: Window | null; status: SecondDisplayStatus; fullscreenEntered: boolean }> {
    const status = await detectSecondDisplay();
    const autoFullscreen = options?.autoFullscreen ?? true;
    const url = `/display/${encodeURIComponent(terminalId)}`;
    const winName = `syspro-display-${terminalId}`;

    const bounds = status.targetBounds;
    const features = bounds
        ? `popup=yes,left=${bounds.left},top=${bounds.top},width=${bounds.width},height=${bounds.height},menubar=no,toolbar=no,location=no,status=no`
        : undefined;

    let win: Window | null = null;
    if (existingWin && !existingWin.closed) {
        win = existingWin;
        if (bounds) {
            try {
                win.moveTo(bounds.left, bounds.top);
                win.resizeTo(bounds.width, bounds.height);
            } catch {
                // ignore move/resize restriction
            }
        }
        win.focus();
    } else {
        win = window.open(url, winName, features);
    }

    let fullscreenEntered = false;
    if (win && autoFullscreen) {
        window.setTimeout(() => {
            void requestTargetFullscreen(win);
        }, 250);
        fullscreenEntered = await requestTargetFullscreen(win);
    }

    return { win, status, fullscreenEntered };
}