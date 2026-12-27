import { NextRequest, NextResponse } from 'next/server';
import { expect } from 'vitest';
import { cookieJar } from './cookie-jar';
import { POST as loginRoute } from '@/app/api/auth/login/route';

type Handler = (req: NextRequest) => Promise<Response> | Response;

export interface ApiResult<T = any> {
  status: number;
  body: T;
  response: Response;
}

/** Wywołuje handler trasy API tak, jak zrobiłby to Next.js, i zapamiętuje ustawione ciasteczka. */
export async function call<T = any>(
  handler: Handler,
  options: { method?: string; path?: string; body?: unknown; headers?: Record<string, string> } = {}
): Promise<ApiResult<T>> {
  const headers = new Headers(options.headers);
  headers.set('x-forwarded-for', headers.get('x-forwarded-for') || '127.0.0.1');
  if (options.body !== undefined) headers.set('content-type', 'application/json');

  const request = new NextRequest(`http://localhost:3000${options.path || '/api/test'}`, {
    method: options.method || (options.body !== undefined ? 'POST' : 'GET'),
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const response = await handler(request);
  if (response instanceof NextResponse) {
    for (const cookie of response.cookies.getAll()) {
      if (cookie.value) cookieJar.set(cookie.name, cookie.value);
      else cookieJar.delete(cookie.name);
    }
  }

  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null, response };
}

export function logout(): void {
  cookieJar.clear();
}

/** Loguje się danymi z seeda demo (hasło "haslo123") i zostawia sesję w słoiku ciasteczek. */
export async function loginAs(email: string, password = 'haslo123') {
  logout();
  const res = await call(loginRoute, { body: { email, password } });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.user;
}

export const DEMO = {
  manager: 'kierownik@volley.pl',
  coach: 'trener@volley.pl',
  player: 'zawodnik@volley.pl',
  otherPlayer: 'piotr@volley.pl',
};

/** Loguje SuperAdmina danymi z tests/setup.ts. */
export const loginAsSuperAdmin = () => loginAs('root@test.local', 'super-secret-pass');
