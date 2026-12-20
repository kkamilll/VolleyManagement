import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import { cookies } from 'next/headers';
import type { AppDatabase, SeasonArchive } from './types';
import { getMongoDb, isMongoConfigured } from './mongodb';
import { getInitialData } from './seed-data';
import {
  DEFAULT_CLUB_ID,
  ACTIVE_CLUB_COOKIE_NAME,
  getClubById,
  getClubDbFilePath,
  getEmptyClubDatabase,
} from './clubs';
import { JWT_SECRET } from './jwt';
import { DATA_DIR } from './data-dir';
import { createOwnTeamMatcher } from './own-team';

const SAFE_CLUB_ID_RE = /^[a-z0-9-_]{1,64}$/i;

function resolveClubId(explicitClubId?: string): string {
  if (explicitClubId) return explicitClubId;
  try {
    const cookieStore = cookies();
    const token = cookieStore.get('volley_auth_session')?.value;
    if (token) {
      const payload = jwt.verify(token, JWT_SECRET) as {
        userId?: string;
        email?: string;
        clubId?: string;
        isSuperAdmin?: boolean;
      };
      const isSuper = Boolean(payload.isSuperAdmin) || payload.userId === 'platform_superadmin';
      if (isSuper) {
        const override = cookieStore.get(ACTIVE_CLUB_COOKIE_NAME)?.value;
        if (override && (SAFE_CLUB_ID_RE.test(override) || getClubById(override))) return override;
      }
      if (payload.clubId && (SAFE_CLUB_ID_RE.test(payload.clubId) || getClubById(payload.clubId))) {
        return payload.clubId;
      }
    }
  } catch {
    // Outside request context (SSR build / CLI script)
  }
  return DEFAULT_CLUB_ID;
}

const BACKUPS_DIR = path.join(DATA_DIR, 'backups');

function ensureDataDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(BACKUPS_DIR)) {
      fs.mkdirSync(BACKUPS_DIR, { recursive: true });
    }
  } catch {
    // Read-only filesystem (e.g. Vercel serverless)
  }
}

const clubInMemoryCache = new Map<string, { data: AppDatabase; fetchedAt: number }>();
const CACHE_TTL_MS = 1500; // 1.5 seconds cache

export function withoutPasswordHashes<T extends { passwordHash?: string }>(users: T[]): T[] {
  return users.map(({ passwordHash: _, ...rest }) => rest as T);
}

function normalizeDatabaseCollections(db: AppDatabase): AppDatabase {
  if (!db.users) db.users = [];
  if (!db.matches) db.matches = [];
  if (!db.events) db.events = [];
  if (!db.leagueReports) db.leagueReports = [];
  if (!db.fees) db.fees = [];
  if (!db.payments) db.payments = [];
  if (!db.announcements) db.announcements = [];
  if (!db.polls) db.polls = [];
  if (!db.tactics) db.tactics = [];
  if (!db.scoutingReports) db.scoutingReports = [];
  if (!db.treasuryExpenses) db.treasuryExpenses = [];
  if (!db.seasonsArchive) db.seasonsArchive = [];
  for (const archive of db.seasonsArchive) {
    if (archive.snapshot?.users) archive.snapshot.users = withoutPasswordHashes(archive.snapshot.users);
  }
  return db;
}

export function clearClubCache(clubId?: string): void {
  if (clubId) {
    clubInMemoryCache.delete(clubId);
  } else {
    clubInMemoryCache.clear();
  }
}

