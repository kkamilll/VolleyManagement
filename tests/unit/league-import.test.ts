import { describe, expect, it } from 'vitest';
import { parseLeagueSchedule, parseLeagueTable } from '@/lib/league-import';
import { createOwnTeamMatcher } from '@/lib/own-team';

const own = { ownTeamName: 'Angels ZTP', isOwnTeam: createOwnTeamMatcher({ name: 'Angels ZTP' }) };
const parse = (text: string) => parseLeagueSchedule(text, own);

describe('parseLeagueSchedule: plain text', () => {
  it('reads Polish and ISO dates', () => {
    expect(parse('15.11.2026 18:30 Angels ZTP vs Coco Jumbo').fixtures[0]).toMatchObject({
      opponent: 'Coco Jumbo',
      date: '2026-11-15T18:30:00',
      isHome: true,
    });
    expect(parse('2026-11-15 18:30 Angels ZTP vs Coco Jumbo').fixtures[0].date).toBe('2026-11-15T18:30:00');
    expect(parse('5.3.27 Angels ZTP vs Coco Jumbo').fixtures[0].date).toBe('2027-03-05T19:30:00');
  });

  it('uses the current year when the date has none', () => {
    expect(parse('15.11 Angels ZTP vs Coco Jumbo').fixtures[0].date).toMatch(
      new RegExp(`^${new Date().getFullYear()}-11-15T`)
    );
  });

  it('shows results and set scores from our perspective in away games', () => {
    const [match] = parse('15.11.2026 18:30 Coco Jumbo vs Angels ZTP 1:3 (25:20, 18:25, 20:25, 22:25)').matches;
    expect(match).toMatchObject({ opponent: 'Coco Jumbo', isHome: false, teamSetsWon: 3, opponentSetsWon: 1 });
    expect(match.sets[0]).toEqual({ setNumber: 1, teamScore: 20, opponentScore: 25 });
    expect(match.sets).toHaveLength(4);
  });

  it('skips lines without a date and empty input', () => {
    expect(parse('Terminarz rundy jesiennej')).toEqual({ matches: [], fixtures: [], schedule: [] });
    expect(parse('  ')).toEqual({ matches: [], fixtures: [], schedule: [] });
  });
});

describe('parseLeagueSchedule: VolleyStation', () => {
  const link = (n: number) => `(https://panel.volleystation.com/website/809/pl/matches/${n}/)`;
  const text = [
    '18 października 2026, Niedziela',
    `[Runda: 7Nr 1926GGladiatorzy BUD-WENT3:2AAngels ZTP]${link(1)}`,
    `[Runda: 7Nr 1927CCoco Jumbo3:0CCzelendż]${link(2)}`,
    `[Runda: 8Nr 1972AAngels ZTP6:30 po południuCCoco Jumbo]${link(3)}`,
  ].join('\n');

  it('separates own and other matches and keeps the full schedule', () => {
    const { matches, fixtures, schedule } = parse(text);
    expect(schedule).toHaveLength(3);
    expect(matches[0]).toMatchObject({ isAngels: true, isHome: false, teamSetsWon: 2, opponentSetsWon: 3 });
    expect(matches[1]).toMatchObject({ isAngels: false, opponent: 'Coco Jumbo vs Czelendż' });
    expect(fixtures[0]).toMatchObject({ isAngels: true, opponent: 'Coco Jumbo', time: '18:30' });
  });
});

describe('parseLeagueTable', () => {
  it('reads simple columns separated by tabs', () => {
    const rows = parseLeagueTable('Poz\tDrużyna\tMecze\tPunkty\n1\tCoco Jumbo\t4\t9\n2\tAngels ZTP\t4\t7');
    expect(rows.map((r) => [r.position, r.teamName, r.matchesPlayed, r.points])).toEqual([
      [1, 'Coco Jumbo', 4, 9],
      [2, 'Angels ZTP', 4, 7],
    ]);
  });

  it('returns nothing for unrelated text', () => {
    expect(parseLeagueTable('zwykły tekst')).toEqual([]);
  });
});
