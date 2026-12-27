import { NextResponse } from 'next/server';
import { getEffectiveDatabaseAsync, getActiveSeasonIdFromRequest, readDatabaseAsync, writeDatabaseAsync } from '@/lib/db';
import { getActiveClubIdFromCookies, getServerUser, hasPermission, getOwnTeamMatcherForRequest } from '@/lib/auth';
import { publishAnnouncement } from '@/lib/announcements';
import { getClubByIdAsync, getLeagueLabel } from '@/lib/clubs';
import { findMatchForReport, findRankingForUser, findScheduledMatch, mergeLeagueSchedule } from '@/lib/league-matching';
import { rejectInArchiveMode } from '@/lib/api';
import {
  parseVolleyStationMultiReport,
  parseVolleyStationSchedule,
  parseVolleyStationPlayerRankings,
  computeLeaderboards,
  computeLeaderboardsFromRankings
} from '@/lib/volleystation-parser';
import { LeagueMatchReport, MatchResult } from '@/lib/types';

export async function GET(request: Request) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ error: 'Brak autoryzacji' }, { status: 401 });
  }

  const seasonId = getActiveSeasonIdFromRequest(request);
  const db = await getEffectiveDatabaseAsync(seasonId);
  const reports = db.leagueReports || [];

  const sortedReports = [...reports].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  const leaderboards = (db.leaguePlayerRankings && db.leaguePlayerRankings.length > 0)
    ? computeLeaderboardsFromRankings(db.leaguePlayerRankings)
    : computeLeaderboards(sortedReports, await getOwnTeamMatcherForRequest());

  const matchesMap = new Map<string, MatchResult>();
  (db.matches || []).forEach(m => {
    matchesMap.set(m.id, m);
    if (m.reportId) matchesMap.set(m.reportId, m);
  });

  const enrichedReports = sortedReports.map(r => {
    const linkedMatch = r.matchId 
      ? matchesMap.get(r.matchId) 
      : matchesMap.get(r.id);

    return {
      ...r,
      linkedMatch: linkedMatch ? {
        id: linkedMatch.id,
        opponent: linkedMatch.opponent,
        teamSetsWon: linkedMatch.teamSetsWon,
        opponentSetsWon: linkedMatch.opponentSetsWon,
        date: linkedMatch.date,
        matchType: linkedMatch.matchType,
      } : undefined
    };
  });

  return NextResponse.json({
    reports: enrichedReports,
    leaderboards,
    playerRankings: db.leaguePlayerRankings || []
  });
}

