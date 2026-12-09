const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:', 'blob:']);
const ALLOWED_DATA_PREFIX = /^data:(image\/(png|jpe?g|gif|webp|avif)|video\/(mp4|webm|ogg)|application\/pdf)[;,]/i;

/**
 * Zwraca adres tylko wtedy, gdy jest bezpieczny do użycia w href/src/window.open.
 * Blokuje m.in. `javascript:` i `data:text/html`, którymi dało się wstrzyknąć skrypt.
 */
export function safeUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  const trimmed = String(url).trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  if (trimmed.startsWith('#')) return trimmed;
  if (/^data:/i.test(trimmed)) return ALLOWED_DATA_PREFIX.test(trimmed) ? trimmed : undefined;
  try {
    const parsed = new URL(trimmed);
    return ALLOWED_PROTOCOLS.has(parsed.protocol) ? trimmed : undefined;
  } catch {
    return /^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed) ? `https://${trimmed}` : undefined;
  }
}

export function openSafeUrl(url?: string | null): void {
  const safe = safeUrl(url);
  if (safe) window.open(safe, '_blank', 'noopener,noreferrer');
}
