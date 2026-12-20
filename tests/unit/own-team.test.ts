import { describe, expect, it } from 'vitest';
import {
  createOwnTeamMatcher,
  getOwnTeamName,
  isOwnTeam,
  normalizeForMatch,
  setActiveOwnTeam,
} from '@/lib/own-team';

describe('normalizeForMatch', () => {
  it('lowercases, strips Polish diacritics and punctuation', () => {
    expect(normalizeForMatch('Łódzkie Żubry – KS!')).toBe('lodzkie zubry ks');
    expect(normalizeForMatch(undefined)).toBe('');
  });
});

describe('createOwnTeamMatcher', () => {
  const isOwn = createOwnTeamMatcher({ name: 'Orły Poznań', shortName: 'ORŁY' });

  it('matches the full name regardless of case and diacritics', () => {
    expect(isOwn('orly poznan')).toBe(true);
    expect(isOwn('ORŁY POZNAŃ')).toBe(true);
  });

  it('matches names containing the distinctive key token', () => {
    expect(isOwn('KS Orły Poznań II')).toBe(true);
  });

  it('does not match other teams or empty input', () => {
    expect(isOwn('Gladiatorzy BUD-WENT')).toBe(false);
    expect(isOwn('')).toBe(false);
    expect(isOwn(null)).toBe(false);
  });

  it('ignores generic words such as "volley" or "team"', () => {
    const matcher = createOwnTeamMatcher({ name: 'Volley Team Sokoły' });
    expect(matcher('Volley Team Wilki')).toBe(false);
    expect(matcher('Sokoły Kraków')).toBe(true);
  });

  it('falls back to the default club identity', () => {
    const matcher = createOwnTeamMatcher(null);
    expect(matcher('AAngels ZTP')).toBe(true);
  });
});

describe('active own-team state', () => {
  it('switches the client-side matcher when the club changes', () => {
    setActiveOwnTeam({ name: 'Rekiny Gdańsk' });
    expect(getOwnTeamName()).toBe('Rekiny Gdańsk');
    expect(isOwnTeam('Rekiny Gdańsk')).toBe(true);
    expect(isOwnTeam('Angels ZTP')).toBe(false);

    setActiveOwnTeam(null);
    expect(getOwnTeamName()).toBe('Angels ZTP');
  });
});
