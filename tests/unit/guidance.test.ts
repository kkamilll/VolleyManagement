import { describe, expect, it } from 'vitest';
import { APP_SECTIONS, getDesktopNav, getMobileNav, isSectionActive } from '@/lib/app-sections';
import { getNextUp } from '@/lib/next-event';
import { getOnboardingSteps, MIN_SQUAD } from '@/lib/onboarding';
import type { EventItem } from '@/lib/types';

const NOW = Date.parse('2026-10-01T12:00:00');
const EMPTY = { players: 0, upcomingEvents: 0, tactics: 0, fees: 0 };
const isOurs = (name: string) => name === 'Orły';

const event = (over: Partial<EventItem>): EventItem =>
  ({ id: 'e1', type: 'TRENING', title: 'Trening', date: '2026-10-02T19:00:00', attendees: [], ...over }) as EventItem;

const ids = (list: { id: string }[]) => list.map((item) => item.id);

describe('navigation', () => {
  const users = [{ role: 'ZAWODNIK' }, { role: 'TRENER' }, { role: 'KIEROWNIK' }, { role: 'ZAWODNIK', isCaptain: true }] as const;

  it('offers the same sections on desktop and mobile, without duplicates', () => {
    for (const user of users) {
      const desktop = getDesktopNav(user);
      const mobile = getMobileNav(user);
      const all = ids([...desktop.main, ...desktop.more]);
      expect(new Set(all).size).toBe(all.length);
      expect(ids([...mobile.main, ...mobile.more]).sort()).toEqual(all.sort());
    }
  });

  it('shows the club panel only to staff and captains', () => {
    const hasAdmin = users.map((user) => ids(getDesktopNav(user).main).includes('admin'));
    expect(hasAdmin).toEqual([false, true, true, true]);
  });

  it('marks only the current section as active', () => {
    expect(isSectionActive(APP_SECTIONS.dashboard, '/')).toBe(true);
    expect(isSectionActive(APP_SECTIONS.dashboard, '/events')).toBe(false);
    expect(isSectionActive(APP_SECTIONS.admin, '/admin/raport-sezonu')).toBe(true);
    expect(isSectionActive(APP_SECTIONS.team, '/teams')).toBe(false);
    expect(isSectionActive(APP_SECTIONS.team, null)).toBe(false);
  });
});

describe('getOnboardingSteps', () => {
  it('guides a manager through the whole setup in order', () => {
    expect(ids(getOnboardingSteps({ role: 'KIEROWNIK' }, EMPTY))).toEqual(['invite', 'event', 'tactic', 'fee']);
  });

  it('skips steps the user has no permission for', () => {
    expect(ids(getOnboardingSteps({ role: 'TRENER' }, EMPTY))).toEqual(['invite', 'event', 'tactic']);
    expect(ids(getOnboardingSteps({ role: 'ZAWODNIK' }, EMPTY))).toEqual(['profile']);
  });

  it('ticks steps off based on the club data', () => {
    const steps = getOnboardingSteps({ role: 'KIEROWNIK' }, { players: MIN_SQUAD, upcomingEvents: 1, tactics: 0, fees: 2 });
    expect(steps.filter((s) => !s.done).map((s) => s.id)).toEqual(['tactic']);

    const player = { role: 'ZAWODNIK', position: 'Libero', number: 5, phone: '500600700' } as const;
    expect(getOnboardingSteps(player, EMPTY).every((s) => s.done)).toBe(true);
  });
});

describe('getNextUp', () => {
  const fixture = { homeTeam: 'Orły', awayTeam: 'Sokoły', date: '2026-10-04T17:00:00' };

  it('never shows a league match next to the attendance of an earlier training', () => {
    expect(getNextUp([event({})], [fixture], isOurs, NOW)).toEqual({ event: event({}) });
  });

  it('joins a calendar match with the league fixture played that day', () => {
    const match = event({ type: 'MECZ', date: '2026-10-04T16:45:00' });
    expect(getNextUp([match], [fixture], isOurs, NOW)).toEqual({ event: match, fixture });
  });

  it('shows an earlier league match on its own when it is missing from the calendar', () => {
    expect(getNextUp([event({ date: '2026-10-09T19:00:00' })], [fixture], isOurs, NOW)).toEqual({ fixture });
    expect(getNextUp([], [fixture], isOurs, NOW)).toEqual({ fixture });
  });

  it('ignores finished, past and other teams’ matches', () => {
    const fixtures = [
      { ...fixture, isFinished: true },
      { ...fixture, date: '2026-09-01T17:00:00' },
      { ...fixture, homeTeam: 'Wilki' },
    ];
    expect(getNextUp([event({ isCompleted: true }), event({ date: '2026-09-20T19:00:00' })], fixtures, isOurs, NOW)).toEqual({});
  });
});
