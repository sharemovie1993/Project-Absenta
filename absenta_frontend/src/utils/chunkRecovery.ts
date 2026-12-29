const CHUNK_RELOAD_KEY = 'absenta_last_chunk_reload';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

const STALE_CHUNK_PATTERN =
  /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk|Loading CSS chunk|Expected a JavaScript-or-Wasm module script|error loading dynamically imported module/i;

export function extractErrorMessage(errOrMsg: unknown): string {
  if (!errOrMsg) return '';
  if (typeof errOrMsg === 'string') return errOrMsg;
  if (errOrMsg instanceof Error) return errOrMsg.message || String(errOrMsg);
  if (typeof errOrMsg === 'object') {
    const obj = errOrMsg as Record<string, unknown>;
    if (typeof obj.message === 'string') return obj.message;
    if (obj.reason) return extractErrorMessage(obj.reason);
    if (obj.error) return extractErrorMessage(obj.error);
  }
  return String(errOrMsg);
}

export function isStaleChunkError(errOrMsg: unknown): boolean {
  const msg = extractErrorMessage(errOrMsg);
  return Boolean(msg && STALE_CHUNK_PATTERN.test(msg));
}

/**
 * Auto-recovery SSOT untuk error stale chunk pasca-deploy Vite.
 * Menggunakan cooldown 15 detik di sessionStorage agar tidak pernah infinite reload.
 * Mengembalikan `true` jika reload otomatis dipicu.
 */
export function tryRecoverFromStaleChunk(errOrMsg: unknown, forceMatch = false): boolean {
  if (!forceMatch && !isStaleChunkError(errOrMsg)) {
    return false;
  }

  try {
    const now = Date.now();
    const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
    if (lastReload && now - lastReload < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
  } catch {
    // Tetap lanjut reload jika sessionStorage diblokir
  }

  console.warn('[Absenta] 🔄 Versi aplikasi baru terdeteksi (stale chunk). Memuat ulang otomatis...', extractErrorMessage(errOrMsg));
  window.location.reload();
  return true;
}
