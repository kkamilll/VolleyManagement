import { NextRequest, NextResponse } from 'next/server';
import { getEffectiveDatabaseAsync, getActiveSeasonIdFromRequest, readDatabaseAsync, writeDatabaseAsync } from '@/lib/db';
import { getServerUser, hasPermission } from '@/lib/auth';
import { rejectInArchiveMode } from '@/lib/api';
import { resolveMatchEventLink } from '@/lib/tactic-links';
import { TacticalPlay, ScoutingReport, TacticScope, TacticalMaterial } from '@/lib/types';

export async function GET(req: NextRequest) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ error: 'Brak autoryzacji' }, { status: 401 });
  }
  const seasonId = getActiveSeasonIdFromRequest(req);
  const db = await getEffectiveDatabaseAsync(seasonId);
  const canSeeHidden = Boolean(
    user && (
      user.role === 'TRENER' ||
      user.role === 'KIEROWNIK' ||
      user.isCaptain ||
      hasPermission(user, 'canManageTactics') ||
      hasPermission(user, 'isAdmin')
    )
  );
  const allTactics = db.tactics || [];
  const tactics = canSeeHidden
    ? allTactics
    : allTactics.filter(t => t.isVisibleToPlayers !== false);
  const scoutingReports = db.scoutingReports || [];
  const materials = db.tacticalMaterials || [];
  const matches = db.matches || [];
  const events = db.events || [];
  
  const players = (db.users || []).map(u => ({
    id: u.id,
    name: u.name,
    number: u.number,
    role: u.role,
    position: u.position,
    height: u.height,
    status: u.status,
    isCaptain: u.isCaptain,
    isCoach: u.role === 'TRENER' || Boolean((u as any).isCoach)
  }));

  return NextResponse.json({
    tactics,
    scoutingReports,
    materials,
    players,
    matches,
    events
  });
}

