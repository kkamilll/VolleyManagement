import { describe, expect, it } from 'vitest';
import { canManageEvents, hasPermission, isClubAdmin } from '@/lib/permissions';

describe('isClubAdmin', () => {
  it('treats manager, captain and isAdmin flag as club admins', () => {
    expect(isClubAdmin({ role: 'KIEROWNIK' })).toBe(true);
    expect(isClubAdmin({ role: 'ZAWODNIK', isCaptain: true })).toBe(true);
    expect(isClubAdmin({ role: 'ZAWODNIK', permissions: { isAdmin: true } })).toBe(true);
  });

  it('does not treat coaches or regular players as admins', () => {
    expect(isClubAdmin({ role: 'TRENER' })).toBe(false);
    expect(isClubAdmin({ role: 'ZAWODNIK' })).toBe(false);
    expect(isClubAdmin(null)).toBe(false);
    expect(isClubAdmin(undefined)).toBe(false);
  });
});

describe('hasPermission', () => {
  it('grants everything to club admins', () => {
    expect(hasPermission({ role: 'KIEROWNIK' }, 'canManageFees')).toBe(true);
    expect(hasPermission({ role: 'ZAWODNIK', isCaptain: true }, 'canManageMatches')).toBe(true);
  });

  it('gives coaches the default coaching permissions only', () => {
    const coach = { role: 'TRENER' as const };
    expect(hasPermission(coach, 'canManageTactics')).toBe(true);
    expect(hasPermission(coach, 'canManageEvents')).toBe(true);
    expect(hasPermission(coach, 'canPostAnnouncements')).toBe(true);
    expect(hasPermission(coach, 'canCreatePolls')).toBe(true);
    expect(hasPermission(coach, 'canManageFees')).toBe(false);
    expect(hasPermission(coach, 'canManageMatches')).toBe(false);
    expect(hasPermission(coach, 'canManageStats')).toBe(false);
  });

  it('denies everything to players by default', () => {
    const player = { role: 'ZAWODNIK' as const };
    expect(hasPermission(player, 'canManageTactics')).toBe(false);
    expect(hasPermission(player, 'canManageFees')).toBe(false);
  });

  it('lets individual permissions override role defaults in both directions', () => {
    expect(hasPermission({ role: 'ZAWODNIK', permissions: { canManageFees: true } }, 'canManageFees')).toBe(true);
    expect(hasPermission({ role: 'TRENER', permissions: { canManageTactics: false } }, 'canManageTactics')).toBe(false);
  });

  it('returns false without a user', () => {
    expect(hasPermission(null, 'canManageEvents')).toBe(false);
  });
});

describe('canManageEvents', () => {
  it('always allows coaches, even when the explicit flag is off', () => {
    expect(canManageEvents({ role: 'TRENER', permissions: { canManageEvents: false } })).toBe(true);
  });

  it('follows permissions for other roles', () => {
    expect(canManageEvents({ role: 'ZAWODNIK' })).toBe(false);
    expect(canManageEvents({ role: 'ZAWODNIK', permissions: { canManageEvents: true } })).toBe(true);
    expect(canManageEvents(null)).toBe(false);
  });
});
