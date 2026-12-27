import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { middleware } from '@/middleware';

const SESSION = 'volley_auth_session=abc';

function request(path: string, init: { method?: string; cookie?: string; headers?: Record<string, string> } = {}) {
  const headers = new Headers({ host: 'localhost:3000', ...(init.headers || {}) });
  if (init.cookie) headers.set('cookie', init.cookie);
  return new NextRequest(`http://localhost:3000${path}`, { method: init.method || 'GET', headers });
}

describe('middleware: pages', () => {
  it('redirects anonymous visitors to the public portal', () => {
    const res = middleware(request('/team'));
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/portal');
  });

  it('lets logged-in users through', () => {
    const res = middleware(request('/team', { cookie: SESSION }));
    expect(res.headers.get('x-middleware-next')).toBe('1');
  });

  it('keeps portal, login and register reachable even with a (possibly stale) session cookie', () => {
    for (const path of ['/portal', '/login', '/register']) {
      expect(middleware(request(path)).headers.get('x-middleware-next')).toBe('1');
      expect(middleware(request(path, { cookie: SESSION })).headers.get('x-middleware-next')).toBe('1');
    }
  });

  it('does not touch static files', () => {
    expect(middleware(request('/logo.jpg')).headers.get('x-middleware-next')).toBe('1');
  });
});

describe('middleware: API', () => {
  it('returns 401 JSON for protected endpoints without a session', async () => {
    const res = middleware(request('/api/users'));
    expect(res.status).toBe(401);
    expect(await res.json()).toHaveProperty('error');
  });

  it('keeps auth and public club endpoints open', () => {
    expect(middleware(request('/api/auth/login', { method: 'POST' })).status).toBe(200);
    expect(middleware(request('/api/clubs')).status).toBe(200);
  });

  it('blocks cross-origin mutating requests (CSRF)', () => {
    const res = middleware(
      request('/api/auth/login', { method: 'POST', headers: { origin: 'https://evil.example.com' } })
    );
    expect(res.status).toBe(403);
  });

  it('does not let a file-like API path skip the checks', () => {
    const res = middleware(
      request('/api/events/x.png', { method: 'POST', cookie: SESSION, headers: { origin: 'https://evil.example.com' } })
    );
    expect(res.status).toBe(403);
  });

  it('allows same-origin mutating requests', () => {
    const res = middleware(
      request('/api/users', { method: 'POST', cookie: SESSION, headers: { origin: 'http://localhost:3000' } })
    );
    expect(res.headers.get('x-middleware-next')).toBe('1');
  });

  it('rejects oversized request bodies', () => {
    const res = middleware(
      request('/api/users', { method: 'POST', cookie: SESSION, headers: { 'content-length': String(30 * 1024 * 1024) } })
    );
    expect(res.status).toBe(413);
  });
});