export async function POST(req: NextRequest) {
  const archived = rejectInArchiveMode(req);
  if (archived) return archived;

  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ error: 'Musisz być zalogowany' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const db = await readDatabaseAsync();

    if (body.type === 'ADD_POST') {
      const { tacticId, content } = body;
      if (!tacticId || !content?.trim()) {
        return NextResponse.json({ error: 'Brak treści uwagi taktycznej' }, { status: 400 });
      }
      const tactic = (db.tactics || []).find(t => t.id === tacticId);
      if (!tactic) {
        return NextResponse.json({ error: 'Taktyka nie istnieje' }, { status: 404 });
      }
      if (!tactic.posts) tactic.posts = [];

      const isStaff = hasPermission(user, 'canManageTactics');
      const newPost = {
        id: `post_${Date.now()}`,
        tacticId,
        authorId: user.id,
        authorName: user.name,
        authorRole: user.role,
        authorNumber: user.number,
        content: content.trim(),
        status: isStaff ? ('ZAAKCEPTOWANY' as const) : ('OCZEKUJE' as const),
        coachComment: isStaff ? `Wpis sztabu: ${user.name}` : undefined,
        createdAt: new Date().toISOString()
      };

      tactic.posts.unshift(newPost);
      await writeDatabaseAsync(db);

      return NextResponse.json({
        success: true,
        post: newPost,
        message: isStaff ? 'Wytyczna została opublikowana!' : 'Twoja sugestia została wysłana do akceptacji trenera!'
      });
    }

    if (body.type === 'UPDATE_POST_STATUS') {
      const canManage = hasPermission(user, 'canManageTactics');
      if (!canManage) {
        return NextResponse.json({ error: 'Tylko Trener lub Zarząd może zarządzać sugestiami taktycznymi' }, { status: 403 });
      }

      const { tacticId, postId, status, coachComment, editedContent } = body;
      const tactic = (db.tactics || []).find(t => t.id === tacticId);
      if (!tactic || !tactic.posts) {
        return NextResponse.json({ error: 'Nie znaleziono taktyki' }, { status: 404 });
      }

      const post = tactic.posts.find(p => p.id === postId);
      if (!post) {
        return NextResponse.json({ error: 'Wpis nie istnieje' }, { status: 404 });
      }

      if (status) post.status = status;
      if (coachComment !== undefined) post.coachComment = coachComment.trim();
      if (editedContent !== undefined) post.content = editedContent.trim();

      await writeDatabaseAsync(db);

      return NextResponse.json({
        success: true,
        post,
        message: status === 'ZAAKCEPTOWANY' ? 'Sugestia została zaakceptowana i włączona do taktyki!' : 'Status sugestii został zaktualizowany!'
      });
    }

    if (body.type === 'GRANT_PLAYER_TACTIC_EDIT') {
      const canManage = hasPermission(user, 'canManageTactics');
      if (!canManage) {
        return NextResponse.json({ error: 'Tylko Trener lub Zarząd może nadawać uprawnienia edycji' }, { status: 403 });
      }

      const { targetUserId, postId, tacticId, comment } = body;
      const targetUser = (db.users || []).find(u => u.id === targetUserId);
      if (!targetUser) {
        return NextResponse.json({ error: 'Zawodnik nie został znaleziony' }, { status: 404 });
      }

      if (!targetUser.permissions) {
        targetUser.permissions = {};
      }
      targetUser.permissions.canManageTactics = true;

      if (tacticId && postId) {
        const tactic = (db.tactics || []).find(t => t.id === tacticId);
        const post = tactic?.posts?.find(p => p.id === postId);
        if (post) {
          post.status = 'ZAAKCEPTOWANY';
          post.coachComment = comment || `🔑 Trener ${user.name} zaakceptował Twoją prośbę i odblokował Ci uprawnienia edycji tablicy taktycznej!`;
        }
      }

      await writeDatabaseAsync(db);

      return NextResponse.json({
        success: true,
        message: `Uprawnienia edycji taktyki zostały pomyślnie nadane dla: ${targetUser.name}!`
      });
    }

    if (body.type === 'TOGGLE_VISIBILITY') {
      const canManage = hasPermission(user, 'canManageTactics') || user.role === 'TRENER' || user.role === 'KIEROWNIK' || user.isCaptain;
      if (!canManage) {
        return NextResponse.json({ error: 'Brak uprawnień do zmiany widoczności taktyki' }, { status: 403 });
      }
      const { tacticId, isVisibleToPlayers } = body;
      if (!tacticId) {
        return NextResponse.json({ error: 'Brak ID taktyki' }, { status: 400 });
      }
      const tactic = (db.tactics || []).find(t => t.id === tacticId);
      if (!tactic) {
        return NextResponse.json({ error: 'Nie znaleziono taktyki' }, { status: 404 });
      }
      tactic.isVisibleToPlayers = Boolean(isVisibleToPlayers);
      tactic.updatedAt = new Date().toISOString();
      await writeDatabaseAsync(db);
      return NextResponse.json({
        success: true,
        tactic,
        message: tactic.isVisibleToPlayers
          ? 'Taktyka jest teraz widoczna dla zawodników.'
          : 'Taktyka została ukryta przed zawodnikami (widoczna tylko dla sztabu).'
      });
    }

    if (body.type === 'UPDATE_TACTIC') {
      const canManage = hasPermission(user, 'canManageTactics');
      if (!canManage) {
        return NextResponse.json({ error: 'Brak uprawnień trenera/kapitana do edycji taktyki' }, { status: 403 });
      }

      if (!db.tactics) db.tactics = [];

      const { id, title, phase, rotation, scope, targetOpponent, matchId, eventId, description, courtPositions, directives, drawingData, tacticalNotes, isVisibleToPlayers } = body.tactic || {};
      if (!id) {
        return NextResponse.json({ error: 'Brak ID taktyki do aktualizacji' }, { status: 400 });
      }

      const tacticIndex = db.tactics.findIndex(t => t.id === id);
      if (tacticIndex === -1) {
        return NextResponse.json({ error: 'Nie znaleziono taktyki' }, { status: 404 });
      }

      const existing = db.tactics[tacticIndex];

      const link = resolveMatchEventLink(
        db,
        matchId !== undefined ? matchId : existing.matchId,
        eventId !== undefined ? eventId : existing.eventId
      );

      db.tactics[tacticIndex] = {
        ...existing,
        title: title ? title.trim() : existing.title,
        phase: phase || existing.phase,
        rotation: rotation || existing.rotation,
        scope: scope || existing.scope,
        targetOpponent: link.opponent || targetOpponent || existing.targetOpponent,
        matchId: link.matchId,
        eventId: link.eventId,
        description: description !== undefined ? description.trim() : existing.description,
        courtPositions: courtPositions || existing.courtPositions,
        directives: Array.isArray(directives) ? directives.filter(Boolean) : existing.directives,
        drawingData: drawingData !== undefined ? drawingData : existing.drawingData,
        tacticalNotes: tacticalNotes !== undefined ? tacticalNotes : existing.tacticalNotes,
        isVisibleToPlayers: isVisibleToPlayers !== undefined ? Boolean(isVisibleToPlayers) : existing.isVisibleToPlayers,
        updatedAt: new Date().toISOString()
      };

      await writeDatabaseAsync(db);
      return NextResponse.json({
        success: true,
        tactic: db.tactics[tacticIndex],
        message: 'Taktyka została pomyślnie zaktualizowana!'
      });
    }

    const canManage = hasPermission(user, 'canManageTactics');
    if (!canManage) {
      return NextResponse.json({ error: 'Brak uprawnień do edycji taktyki (skontaktuj się z Trenerem lub Zarządem)' }, { status: 403 });
    }

    if (body.type === 'TACTIC') {
      const { title, phase, rotation, scope, targetOpponent, matchId, eventId, description, courtPositions, directives, drawingData, tacticalNotes, isVisibleToPlayers } = body.tactic || {};
      if (!title) {
        return NextResponse.json({ error: 'Podaj tytuł taktyki' }, { status: 400 });
      }

      const link = resolveMatchEventLink(db, matchId, eventId);

      let detectedScope: TacticScope = 'OGOLNA';
      if (link.matchId) {
        detectedScope = 'MECZ_LIGOWY';
      } else if (link.eventId) {
        const eventType = db.events.find(e => e.id === link.eventId)?.type;
        detectedScope = eventType === 'MECZ' ? 'MECZ_LIGOWY' : eventType || 'SPARING';
      }
      const validScope: TacticScope = scope || detectedScope;

      const newTactic: TacticalPlay = {
        id: `tac_${Date.now()}`,
        title: title.trim(),
        phase: phase || 'PRZYJECIE',
        rotation: rotation || 'P1',
        scope: validScope,
        targetOpponent: targetOpponent?.trim() || link.opponent,
        matchId: link.matchId,
        eventId: link.eventId,
        description: description ? description.trim() : '',
        courtPositions: courtPositions || [],
        directives: Array.isArray(directives) ? directives.filter(Boolean) : [],
        drawingData: drawingData || undefined,
        tacticalNotes: tacticalNotes || undefined,
        isVisibleToPlayers: isVisibleToPlayers !== undefined ? Boolean(isVisibleToPlayers) : true,
        posts: [],
        createdById: user.id,
        createdByName: user.name,
        createdAt: new Date().toISOString()
      };

      if (!db.tactics) db.tactics = [];
      db.tactics.unshift(newTactic);
      await writeDatabaseAsync(db);

      return NextResponse.json({ success: true, tactic: newTactic });
    }

    if (body.type === 'SCOUTING') {
      const { opponentTeam, matchDate, threatLevel, keyPlayers, serveTargetZones, blockingDirective, coachNotes } = body.report || {};
      if (!opponentTeam) {
        return NextResponse.json({ error: 'Brak nazwy rywala' }, { status: 400 });
      }

      const newScouting: ScoutingReport = {
        id: `scout_${Date.now()}`,
        opponentTeam: opponentTeam.trim(),
        matchDate,
        threatLevel: threatLevel || 'SREDNI',
        keyPlayers: keyPlayers || [],
        serveTargetZones: serveTargetZones || [1, 5],
        blockingDirective: blockingDirective || '',
        coachNotes: coachNotes || '',
        createdAt: new Date().toISOString()
      };

      if (!db.scoutingReports) db.scoutingReports = [];
      db.scoutingReports.unshift(newScouting);
      await writeDatabaseAsync(db);

      return NextResponse.json({ success: true, report: newScouting });
    }

    if (body.type === 'ADD_MATERIAL') {
      const { title, type, fileUrl, fileName, fileSize, scope, eventId, matchId, opponentName, description } = body.material || {};
      if (!title?.trim() || !fileUrl) {
        return NextResponse.json({ error: 'Podaj tytuł materiału oraz wgraj plik (PDF lub grafikę)' }, { status: 400 });
      }

      const link = resolveMatchEventLink(db, matchId, eventId);

      const newMaterial: TacticalMaterial = {
        id: `mat_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        title: title.trim(),
        type: type === 'PDF' ? 'PDF' : type === 'VIDEO' ? 'VIDEO' : 'IMAGE',
        fileUrl,
        fileName: fileName ? fileName.trim() : undefined,
        fileSize: fileSize ? fileSize.trim() : undefined,
        scope: scope || 'OGOLNE',
        eventId: link.eventId,
        matchId: link.matchId,
        opponentName: opponentName?.trim() || link.opponent,
        description: description ? description.trim() : undefined,
        uploadedById: user.id,
        uploadedByName: user.name,
        uploadedAt: new Date().toISOString()
      };

      if (!db.tacticalMaterials) db.tacticalMaterials = [];
      db.tacticalMaterials.unshift(newMaterial);
      await writeDatabaseAsync(db);

      return NextResponse.json({
        success: true,
        material: newMaterial,
        message: 'Materiał taktyczny został pomyślnie dodany!'
      });
    }

    return NextResponse.json({ error: 'Nieprawidłowy typ operacji' }, { status: 400 });
  } catch (err) {
    console.error('Tactics API error:', err);
    return NextResponse.json({ error: 'Wystąpił błąd serwera' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const archived = rejectInArchiveMode(req);
  if (archived) return archived;

  const user = await getServerUser();
  if (!user || !hasPermission(user, 'canManageTactics')) {
    return NextResponse.json({ error: 'Brak uprawnień trenera' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  const type = searchParams.get('type');

  if (!id) {
    return NextResponse.json({ error: 'Brak ID elementu' }, { status: 400 });
  }

  const db = await readDatabaseAsync();

  if (type === 'SCOUTING') {
    db.scoutingReports = (db.scoutingReports || []).filter(s => s.id !== id);
    await writeDatabaseAsync(db);
    return NextResponse.json({ success: true });
  } else if (type === 'MATERIAL') {
    db.tacticalMaterials = (db.tacticalMaterials || []).filter(m => m.id !== id);
    await writeDatabaseAsync(db);
    return NextResponse.json({ success: true, message: 'Materiał usunięty' });
  } else {
    db.tactics = (db.tactics || []).filter(t => t.id !== id);
    await writeDatabaseAsync(db);
    return NextResponse.json({ success: true });
  }
}
