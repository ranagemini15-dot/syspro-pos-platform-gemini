import { useAuthStore } from '../../store/authStore';
import { APIError } from '../api';
import { isPublicNoAuthPath } from '../publicRoutes';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

function resolveLoginRedirectPath(): string | null {
    if (typeof window === 'undefined') return null;
    if (isPublicNoAuthPath(window.location.pathname)) return null;
    if (window.location.pathname.startsWith('/supplier')) {
        return '/supplier/login';
    }
    return '/login';
}

export async function boFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
    const token = useAuthStore.getState().accessToken;
    const headers = new Headers(options.headers);
    if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
        headers.set('Content-Type', 'application/json');
    }
    if (token) {
        // Auto-clear legacy oversized JWT (> 6 KB) that triggers Vite/Node HTTP 431
        if (token.length > 6144) {
            useAuthStore.getState().logout();
            const target = resolveLoginRedirectPath();
            if (target && typeof window !== 'undefined' && window.location.pathname !== target) {
                window.location.href = target;
            }
            throw new APIError(431, 'TOKEN_TOO_LARGE', 'Sesi lama terlalu besar. Silakan login ulang.');
        }
        headers.set('Authorization', `Bearer ${token}`);
    }
    const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
    if (res.status === 431) {
        useAuthStore.getState().logout();
        const target = resolveLoginRedirectPath();
        if (target && typeof window !== 'undefined' && window.location.pathname !== target) {
            window.location.href = target;
        }
        throw new APIError(431, 'HEADER_TOO_LARGE', 'Header sesi terlalu besar (431). Silakan login ulang.');
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
        const base = json.message ?? `Permintaan gagal (${res.status})`;
        const msg = json.detail ? `${base}: ${json.detail}` : base;
        throw new APIError(res.status, json.error ?? 'API_ERROR', msg);
    }
    return (json.data !== undefined ? json.data : json) as T;
}