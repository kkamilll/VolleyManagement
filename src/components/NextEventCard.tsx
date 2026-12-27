import React from 'react';
import Link from 'next/link';
import { Calendar, Clock, MapPin, Target, Users } from 'lucide-react';
import { EVENT_TYPE_LABEL } from '@/components/PlayerChecklist';
import { getGoogleMapsUrl } from '@/lib/maps';
import type { LeagueFixture } from '@/lib/next-event';
import { TeamCrestBadge } from '@/lib/team-crests';
import type { EventItem } from '@/lib/types';

interface Props {
  event?: EventItem;
  fixture?: LeagueFixture;
  clubName: string;
  crests?: Record<string, string>;
  /** Czy pokazać przycisk dodania wydarzenia, gdy nic nie jest zaplanowane */
  canPlan: boolean;
}

function Team({ name, crests, reverse }: { name: string; crests?: Record<string, string>; reverse?: boolean }) {
  return (
    <div className={`flex items-center gap-3 sm:gap-4 min-w-0 flex-1 ${reverse ? 'sm:flex-row-reverse sm:text-right' : ''}`}>
      <TeamCrestBadge teamName={name} crestsMap={crests} size="xl" rounded="rounded-2xl" className="bg-white p-0.5 shrink-0" />
      <span className="text-lg sm:text-2xl font-black leading-tight">{name}</span>
    </div>
  );
}

const linkClass = 'h-10 px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition';

/** Najbliższe wydarzenie: co, kiedy, gdzie i kto będzie. Obecność zgłasza się w liście „Do zrobienia”. */
export default function NextEventCard({ event, fixture, clubName, crests, canPlan }: Props) {
  if (!event && !fixture) {
    return (
      <section className="rounded-3xl bg-white border border-slate-200 p-6 sm:p-8 text-center">
        <Calendar className="w-8 h-8 text-slate-400 mx-auto" />
        <h2 className="text-lg font-black text-slate-900 mt-2">Nic nie jest jeszcze zaplanowane</h2>
        <p className="text-sm text-slate-600 mt-1">
          {canPlan
            ? 'Dodaj trening lub mecz, a zawodnicy będą mogli zgłosić obecność.'
            : 'Gdy trener doda trening lub mecz, zobaczysz go tutaj.'}
        </p>
        {canPlan && (
          <Link href="/events?action=new" className={`${linkClass} mt-4 bg-sky-600 hover:bg-sky-700 text-white`}>
            Dodaj wydarzenie
          </Link>
        )}
      </section>
    );
  }

  const isoDate = event?.date || fixture?.date;
  const date = isoDate ? new Date(isoDate) : null;
  const dateText = date
    ? date.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })
    : fixture?.dateStr || 'Termin do ustalenia';
  const timeText = date ? date.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }) : fixture?.timeStr;

  const teams = fixture
    ? [fixture.homeTeam, fixture.awayTeam]
    : event && event.type !== 'TRENING' && event.type !== 'TURNIEJ' && event.opponent
      ? [clubName, event.opponent]
      : null;
  const goingCount = event?.attendees?.filter((a) => a.status === 'BEDE').length ?? 0;
  const mapsUrl = event?.location ? getGoogleMapsUrl(event.location, event.locationUrl) : null;

  return (
    <section aria-labelledby="next-event-title" className="rounded-3xl overflow-hidden border border-slate-200 shadow-sm bg-white">
      <div className="bg-slate-900 text-white p-5 sm:p-7">
        <h2 id="next-event-title" className="text-sm font-bold text-amber-300">
          Najbliższe wydarzenie: {(event ? EVENT_TYPE_LABEL[event.type] : 'Mecz ligowy').toLowerCase()}
        </h2>

        {teams ? (
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6 mt-4">
            <Team name={teams[0]} crests={crests} />
            <span className="text-sm font-bold text-slate-300 pl-1 sm:pl-0">kontra</span>
            <Team name={teams[1]} crests={crests} reverse />
          </div>
        ) : (
          <p className="text-xl sm:text-2xl font-black leading-tight mt-2">{event?.title}</p>
        )}

        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-x-6 gap-y-2 mt-5 text-sm text-slate-200">
          <span className="inline-flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-300 shrink-0" />
            {dateText}
            {timeText ? `, godz. ${timeText}` : ''}
          </span>
          {event?.location && (
            <span className="inline-flex items-center gap-2">
              <MapPin className="w-4 h-4 text-amber-300 shrink-0" />
              {mapsUrl ? (
                <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="underline decoration-white/40 underline-offset-2 hover:decoration-white">
                  {event.location}
                </a>
              ) : (
                event.location
              )}
            </span>
          )}
        </div>
      </div>

      <div className="p-4 sm:px-7 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {event ? (
          <>
            <span className="inline-flex items-center gap-2 text-sm text-slate-700">
              <Users className="w-4 h-4 text-slate-500" />
              Zgłoszonych: <strong className="text-slate-900">{goingCount}</strong>
            </span>
            <div className="grid grid-cols-2 sm:flex gap-2">
              <Link
                href={event.type === 'TRENING' ? `/trening?eventId=${event.id}` : `/taktyka?eventId=${event.id}`}
                className={`${linkClass} bg-white hover:bg-slate-50 text-slate-800 border border-slate-300`}
              >
                <Target className="w-4 h-4 text-slate-500" />
                {event.type === 'TRENING' ? 'Plan treningu' : 'Taktyka'}
              </Link>
              <Link href={`/events?eventId=${event.id}`} className={`${linkClass} bg-sky-600 hover:bg-sky-700 text-white`}>
                Zobacz, kto będzie
              </Link>
            </div>
          </>
        ) : (
          <>
            <span className="text-sm text-slate-600">
              Tego meczu nie ma jeszcze w terminarzu drużyny, więc nie można zgłosić obecności.
            </span>
            <Link href="/rozgrywki?tab=liga" className={`${linkClass} bg-white hover:bg-slate-50 text-slate-800 border border-slate-300`}>
              Zobacz ligę
            </Link>
          </>
        )}
      </div>
    </section>
  );
}
