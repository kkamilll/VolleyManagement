import { describe, expect, it } from 'vitest';
import {
  cleanTeamName,
  computeLeaderboards,
  normalizeTime,
  parsePolishDate,
  parseVolleyStation,
  parseVolleyStationFullReport,
  parseVolleyStationSchedule,
  parseVolleyStationTable,
} from '@/lib/volleystation-parser';
import { createOwnTeamMatcher } from '@/lib/own-team';

describe('cleanTeamName', () => {
  it('strips the duplicated first letter that comes from copied team logos', () => {
    expect(cleanTeamName('GGladiatorzy BUD-WENT')).toBe('Gladiatorzy BUD-WENT');
    expect(cleanTeamName('AAngels ZTP')).toBe('Angels ZTP');
  });

  it('removes stray brackets and whitespace', () => {
    expect(cleanTeamName('  [Koty] ')).toBe('Koty');
  });

  it('keeps names that legitimately start with different letters', () => {
    expect(cleanTeamName('Angels ZTP')).toBe('Angels ZTP');
  });
});

describe('parsePolishDate', () => {
  it('parses Polish month names into an ISO date at 18:00', () => {
    expect(parsePolishDate('18 października 2026, Niedziela')).toBe('2026-10-18T18:00:00');
    expect(parsePolishDate('4 marca 2027')).toBe('2027-03-04T18:00:00');
  });

  it('returns null for unknown formats', () => {
    expect(parsePolishDate('2026-10-18')).toBeNull();
    expect(parsePolishDate('18 foo 2026')).toBeNull();
  });
});

describe('normalizeTime', () => {
  it('converts Polish "po południu" and pm to 24h clock', () => {
    expect(normalizeTime('6:30 po południu')).toBe('18:30');
    expect(normalizeTime('7:15 pm')).toBe('19:15');
  });

  it('handles midnight in the morning and plain 24h input', () => {
    expect(normalizeTime('12:05 rano')).toBe('00:05');
    expect(normalizeTime('20:00')).toBe('20:00');
  });

  it('defaults to 18:00 when no time is found', () => {
    expect(normalizeTime('wkrótce')).toBe('18:00');
  });
});

describe('parseVolleyStationSchedule', () => {
  const raw = [
    '[Runda: 7Nr 1926GGladiatorzy BUD-WENT3:2AAngels ZTP](https://panel.volleystation.com/website/809/pl/phase-1/matches/2583864/)',
    '4 października 2026, Niedziela',
    '[Runda: 11Nr 1972AAngels ZTP6:30 po południuCCoco Jumbo](https://panel.volleystation.com/website/809/pl/phase-1/matches/2584360/)',
    '18 października 2026, Niedziela',
  ].join('\n');

  const matches = parseVolleyStationSchedule(raw);

  it('finds every match row', () => {
    expect(matches).toHaveLength(2);
  });

  it('parses a finished match with its set score', () => {
    expect(matches[0]).toMatchObject({
      round: 7,
      matchNumber: 1926,
      homeTeam: 'Gladiatorzy BUD-WENT',
      awayTeam: 'Angels ZTP',
      homeSetsWon: 3,
      awaySetsWon: 2,
      isFinished: true,
      matchId: '2583864',
    });
  });

  it('parses an upcoming match with its kick-off time', () => {
    expect(matches[1]).toMatchObject({
      round: 11,
      homeTeam: 'Angels ZTP',
      awayTeam: 'Coco Jumbo',
      isFinished: false,
      timeStr: '18:30',
    });
  });

  it('back-fills a date header that follows undated match rows', () => {
    expect(matches[0].date?.startsWith('2026-10-04')).toBe(true);
    expect(matches[0].dateStr).toBe('4 października 2026, Niedziela');
  });

  it('applies a date header to the match rows below it', () => {
    const rows = parseVolleyStationSchedule(
      [
        '18 października 2026, Niedziela',
        '[Runda: 11Nr 1972AAngels ZTP6:30 po południuCCoco Jumbo](https://panel.volleystation.com/website/809/pl/phase-1/matches/2584360/)',
      ].join('\n')
    );
    expect(rows[0].date).toBe('2026-10-18T18:30:00');
  });
});

const REPORT = [
  'Wynik meczu',
  '[GGladiatorzy](https://panel.volleystation.com/t/1)25 23 15 2',
  '[AAngels ZTP](https://panel.volleystation.com/t/2)22 25 10 1',
  'Czas trwania',
  '1h 12m',
  'Widzowie',
  '40',
  'Pierwszy sędzia:',
  'Jan Sędzia',
  'MVP',
  '[9 - Bogdan VoropaiGladiatorzy](https://panel.volleystation.com/website/809/pl/players/9)',
  '[GGladiatorzy](https://panel.volleystation.com/t/1)',
  'Nr',
  'Zawodnik',
  '9',
  '[Bogdan Voropai](https://panel.volleystation.com/website/809/pl/players/9)18',
  '15',
  '2',
  '1',
  '11',
  'Igor Mianowany',
  '6',
  '5',
  '0',
  '1',
  'R',
  'Razem',
  '24',
  '20',
  '2',
  '2',
  '10',
  '[AAngels ZTP](https://panel.volleystation.com/t/2)',
  '7',
  '[Jan Kowalski](https://panel.volleystation.com/website/809/pl/players/7)12',
  '10',
  '1',
  '1',
].join('\n');