export async function POST(request: Request) {
  try {
    const archived = rejectInArchiveMode(request);
    if (archived) return archived;

    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ error: 'Musisz być zalogowany' }, { status: 401 });
    }

    const canManage = hasPermission(user, 'canManageMatches');
    if (!canManage) {
      return NextResponse.json({ error: 'Brak uprawnień do importowania raportów ligowych' }, { status: 403 });
    }

    const body = await request.json();
    const { rawText, matchTitle, date, autoCreateMatch, linkedMatchId, mode, leaguePhaseId, leaguePhaseName } = body;

    if (!rawText || !rawText.trim()) {
      return NextResponse.json({ error: 'Wklej tekst ze statystykami lub terminarzem VolleyStation' }, { status: 400 });
    }

    const db = await readDatabaseAsync();
    const isOwnTeam = await getOwnTeamMatcherForRequest();
    const club = await getClubByIdAsync(getActiveClubIdFromCookies());
    const teamName = club?.name || 'klubu';
    const league = getLeagueLabel(club);
    if (!db.leagueReports) db.leagueReports = [];
    if (!db.matches) db.matches = [];

    if (rawText.includes('Pozycja') && (rawText.includes('Akcje') || rawText.includes('Punkty') || rawText.includes('ABS') || rawText.includes('%Druż'))) {
      const parsedRankings = parseVolleyStationPlayerRankings(rawText, isOwnTeam);
      if (parsedRankings.length > 0) {
        db.leaguePlayerRankings = parsedRankings;

        const ownRankings = parsedRankings.filter((p) => p.isAngels);
        for (const u of db.users) {
          const ranking = findRankingForUser(u, ownRankings);
          if (!ranking) continue;
          u.stats = {
            ...u.stats,
            totalPoints: ranking.totalPoints,
            attackPoints: ranking.totalAttack,
            blockPoints: ranking.totalBlock,
            acePoints: ranking.totalServe
          };
        }

        await writeDatabaseAsync(db);
        return NextResponse.json({
          success: true,
          type: 'RANKINGS',
          rankingsCount: parsedRankings.length,
          angelsCount: ownRankings.length,
          message: `Pomyślnie zaimportowano oficjalny ranking zawodników VolleyStation! Zaktualizowano statystyki dla ${parsedRankings.length} graczy (w tym ${ownRankings.length} zawodników drużyny ${teamName}).`
        });
      }
    }

    const scheduleMatches = parseVolleyStationSchedule(rawText);
    if (scheduleMatches.length > 0 && (mode === 'schedule' || !rawText.includes('Nr\nZawodnik'))) {
      let createdCount = 0;
      let updatedCount = 0;

      db.leagueSchedule = mergeLeagueSchedule(db.leagueSchedule || [], scheduleMatches);

      scheduleMatches.forEach(sm => {
        const isAngelsHome = isOwnTeam(sm.homeTeam);
        const isAngelsAway = isOwnTeam(sm.awayTeam);

        // Mecze innych drużyn są w terminarzu ligi; do wyników i wydarzeń trafiają tylko nasze
        if (!isAngelsHome && !isAngelsAway) return;

        const opponent = isAngelsHome ? sm.awayTeam : sm.homeTeam;
        const isHome = isAngelsHome;
        const ourSets = isAngelsHome ? sm.homeSetsWon : sm.awaySetsWon;
        const oppSets = isAngelsHome ? sm.awaySetsWon : sm.homeSetsWon;

        const matchDate = sm.date || date || new Date().toISOString();
        const existing = findScheduledMatch(db.matches, {
          matchNumber: sm.matchNumber,
          opponent,
          date: sm.date
        });

        if (existing) {
          if (ourSets !== undefined && oppSets !== undefined) {
            existing.teamSetsWon = ourSets;
            existing.opponentSetsWon = oppSets;
          }
          if (sm.url) {
            existing.notes = `Mecz ligowy ${league} (Runda ${sm.round}, Nr ${sm.matchNumber}). Raport: ${sm.url}`;
          }
          updatedCount++;
        } else {
          const newMatch: MatchResult = {
            id: `mat_lals_${sm.matchNumber || Date.now()}`,
            opponent,
            date: matchDate,
            location: isHome ? 'Hala domowa' : 'Wyjazd',
            isHome,
            matchType: 'Mecz ligowy',
            sets: (ourSets !== undefined && oppSets !== undefined) ? [
              { setNumber: 1, teamScore: ourSets > oppSets ? 25 : 21, opponentScore: ourSets > oppSets ? 21 : 25 }
            ] : [],
            teamSetsWon: ourSets ?? 0,
            opponentSetsWon: oppSets ?? 0,
            notes: `Mecz ligowy ${league} (Runda ${sm.round}, Nr ${sm.matchNumber}). Protokół: ${sm.url}`,
            coachComments: `Zaimportowano terminarz z VolleyStation (Runda ${sm.round}).`,
            leaguePhaseId: leaguePhaseId || db.activeLeaguePhaseId || 'faza_1',
            leaguePhaseName: leaguePhaseName || undefined,
            createdById: user.id,
            createdByName: user.name,
            createdAt: new Date().toISOString()
          };
          db.matches.unshift(newMatch);
          createdCount++;
        }

        if (!sm.isFinished) {
          if (!db.events) db.events = [];
          const eventExists = db.events.find(e => 
            e.type === 'MECZ' && 
            e.opponent?.toLowerCase().includes(opponent.toLowerCase()) && 
            e.date.slice(0, 10) === matchDate.slice(0, 10)
          );
          if (!eventExists) {
            db.events.push({
              id: `evt_lals_${sm.matchNumber || Date.now()}`,
              title: `Mecz ligowy ${league} vs ${opponent}`,
              type: 'MECZ',
              status: 'ANKIETA',
              date: matchDate,
              location: isHome ? 'Hala domowa' : 'Wyjazd',
              opponent,
              description: `Runda ${sm.round}, Nr ${sm.matchNumber}. Godzina ${sm.timeStr || '18:00'}. Raport VolleyStation: ${sm.url}`,
              attendees: [],
              actualAttendees: [],
              createdById: user.id,
              createdByName: user.name,
              createdAt: new Date().toISOString()
            });
          }
        }
      });

      publishAnnouncement(db, user, 'ann_sched', {
        title: `📅 Zaktualizowano terminarz: ${league}`,
        content: `Zaimportowano terminarz z VolleyStation (${scheduleMatches.length} spotkań). Sprawdź daty i rywali w rozgrywkach.`,
        priority: 'NORMALNY',
        category: 'MECZ',
        link: '/rozgrywki?tab=liga'
      });

      await writeDatabaseAsync(db);
      return NextResponse.json({
        success: true,
        type: 'SCHEDULE',
        matches: scheduleMatches,
        createdCount,
        updatedCount,
        message: `Pomyślnie przetworzono terminarz VolleyStation! Rozpoznano ${scheduleMatches.length} meczów (Dodano: ${createdCount}, Zaktualizowano: ${updatedCount}).`
      });
    }

    const reports = parseVolleyStationMultiReport(rawText, date);
    if (reports.length === 0) {
      return NextResponse.json({
        error: 'Nie udało się rozpoznać drużyn ani statystyk w podanym tekście. Upewnij się, że wklejasz dane z protokołu VolleyStation.'
      }, { status: 400 });
    }

    const savedReports: LeagueMatchReport[] = [];

    reports.forEach(newReport => {
      newReport.createdById = user.id;
      newReport.createdByName = user.name;
      newReport.leaguePhaseId = leaguePhaseId || db.activeLeaguePhaseId || 'faza_1';
      newReport.leaguePhaseName = leaguePhaseName || undefined;
      if (matchTitle && reports.length === 1) {
        newReport.matchTitle = matchTitle.trim();
      }

      // Ponowny import tego samego protokołu zachowuje jego ID, żeby powiązanie z meczem nie wskazywało donikąd
      const existingIdx = db.leagueReports.findIndex(r =>
        r.matchTitle.toLowerCase() === newReport.matchTitle.toLowerCase() ||
        (r.homeTeam.teamName === newReport.homeTeam.teamName && r.awayTeam.teamName === newReport.awayTeam.teamName)
      );
      if (existingIdx >= 0) {
        newReport.id = db.leagueReports[existingIdx].id;
        newReport.matchId = db.leagueReports[existingIdx].matchId;
      }

      const homeTeam = newReport.homeTeam;
      const awayTeam = newReport.awayTeam;
      const isOurTeamHome = isOwnTeam(homeTeam.teamName);
      const isOurMatch = isOurTeamHome || isOwnTeam(awayTeam.teamName);
      const opponentTeam = isOurTeamHome ? awayTeam : homeTeam;

      const ourSetsWon = isOurTeamHome ? (newReport.homeSetsWon ?? 0) : (newReport.awaySetsWon ?? 0);
      const oppSetsWon = isOurTeamHome ? (newReport.awaySetsWon ?? 0) : (newReport.homeSetsWon ?? 0);

      const setsForMatch = (newReport.sets || []).map(s => ({
        setNumber: s.setNumber,
        teamScore: isOurTeamHome ? s.homeScore : s.awayScore,
        opponentScore: isOurTeamHome ? s.awayScore : s.homeScore
      }));

      const mvpString = newReport.mvp 
        ? `${newReport.mvp.name} (${newReport.mvp.teamName || 'MVP'})` 
        : undefined;

      // Protokół meczu innych drużyn zapisujemy, ale nie tworzy on wyniku w naszych meczach
      if (linkedMatchId || (autoCreateMatch && isOurMatch)) {
        if (linkedMatchId) {
          const targetMatch = db.matches.find(m => m.id === linkedMatchId);
          if (targetMatch) {
            targetMatch.reportId = newReport.id;
            targetMatch.teamSetsWon = ourSetsWon;
            targetMatch.opponentSetsWon = oppSetsWon;
            if (setsForMatch.length > 0) targetMatch.sets = setsForMatch;
            if (mvpString) targetMatch.mvp = mvpString;
            newReport.matchId = targetMatch.id;
          }
        } else {
          let targetMatch =
            db.matches.find(m => m.id === newReport.matchId) || findMatchForReport(db.matches, opponentTeam.teamName);

          if (!targetMatch) {
            const newMatchId = `mat_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
            targetMatch = {
              id: newMatchId,
              opponent: opponentTeam.teamName,
              date: newReport.date,
              location: isOurTeamHome ? 'Hala domowa' : 'Hala Wyjazdowa',
              isHome: isOurTeamHome,
              matchType: 'Mecz ligowy',
              sets: setsForMatch,
              teamSetsWon: ourSetsWon,
              opponentSetsWon: oppSetsWon,
              mvp: mvpString,
              notes: `Oficjalny protokół VolleyStation powiązany z meczem ligowym. Czas: ${newReport.duration || '-'}, Widzów: ${newReport.spectators || '-'}.`,
              coachComments: `Sędziował: ${newReport.referee || '-'}. MVP: ${mvpString || '-'}`,
              leaguePhaseId: leaguePhaseId || db.activeLeaguePhaseId || 'faza_1',
              leaguePhaseName: leaguePhaseName || undefined,
              createdById: user.id,
              createdByName: user.name,
              createdAt: new Date().toISOString(),
              reportId: newReport.id
            };
            db.matches.unshift(targetMatch);
          } else {
            targetMatch.reportId = newReport.id;
            targetMatch.teamSetsWon = ourSetsWon;
            targetMatch.opponentSetsWon = oppSetsWon;
            if (setsForMatch.length > 0) targetMatch.sets = setsForMatch;
            if (mvpString) targetMatch.mvp = mvpString;
          }
          newReport.matchId = targetMatch.id;
        }
      }

      if (existingIdx >= 0) {
        db.leagueReports[existingIdx] = newReport;
      } else {
        db.leagueReports.unshift(newReport);
      }
      savedReports.push(newReport);
    });

    const reportTitles = savedReports.map(r => r.matchTitle).slice(0, 2).join(', ');
    publishAnnouncement(db, user, 'ann_rep', {
      title: `📊 Oficjalne statystyki meczu: ${league}`,
      content: `Zaimportowano raport: ${reportTitles}. Dostępne są szczegółowe statystyki: punkty, ataki, bloki, asy i MVP!`,
      priority: 'WAZNY',
      category: 'MECZ',
      link: '/rozgrywki?tab=liga'
    });

    await writeDatabaseAsync(db);

    return NextResponse.json({
      success: true,
      type: 'REPORTS',
      reports: savedReports,
      count: savedReports.length,
      message: `Pomyślnie zaimportowano ${savedReports.length} ${savedReports.length === 1 ? 'protokół meczowy' : 'protokoły meczowe'} z VolleyStation!`
    });
  } catch (error) {
    console.error('Save league report error:', error);
    return NextResponse.json({ error: 'Wystąpił błąd podczas przetwarzania raportu' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const archived = rejectInArchiveMode(request);
    if (archived) return archived;

    const user = await getServerUser();
    const canManage = hasPermission(user, 'canManageMatches');
    if (!canManage) {
      return NextResponse.json({ error: 'Brak uprawnień do edycji raportu meczowego' }, { status: 403 });
    }

    const body = await request.json();
    const { reportId, matchId } = body;

    if (!reportId) {
      return NextResponse.json({ error: 'Brak ID raportu' }, { status: 400 });
    }

    const db = await readDatabaseAsync();
    const report = (db.leagueReports || []).find(r => r.id === reportId);
    if (!report) {
      return NextResponse.json({ error: 'Raport nie istnieje' }, { status: 404 });
    }

    const oldMatchId = report.matchId;
    report.matchId = matchId || undefined;

    if (oldMatchId) {
      const oldMatch = db.matches.find(m => m.id === oldMatchId);
      if (oldMatch && oldMatch.reportId === reportId) {
        oldMatch.reportId = undefined;
      }
    }

    if (matchId) {
      const newMatch = db.matches.find(m => m.id === matchId);
      if (newMatch) {
        newMatch.reportId = reportId;
      }
    }

    await writeDatabaseAsync(db);

    return NextResponse.json({
      success: true,
      message: 'Powiązanie raportu z meczem zostało pomyślnie zaktualizowane!'
    });
  } catch (error) {
    return NextResponse.json({ error: 'Błąd serwera' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const archived = rejectInArchiveMode(request);
    if (archived) return archived;

    const user = await getServerUser();
    const canManage = hasPermission(user, 'canManageMatches');
    if (!canManage) {
      return NextResponse.json({ error: 'Brak uprawnień do usuwania raportu meczowego' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Brak ID raportu' }, { status: 400 });
    }

    const db = await readDatabaseAsync();
    db.matches.forEach(m => {
      if (m.reportId === id) m.reportId = undefined;
    });

    db.leagueReports = (db.leagueReports || []).filter(r => r.id !== id);
    await writeDatabaseAsync(db);

    return NextResponse.json({ success: true, message: 'Raport został usunięty' });
  } catch (error) {
    return NextResponse.json({ error: 'Błąd podczas usuwania' }, { status: 500 });
  }
}

