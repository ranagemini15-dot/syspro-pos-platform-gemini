export type CFDMediaKind = 'image' | 'video' | 'youtube' | 'youtube_playlist' | 'vimeo' | 'iframe';

export interface ParsedCFDMedia {
  kind: CFDMediaKind;
  rawUrl: string;
  embedUrl?: string;
  thumbnailUrl?: string;
  videoId?: string;
  playlistId?: string;
  label: string;
}

const DIRECT_VIDEO_EXTS = ['.mp4', '.webm', '.ogg', '.ogv', '.m4v', '.mov'];

/**
 * Extracts YouTube Video ID and optional Playlist ID from any standard YouTube URL:
 * - https://www.youtube.com/watch?v=VIDEO_ID
 * - https://youtu.be/VIDEO_ID
 * - https://www.youtube.com/shorts/VIDEO_ID
 * - https://www.youtube.com/live/VIDEO_ID
 * - https://www.youtube.com/embed/VIDEO_ID
 * - https://www.youtube.com/playlist?list=PLAYLIST_ID
 */
export function extractYouTubeInfo(rawUrl: string): { videoId?: string; playlistId?: string; startSec?: number } | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const u = new URL(normalized);
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();
    const isYT =
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com' ||
      host === 'youtu.be';
    if (!isYT) return null;

    const playlistId = u.searchParams.get('list') || undefined;
    const tParam = u.searchParams.get('t') || u.searchParams.get('start') || '';
    const startMatch = tParam.match(/(\d+)/);
    const startSec = startMatch ? Number(startMatch[1]) : undefined;

    let videoId: string | undefined;
    if (host === 'youtu.be') {
      videoId = u.pathname.split('/').filter(Boolean)[0];
    } else if (u.pathname === '/watch') {
      videoId = u.searchParams.get('v') || undefined;
    } else {
      const parts = u.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && ['embed', 'shorts', 'live', 'v'].includes(parts[0])) {
        videoId = parts[1];
      }
    }

    if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
      return { videoId, playlistId, startSec };
    }
    if (playlistId && /^[a-zA-Z0-9_-]{8,64}$/.test(playlistId)) {
      return { playlistId, startSec };
    }
    return null;
  } catch {
    return null;
  }
}

export function extractVimeoId(rawUrl: string): string | null {
  try {
    const normalized = /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`;
    const u = new URL(normalized);
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();
    if (host !== 'vimeo.com' && host !== 'player.vimeo.com') return null;
    const parts = u.pathname.split('/').filter(Boolean);
    for (let i = parts.length - 1; i >= 0; i--) {
      if (/^\d{5,15}$/.test(parts[i])) return parts[i];
    }
    return null;
  } catch {
    return null;
  }
}

export function extractGoogleDriveFileId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl.trim());
    if (!u.hostname.toLowerCase().includes('drive.google.com')) return null;
    const m = u.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (m?.[1]) return m[1];
    return u.searchParams.get('id');
  } catch {
    return null;
  }
}

export function buildYouTubeEmbedUrl(
  info: { videoId?: string; playlistId?: string; startSec?: number },
  opts?: { muted?: boolean; loop?: boolean; controls?: boolean },
): string {
  const muted = opts?.muted ?? true;
  const loop = opts?.loop ?? true;
  const controls = opts?.controls ?? false;
  const params = new URLSearchParams({
    autoplay: '1',
    mute: muted ? '1' : '0',
    controls: controls ? '1' : '0',
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
    iv_load_policy: '3',
    disablekb: '1',
    enablejsapi: '1',
  });
  if (typeof window !== 'undefined' && window.location.origin) {
    params.set('origin', window.location.origin);
  }
  if (info.startSec && info.startSec > 0) {
    params.set('start', String(info.startSec));
  }

  if (info.videoId) {
    if (info.playlistId) {
      params.set('list', info.playlistId);
      if (loop) params.set('loop', '1');
    } else if (loop) {
      params.set('loop', '1');
      params.set('playlist', info.videoId);
    }
    return `https://www.youtube.com/embed/${info.videoId}?${params.toString()}`;
  }

  if (info.playlistId) {
    params.set('list', info.playlistId);
    if (loop) params.set('loop', '1');
    return `https://www.youtube.com/embed/videoseries?${params.toString()}`;
  }

  return '';
}