describe('parseVolleyStation (player tables)', () => {
  it('extracts both teams with players and totals', () => {
    const teams = parseVolleyStation(REPORT);
    const gladiators = teams.find((t) => t.teamName === 'Gladiatorzy');
    const angels = teams.find((t) => t.teamName === 'Angels ZTP');

    expect(gladiators?.players).toEqual([
      expect.objectContaining({ number: 9, name: 'Bogdan Voropai', points: 18, attack: 15, block: 2, serve: 1 }),
      expect.objectContaining({ number: 11, name: 'Igor Mianowany', points: 6, attack: 5, block: 0, serve: 1 }),
    ]);
    expect(gladiators?.totals).toEqual({ points: 24, attack: 20, block: 2, serve: 2, opponentErrors: 10 });
    expect(angels?.players[0]).toMatchObject({ number: 7, name: 'Jan Kowalski', points: 12 });
  });
});

describe('parseVolleyStationFullReport', () => {
  const report = parseVolleyStationFullReport(REPORT, '2026-10-04T18:00:00');

  it('reads match metadata', () => {
    expect(report.duration).toBe('1h 12m');
    expect(report.spectators).toBe(40);
    expect(report.referee).toBe('Jan Sędzia');
    expect(report.date).toBe('2026-10-04T18:00:00');
    expect(report.volleyStationUrl).toContain('panel.volleystation.com');
  });

  it('reads the set-by-set score', () => {
    expect(report.homeSetsWon).toBe(2);
    expect(report.awaySetsWon).toBe(1);
    expect(report.sets).toEqual([
      { setNumber: 1, homeScore: 25, awayScore: 22 },
      { setNumber: 2, homeScore: 23, awayScore: 25 },
      { setNumber: 3, homeScore: 15, awayScore: 10 },
    ]);
  });

  it('separates the MVP name from the team name', () => {
    expect(report.mvp).toMatchObject({ number: 9, name: 'Bogdan Voropai' });
  });
});

describe('computeLeaderboards', () => {
  it('aggregates player stats across reports and flags own-team players', () => {
    const r1 = parseVolleyStationFullReport(REPORT);
    const r2 = parseVolleyStationFullReport(REPORT);
    const boards = computeLeaderboards([r1, r2], createOwnTeamMatcher({ name: 'Angels ZTP' }));

    expect(boards.topScorers[0]).toMatchObject({ name: 'Bogdan Voropai', totalPoints: 36, matchesPlayed: 2 });
    expect(boards.angelsScorers).toHaveLength(1);
    expect(boards.angelsScorers[0]).toMatchObject({ name: 'Jan Kowalski', totalPoints: 24, isAngels: true });
  });
});

describe('parseVolleyStationTable', () => {
  it('parses a tab-separated standings table', () => {
    const raw = [
      'Lp\tDrużyna\tPunkty\tMecze\tWygr\tPrzegr\tSety+\tSety-\tPkt+\tPkt-',
      '1\tAAngels ZTP\t15\t6\t5\t1\t16\t5\t500\t420',
      '2\tGGladiatorzy\t12\t6\t4\t2\t13\t8\t480\t450',
    ].join('\n');

    const table = parseVolleyStationTable(raw);
    expect(table).toHaveLength(2);
    expect(table[0]).toMatchObject({
      position: 1,
      teamName: 'Angels ZTP',
      points: 15,
      matchesPlayed: 6,
      matchesWon: 5,
      matchesLost: 1,
      setsWon: 16,
      setsLost: 5,
    });
    expect(table[1].teamName).toBe('Gladiatorzy');
  });

  it('parses a cell-per-line copy from the website', () => {
    const raw = ['1', '[KKoty](https://x.pl/t/1)', '9', '4', '3', '1', '10', '4', '300', '250', '2', '[RRekiny](https://x.pl/t/2)', '3', '4', '1', '3'].join('\n');
    const table = parseVolleyStationTable(raw);
    expect(table.map((t) => t.teamName)).toEqual(['Koty', 'Rekiny']);
    expect(table[0]).toMatchObject({ position: 1, points: 9, teamUrl: 'https://x.pl/t/1', form: ['W', 'W', 'W', 'P'] });
    expect(table[1]).toMatchObject({ position: 2, points: 3, matchesWon: 1, matchesLost: 3 });
  });

  it('returns an empty list for empty input', () => {
    expect(parseVolleyStationTable('   ')).toEqual([]);
  });
});
