import { beforeEach, describe, expect, it } from 'vitest';
import { call, DEMO, loginAs, loginAsSuperAdmin, logout } from '../helpers/api';
import { cookieJar } from '../helpers/cookie-jar';
import { POST as register } from '@/app/api/auth/register/route';
import { GET as downloadBackup, POST as restoreBackup } from '@/app/api/admin/backup/route';
import { GET as listPermissions, PUT as updatePermissions } from '@/app/api/admin/permissions/route';
import { GET as listUsers, POST as createUser, PUT as updateUser } from '@/app/api/users/route';
import { DELETE as deleteClub, GET as listClubs, PATCH as updateClub, POST as createClub } from '@/app/api/clubs/route';
import { GET as currentClub, POST as switchClub } from '@/app/api/clubs/current/route';
import { GET as exportAll, POST as superAction } from '@/app/api/superadmin/actions/route';
import { GET as mongoStatus } from '@/app/api/admin/mongo-status/route';
import { POST as leagueAction } from '@/app/api/league/route';

beforeEach(() => logout());

const findUser = async (id: string) =>
  (await call(listUsers)).body.users.find((u: { id: string }) => u.id === id);
const getBackup = async () => (await call(downloadBackup, { path: '/api/admin/backup?download=true' })).body;
const restore = (databasePayload: unknown) =>
  call(restoreBackup, { body: { action: 'UPLOAD_RESTORE', databasePayload } });

describe('SuperAdmin cannot be impersonated', () => {
  it("rejects registration with the SuperAdmin's e-mail", async () => {
    const res = await call(register, {
      body: { name: 'Podszywacz', email: 'Root@Test.local', password: 'haslo123', inviteCode: 'DEMO-CLUB-CODE' },
    });
    expect(res.status).toBe(400);
  });

  it("does not let a manager create an account with the SuperAdmin's e-mail", async () => {
    await loginAs(DEMO.manager);
    const res = await call(createUser, { body: { name: 'Podszywacz', email: 'root@test.local', password: 'haslo123' } });
    expect(res.status).toBe(400);
  });

  it('does not let a manager smuggle the reserved id in through a backup', async () => {
    await loginAs(DEMO.manager);
    const backup = await getBackup();
    backup.users.push({ id: 'platform_superadmin', name: 'X', email: 'x@x.pl', role: 'ZAWODNIK' });
    expect((await restore(backup)).status).toBe(400);
  });
});

describe('/api/admin/backup', () => {
  it('is available only to club admins and contains no password hashes', async () => {
    await loginAs(DEMO.coach);
    expect((await call(downloadBackup)).status).toBe(403);

    await loginAs(DEMO.manager);
    expect(JSON.stringify(await getBackup())).not.toContain('passwordHash');
  });

  it('rejects damaged files that would break logging in', async () => {
    await loginAs(DEMO.manager);
    const backup = await getBackup();
    expect((await restore({ users: 'nie-lista' })).status).toBe(400);
    expect((await restore({ ...backup, matches: {} })).status).toBe(400);
    expect((await restore({ ...backup, users: [{ id: 'a', name: 'Bez maila', role: 'ZAWODNIK' }] })).status).toBe(400);
    await loginAs(DEMO.manager);
  });

  it('restores a valid file and keeps existing passwords', async () => {
    await loginAs(DEMO.manager);
    expect((await restore({ ...(await getBackup()), polls: [] })).status).toBe(200);
    await loginAs(DEMO.player);
  });
});

describe('rejected edits leave no trace', () => {
  it('PUT /api/users does not change the name when the position is invalid', async () => {
    await loginAs(DEMO.manager);
    const before = (await findUser('usr_zawodnik_1')).name;
    const res = await call(updateUser, {
      method: 'PUT',
      body: { id: 'usr_zawodnik_1', name: 'Zmienione Nazwisko', position: 'Bramkarz' },
    });
    expect(res.status).toBe(400);
    expect((await findUser('usr_zawodnik_1')).name).toBe(before);
  });

  it('PUT /api/admin/permissions does not change the role when the permissions are refused', async () => {
    await loginAs(DEMO.coach);
    const res = await call(updatePermissions, {
      method: 'PUT',
      body: { userId: 'usr_zawodnik_3', role: 'TRENER', permissions: { isAdmin: true } },
    });
    expect(res.status).toBe(403);
    expect((await findUser('usr_zawodnik_3')).role).toBe('ZAWODNIK');
  });

  it('the last manager cannot be demoted through the profile editor either', async () => {
    await loginAs(DEMO.manager);
    const res = await call(updateUser, { method: 'PUT', body: { id: 'usr_kierownik', role: 'ZAWODNIK' } });
    expect(res.status).toBe(400);
  });
});

