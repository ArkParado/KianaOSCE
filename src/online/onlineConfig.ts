const SERVER_URL_STORAGE_KEY = 'kianaosce_online_server_url_v1';
const DISPLAY_NAME_STORAGE_KEY = 'kianaosce_online_display_name_v1';
export const DEFAULT_PRODUCTION_WORKER_HTTP_URL =
  'https://kiana-osce-room-worker.arkparado.workers.dev';

export function readServerUrlFromQuery(): string {
  if (typeof window === 'undefined') return '';
  try {
    const raw = new URLSearchParams(window.location.search).get('server')?.trim();
    if (!raw) return '';
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return raw.replace(/\/+$/, '');
    }
  } catch {
    // ignore malformed ?server= param
  }
  return '';
}

export function getDefaultWorkerHttpUrl(): string {
  const envUrl = (import.meta.env.VITE_ONLINE_SERVER_URL as string | undefined)?.trim();
  if (envUrl) {
    return envUrl.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return 'http://localhost:8787';
    }
  }
  return DEFAULT_PRODUCTION_WORKER_HTTP_URL;
}

export function getSavedWorkerHttpUrl(): string {
  if (typeof window === 'undefined') return getDefaultWorkerHttpUrl();
  const fromQuery = readServerUrlFromQuery();
  if (fromQuery) {
    window.localStorage.setItem(SERVER_URL_STORAGE_KEY, fromQuery);
    return fromQuery;
  }
  const saved = window.localStorage.getItem(SERVER_URL_STORAGE_KEY)?.trim();
  if (saved) return saved.replace(/\/+$/, '');
  return getDefaultWorkerHttpUrl();
}

export function saveWorkerHttpUrl(url: string): string {
  const cleaned = url.trim().replace(/\/+$/, '');
  if (typeof window !== 'undefined') {
    if (cleaned) {
      window.localStorage.setItem(SERVER_URL_STORAGE_KEY, cleaned);
    } else {
      window.localStorage.removeItem(SERVER_URL_STORAGE_KEY);
    }
  }
  return cleaned || getDefaultWorkerHttpUrl();
}

export function getSavedDisplayName(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(DISPLAY_NAME_STORAGE_KEY) ?? '';
}

export function saveDisplayName(name: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = name.trim();
  if (trimmed) {
    window.localStorage.setItem(DISPLAY_NAME_STORAGE_KEY, trimmed);
  }
}

export function toWebSocketRoomUrl(httpBaseUrl: string, roomCode: string): string {
  const normalized = httpBaseUrl.trim().replace(/\/+$/, '');
  const wsBase = normalized
    .replace(/^https:\/\//i, 'wss://')
    .replace(/^http:\/\//i, 'ws://');
  return `${wsBase}/api/rooms/${encodeURIComponent(roomCode)}/ws`;
}

export function resolvePublicAssetUrl(imagePath: string): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  const clean = imagePath.replace(/^\//, '');
  return `${base}/${clean}`;
}

export function resolveOnlineImageUrl(imagePath: string, serverUrl: string): string {
  const trimmed = imagePath.trim();
  if (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }
  if (trimmed.startsWith('/api/')) {
    const base = serverUrl.trim().replace(/\/+$/, '');
    return `${base}${trimmed}`;
  }
  return resolvePublicAssetUrl(trimmed);
}

export function buildSharedDeckLink(deckCode: string, activeServerUrl?: string): string {
  if (typeof window === 'undefined') return deckCode;
  const url = new URL(window.location.href);
  url.searchParams.delete('room');
  url.searchParams.delete('sync');
  url.searchParams.delete('daily');
  url.searchParams.set('deck', deckCode);
  const cleanedServer = activeServerUrl?.trim().replace(/\/+$/, '') ?? '';
  const defaultServer = getDefaultWorkerHttpUrl();
  if (cleanedServer && cleanedServer !== defaultServer) {
    url.searchParams.set('server', cleanedServer);
  } else {
    url.searchParams.delete('server');
  }
  return url.toString();
}

export function buildProgressSyncLink(syncCode: string, activeServerUrl?: string): string {
  if (typeof window === 'undefined') return syncCode;
  const url = new URL(window.location.href);
  url.searchParams.delete('room');
  url.searchParams.delete('deck');
  url.searchParams.delete('daily');
  url.searchParams.set('sync', syncCode);
  const cleanedServer = activeServerUrl?.trim().replace(/\/+$/, '') ?? '';
  const defaultServer = getDefaultWorkerHttpUrl();
  if (cleanedServer && cleanedServer !== defaultServer) {
    url.searchParams.set('server', cleanedServer);
  } else {
    url.searchParams.delete('server');
  }
  return url.toString();
}

export function buildInviteShareLink(roomCode: string, activeServerUrl?: string): string {
  if (typeof window === 'undefined') return roomCode;
  const url = new URL(window.location.href);
  url.searchParams.set('room', roomCode);
  const cleanedServer = activeServerUrl?.trim().replace(/\/+$/, '') ?? '';
  const defaultServer = getDefaultWorkerHttpUrl();
  if (cleanedServer && cleanedServer !== defaultServer) {
    url.searchParams.set('server', cleanedServer);
  } else {
    url.searchParams.delete('server');
  }
  return url.toString();
}

export function syncRoomCodeToUrl(roomCode: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (roomCode) {
      url.searchParams.set('room', roomCode);
    } else {
      url.searchParams.delete('room');
    }
    window.history.replaceState(window.history.state, '', url.toString());
  } catch {
    // ignore history errors
  }
}
