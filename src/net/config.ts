const STORAGE_KEY = 'blitzball.server';

/** Local wrangler dev, unless the page or a saved choice says otherwise. */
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
    if (saved) return saved.replace(/\/$/, '');
  } catch {
    // Ignore private mode.
  }
  return 'http://127.0.0.1:8787';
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
  const base = http.replace(/^http/, 'ws').replace(/\/$/, '');
  return `${base}/rooms/${code}/ws`;
}
