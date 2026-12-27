import { describe, expect, it } from 'vitest';
import {
  findMatchForReport,
  findRankingForUser,
  findScheduledMatch,
  mergeLeagueSchedule,
} from '@/lib/league-matching';
import type { MatchResult } from '@/lib/types';

const match = (over: Partial<MatchResult>): MatchResult => ({
  id: 'mat_1',
  opponent: 'Coco Jumbo',
  date: '2026-10-04T18:00:00',
  location: 'Hala',
  isHome: true,
  matchType: 'Mecz ligowy',
  sets: [],
  teamSetsWon: 3,
  opponentSetsWon: 0,
  createdById: 'u',
  createdByName: 'U',
  createdAt: '2026-10-04T20:00:00',
  ...over,
});

describe('findRankingForUser', () => {
  const rankings = [
    { name: 'Piotr Nowak', number: 7 },
    { name: 'Maciek Zając', number: 47 },
    { name: 'Adam Nowak', number: 9 },
  ];

  it('prefers the full name over a shirt number', () => {
    expect(findRankingForUser({ name: 'Adam Nowak', number: 7 }, rankings)?.number).toBe(9);
  });

  it('falls back to the number, then to an unambiguous surname', () => {
    expect(findRankingForUser({ name: 'P. N.', number: 7 }, rankings)?.name).toBe('Piotr Nowak');
    expect(findRankingForUser({ name: 'Maciej Zajac' }, rankings)?.number).toBe(47);
    expect(findRankingForUser({ name: 'Jan Nowak' }, rankings)).toBeUndefined();
  });
});

describe('findScheduledMatch', () => {
  it('matches by number even when the date was moved', () => {
    const saved = match({ notes: 'Runda 2, Nr 185.' });
    expect(findScheduledMatch([saved], { matchNumber: 185, opponent: 'Coco Jumbo', date: '2026-12-01' })).toBe(saved);
    expect(findScheduledMatch([saved], { matchNumber: 18, opponent: 'Inni', date: '2026-10-04' })).toBeUndefined();
  });

  it('does not treat a rematch as the first game', () => {
    const first = match({});
    expect(findScheduledMatch([first], { opponent: 'Coco Jumbo', date: '2026-10-04T18:00:00' })).toBe(first);
    expect(findScheduledMatch([first], { opponent: 'Coco Jumbo', date: '2027-02-01T18:00:00' })).toBeUndefined();
  });
});

describe('findMatchForReport', () => {
  it('picks the match that has no report yet', () => {
    const first = match({ id: 'a', reportId: 'rep' });
    const second = match({ id: 'b' });
    expect(findMatchForReport([first, second], 'Coco Jumbo')).toBe(second);
    expect(findMatchForReport([first], 'Czelendż')).toBeUndefined();
  });
});

describe('mergeLeagueSchedule', () => {
  it('updates known games and appends new ones without mutating the input', () => {
    const current = [{ round: 1, matchNumber: 10, homeTeam: 'A', awayTeam: 'B', url: 'x' }];
    const merged = mergeLeagueSchedule(current, [
      { round: 1, matchNumber: 10, homeTeam: 'A', awayTeam: 'B', url: 'x', homeSetsWon: 3, awaySetsWon: 1 },
      { round: 2, matchNumber: 11, homeTeam: 'C', awayTeam: 'D', url: 'y' },
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[0].homeSetsWon).toBe(3);
    expect(current[0]).not.toHaveProperty('homeSetsWon');
  });
});