describe('permissions panel and team crests', () => {
  it('shows a coach the rights they really have', async () => {
    await loginAs(DEMO.manager);
    const { users } = (await call(listPermissions)).body;
    const coach = users.find((u: { id: string }) => u.id === 'usr_trener');
    expect(coach.permissions).toMatchObject({ canManageMatches: false, canManageTactics: true });
  });

  it('players cannot change team crests', async () => {
    const body = { action: 'SET_TEAM_CREST', teamName: 'Rywal', logoUrl: '/logo.jpg' };
    await loginAs(DEMO.player);
    expect((await call(leagueAction, { body })).status).toBe(403);
    await loginAs(DEMO.coach);
    expect((await call(leagueAction, { body })).status).toBe(200);
  });
});

describe('SuperAdmin: clubs', () => {
  it('is closed to club managers', async () => {
    await loginAs(DEMO.manager);
    expect((await call(createClub, { body: {} })).status).toBe(403);
    expect((await call(superAction, { body: { action: 'BROADCAST', title: 'a', content: 'b' } })).status).toBe(403);
    expect((await call(exportAll, { path: '/api/superadmin/actions?all=true' })).status).toBe(403);
    expect((await call(switchClub, { body: { clubId: 'angels-ztp' } })).status).toBe(403);
    expect((await call(deleteClub, { method: 'DELETE', path: '/api/clubs?id=x' })).status).toBe(403);
  });

  it('creates, manages and deletes a club', async () => {
    await loginAsSuperAdmin();
    const owner = { ownerName: 'Ewa Lis', ownerEmail: 'ewa@orly.pl', ownerPassword: 'orly1234' };
    expect((await call(createClub, { body: { name: 'Orły', ...owner, ownerEmail: DEMO.player } })).status).toBe(400);

    const created = await call(createClub, { body: { name: 'Orły Poznań', city: 'Poznań', ...owner } });
    expect(created.status).toBe(200);
    const clubId = created.body.club.id;

    const add = { action: 'CREATE_USER', clubId, name: 'Olek Orzeł', email: 'olek@orly.pl', password: 'orly1234' };
    expect((await call(superAction, { body: add })).body.user).toMatchObject({ role: 'ZAWODNIK', position: 'Przyjmujący' });
    expect((await call(superAction, { body: add })).status).toBe(400);

    const reset = { action: 'RESET_PASSWORD', clubId, email: 'olek@orly.pl', newPassword: 'nowe1234' };
    expect((await call(superAction, { body: reset })).status).toBe(200);
    expect((await call(superAction, { body: { action: 'BROADCAST', title: 'Uwaga', content: 'Test' } })).body.delivered).toBe(2);

    const listed = (await call(listClubs)).body.clubs.find((c: { id: string }) => c.id === clubId);
    expect(listed).toMatchObject({ totalUsers: 2, playersCount: 1 });

    expect((await call(switchClub, { body: { clubId } })).status).toBe(200);
    expect((await call(currentClub)).body.club.id).toBe(clubId);

    // Kierownik zmienia ustawienia własnego klubu, ale nie jego planu ani statusu
    await loginAs('ewa@orly.pl', 'orly1234');
    const patched = await call(updateClub, {
      method: 'PATCH',
      body: { name: 'Orły II', plan: 'PRO', isActive: false, regenerateInviteCode: true },
    });
    expect(patched.body.club).toMatchObject({ name: 'Orły II', plan: 'FREE', isActive: true });
    expect(patched.body.club.inviteCode).not.toBe(created.body.club.inviteCode);

    await loginAs('olek@orly.pl', 'nowe1234');
    const session = new Map(cookieJar);

    await loginAsSuperAdmin();
    expect((await call(deleteClub, { method: 'DELETE', path: `/api/clubs?id=${clubId}` })).status).toBe(200);

    // Sesja członka usuniętego klubu przestaje działać
    logout();
    session.forEach((value, name) => cookieJar.set(name, value));
    expect((await call(listUsers)).status).toBe(401);
  });

  it('reports the storage mode to admins only', async () => {
    await loginAs(DEMO.player);
    expect((await call(mongoStatus)).status).toBe(403);
    await loginAs(DEMO.manager);
    expect((await call(mongoStatus)).body.configured).toBe(false);
  });
});