export function readDatabase(explicitClubId?: string): AppDatabase {
  const clubId = resolveClubId(explicitClubId);
  const cached = clubInMemoryCache.get(clubId);
  if (cached) {
    return cached.data;
  }

  ensureDataDir();
  const { dbFile, backupFile } = getClubDbFilePath(clubId);
  const isDefaultClub = clubId === DEFAULT_CLUB_ID;

  if (!fs.existsSync(dbFile)) {
    if (fs.existsSync(backupFile)) {
      try {
        const backupRaw = fs.readFileSync(backupFile, 'utf-8');
        if (backupRaw.trim() && backupRaw.length >= 20) {
          const restored = normalizeDatabaseCollections(JSON.parse(backupRaw) as AppDatabase);
          fs.writeFileSync(dbFile, backupRaw, 'utf-8');
          clubInMemoryCache.set(clubId, { data: restored, fetchedAt: Date.now() });
          return restored;
        }
      } catch {}
    }
    const initial = isDefaultClub ? getInitialData() : getEmptyClubDatabase();
    try {
      fs.writeFileSync(dbFile, JSON.stringify(initial, null, 2), 'utf-8');
    } catch {}
    clubInMemoryCache.set(clubId, { data: initial, fetchedAt: Date.now() });
    return initial;
  }

  try {
    const raw = fs.readFileSync(dbFile, 'utf-8');
    if (!raw.trim() || raw.length < 20) {
      throw new Error('db.json jest pusty lub uszkodzony');
    }
    const db = normalizeDatabaseCollections(JSON.parse(raw) as AppDatabase);
    clubInMemoryCache.set(clubId, { data: db, fetchedAt: Date.now() });
    return db;
  } catch (err) {
    console.warn(`Ostrzeżenie przy odczycie bazy dla klubu ${clubId}, próba odzyskania:`, err);

    if (fs.existsSync(backupFile)) {
      try {
        const backupRaw = fs.readFileSync(backupFile, 'utf-8');
        if (backupRaw.trim() && backupRaw.length >= 20) {
          const restored = normalizeDatabaseCollections(JSON.parse(backupRaw) as AppDatabase);
          fs.writeFileSync(dbFile, backupRaw, 'utf-8');
          clubInMemoryCache.set(clubId, { data: restored, fetchedAt: Date.now() });
          return restored;
        }
      } catch (e) {
        console.error('Błąd odczytu kopii zapasowej:', e);
      }
    }

    if (isDefaultClub) {
      try {
        const backups = listDatabaseBackups();
        if (backups.length > 0) {
          const latestPath = path.join(BACKUPS_DIR, backups[0].filename);
          const bRaw = fs.readFileSync(latestPath, 'utf-8');
          const restored = normalizeDatabaseCollections(JSON.parse(bRaw) as AppDatabase);
          fs.writeFileSync(dbFile, bRaw, 'utf-8');
          clubInMemoryCache.set(clubId, { data: restored, fetchedAt: Date.now() });
          return restored;
        }
      } catch (e) {
        console.error('Błąd odzyskiwania z migawek backups/:', e);
      }
    }

    return getEmptyClubDatabase();
  }
}

export function writeDatabase(data: AppDatabase, explicitClubId?: string): void {
  const clubId = resolveClubId(explicitClubId);
  clubInMemoryCache.set(clubId, { data, fetchedAt: Date.now() });
  ensureDataDir();

  const { dbFile, backupFile } = getClubDbFilePath(clubId);

  try {
    const jsonStr = JSON.stringify(data, null, 2);

    if (fs.existsSync(dbFile)) {
      try {
        fs.copyFileSync(dbFile, backupFile);
      } catch {}
    }

    fs.writeFileSync(dbFile, jsonStr, 'utf-8');
  } catch (err) {
    console.error(`Błąd zapisu bazy danych dla klubu ${clubId}:`, err);
  }

  if (isMongoConfigured()) {
    writeDatabaseAsync(data, clubId).catch(e => console.error('[MongoDB Atlas] Sync error on writeDatabase:', e));
  }
}

