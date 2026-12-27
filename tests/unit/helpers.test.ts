import { describe, expect, it } from 'vitest';
import { fileTitle, fitWithin } from '@/lib/image';
import { resolveMatchEventLink } from '@/lib/tactic-links';
import { getRolePermissions, hasPermission } from '@/lib/permissions';
import type { EventItem, MatchResult } from '@/lib/types';

describe('image helpers', () => {
  it('scales the longer side down and never enlarges', () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });

  it('strips only the last extension', () => {
    expect(fileTitle('mecz.finał.jpg')).toBe('mecz.finał');
  });
});

describe('resolveMatchEventLink', () => {
  const db = {
    matches: [{ id: 'mat_5', opponent: 'Coco Jumbo' }] as MatchResult[],
    events: [
      { id: 'evt_5', opponent: 'Coco Jumbo' },
      { id: 'evt_9', opponent: 'Rekiny' },
      { id: 'evt_t' },
    ] as EventItem[],
  };

  it('fills in the missing half of the pair', () => {
    const pair = { matchId: 'mat_5', eventId: 'evt_5', opponent: 'Coco Jumbo' };
    expect(resolveMatchEventLink(db, 'mat_5')).toEqual(pair);
    expect(resolveMatchEventLink(db, undefined, 'evt_5')).toEqual(pair);
  });

  it('keeps an event without a match and links nothing by default', () => {
    expect(resolveMatchEventLink(db, '', 'evt_9')).toEqual({ matchId: undefined, eventId: 'evt_9', opponent: 'Rekiny' });
    expect(resolveMatchEventLink(db, '', 'evt_t').matchId).toBeUndefined();
    expect(resolveMatchEventLink(db)).toEqual({ matchId: undefined, eventId: undefined, opponent: undefined });
  });
});

describe('getRolePermissions', () => {
  it('shows exactly what the API allows for the role', () => {
    const coach = getRolePermissions('TRENER');
    expect(coach.canManageMatches).toBe(false);
    expect(coach.canManageTactics).toBe(true);
    for (const [perm, value] of Object.entries(coach)) {
      expect(hasPermission({ role: 'TRENER' }, perm as keyof typeof coach)).toBe(value);
    }
    expect(Object.values(getRolePermissions('KIEROWNIK')).every(Boolean)).toBe(true);
    expect(Object.values(getRolePermissions('ZAWODNIK')).some(Boolean)).toBe(false);
  });
});
