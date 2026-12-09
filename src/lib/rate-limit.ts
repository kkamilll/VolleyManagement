/**
 * Prosty limiter prób (in-memory, sliding window) chroniący endpointy
 * logowania i rejestracji przed atakami brute-force.
 *
 * Uwaga: w środowisku serverless (Vercel) każda instancja funkcji ma własną
 * pamięć, więc limit działa "per instancja" — to wciąż znacząco utrudnia
 * zgadywanie haseł, a nie wymaga zewnętrznej infrastruktury.
 */

interface Bucket {
  hits: number[];
}

const buckets = new Map<string, Bucket>();
const MAX_TRACKED_KEYS = 10_000;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function checkRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const bucket = buckets.get(key) ?? { hits: [] };
  bucket.hits = bucket.hits.filter((t) => now - t < windowMs);

  if (bucket.hits.length >= limit) {
    const oldest = bucket.hits[0];
    buckets.set(key, bucket);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)),
    };
  }

  bucket.hits.push(now);
  buckets.set(key, bucket);

  // Zapobiegaj nieograniczonemu wzrostowi mapy
  if (buckets.size > MAX_TRACKED_KEYS) {
    buckets.forEach((b, k) => {
      if (b.hits.every((t) => now - t >= windowMs)) buckets.delete(k);
    });
  }

  return { allowed: true, remaining: limit - bucket.hits.length, retryAfterSeconds: 0 };
}

export function resetRateLimit(key: string): void {
  buckets.delete(key);
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}