export function listDatabaseBackups(): Array<{ filename: string; size: number; createdAt: string; label: string }> {
  ensureDataDir();
  try {
    return fs.readdirSync(BACKUPS_DIR)
      .filter(f => f.startsWith('backup_') && f.endsWith('.json'))
      .map(filename => {
        const filePath = path.join(BACKUPS_DIR, filename);
        const stats = fs.statSync(filePath);
        return {
          filename,
          size: stats.size,
          createdAt: stats.mtime.toISOString(),
          label: filename.includes('_auto') ? 'Automatyczny' : filename.includes('_manual') ? 'Ręczny punkt przywracania' : 'Kopia bezpieczeństwa'
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch {
    return [];
  }
}

export async function readDatabaseAsync(explicitClubId?: string): Promise<AppDatabase> {
  const clubId = resolveClubId(explicitClubId);
  const mongoDocId = clubId === DEFAULT_CLUB_ID ? 'main' : `club_${clubId}`;

  if (isMongoConfigured()) {
    try {
      const now = Date.now();
      const cached = clubInMemoryCache.get(clubId);
      if (cached && (now - cached.fetchedAt < CACHE_TTL_MS)) {
        return cached.data;
      }
      const mongoDb = await getMongoDb();
      if (mongoDb) {
        const appStateCol = mongoDb.collection('app_state');
        const doc = await appStateCol.findOne({ _id: mongoDocId as any });
        if (doc && doc.data) {
          const normalized = normalizeDatabaseCollections(doc.data as AppDatabase);
          clubInMemoryCache.set(clubId, { data: normalized, fetchedAt: now });
          return normalized;
        } else {
          const localDb = readDatabase(clubId);
          await appStateCol.updateOne(
            { _id: mongoDocId as any },
            { $set: { data: localDb, clubId, updatedAt: new Date().toISOString() } },
            { upsert: true }
          );
          clubInMemoryCache.set(clubId, { data: localDb, fetchedAt: now });
          return localDb;
        }
      }
    } catch (err) {
      console.warn(`[MongoDB Atlas] Błąd odczytu dla klubu ${clubId}, używam lokalnej bazy.`);
    }
  }

  const local = readDatabase(clubId);
  clubInMemoryCache.set(clubId, { data: local, fetchedAt: Date.now() });
  return local;
}

export async function writeDatabaseAsync(data: AppDatabase, explicitClubId?: string): Promise<void> {
  const clubId = resolveClubId(explicitClubId);
  const mongoDocId = clubId === DEFAULT_CLUB_ID ? 'main' : `club_${clubId}`;
  clubInMemoryCache.set(clubId, { data, fetchedAt: Date.now() });

  if (isMongoConfigured()) {
    try {
      const mongoDb = await getMongoDb();
      if (mongoDb) {
        const appStateCol = mongoDb.collection('app_state');
        await appStateCol.updateOne(
          { _id: mongoDocId as any },
          { $set: { data, clubId, updatedAt: new Date().toISOString() } },
          { upsert: true }
        );
      }
    } catch (err) {
      console.warn(`[MongoDB Atlas] Błąd zapisu dla klubu ${clubId}.`);
    }
  }

  // Also write to local club db.json if filesystem is writable
  try {
    ensureDataDir();
    const { dbFile, backupFile } = getClubDbFilePath(clubId);
    if (fs.existsSync(dbFile)) {
      try {
        fs.copyFileSync(dbFile, backupFile);
      } catch {}
    }
    fs.writeFileSync(dbFile, JSON.stringify(data, null, 2), 'utf-8');
  } catch {}
}

export async function archiveSeason(seasonName: string, archivedBy: { id: string; name: string }): Promise<SeasonArchive> {
  const clubId = resolveClubId();
  const db = await readDatabaseAsync(clubId);
  const club = getClubById(clubId);
  const isOwnTeam = createOwnTeamMatcher(club ? { name: club.name, shortName: club.shortName } : null);
  const ownStanding = (db.leagueTable || []).find((t) => isOwnTeam(t.teamName));
  if (!db.seasonsArchive) db.seasonsArchive = [];

  const totalMatches = db.matches.length;
  const matchesWon = db.matches.filter(m => m.teamSetsWon > m.opponentSetsWon).length;
  const matchesLost = totalMatches - matchesWon;
  const totalEvents = db.events.length;
  const trainingsCount = db.events.filter(e => e.type === 'TRENING').length;
  const sparringsCount = db.events.filter(e => e.type === 'SPARING').length;
  const totalFeesCollected = db.payments
    .filter(p => p.status === 'OPLACONE')
    .reduce((sum, p) => sum + p.amount, 0);
  const totalPlayers = db.users.filter(u => u.role === 'ZAWODNIK').length;

  const completedEvents = db.events.filter(e => e.isCompleted || e.status === 'ZAKONCZONY' || new Date(e.date).getTime() < Date.now());
  let avgAttendance = 0;
  if (completedEvents.length > 0 && totalPlayers > 0) {
    const totalAttendances = completedEvents.reduce((acc, ev) => {
      const declYes = ev.attendees?.filter(a => a.status === 'BEDE' && (a.userRole === 'ZAWODNIK' || a.userNumber)).length || 0;
      const count = (ev.actualAttendees && ev.actualAttendees.length > 0) ? ev.actualAttendees.length : declYes;
      return acc + count;
    }, 0);
    avgAttendance = Math.round((totalAttendances / (completedEvents.length * totalPlayers)) * 100);
  }

  const topScorerUser = [...db.users]
    .filter(u => u.stats?.totalPoints)
    .sort((a, b) => (b.stats?.totalPoints || 0) - (a.stats?.totalPoints || 0))[0];
  const mvpUser = [...db.users]
    .filter(u => u.stats?.mvpCount)
    .sort((a, b) => (b.stats?.mvpCount || 0) - (a.stats?.mvpCount || 0))[0];

  const totalPointsScored = db.users.reduce((sum, u) => sum + (u.stats?.totalPoints || 0), 0);

  const archiveRecord: SeasonArchive = {
    id: `season_${Date.now()}`,
    name: seasonName.trim(),
    archivedAt: new Date().toISOString(),
    archivedById: archivedBy.id,
    archivedByName: archivedBy.name,
    summary: {
      totalMatches,
      matchesWon,
      matchesLost,
      totalEvents,
      trainingsCount,
      sparringsCount,
      totalFeesCollected,
      totalPlayers,
      averageAttendance: avgAttendance,
      leagueStanding: ownStanding ? `${ownStanding.position}. miejsce${club?.leagueName ? ` – ${club.leagueName}` : ''}` : undefined,
      totalPointsScored,
      mvpLeader: mvpUser ? `${mvpUser.name} (${mvpUser.stats?.mvpCount || 0} MVP)` : undefined,
      topScorer: topScorerUser ? `${topScorerUser.name} (${topScorerUser.stats?.totalPoints || 0} pkt)` : undefined
    },
    snapshot: {
      matches: JSON.parse(JSON.stringify(db.matches || [])),
      events: JSON.parse(JSON.stringify(db.events || [])),
      leagueReports: JSON.parse(JSON.stringify(db.leagueReports || [])),
      fees: JSON.parse(JSON.stringify(db.fees || [])),
      payments: JSON.parse(JSON.stringify(db.payments || [])),
      treasuryExpenses: JSON.parse(JSON.stringify(db.treasuryExpenses || [])),
      leagueTable: db.leagueTable ? JSON.parse(JSON.stringify(db.leagueTable)) : undefined,
      scoutingReports: db.scoutingReports ? JSON.parse(JSON.stringify(db.scoutingReports)) : undefined,
      tactics: db.tactics ? JSON.parse(JSON.stringify(db.tactics)) : [],
      tacticalMaterials: db.tacticalMaterials ? JSON.parse(JSON.stringify(db.tacticalMaterials)) : [],
      leaguePhotos: db.leaguePhotos ? JSON.parse(JSON.stringify(db.leaguePhotos)) : [],
      announcements: db.announcements ? JSON.parse(JSON.stringify(db.announcements)) : [],
      polls: db.polls ? JSON.parse(JSON.stringify(db.polls)) : [],
      users: withoutPasswordHashes(JSON.parse(JSON.stringify(db.users || []))),
      rosterSnapshot: db.users.map(u => ({
        id: u.id,
        name: u.name,
        number: u.number,
        position: u.position,
        stats: u.stats ? { ...u.stats } : undefined
      }))
    }
  };

  db.seasonsArchive.push(archiveRecord);

  db.matches = [];
  db.events = [];
  db.fees = [];
  db.payments = [];
  db.leagueReports = [];
  db.treasuryExpenses = [];

  // Reset seasonal player stats counters, preserving accounts, credentials, roles and profiles
  db.users = db.users.map(u => ({
    ...u,
    stats: u.stats ? {
      ...u.stats,
      matchesPlayed: 0,
      sparringsPlayed: 0,
      tournamentsPlayed: 0,
      totalPoints: 0,
      attackPoints: 0,
      blockPoints: 0,
      acePoints: 0,
      mvpCount: 0,
      attendanceRate: 0
    } : undefined
  }));

  await writeDatabaseAsync(db, clubId);
  return archiveRecord;
}

export async function getSeasonArchives(): Promise<SeasonArchive[]> {
  const db = await readDatabaseAsync();
  return (db.seasonsArchive || []).sort((a, b) => new Date(b.archivedAt).getTime() - new Date(a.archivedAt).getTime());
}

export async function getSeasonArchiveById(id: string): Promise<SeasonArchive | undefined> {
  const db = await readDatabaseAsync();
  return (db.seasonsArchive || []).find(s => s.id === id);
}

export async function restoreSeasonArchive(archiveId: string): Promise<boolean> {
  const db = await readDatabaseAsync();
  const archive = (db.seasonsArchive || []).find(s => s.id === archiveId);
  if (!archive) return false;

  db.matches = JSON.parse(JSON.stringify(archive.snapshot.matches || []));
  db.events = JSON.parse(JSON.stringify(archive.snapshot.events || []));
  db.leagueReports = JSON.parse(JSON.stringify(archive.snapshot.leagueReports || []));
  db.fees = JSON.parse(JSON.stringify(archive.snapshot.fees || []));
  db.payments = JSON.parse(JSON.stringify(archive.snapshot.payments || []));
  db.treasuryExpenses = JSON.parse(JSON.stringify(archive.snapshot.treasuryExpenses || []));

  if (archive.snapshot.leagueTable) {
    db.leagueTable = JSON.parse(JSON.stringify(archive.snapshot.leagueTable));
  }
  if (archive.snapshot.tactics && archive.snapshot.tactics.length > 0) {
    db.tactics = JSON.parse(JSON.stringify(archive.snapshot.tactics));
  }

  if (archive.snapshot.rosterSnapshot) {
    archive.snapshot.rosterSnapshot.forEach(r => {
      const u = db.users.find(x => x.id === r.id);
      if (u && r.stats) u.stats = { ...r.stats };
    });
  }

  await writeDatabaseAsync(db);
  return true;
}

export async function deleteSeasonArchive(archiveId: string): Promise<boolean> {
  const db = await readDatabaseAsync();
  if (!db.seasonsArchive) return false;
  const initialLen = db.seasonsArchive.length;
  db.seasonsArchive = db.seasonsArchive.filter(s => s.id !== archiveId);
  if (db.seasonsArchive.length !== initialLen) {
    await writeDatabaseAsync(db);
    return true;
  }
  return false;
}

export async function getEffectiveDatabaseAsync(archiveId?: string | null): Promise<AppDatabase> {
  const db = await readDatabaseAsync();
  if (!archiveId || archiveId === 'current') {
    return db;
  }

  const archive = (db.seasonsArchive || []).find(s => s.id === archiveId);
  if (!archive) {
    return db;
  }

  const snap = archive.snapshot;
  return {
    ...db,
    matches: snap.matches || [],
    events: snap.events || [],
    leagueReports: snap.leagueReports || [],
    fees: snap.fees || [],
    payments: snap.payments || [],
    treasuryExpenses: snap.treasuryExpenses || [],
    leagueTable: snap.leagueTable || db.leagueTable || [],
    scoutingReports: snap.scoutingReports || db.scoutingReports || [],
    tactics: snap.tactics || db.tactics || [],
    tacticalMaterials: snap.tacticalMaterials || db.tacticalMaterials || [],
    leaguePhotos: snap.leaguePhotos || db.leaguePhotos || [],
    announcements: snap.announcements || db.announcements || [],
    polls: snap.polls || db.polls || [],
    users: snap.users || snap.rosterSnapshot?.map(r => {
      const live = db.users.find(u => u.id === r.id);
      return {
        ...(live || { id: r.id, email: '', role: 'ZAWODNIK' as const, createdAt: new Date().toISOString() }),
        name: r.name,
        number: r.number,
        position: r.position,
        stats: r.stats || live?.stats
      };
    }) || db.users
  };
}

export function getActiveSeasonIdFromRequest(req?: any): string | null {
  if (!req) return null;
  if (req.nextUrl?.searchParams) {
    const val = req.nextUrl.searchParams.get('seasonId');
    if (val && val !== 'current') return val;
  }
  if (req.headers?.get) {
    const headerVal = req.headers.get('x-season-id');
    if (headerVal && headerVal !== 'current') return headerVal;
  }
  if (req.cookies?.get) {
    const cookieObj = req.cookies.get('active_season_id');
    const cookieVal = typeof cookieObj === 'string' ? cookieObj : cookieObj?.value;
    if (cookieVal && cookieVal !== 'current') return cookieVal;
  }
  return null;
}
