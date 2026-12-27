import { beforeEach, describe, expect, it } from 'vitest';
import { call, DEMO, loginAs, logout } from '../helpers/api';
import { DELETE as deleteEvent, GET as listEvents, POST as createEvent, PUT as updateEvent } from '@/app/api/events/route';
import { POST as vote } from '@/app/api/events/[id]/attendance/route';
import { DELETE as deleteAnnouncement, GET as listAnnouncements, POST as announce } from '@/app/api/announcements/route';
import { POST as markRead } from '@/app/api/announcements/[id]/read/route';
import { DELETE as deleteFee, GET as listFees, POST as createFee } from '@/app/api/fees/route';
import { POST as pay } from '@/app/api/fees/pay/route';
import { DELETE as deleteTactic, GET as listTactics, POST as tacticAction } from '@/app/api/tactics/route';
import { DELETE as deletePlan, GET as listPlans, POST as planAction } from '@/app/api/trainings/route';
import { GET as seasonReport } from '@/app/api/admin/seasons/report/route';

beforeEach(() => logout());

type ParamHandler = (req: Request, ctx: { params: { id: string } }) => Promise<Response>;
const withId = (handler: ParamHandler, id: string) => (req: Request) => handler(req, { params: { id } });

describe('events and attendance', () => {
  const event = { title: 'Turniej', type: 'TURNIEJ', date: '2099-01-10T18:00:00', location: 'Hala' };

  it('rejects an unknown type and a broken date', async () => {
    await loginAs(DEMO.coach);
    expect((await call(createEvent, { body: { ...event, type: 'PIKNIK' } })).status).toBe(400);
    expect((await call(createEvent, { body: { ...event, date: 'jutro' } })).status).toBe(400);
  });

  it('runs the whole life of a paid tournament', async () => {
    await loginAs(DEMO.coach);
    const { id, linkedFeeId } = (await call(createEvent, { body: { ...event, costPerPerson: 30 } })).body.event;
    const entryFees = async () =>
      (await call(listFees)).body.payments.filter((p: { feeId: string }) => p.feeId === linkedFeeId);
    expect((await entryFees()).length).toBeGreaterThan(3);

    await loginAs(DEMO.player);
    expect((await call(withId(vote, id), { body: { status: 'MOZE' } })).status).toBe(400);
    await call(withId(vote, id), { body: { status: 'BEDE' } });
    const changed = await call(withId(vote, id), { body: { status: 'NIE_BEDE', note: ' praca ' } });
    expect(changed.body.attendees).toHaveLength(1);
    expect(changed.body.attendees[0]).toMatchObject({ status: 'NIE_BEDE', note: 'praca' });

    await loginAs(DEMO.coach);
    const done = await call(updateEvent, { method: 'PUT', body: { id, result: { teamSetsWon: 2, opponentSetsWon: 0, sets: [] } } });
    expect(done.body.event.status).toBe('ZAKONCZONY');
    const linked = (a: { link?: string }) => a.link === `/events?eventId=${id}`;
    expect((await call(listAnnouncements)).body.announcements.filter(linked)).toHaveLength(2);

    await loginAs(DEMO.player);
    expect((await call(withId(vote, id), { body: { status: 'BEDE' } })).status).toBe(403);

    await loginAs(DEMO.coach);
    await call(deleteEvent, { method: 'DELETE', path: `/api/events?id=${id}` });
    expect((await call(listEvents)).body.events.some((e: { id: string }) => e.id === id)).toBe(false);
    expect((await call(listAnnouncements)).body.announcements.filter(linked)).toEqual([]);
    expect(await entryFees()).toEqual([]);
  });
});

