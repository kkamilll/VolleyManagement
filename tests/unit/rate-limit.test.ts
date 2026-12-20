import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkRateLimit, getClientIp, resetRateLimit } from '@/lib/rate-limit';

afterEach(() => {
  vi.useRealTimers();
});

describe('checkRateLimit', () => {
  it('allows requests up to the limit and then blocks', () => {
    const key = 'test:block';
    expect(checkRateLimit(key, 3, 60_000)).toMatchObject({ allowed: true, remaining: 2 });
    expect(checkRateLimit(key, 3, 60_000)).toMatchObject({ allowed: true, remaining: 1 });
    expect(checkRateLimit(key, 3, 60_000)).toMatchObject({ allowed: true, remaining: 0 });

    const blocked = checkRateLimit(key, 3, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(blocked.retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  it('frees slots once the sliding window passes', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T12:00:00Z'));
    const key = 'test:window';
    checkRateLimit(key, 1, 1_000);
    expect(checkRateLimit(key, 1, 1_000).allowed).toBe(false);

    vi.setSystemTime(new Date('2026-01-01T12:00:01.500Z'));
    expect(checkRateLimit(key, 1, 1_000).allowed).toBe(true);
  });

  it('tracks keys independently and can be reset', () => {
    checkRateLimit('test:a', 1, 60_000);
    expect(checkRateLimit('test:a', 1, 60_000).allowed).toBe(false);
    expect(checkRateLimit('test:b', 1, 60_000).allowed).toBe(true);

    resetRateLimit('test:a');
    expect(checkRateLimit('test:a', 1, 60_000).allowed).toBe(true);
  });
});

describe('getClientIp', () => {
  it('uses the first address from x-forwarded-for', () => {
    const req = new Request('http://localhost', { headers: { 'x-forwarded-for': '10.0.0.1, 10.0.0.2' } });
    expect(getClientIp(req)).toBe('10.0.0.1');
  });

  it('falls back to x-real-ip and then to "unknown"', () => {
    expect(getClientIp(new Request('http://localhost', { headers: { 'x-real-ip': '192.168.1.5' } }))).toBe('192.168.1.5');
    expect(getClientIp(new Request('http://localhost'))).toBe('unknown');
  });
});
