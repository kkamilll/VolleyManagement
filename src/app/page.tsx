'use client';

import React, { useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useClub } from '@/context/ClubContext';
import { useSeasonArchive } from '@/lib/season-archive-context';
import { ChevronRight, Pin } from 'lucide-react';
import { 
  EventItem, 
  Fee, 
  FeePayment, 
  Announcement,
  AttendanceStatus 
} from '@/lib/types';
import { isOwnTeam } from '@/lib/own-team';
import PlayerChecklist, { EVENT_TYPE_LABEL } from '@/components/PlayerChecklist';
import GettingStarted from '@/components/GettingStarted';
import NextEventCard from '@/components/NextEventCard';
import { APP_SECTIONS, type AppSection } from '@/lib/app-sections';
import { getNextUp, getUpcomingEvents } from '@/lib/next-event';
import { getOnboardingSteps } from '@/lib/onboarding';
import { canManageEvents } from '@/lib/permissions';
import type { ScoutingReport, TacticalMaterial, TacticalPlay, TrainingPlan, User } from '@/lib/types';

function DashboardContent() {
  const { user } = useAuth();
  const { club } = useClub();
  const clubName = club?.name || 'Angels ZTP';
  const { isArchiveMode } = useSeasonArchive();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [fees, setFees] = useState<Fee[]>([]);
  const [userPayments, setUserPayments] = useState<FeePayment[]>([]);
  const [treasury, setTreasury] = useState<any>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [leagueData, setLeagueData] = useState<any>(null);
  const [tactics, setTactics] = useState<TacticalPlay[]>([]);
  const [materials, setMaterials] = useState<TacticalMaterial[]>([]);
  const [scoutingReports, setScoutingReports] = useState<ScoutingReport[]>([]);
  const [trainingPlans, setTrainingPlans] = useState<TrainingPlan[]>([]);
  const [playersCount, setPlayersCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [updatingAttendance, setUpdatingAttendance] = useState(false);

  const fetchData = async () => {
    try {
      const [eventsRes, feesRes, annRes, leagueRes, tacticsRes, trainingsRes, usersRes] = await Promise.allSettled([
        fetch('/api/events').then(r => r.ok ? r.json() : null).catch(() => null),
        fetch('/api/fees').then(r => r.ok ? r.json() : null).catch(() => null),
        fetch('/api/announcements').then(r => r.ok ? r.json() : null).catch(() => null),
        fetch('/api/league').then(r => r.ok ? r.json() : null).catch(() => null),
        fetch('/api/tactics').then(r => r.ok ? r.json() : null).catch(() => null),
        fetch('/api/trainings').then(r => r.ok ? r.json() : null).catch(() => null),
        fetch('/api/users').then(r => r.ok ? r.json() : null).catch(() => null)
      ]);

      if (tacticsRes.status === 'fulfilled' && tacticsRes.value) {
        setTactics(tacticsRes.value.tactics || []);
        setMaterials(tacticsRes.value.materials || []);
        setScoutingReports(tacticsRes.value.scoutingReports || []);
      }
      if (trainingsRes.status === 'fulfilled' && trainingsRes.value) {
        setTrainingPlans(trainingsRes.value.plans || []);
      }

      if (usersRes.status === 'fulfilled' && usersRes.value) {
        setPlayersCount((usersRes.value.users || []).filter((u: User) => u.role === 'ZAWODNIK').length);
      }
      if (eventsRes.status === 'fulfilled' && eventsRes.value) {
        setEvents(eventsRes.value.events || []);
      }
      if (feesRes.status === 'fulfilled' && feesRes.value) {
        setFees(feesRes.value.fees || []);
        setUserPayments(feesRes.value.userPayments || []);
        setTreasury(feesRes.value.treasury);
      }
      if (annRes.status === 'fulfilled' && annRes.value) {
        setAnnouncements(annRes.value.announcements || []);
      }
      if (leagueRes.status === 'fulfilled' && leagueRes.value) {
        setLeagueData(leagueRes.value);
      }
    } catch (e) {
      console.error('Error fetching dashboard data:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [user]);

  const handleQuickAttendance = async (eventId: string, status: AttendanceStatus) => {
    if (isArchiveMode) {
      alert('W trybie archiwum deklarowanie obecności jest zablokowane.');
      return;
    }
    if (!user) {
      alert('Musisz być zalogowany, aby zadeklarować obecność');
      return;
    }
    setUpdatingAttendance(true);
    try {
      const res = await fetch(`/api/events/${eventId}/attendance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        await fetchData();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setUpdatingAttendance(false);
    }
  };

  const { event: nextEvent, fixture } = getNextUp(
    events,
    leagueData?.leagueSchedule || [],
    (name) => name === clubName || isOwnTeam(name)
  );
  const upcomingEvents = getUpcomingEvents(events);
  const followingEvents = upcomingEvents.filter((e) => e.id !== nextEvent?.id).slice(0, 4);
  const pinnedAnnouncement = announcements.find((a) => a.isPinned || a.priority !== 'NORMALNY');
  const unpaidTotal = userPayments
    .filter((p) => p.status === 'OCZEKUJE' || p.status === 'ZALEGLE')
    .reduce((sum, p) => sum + p.amount, 0);

  const onboardingSteps = user
    ? getOnboardingSteps(user, {
        players: playersCount,
        upcomingEvents: upcomingEvents.length,
        tactics: tactics.length,
        fees: fees.length,
      })
    : [];

  const shortcuts: { section: AppSection; detail: string }[] = [
    { section: APP_SECTIONS.events, detail: APP_SECTIONS.events.description },
    {
      section: APP_SECTIONS.fees,
      detail: `${unpaidTotal > 0 ? `Do zapłaty: ${unpaidTotal} zł` : 'Nie masz nic do zapłaty'}. W kasie drużyny: ${treasury?.balance ?? 0} zł.`,
    },
    { section: APP_SECTIONS.tactics, detail: APP_SECTIONS.tactics.description },
    { section: APP_SECTIONS.help, detail: APP_SECTIONS.help.description },
  ];

  return (
    <div className="w-full max-w-[2000px] mx-auto px-3 sm:px-6 lg:px-10 xl:px-12 pt-5 sm:pt-8 pb-28 md:pb-12 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
          Cześć{user?.name ? `, ${user.name.split(' ')[0]}` : ''}!
        </h1>
        <p className="text-sm text-slate-600 mt-1">Zacznij od góry: najpierw to, co jest do zrobienia, niżej plany drużyny.</p>
      </div>

      {loading ? (
        <div className="space-y-6" role="status" aria-label="Wczytywanie pulpitu">
          <div className="h-56 rounded-3xl bg-white border border-slate-200 animate-pulse" />
          <div className="h-44 rounded-3xl bg-white border border-slate-200 animate-pulse" />
        </div>
      ) : (
        <>
          {user && !isArchiveMode && (
            <>
              <GettingStarted userId={user.id} steps={onboardingSteps} />
              <PlayerChecklist
                userId={user.id}
                events={events}
                fees={fees}
                userPayments={userPayments}
                announcements={announcements}
                tactics={tactics}
                materials={materials}
                scoutingReports={scoutingReports}
                trainingPlans={trainingPlans}
                onAttendance={handleQuickAttendance}
                onRefresh={fetchData}
                attendanceBusy={updatingAttendance}
              />
            </>
          )}

          <NextEventCard
            event={nextEvent}
            fixture={fixture}
            clubName={clubName}
            crests={leagueData?.teamCrests}
            canPlan={!isArchiveMode && canManageEvents(user)}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <section aria-labelledby="following-title" className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm">
              <div className="flex items-center justify-between gap-3 mb-3">
                <h2 id="following-title" className="text-lg font-black text-slate-900">
                  Później w planach
                </h2>
                <Link href="/events" className="text-sm font-bold text-sky-700 hover:text-sky-900 inline-flex items-center gap-1">
                  Cały terminarz
                  <ChevronRight className="w-4 h-4" />
                </Link>
              </div>
              {followingEvents.length > 0 ? (
                <ul className="divide-y divide-slate-100">
                  {followingEvents.map((ev) => (
                    <FollowingEvent key={ev.id} event={ev} status={ev.attendees?.find((a) => a.userId === user?.id)?.status} />
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-600 py-2">Na razie nie ma kolejnych terminów.</p>
              )}
            </section>

            <div className="space-y-6">
              {pinnedAnnouncement && (
                <section aria-labelledby="pinned-title" className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm">
                  <div className="flex items-center gap-2 text-sm font-bold text-amber-700">
                    <Pin className="w-4 h-4" />
                    Ważny komunikat
                  </div>
                  <h2 id="pinned-title" className="text-base font-black text-slate-900 mt-2">
                    {pinnedAnnouncement.title}
                  </h2>
                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line mt-1">{pinnedAnnouncement.content}</p>
                  <p className="text-xs text-slate-500 mt-3">
                    {pinnedAnnouncement.createdByName}, {new Date(pinnedAnnouncement.createdAt).toLocaleDateString('pl-PL')}
                  </p>
                </section>
              )}

              <nav aria-labelledby="shortcuts-title" className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm">
                <h2 id="shortcuts-title" className="text-lg font-black text-slate-900 mb-2">
                  Gdzie co znajdziesz
                </h2>
                <ul className="-mx-2">
                  {shortcuts.map(({ section, detail }) => {
                    const Icon = section.icon;
                    return (
                      <li key={section.id}>
                        <Link href={section.href} className="flex items-center gap-3 p-2 rounded-2xl hover:bg-slate-50 transition">
                          <span className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                            <Icon className="w-5 h-5" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-bold text-slate-900">{section.label}</span>
                            <span className="block text-sm text-slate-600">{detail}</span>
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </nav>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

const STATUS_LABEL: Record<AttendanceStatus, { label: string; className: string }> = {
  BEDE: { label: 'Będziesz', className: 'text-emerald-800 bg-emerald-50' },
  NIEPEWNE: { label: 'Może', className: 'text-amber-800 bg-amber-50' },
  NIE_BEDE: { label: 'Nie będzie Cię', className: 'text-rose-800 bg-rose-50' },
};

function FollowingEvent({ event, status }: { event: EventItem; status?: AttendanceStatus }) {
  const date = new Date(event.date);
  const badge = status ? STATUS_LABEL[status] : { label: 'Brak odpowiedzi', className: 'text-slate-700 bg-slate-100' };
  return (
    <li>
      <Link href={`/events?eventId=${event.id}`} className="flex items-center gap-3 py-3 group">
        <span className="w-12 text-center shrink-0">
          <span className="block text-lg font-black text-slate-900 leading-none font-mono">{date.getDate()}</span>
          <span className="block text-xs text-slate-500">{date.toLocaleDateString('pl-PL', { month: 'short' })}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-slate-900 group-hover:text-sky-700 line-clamp-2">{event.title}</span>
          <span className="block text-xs text-slate-500">
            {EVENT_TYPE_LABEL[event.type]}, {date.toLocaleDateString('pl-PL', { weekday: 'long' })}{' '}
            {date.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}
          </span>
        </span>
        <span className={`px-2 py-1 rounded-lg text-xs font-bold shrink-0 ${badge.className}`}>{badge.label}</span>
      </Link>
    </li>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-400">Ładowanie Pulpitu...</div>}>
      <DashboardContent />
    </Suspense>
  );
}
