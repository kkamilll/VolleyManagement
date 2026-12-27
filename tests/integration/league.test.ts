import { beforeEach, describe, expect, it } from 'vitest';
import { call, DEMO, loginAs, logout } from '../helpers/api';
import { GET as getLeague, POST as leagueAction } from '@/app/api/league/route';
import { DELETE as deleteMatch, GET as listMatches, POST as addMatch, PUT as updateMatch } from '@/app/api/matches/route';
import { DELETE as deleteReport, GET as listReports, PATCH as linkReport, POST as importReport } from '@/app/api/league-reports/route';
import { GET as listAnnouncements } from '@/app/api/announcements/route';
import { GET as listEvents } from '@/app/api/events/route';
import { GET as listUsers } from '@/app/api/users/route';
import { POST as register } from '@/app/api/auth/register/route';
import { createClubRecordAsync } from '@/lib/clubs';

beforeEach(() => logout());

const action = (body: object) => call(leagueAction, { body });
const link = (n: number) => `(https://panel.volleystation.com/website/809/pl/matches/${n}/)`;

async function loginToNewClub(name: string, email: string) {
  const club = await createClubRecordAsync({ name, city: '', leagueName: 'Liga Pomorska', ownerName: 'X', ownerEmail: email });
  const res = await call(register, {
    body: { name: 'Szef Klubu', email, password: 'haslo123', inviteCode: club.inviteCode, role: 'KIEROWNIK' },
  });
  expect(res.status).toBe(200);
}

describe('league phases', () => {
  it('only match managers can edit the table', async () => {
    await loginAs(DEMO.coach);
    expect((await action({ action: 'UPDATE_TABLE', table: [] })).status).toBe(403);
    expect((await action({ action: 'CREATE_PHASE', name: 'Faza II' })).status).toBe(403);
  });

  it('creates, splits, switches and deletes phases', async () => {
    await loginAs(DEMO.manager);
    const phaseId = (await action({ action: 'CREATE_PHASE', name: 'Faza II' })).body.phase.id;
    expect((await action({ action: 'SWITCH_PHASE', phaseId })).body.activeLeaguePhaseId).toBe(phaseId);

    const split = await action({ action: 'SPLIT_PHASE', sourcePhaseId: 'faza_1', newPhaseName: 'Finał', startRank: 1, endRank: 3 });
    expect(split.body.phase.table.map((t: { position: number }) => t.position)).toEqual([1, 2, 3]);

    expect((await action({ action: 'DELETE_PHASE', phaseId })).status).toBe(200);
    expect((await call(getLeague)).body.leaguePhases.length).toBeGreaterThan(0);
  });

  it("does not leak the default club's table into another club", async () => {
    await loginAs(DEMO.manager);
    await action({ action: 'UPDATE_TABLE', phaseId: 'faza_1', table: [{ id: 't', teamName: 'Zmieniona', position: 1 }] });

    await loginToNewClub('Rekiny Gdańsk', 'szef@rekiny.pl');
    expect((await call(getLeague)).body.leaguePhases).toEqual([]);
    await action({ action: 'UPDATE_TABLE', table: [{ id: 'r', teamName: 'Rekiny', position: 1 }] });

    const { leaguePhases } = (await call(getLeague)).body;
    expect(leaguePhases).toHaveLength(1);
    expect(leaguePhases[0].table.map((t: { teamName: string }) => t.teamName)).toEqual(['Rekiny']);
  });

  it('adds and removes a photo series', async () => {
    await loginAs(DEMO.coach);
    const res = await action({ action: 'ADD_PHOTOS_BATCH', photos: ['/a.jpg', { url: '/b.jpg', title: 'B' }], matchName: 'Finał' });
    expect(res.body.photos).toHaveLength(2);
    const { seriesId } = res.body.photos[0];
    await action({ action: 'DELETE_SERIES', seriesId });
    const { leaguePhotos } = (await call(getLeague)).body;
    expect(leaguePhotos.some((p: { seriesId?: string }) => p.seriesId === seriesId)).toBe(false);
  });
});

describe('matches', () => {
  const sets = [{ teamScore: 25, opponentScore: 20 }, { teamScore: 25, opponentScore: 18 }, { teamScore: 25, opponentScore: 22 }];

  it("announces a result with the club's own name", async () => {
    await loginToNewClub('Orły Poznań', 'szef@orly.pl');
    const res = await call(addMatch, { body: { opponent: 'Sokoły', date: '2026-11-01', sets, isHome: true } });
    expect(res.body.match).toMatchObject({ teamSetsWon: 3, opponentSetsWon: 0 });

    const [latest] = (await call(listAnnouncements)).body.announcements;
    expect(latest.title).toContain('Orły Poznań 3:0 Sokoły');
    expect((await call(listMatches)).body.stats).toMatchObject({ totalWins: 1, winRate: 100 });

    const { id } = res.body.match;
    expect((await call(updateMatch, { method: 'PUT', body: { id, mvp: ' Jan ' } })).body.match.mvp).toBe('Jan');
    expect((await call(deleteMatch, { method: 'DELETE', path: `/api/matches?id=${id}` })).status).toBe(200);
    expect((await call(listMatches)).body.matches).toEqual([]);
  });

  it("keeps other teams' games out of our results in a batch import", async () => {
    await loginAs(DEMO.manager);
    const before = (await call(listMatches)).body.matches.length;
    const base = { date: '2026-11-08T17:00:00', teamSetsWon: 3, opponentSetsWon: 1 };
    const res = await call(addMatch, {
      body: {
        action: 'BATCH_IMPORT',
        matchesToImport: [
          { ...base, opponent: 'Volleyboars', isAngels: true },
          { ...base, opponent: 'Koty vs Czelendż', isAngels: false },
        ],
        scheduleMatches: [{ round: 9, matchNumber: 1, homeTeam: 'Koty', awayTeam: 'Czelendż', url: '' }],
      },
    });
    expect(res.body).toMatchObject({ importedMatchesCount: 1, importedScheduleCount: 1 });
    expect((await call(listMatches)).body.matches).toHaveLength(before + 1);
  });
});

