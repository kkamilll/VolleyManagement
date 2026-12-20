import { beforeEach, describe, expect, it } from 'vitest';
import { call, DEMO, loginAs, logout } from '../helpers/api';
import { GET as listSeasons, POST as archive } from '@/app/api/admin/seasons/route';
import { DELETE as deleteSeason, POST as restore } from '@/app/api/admin/seasons/[id]/route';
import { GET as listEvents } from '@/app/api/events/route';
import { GET as listUsers } from '@/app/api/users/route';
import { readDatabaseAsync, writeDatabaseAsync } from '@/lib/db';
import { DEFAULT_CLUB_ID } from '@/lib/clubs';

beforeEach(() => logout());

const params = (id: string) => ({ params: { id } });

describe('season archive lifecycle', () => {
  it('only club admins can archive a season', async () => {
    await loginAs(DEMO.player);
    expect((await call(archive, { body: { seasonName: 'Sezon 2026/27' } })).status).toBe(403);

    await loginAs(DEMO.coach);
    expect((await call(archive, { body: { seasonName: 'Sezon 2026/27' } })).status).toBe(403);
  });

  it('validates the season name', async () => {
    await loginAs(DEMO.manager);
    expect((await call(archive, { body: { seasonName: 'ab' } })).status).toBe(400);
  });

  let seasonId = '';

  it('archives the season: snapshots data, clears it and resets player stats', async () => {
    const db = await readDatabaseAsync(DEFAULT_CLUB_ID);
    db.leagueTable = [
      { id: 't1', position: 1, teamName: 'Gladiatorzy', matchesPlayed: 6, points: 15, setsWon: 16, setsLost: 5, pointsWon: 0, pointsLost: 0, form: [] },
      { id: 't2', position: 2, teamName: 'AAngels ZTP', matchesPlayed: 6, points: 12, setsWon: 13, setsLost: 8, pointsWon: 0, pointsLost: 0, form: [] },
    ];
    await writeDatabaseAsync(db, DEFAULT_CLUB_ID);
    const eventsBefore = db.events.length;
    expect(eventsBefore).toBeGreaterThan(0);

    await loginAs(DEMO.manager);
    const res = await call(archive, { body: { seasonName: 'Sezon 2026/27' } });
    expect(res.status).toBe(200);
    seasonId = res.body.season.id;

    expect(res.body.season.summary).toMatchObject({ totalEvents: eventsBefore });
    expect(res.body.season.summary.leagueStanding).toMatch(/^2\. miejsce/);
    for (const user of res.body.season.snapshot.users) expect(user).not.toHaveProperty('passwordHash');

    expect((await call(listEvents)).body.events).toEqual([]);
    const users = (await call(listUsers)).body.users;
    expect(users.every((u: { stats?: { totalPoints?: number } }) => !u.stats || u.stats.totalPoints === 0)).toBe(true);

    const seasons = (await call(listSeasons)).body.seasons;
    expect(seasons.map((s: { id: string }) => s.id)).toContain(seasonId);
  });

  it('serves archived data read-only through the season header', async () => {
    await loginAs(DEMO.player);
    const archived = await call(listEvents, { headers: { 'x-season-id': seasonId } });
    expect(archived.body.events.length).toBeGreaterThan(0);
  });

  it('restores and deletes an archive', async () => {
    await loginAs(DEMO.manager);
    const restored = await restore(new Request('http://localhost/api/admin/seasons/x', { method: 'POST', body: JSON.stringify({ action: 'restore' }) }), params(seasonId));
    expect(restored.status).toBe(200);
    expect((await call(listEvents)).body.events.length).toBeGreaterThan(0);

    const deleted = await deleteSeason(new Request('http://localhost/api/admin/seasons/x', { method: 'DELETE' }), params(seasonId));
    expect(deleted.status).toBe(200);
    expect((await call(listSeasons)).body.seasons).toEqual([]);
  });
});
