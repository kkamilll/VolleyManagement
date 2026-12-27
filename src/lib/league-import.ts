import type { LeagueTableTeam, VolleyballSet, VolleyStationScheduleMatch } from './types';
import type { OwnTeamMatcher } from './own-team';
import { cleanTeamName, parseVolleyStationSchedule, parseVolleyStationTable } from './volleystation-parser';

/**
 * Import wklejonego tekstu (lub wyniku OCR) w oknach „Import tabeli”
 * i „Import terminarza”. Czyste funkcje — bez stanu i bez DOM.
 */

/** Tabela ligowa: format VolleyStation albo proste kolumny „poz. / drużyna / mecze / punkty”. */
export function parseLeagueTable(text: string): LeagueTableTeam[] {
  const fromVolleyStation = parseVolleyStationTable(text);
  if (fromVolleyStation.length > 0) return fromVolleyStation;

  const rows: LeagueTableTeam[] = [];
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    if (/^(lp|poz|miejsce|drużyna|zespół|team|nr)(?=[\s.:]|$)/i.test(line)) continue;
    const parts = line.split(/\t|\s{2,}/).map((p) => p.trim()).filter(Boolean);
    if (parts.length < 3) continue;

    const position = parseInt(parts[0], 10);
    const hasPosition = !Number.isNaN(position);
    const [teamName, matches, points] = hasPosition ? parts.slice(1) : parts;
    rows.push({
      id: `team_${Date.now()}_${rows.length}`,
      position: hasPosition ? position : rows.length + 1,
      teamName: cleanTeamName(teamName),
      matchesPlayed: parseInt(matches, 10) || 0,
      points: parseInt(points, 10) || 0,
      setsWon: 0,
      setsLost: 0,
      pointsWon: 0,
      pointsLost: 0,
      form: [],
    });
  }
  return rows;
}

export interface ImportedMatch {
  title?: string;
  opponent: string;
  date: string;
  isHome: boolean;
  /** false = mecz innych drużyn ligi (trafia tylko do terminarza ligi). */
  isAngels?: boolean;
  homeTeam?: string;
  awayTeam?: string;
  matchType: 'Mecz ligowy';
  teamSetsWon: number;
  opponentSetsWon: number;
  sets: VolleyballSet[];
  notes: string;
}

export interface ImportedFixture {
  title: string;
  opponent: string;
  date: string;
  time?: string;
  isAngels?: boolean;
  round?: number;
  matchNumber?: number;
  url?: string;
  isHome?: boolean;
  location: string;
  description: string;
}

export interface ImportedSchedule {
  matches: ImportedMatch[];
  fixtures: ImportedFixture[];
  /** Pełny terminarz ligi; pusty, gdy tekst nie pochodzi z VolleyStation. */
  schedule: VolleyStationScheduleMatch[];
}

interface OwnTeamOptions {
  ownTeamName: string;
  isOwnTeam: OwnTeamMatcher;
}

export function parseLeagueSchedule(text: string, options: OwnTeamOptions): ImportedSchedule {
  const schedule = parseVolleyStationSchedule(text);
  return schedule.length > 0 ? fromVolleyStation(schedule, options) : fromPlainText(text, options);
}

function fromVolleyStation(
  schedule: VolleyStationScheduleMatch[],
  { ownTeamName, isOwnTeam }: OwnTeamOptions
): ImportedSchedule {
  const matches: ImportedMatch[] = [];
  const fixtures: ImportedFixture[] = [];

  for (const sm of schedule) {
    const isHome = isOwnTeam(sm.homeTeam);
    const isAway = !isHome && isOwnTeam(sm.awayTeam);
    const isAngels = isHome || isAway;
    const pairing = `${sm.homeTeam} vs ${sm.awayTeam}`;
    const opponent = isHome ? sm.awayTeam : isAway ? sm.homeTeam : pairing;
    const date = sm.date || new Date().toISOString();

    if (sm.isFinished && sm.homeSetsWon !== undefined && sm.awaySetsWon !== undefined) {
      const teamSetsWon = isAway ? sm.awaySetsWon : sm.homeSetsWon;
      const opponentSetsWon = isAway ? sm.homeSetsWon : sm.awaySetsWon;
      const won = teamSetsWon > opponentSetsWon;
      matches.push({
        title: isAngels ? `${ownTeamName} vs ${opponent}` : pairing,
        opponent,
        date,
        isHome,
        isAngels,
        homeTeam: sm.homeTeam,
        awayTeam: sm.awayTeam,
        matchType: 'Mecz ligowy',
        teamSetsWon,
        opponentSetsWon,
        sets: [{ setNumber: 1, teamScore: won ? 25 : 21, opponentScore: won ? 21 : 25 }],
        notes: `Runda ${sm.round}, Nr ${sm.matchNumber}. Raport VolleyStation: ${sm.url}`,
      });
    } else {
      const time = sm.timeStr || '18:00';
      fixtures.push({
        title: isAngels ? `Mecz ligowy vs ${opponent}` : pairing,
        opponent,
        date,
        time,
        isAngels,
        round: sm.round,
        matchNumber: sm.matchNumber,
        url: sm.url,
        isHome,
        location: isHome ? 'Hala domowa' : 'Wyjazd',
        description: `Oficjalny mecz ligowy (Runda ${sm.round}, Nr ${sm.matchNumber}). Godzina ${time}`,
      });
    }
  }

  return { matches, fixtures, schedule };
}

