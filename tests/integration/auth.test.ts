import { beforeEach, describe, expect, it } from 'vitest';
import { call, DEMO, loginAs, logout } from '../helpers/api';
import { cookieJar } from '../helpers/cookie-jar';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as register } from '@/app/api/auth/register/route';
import { POST as logoutRoute } from '@/app/api/auth/logout/route';
import { POST as changePassword } from '@/app/api/auth/change-password/route';
import { GET as me } from '@/app/api/auth/me/route';
import { GET as listUsers } from '@/app/api/users/route';
import { GET as listFees } from '@/app/api/fees/route';
import { AUTH_COOKIE_NAME } from '@/lib/auth';
import { DEFAULT_CLUB_ID } from '@/lib/clubs';

const INVITE = 'DEMO-CLUB-CODE';

beforeEach(() => logout());

describe('POST /api/auth/login', () => {
  it('logs a demo user in and sets an httpOnly session cookie', async () => {
    const res = await call(login, { body: { email: DEMO.manager, password: 'haslo123' } });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: DEMO.manager, role: 'KIEROWNIK', clubId: DEFAULT_CLUB_ID });
    expect(res.body.user).not.toHaveProperty('passwordHash');
    expect(res.response.headers.get('set-cookie')).toMatch(/volley_auth_session=.+HttpOnly/i);
    expect(cookieJar.has(AUTH_COOKIE_NAME)).toBe(true);
  });

  it('is case-insensitive for the e-mail', async () => {
    const res = await call(login, { body: { email: '  ZAWODNIK@Volley.PL ', password: 'haslo123' } });
    expect(res.status).toBe(200);
  });

  it('rejects a wrong password and an unknown account with the same message', async () => {
    const wrongPassword = await call(login, { body: { email: DEMO.player, password: 'nope-nope' } });
    const unknownUser = await call(login, { body: { email: 'ghost@volley.pl', password: 'nope-nope' } });

    expect(wrongPassword.status).toBe(401);
    expect(unknownUser.status).toBe(401);
    expect(wrongPassword.body.error).toBe(unknownUser.body.error);
  });

  it('requires both fields', async () => {
    expect((await call(login, { body: { email: DEMO.player } })).status).toBe(400);
  });

  it('logs the platform super admin in', async () => {
    const res = await call(login, { body: { email: 'admin', password: 'super-secret-pass' } });
    expect(res.status).toBe(200);
    expect(res.body.redirectTo).toBe('/superadmin');
    expect(res.body.user.isSuperAdmin).toBe(true);
  });

  it('rate-limits repeated failed attempts per IP and login', async () => {
    const attempt = () =>
      call(login, { body: { email: 'bruteforce@volley.pl', password: 'x' }, headers: { 'x-forwarded-for': '10.9.9.9' } });

    for (let i = 0; i < 10; i++) expect((await attempt()).status).toBe(401);
    const blocked = await attempt();
    expect(blocked.status).toBe(429);
    expect(Number(blocked.response.headers.get('retry-after'))).toBeGreaterThan(0);
  });
});

describe('GET /api/auth/me and logout', () => {
  it('returns the current user for a valid session and nothing after logout', async () => {
    await loginAs(DEMO.coach);
    expect((await call(me)).body.user).toMatchObject({ email: DEMO.coach, role: 'TRENER' });

    await call(logoutRoute, { method: 'POST' });
    expect(cookieJar.has(AUTH_COOKIE_NAME)).toBe(false);
    expect((await call(me)).body.user).toBeNull();
  });

  it('ignores a forged session cookie', async () => {
    cookieJar.set(AUTH_COOKIE_NAME, 'eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOiJ1c3Jfa2llcm93bmlrIn0.forged');
    expect((await call(me)).body.user).toBeNull();
    expect((await call(listUsers)).status).toBe(401);
  });
});

describe('POST /api/auth/register', () => {
  const valid = {
    name: 'Nowy Zawodnik',
    email: 'nowy@volley.pl',
    password: 'mocnehaslo',
    inviteCode: INVITE,
    position: 'Libero',
    number: '12',
  };

  it('validates the form', async () => {
    expect((await call(register, { body: { ...valid, email: 'not-an-email' } })).status).toBe(400);
    expect((await call(register, { body: { ...valid, password: '123' } })).status).toBe(400);
    expect((await call(register, { body: { ...valid, name: 'X' } })).status).toBe(400);
    expect((await call(register, { body: { ...valid, inviteCode: '' } })).status).toBe(400);
  });

  it('rejects an unknown invite code', async () => {
    const res = await call(register, { body: { ...valid, inviteCode: 'WRONG-0000' } });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/kod zaproszenia/i);
  });

  it('joins the club as a player, even when asking for the manager role', async () => {
    const res = await call(register, { body: { ...valid, role: 'KIEROWNIK' } });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: 'nowy@volley.pl', role: 'ZAWODNIK', position: 'Libero', number: 12 });
    expect(res.body.user).not.toHaveProperty('passwordHash');
    expect((await call(me)).body.user.email).toBe('nowy@volley.pl');
  });

  it('creates pending payments for existing club fees', async () => {
    const user = await loginAs('nowy@volley.pl', 'mocnehaslo');
    const res = await call(listFees);
    expect(res.body.userPayments.length).toBe(res.body.fees.length);
    expect(res.body.userPayments.every((p: { userId: string; status: string }) => p.userId === user.id && p.status === 'OCZEKUJE')).toBe(true);
  });

  it('does not allow the same e-mail twice', async () => {
    const res = await call(register, { body: { ...valid, email: 'NOWY@volley.pl' } });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/auth/change-password', () => {
  it('requires a session', async () => {
    expect((await call(changePassword, { body: { currentPassword: 'a', newPassword: 'b' } })).status).toBe(401);
  });

  it('checks the current password and enforces the length policy', async () => {
    await loginAs(DEMO.otherPlayer);
    expect((await call(changePassword, { body: { currentPassword: 'wrong', newPassword: 'newpass123' } })).status).toBe(400);
    expect((await call(changePassword, { body: { currentPassword: 'haslo123', newPassword: '123' } })).status).toBe(400);
    expect((await call(changePassword, { body: { currentPassword: 'haslo123', newPassword: 'x'.repeat(129) } })).status).toBe(400);
  });

  it('changes the password so only the new one works', async () => {
    await loginAs(DEMO.otherPlayer);
    const res = await call(changePassword, { body: { currentPassword: 'haslo123', newPassword: 'nowehaslo456' } });
    expect(res.status).toBe(200);

    logout();
    expect((await call(login, { body: { email: DEMO.otherPlayer, password: 'haslo123' } })).status).toBe(401);
    expect((await call(login, { body: { email: DEMO.otherPlayer, password: 'nowehaslo456' } })).status).toBe(200);
  });
});