describe('announcements', () => {
  it('coach publishes, player reads, coach deletes', async () => {
    await loginAs(DEMO.player);
    expect((await call(announce, { body: { title: 'x', content: 'y' } })).status).toBe(403);

    await loginAs(DEMO.coach);
    expect((await call(announce, { body: { title: ' ', content: 'y' } })).status).toBe(400);
    const { id } = (await call(announce, { body: { title: 'Zbiórka', content: '18:00' } })).body.announcement;

    await loginAs(DEMO.player);
    const before = (await call(listAnnouncements)).body.unreadCount;
    await call(withId(markRead, id), { method: 'POST' });
    await call(withId(markRead, id), { method: 'POST' });
    expect((await call(listAnnouncements)).body.unreadCount).toBe(before - 1);
    expect((await call(withId(markRead, 'brak'), { method: 'POST' })).status).toBe(404);

    await loginAs(DEMO.coach);
    expect((await call(deleteAnnouncement, { method: 'DELETE', path: `/api/announcements?id=${id}` })).status).toBe(200);
  });
});

describe('fees', () => {
  const fee = { title: 'Hala', amount: 40, dueDate: '2099-01-01' };

  it('validates amounts', async () => {
    await loginAs(DEMO.manager);
    for (const amount of [-5, 'abc', 1_000_000]) {
      expect((await call(createFee, { body: { ...fee, amount } })).status).toBe(400);
      expect((await call(createFee, { body: { action: 'ADD_TRANSACTION', title: 'X', amount } })).status).toBe(400);
    }
    expect((await call(createFee, { body: { ...fee, amount: '12,50' } })).body.fee.amount).toBe(12.5);
  });

  it('clears a stale overpayment when the manager corrects the amount', async () => {
    await loginAs(DEMO.manager);
    const { id } = (await call(createFee, { body: fee })).body.fee;
    const payment = (await call(listFees)).body.payments.find((p: { feeId: string }) => p.feeId === id);
    const settle = (customAmount: number) =>
      call(pay, { body: { paymentId: payment.id, method: 'GOTOWKA', customAmount } });

    expect((await settle(60.1)).body.payment.overpayment).toBe(20.1);
    expect((await settle(40)).body.payment).not.toHaveProperty('overpayment');

    await call(deleteFee, { method: 'DELETE', path: `/api/fees?paymentId=${payment.id}` });
    const reset = (await call(listFees)).body.payments.find((p: { id: string }) => p.id === payment.id);
    expect(reset).toMatchObject({ status: 'OCZEKUJE', amount: 40 });

    await call(deleteFee, { method: 'DELETE', path: `/api/fees?id=${id}` });
    expect((await call(listFees)).body.payments.some((p: { feeId: string }) => p.feeId === id)).toBe(false);
  });

  it('accepts only a six-digit BLIK code, also when sent as a number', async () => {
    await loginAs(DEMO.manager);
    const { payments } = (await call(listFees)).body;
    const blik = (blikCode: unknown) => call(pay, { body: { paymentId: payments[0].id, method: 'BLIK', blikCode } });
    expect((await blik('abcdef')).status).toBe(400);
    expect((await blik(123456)).status).toBe(200);
  });
});

describe('season report', () => {
  it('counts treasury income as income and agrees with the fees page', async () => {
    await loginAs(DEMO.manager);
    const add = (type: string, amount: number) =>
      call(createFee, { body: { action: 'ADD_TRANSACTION', title: type, type, amount } });
    const before = (await call(seasonReport)).body.report.financials;
    await add('INCOME', 500);
    await add('EXPENSE', 200);

    const { financials } = (await call(seasonReport)).body.report;
    expect(financials.totalSpent).toBeCloseTo(before.totalSpent + 200);
    expect(financials.balance).toBeCloseTo(before.balance + 300);
    expect(financials.balance).toBeCloseTo((await call(listFees)).body.treasury.netBalance);
  });

  it('hides finances from players and reports a missing season', async () => {
    await loginAs(DEMO.player);
    expect((await call(seasonReport)).body.report.financials).toBeNull();
    expect((await call(seasonReport, { path: '/api/x?id=brak' })).status).toBe(404);
  });
});