const ISO_DATE_RE = /\b(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})\b/;
const POLISH_DATE_RE = /\b(\d{1,2})[.\-/](\d{1,2})(?:[.\-/](\d{4}|\d{2}))?\b/;
const TIME_RE = /\b([01]?\d|2[0-3]):([0-5]\d)\b/;
const SETS_SCORE_RE = /\b([0-3])\s*[:\-]\s*([0-3])\b/;
const SET_DETAILS_RE = /\(([^)]+)\)/;

/** Wyciąga datę „15.11.2026”, „15.11” (bieżący rok) lub „2026-11-15” i resztę linii. */
function extractDate(line: string): { day: string; rest: string } | null {
  const iso = line.match(ISO_DATE_RE);
  const match = iso || line.match(POLISH_DATE_RE);
  if (!match) return null;

  const [year, month, day] = iso ? [iso[1], iso[2], iso[3]] : [match[3], match[2], match[1]];
  const fullYear = !year ? String(new Date().getFullYear()) : year.length === 2 ? `20${year}` : year;
  return {
    day: `${fullYear}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`,
    rest: line.replace(match[0], ' '),
  };
}

function parseSetDetails(details?: string): VolleyballSet[] {
  return (details || '')
    .split(/[,;]/)
    .map((s) => s.match(/(\d+)\s*[:\-]\s*(\d+)/))
    .filter((m): m is RegExpMatchArray => Boolean(m))
    .map((m, idx) => ({ setNumber: idx + 1, teamScore: Number(m[1]), opponentScore: Number(m[2]) }));
}

/** Linie w stylu „15.11.2026 18:30 Angels ZTP vs Coco Jumbo 3:1 (25:20, …)”. */
function fromPlainText(text: string, { ownTeamName, isOwnTeam }: OwnTeamOptions): ImportedSchedule {
  const matches: ImportedMatch[] = [];
  const fixtures: ImportedFixture[] = [];

  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const found = extractDate(line);
    if (!found) continue;

    const details = found.rest.match(SET_DETAILS_RE);
    let rest = found.rest.replace(SET_DETAILS_RE, ' ');
    const time = rest.match(TIME_RE);
    rest = rest.replace(TIME_RE, ' ');
    const score = rest.match(SETS_SCORE_RE);
    rest = rest.replace(SETS_SCORE_RE, ' ').trim();

    const date = `${found.day}T${time ? `${time[1].padStart(2, '0')}:${time[2]}` : '19:30'}:00`;
    let teams = rest.split(/\s+(?:vs\.?|v|-|–|—)\s+/i).map((p) => p.trim()).filter(Boolean);
    if (teams.length < 2) teams = rest.split(/\s{2,}|\t/).map((p) => p.trim()).filter(Boolean);

    const [teamA = ownTeamName, teamB = 'Przeciwnik'] = teams;
    const isAway = isOwnTeam(teamB);
    const opponent = isAway ? teamA : teamB;

    if (!score) {
      fixtures.push({
        title: `Mecz ligowy vs ${opponent}`,
        opponent,
        date,
        isHome: !isAway,
        location: isAway ? 'Wyjazd' : 'Hala domowa',
        description: `Oficjalny mecz ligowy: ${line}`,
      });
      continue;
    }

    const [first, second] = [Number(score[1]), Number(score[2])];
    const teamSetsWon = isAway ? second : first;
    const opponentSetsWon = isAway ? first : second;
    const listed = parseSetDetails(details?.[1]).map((s) =>
      isAway ? { ...s, teamScore: s.opponentScore, opponentScore: s.teamScore } : s
    );
    const sets =
      listed.length > 0
        ? listed
        : Array.from({ length: first + second }, (_, i) => ({
            setNumber: i + 1,
            teamScore: i < teamSetsWon ? 25 : 20,
            opponentScore: i < teamSetsWon ? 20 : 25,
          }));

    matches.push({
      opponent,
      date,
      isHome: !isAway,
      matchType: 'Mecz ligowy',
      teamSetsWon,
      opponentSetsWon,
      sets,
      notes: `Zaimportowano z terminarza: ${line}`,
    });
  }

  return { matches, fixtures, schedule: [] };
}
