const STORAGE_KEY = 'blitzball.server';
const DEV_SERVER = 'http://127.0.0.1:8787';
const PROD_SERVER = 'https://blitzball-rooms.ambrandt94.workers.dev';

function defaultServer(): string {
  return import.meta.env.DEV ? DEV_SERVER : PROD_SERVER;
}

/** A saved wrangler address must not follow a production build. */
function isLocalDevServer(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

/**
 * `?server=` wins, then a saved `blitzball.server` choice, then the build
 * default. Vite dev uses the local worker. A production build uses the
 * deployed rooms worker, and ignores a saved localhost address.
 */
export function serverUrl(): string {
  const query = new URLSearchParams(location.search).get('server');
  if (query) {
    const trimmed = query.replace(/\/$/, '');
    try {
      localStorage.setItem(STORAGE_KEY, trimmed);
    } catch {
      // Ignore private mode.
    }
    return trimmed;
  }
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const trimmed = saved.replace(/\/$/, '');
      if (import.meta.env.DEV || !isLocalDevServer(trimmed)) return trimmed;
    }
  } catch {
    // Ignore private mode.
  }
  return defaultServer();
}

export function setServerUrl(url: string): void {
  const trimmed = url.trim().replace(/\/$/, '');
  try {
    if (trimmed) localStorage.setItem(STORAGE_KEY, trimmed);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore private mode.
  }
}

export function inviteLink(code: string): string {
  return `https://blitzball.4thtower.com/?room=${code}`;
}

export function wsUrl(http: string, code: string): string {
  const base = http.replace(/\/$/, '').replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
  return `${base}/rooms/${code}/ws`;
}