describe('tactics', () => {
  it('hides staff-only tactics from players and moderates suggestions', async () => {
    const act = (body: object) => call(tacticAction, { body });
    await loginAs(DEMO.player);
    expect((await act({ type: 'TACTIC', tactic: { title: 'x' } })).status).toBe(403);

    await loginAs(DEMO.coach);
    const { tactic } = (await act({ type: 'TACTIC', tactic: { title: ' Blok ', isVisibleToPlayers: false } })).body;
    expect(tactic).toMatchObject({ title: 'Blok', scope: 'OGOLNA' });
    const visible = async () => (await call(listTactics)).body.tactics.some((t: { id: string }) => t.id === tactic.id);

    await loginAs(DEMO.player);
    expect(await visible()).toBe(false);

    await loginAs(DEMO.coach);
    await act({ type: 'TOGGLE_VISIBILITY', tacticId: tactic.id, isVisibleToPlayers: true });
    const edited = await act({ type: 'UPDATE_TACTIC', tactic: { id: tactic.id, eventId: 'evt_1' } });
    expect(edited.body.tactic).toMatchObject({ title: 'Blok', eventId: 'evt_1' });

    await loginAs(DEMO.player);
    expect(await visible()).toBe(true);
    const { post } = (await act({ type: 'ADD_POST', tacticId: tactic.id, content: 'Pomysł' })).body;
    expect(post.status).toBe('OCZEKUJE');
    const accept = { type: 'UPDATE_POST_STATUS', tacticId: tactic.id, postId: post.id, status: 'ZAAKCEPTOWANY' };
    expect((await act(accept)).status).toBe(403);

    await loginAs(DEMO.coach);
    expect((await act(accept)).body.post.status).toBe('ZAAKCEPTOWANY');
    const material = { title: 'Film', type: 'VIDEO', fileUrl: 'https://x.pl' };
    expect((await act({ type: 'ADD_MATERIAL', material })).body.material.type).toBe('VIDEO');
    await call(deleteTactic, { method: 'DELETE', path: `/api/tactics?id=${tactic.id}` });
    expect(await visible()).toBe(false);
  });
});

describe('training plans', () => {
  it('coach builds a plan, player only comments', async () => {
    const act = (body: object) => call(planAction, { body });
    await loginAs(DEMO.coach);
    expect((await act({ type: 'CREATE_PLAN', plan: { title: 'x' } })).status).toBe(400);
    const { plan } = (await act({ type: 'CREATE_PLAN', plan: { title: 'Blok', date: '2026-11-02', mainGoal: 'Blok' } })).body;
    const saved = await act({ type: 'SAVE_EXERCISE', planId: plan.id, exercise: { title: 'Wyskoki' } });
    expect(saved.body.plan.exercises).toHaveLength(1);
    await act({ type: 'ADD_CONCLUSION', planId: plan.id, content: 'Dobrze' });
    await act({ type: 'UPDATE_PLAN', plan: { id: plan.id, durationMinutes: 75 } });

    await loginAs(DEMO.player);
    expect((await act({ type: 'DELETE_EXERCISE', planId: plan.id })).status).toBe(403);
    expect((await act({ type: 'ADD_COMMENT', planId: plan.id, content: 'OK' })).status).toBe(200);
    expect((await call(listPlans, { path: `/api/trainings?id=${plan.id}` })).body.plan).toMatchObject({ durationMinutes: 75 });
    expect((await call(deletePlan, { method: 'DELETE', path: `/api/trainings?id=${plan.id}` })).status).toBe(403);

    await loginAs(DEMO.coach);
    expect((await call(deletePlan, { method: 'DELETE', path: `/api/trainings?id=${plan.id}` })).status).toBe(200);
  });
});

describe('archive mode', () => {
  it.each(Object.entries({
    createEvent, updateEvent, deleteEvent, announce, createFee, deleteFee, tacticAction, deleteTactic, planAction, deletePlan,
  }))('blocks %s', async (_name, handler) => {
    await loginAs(DEMO.manager);
    const res = await call(handler as Parameters<typeof call>[0], { body: {}, headers: { 'x-season-id': 'season_1' } });
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/^Tryb archiwalny/);
  });
});
