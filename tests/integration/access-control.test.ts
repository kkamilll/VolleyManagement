import { beforeEach, describe, expect, it } from 'vitest';
import { call, DEMO, loginAs, logout } from '../helpers/api';
import { GET as listUsers, POST as createUser } from '@/app/api/users/route';
import { PUT as updatePermissions } from '@/app/api/admin/permissions/route';
import { POST as register } from '@/app/api/auth/register/route';
import { POST as login } from '@/app/api/auth/login/route';
import { GET as listFees } from '@/app/api/fees/route';
import { POST as pay } from '@/app/api/fees/pay/route';
import { GET as listEvents, POST as createEvent } from '@/app/api/events/route';
import { createClubRecordAsync, updateClubRecordAsync } from '@/lib/clubs';

beforeEach(() => logout());

describe('GET /api/users', () => {
  it('requires a session', async () => {
    expect((await call(listUsers)).status).toBe(401);
  });

  it('never exposes password hashes', async () => {
    await loginAs(DEMO.player);
    const res = await call(listUsers);
    expect(res.status).toBe(200);
    expect(res.body.users.length).toBeGreaterThan(3);
    for (const user of res.body.users) expect(user).not.toHaveProperty('passwordHash');
  });
});

describe('POST /api/users (adding members)', () => {
  const member = { name: 'Dodany Zawodnik', email: 'dodany@volley.pl', password: 'start123', role: 'ZAWODNIK' };

  it('is forbidden for players', async () => {
    await loginAs(DEMO.player);
    expect((await call(createUser, { body: member })).status).toBe(403);
  });

  it('lets the coach add a member who can then log in', async () => {
    await loginAs(DEMO.coach);
    expect((await call(createUser, { body: member })).status).toBe(200);

    logout();
    expect((await call(login, { body: { email: member.email, password: member.password } })).status).toBe(200);
  });
});

describe('PUT /api/admin/permissions', () => {
  it('is forbidden for players', async () => {
    await loginAs(DEMO.player);
    const res = await call(updatePermissions, { method: 'PUT', body: { userId: 'usr_zawodnik_2', role: 'TRENER' } });
    expect(res.status).toBe(403);
  });

  it("does not let a coach change the manager's account or their own", async () => {
    await loginAs(DEMO.coach);
    const onManager = await call(updatePermissions, { method: 'PUT', body: { userId: 'usr_kierownik', role: 'ZAWODNIK' } });
    const onSelf = await call(updatePermissions, {
      method: 'PUT',
      body: { userId: 'usr_trener', permissions: { canManageMatches: true } },
    });
    expect(onManager.status).toBe(403);
    expect(onSelf.status).toBe(403);
  });

  it('does not let a coach grant finance or admin rights', async () => {
    await loginAs(DEMO.coach);
    const res = await call(updatePermissions, {
      method: 'PUT',
      body: { userId: 'usr_zawodnik_2', permissions: { canManageFees: true } },
    });
    expect(res.status).toBe(403);
  });

  it('lets the manager grant permissions, which then take effect', async () => {
    await loginAs(DEMO.manager);
    const res = await call(updatePermissions, {
      method: 'PUT',
      body: { userId: 'usr_zawodnik_2', permissions: { canManageFees: true } },
    });
    expect(res.status).toBe(200);
    expect(res.body.user.permissions.canManageFees).toBe(true);

    // usr_zawodnik_2 (piotr@) może teraz rozliczać cudze składki
    await loginAs(DEMO.otherPlayer);
    expect((await call(pay, { body: { paymentId: 'pay_5', method: 'GOTOWKA' } })).status).toBe(200);
  });

  it('prevents the only manager from demoting themselves', async () => {
    await loginAs(DEMO.manager);
    const res = await call(updatePermissions, { method: 'PUT', body: { userId: 'usr_kierownik', role: 'ZAWODNIK' } });
    expect(res.status).toBe(400);
  });
});

describe('events', () => {
  const event = { title: 'Sparing z Rekinami', type: 'SPARING', date: '2027-01-10T18:00:00', location: 'Hala OSiR' };

  it('players cannot create events, coaches can', async () => {
    await loginAs(DEMO.player);
    expect((await call(createEvent, { body: event })).status).toBe(403);

    await loginAs(DEMO.coach);
    const res = await call(createEvent, { body: event });
    expect(res.status).toBe(200);

    const events = (await call(listEvents)).body.events;
    expect(events.some((e: { title: string }) => e.title === 'Sparing z Rekinami')).toBe(true);
  });

  it('validates required fields', async () => {
    await loginAs(DEMO.coach);
    expect((await call(createEvent, { body: { ...event, location: '' } })).status).toBe(400);
  });
});

describe('multi-club data isolation', () => {
  it("keeps a second club's members and data separate from the demo club", async () => {
    const club = await createClubRecordAsync({
      name: 'Rekiny Gdańsk',
      city: 'Gdańsk',
      ownerName: 'Anna Nowak',
      ownerEmail: 'anna@rekiny.pl',
    });

    // Pierwsza osoba w pustym klubie zostaje jego kierownikiem
    const reg = await call(register, {
      body: { name: 'Anna Nowak', email: 'anna@rekiny.pl', password: 'rekiny123', inviteCode: club.inviteCode, role: 'KIEROWNIK' },
      headers: { 'x-forwarded-for': '10.1.1.1' },
    });
    expect(reg.status).toBe(200);
    expect(reg.body.user).toMatchObject({ role: 'KIEROWNIK', clubId: club.id });

    const users = (await call(listUsers)).body.users;
    expect(users.map((u: { email: string }) => u.email)).toEqual(['anna@rekiny.pl']);

    const fees = (await call(listFees)).body;
    expect(fees.fees).toEqual([]);

    // Płatność z klubu demo nie istnieje z perspektywy innego klubu
    expect((await call(pay, { body: { paymentId: 'pay_6', method: 'GOTOWKA' } })).status).toBe(404);
  });

  it('cuts off members of a suspended club, including existing sessions', async () => {
    await loginAs('anna@rekiny.pl', 'rekiny123');
    expect((await call(listUsers)).status).toBe(200);

    await updateClubRecordAsync('rekiny-gdansk', { isActive: false });
    expect((await call(listUsers)).status).toBe(401);
    expect((await call(login, { body: { email: 'anna@rekiny.pl', password: 'rekiny123' } })).status).toBe(401);
  });
});
