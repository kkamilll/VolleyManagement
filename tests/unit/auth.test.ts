import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import {
  authenticateSuperAdmin,
  isPlatformSuperAdmin,
  signToken,
  verifyToken,
  SUPERADMIN_ID,
} from '@/lib/auth';
import type { User } from '@/lib/types';

const player: User = {
  id: 'usr_1',
  name: 'Jan Kowalski',
  email: 'jan@example.com',
  role: 'ZAWODNIK',
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('JWT session tokens', () => {
  it('round-trips the user identity and club', () => {
    const payload = verifyToken(signToken(player, 'orly-poznan'));
    expect(payload).toMatchObject({
      userId: 'usr_1',
      email: 'jan@example.com',
      role: 'ZAWODNIK',
      clubId: 'orly-poznan',
      isSuperAdmin: false,
    });
  });

  it('rejects tokens signed with another secret', () => {
    const forged = jwt.sign({ userId: 'usr_1', isSuperAdmin: true }, 'attacker-secret');
    expect(verifyToken(forged)).toBeNull();
  });

  it('rejects expired and malformed tokens', () => {
    const expired = jwt.sign({ userId: 'usr_1' }, 'test-secret', { expiresIn: -10 });
    expect(verifyToken(expired)).toBeNull();
    expect(verifyToken('not-a-jwt')).toBeNull();
  });
});

describe('authenticateSuperAdmin', () => {
  it('accepts the configured e-mail or the "admin" alias with the right password', () => {
    expect(authenticateSuperAdmin('root@test.local', 'super-secret-pass')).toBe(true);
    expect(authenticateSuperAdmin('  ADMIN ', 'super-secret-pass')).toBe(true);
  });

  it('rejects wrong passwords and unknown logins', () => {
    expect(authenticateSuperAdmin('root@test.local', 'super-secret-pas')).toBe(false);
    expect(authenticateSuperAdmin('root@test.local', '')).toBe(false);
    expect(authenticateSuperAdmin('someone@test.local', 'super-secret-pass')).toBe(false);
  });
});

describe('isPlatformSuperAdmin', () => {
  it('recognises the super admin only by the reserved account id', () => {
    expect(isPlatformSuperAdmin({ id: SUPERADMIN_ID })).toBe(true);
  });

  it('is not fooled by an e-mail or a flag stored in a club database', () => {
    const impostor = { ...player, email: 'ROOT@test.local', isSuperAdmin: true };
    expect(isPlatformSuperAdmin(impostor)).toBe(false);
    expect(verifyToken(signToken(impostor))?.isSuperAdmin).toBe(false);
  });

  it('returns false for regular users and null', () => {
    expect(isPlatformSuperAdmin(player)).toBe(false);
    expect(isPlatformSuperAdmin(null)).toBe(false);
  });
});