/**
 * Classifies any CFD media URL into a structured playable descriptor:
 * - YouTube Video / Shorts / Live
 * - YouTube Playlist
 * - Vimeo Video
 * - Direct Video URL (.mp4, .webm, .ogg, .m4v, .mov, or #video hash hint)
 * - Google Drive Embed Preview
 * - Image (local /uploads/cfd/... or external URL)
 */
export function parseCFDMedia(
  rawUrl?: string | null,
  opts?: { muted?: boolean; loop?: boolean; controls?: boolean },
): ParsedCFDMedia {
  const url = (rawUrl ?? '').trim();
  if (!url) {
    return { kind: 'image', rawUrl: '', label: 'Gambar' };
  }

  const yt = extractYouTubeInfo(url);
  if (yt) {
    const embedUrl = buildYouTubeEmbedUrl(yt, opts);
    if (yt.videoId) {
      return {
        kind: 'youtube',
        rawUrl: url,
        videoId: yt.videoId,
        playlistId: yt.playlistId,
        embedUrl,
        thumbnailUrl: `https://img.youtube.com/vi/${yt.videoId}/hqdefault.jpg`,
        label: yt.playlistId ? 'YouTube Playlist' : 'YouTube Video',
      };
    }
    return {
      kind: 'youtube_playlist',
      rawUrl: url,
      playlistId: yt.playlistId,
      embedUrl,
      label: 'YouTube Playlist',
    };
  }

  const vimeoId = extractVimeoId(url);
  if (vimeoId) {
    const muted = opts?.muted ?? true;
    const loop = opts?.loop ?? true;
    return {
      kind: 'vimeo',
      rawUrl: url,
      videoId: vimeoId,
      embedUrl: `https://player.vimeo.com/video/${vimeoId}?autoplay=1&muted=${muted ? 1 : 0}&loop=${loop ? 1 : 0}&background=1&playsinline=1`,
      label: 'Vimeo Video',
    };
  }

  const driveId = extractGoogleDriveFileId(url);
  if (driveId) {
    return {
      kind: 'iframe',
      rawUrl: url,
      videoId: driveId,
      embedUrl: `https://drive.google.com/file/d/${driveId}/preview`,
      label: 'Google Drive Media',
    };
  }

  const lowerNoQuery = url.split('?')[0].split('#')[0].toLowerCase();
  const hasVideoHint = url.toLowerCase().includes('#video') || url.toLowerCase().includes('type=video');
  if (hasVideoHint || DIRECT_VIDEO_EXTS.some((ext) => lowerNoQuery.endsWith(ext))) {
    return {
      kind: 'video',
      rawUrl: url,
      label: url.startsWith('http') ? 'Video URL Eksternal' : 'Video Lokal',
    };
  }

  return {
    kind: 'image',
    rawUrl: url,
    label: url.startsWith('http') ? 'Gambar URL' : 'Gambar Lokal',
  };
}

/**
 * BroadcastChannel helper so edits in Backoffice CFD Studio immediately refresh
 * any open /display/:terminalId tab on the same workstation without waiting for 30s polling.
 */
export const CFD_SYNC_CHANNEL = 'syspro-cfd-signage-sync';

export function notifyCFDSignageUpdated() {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return;
  try {
    const ch = new BroadcastChannel(CFD_SYNC_CHANNEL);
    ch.postMessage({ type: 'SIGNAGE_UPDATED', ts: Date.now() });
    ch.close();
  } catch {
    // ignore unsupported environments
  }
}

export function broadcastCFDClose(terminalId?: string) {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return;
  try {
    const ch = new BroadcastChannel(CFD_SYNC_CHANNEL);
    ch.postMessage({ type: 'CLOSE_DISPLAY', terminalId: terminalId ?? '', ts: Date.now() });
    ch.close();
  } catch {
    // ignore unsupported environments
  }
}