describe('VolleyStation schedule import', () => {
  it("does not overwrite our result with another team's game or a rematch", async () => {
    await loginAs(DEMO.manager);
    const rawText = [
      '4 października 2026, Niedziela',
      `[Runda: 1Nr 501AAngels ZTP3:0SSokoły Luboń]${link(1)}`,
      `[Runda: 1Nr 502SSokoły Luboń1:3CCzelendż]${link(2)}`,
      '6 grudnia 2026, Niedziela',
      `[Runda: 8Nr 560SSokoły Luboń3:2AAngels ZTP]${link(3)}`,
      '10 stycznia 2099, Niedziela',
      `[Runda: 9Nr 570AAngels ZTP18:30SSokoły Luboń]${link(4)}`,
    ].join('\n');
    const res = await call(importReport, { body: { rawText, mode: 'schedule', autoCreateMatch: true } });
    expect(res.body).toMatchObject({ type: 'SCHEDULE', createdCount: 3, updatedCount: 0 });

    const { matches } = (await call(listMatches)).body;
    const score = (id: string) => {
      const m = matches.find((x: { id: string }) => x.id === id);
      return [m.teamSetsWon, m.opponentSetsWon];
    };
    expect(score('mat_lals_501')).toEqual([3, 0]);
    expect(score('mat_lals_560')).toEqual([2, 3]);
    expect((await call(getLeague)).body.leagueSchedule).toEqual(
      expect.arrayContaining([expect.objectContaining({ matchNumber: 502, homeSetsWon: 1 })])
    );
    expect((await call(listEvents)).body.events.some((e: { id: string }) => e.id === 'evt_lals_570')).toBe(true);

    const again = await call(importReport, { body: { rawText, mode: 'schedule' } });
    expect(again.body).toMatchObject({ createdCount: 0, updatedCount: 3 });
  });
});

describe('VolleyStation match reports', () => {
  const report = (home: string, away: string) =>
    [
      'Wynik meczu', `[${home}](https://x.pl/1)25 25 25 3`, `[${away}](https://x.pl/2)20 21 22 0`, 'Czas trwania', '1:10',
      `[${home}](https://x.pl/1)`, 'Nr', 'Zawodnik', '7', '[Jan Kowalski](https://x.pl/players/7)12', '8', '3', '1',
      `[${away}](https://x.pl/2)`, 'Nr', 'Zawodnik', '4', '[Adam Rywal](https://x.pl/players/4)9', '7', '1', '1',
    ].join('\n');

  it('creates a match, and a repeated import keeps the link intact', async () => {
    await loginAs(DEMO.manager);
    const body = { rawText: report('Angels ZTP', 'Nowy Rywal'), date: '2026-11-20', autoCreateMatch: true };
    const reportId = (await call(importReport, { body })).body.reports[0].id;
    expect((await call(importReport, { body })).body.reports[0].id).toBe(reportId);

    const matches = (await call(listMatches)).body.matches.filter((m: { opponent: string }) => m.opponent === 'Nowy Rywal');
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ teamSetsWon: 3, opponentSetsWon: 0 });
    expect(matches[0].linkedReport.id).toBe(reportId);

    expect((await call(linkReport, { method: 'PATCH', body: { reportId, matchId: '' } })).status).toBe(200);
    expect((await call(deleteReport, { method: 'DELETE', path: `/api/league-reports?id=${reportId}` })).status).toBe(200);
  });

  it('saves a report of other teams without adding it to our results', async () => {
    await loginAs(DEMO.manager);
    const before = (await call(listMatches)).body.matches.length;
    const res = await call(importReport, { body: { rawText: report('Sokoły', 'Rekiny'), autoCreateMatch: true } });
    expect(res.status).toBe(200);
    expect((await call(listMatches)).body.matches).toHaveLength(before);
    const titles = (await call(listReports)).body.reports.map((r: { matchTitle: string }) => r.matchTitle);
    expect(titles).toContain('Sokoły vs Rekiny (3:0)');
  });

  it('rejects empty input and users without permission', async () => {
    await loginAs(DEMO.coach);
    expect((await call(importReport, { body: { rawText: 'x' } })).status).toBe(403);
    await loginAs(DEMO.manager);
    expect((await call(importReport, { body: { rawText: ' ' } })).status).toBe(400);
  });

  it('updates roster statistics from the player ranking', async () => {
    await loginAs(DEMO.manager);
    const row = ['1', 'Jan Kowalski', 'Atakujący', 'ANG', '55', '40', '10', '5', '20%', '1', '2', '-', '-'].join('\t');
    const res = await call(importReport, { body: { rawText: `Pozycja\tPunkty\n${row}` } });
    expect(res.body).toMatchObject({ type: 'RANKINGS', rankingsCount: 1, angelsCount: 1 });
    const jan = (await call(listUsers)).body.users.find((u: { name: string }) => u.name === 'Jan Kowalski');
    expect(jan.stats).toMatchObject({ totalPoints: 55, attackPoints: 40, blockPoints: 10, acePoints: 5 });
  });
});
