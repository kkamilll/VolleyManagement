import fs from 'fs';
import path from 'path';
import type { AppDatabase, SeasonArchive } from './types';
import { getMongoDb, isMongoConfigured } from './mongodb';
import { getInitialData } from './seed-data';
import {
  DEFAULT_CLUB_ID,
  getClubByIdAsync,
  getClubDbFilePath,
  getEmptyClubDatabase,
} from './clubs';
import { getActiveClubIdFromCookies } from './session';
import { DATA_DIR } from './data-dir';
import { createOwnTeamMatcher } from './own-team';

function resolveClubId(explicitClubId?: string): string {
  return explicitClubId || getActiveClubIdFromCookies();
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

const MIN_DB_FILE_LENGTH = 20;

function parseDatabaseFile(filePath: string): AppDatabase {
  const raw = fs.readFileSync(filePath, 'utf-8');
  if (raw.trim().length < MIN_DB_FILE_LENGTH) {
    throw new Error(`${path.basename(filePath)} jest pusty lub uszkodzony`);
  }
  return normalizeDatabaseCollections(JSON.parse(raw) as AppDatabase);
}

/** Pierwsza czytelna kopia zapasowa z listy; przywraca ją też jako główny plik bazy. */
function restoreFromBackups(dbFile: string, candidates: string[]): AppDatabase | null {
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    try {
      const restored = parseDatabaseFile(candidate);
      try {
        fs.copyFileSync(candidate, dbFile);
      } catch {
        // System plików tylko do odczytu - dane i tak są w pamięci
      }
      return restored;
    } catch (err) {
      console.error(`Błąd odczytu kopii zapasowej ${candidate}:`, err);
    }
  }
  return null;
}

function listSnapshotFiles(): string[] {
  try {
    return fs
      .readdirSync(BACKUPS_DIR)
      .filter((f) => f.startsWith('backup_') && f.endsWith('.json'))
      .map((f) => path.join(BACKUPS_DIR, f))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  } catch {
    return [];
  }
}

function readLocalDatabase(clubId: string): AppDatabase {
  const cached = clubInMemoryCache.get(clubId);
  if (cached) return cached.data;

  ensureDataDir();
  const { dbFile, backupFile } = getClubDbFilePath(clubId);
  const isDefaultClub = clubId === DEFAULT_CLUB_ID;
  let db: AppDatabase | null = null;

  if (fs.existsSync(dbFile)) {
    try {
      db = parseDatabaseFile(dbFile);
    } catch (err) {
      console.warn(`Ostrzeżenie przy odczycie bazy dla klubu ${clubId}, próba odzyskania:`, err);
      db = restoreFromBackups(dbFile, [backupFile, ...(isDefaultClub ? listSnapshotFiles() : [])]);
      // Nie zapisujemy ani nie buforujemy pustej bazy, by nie utrwalić utraty danych
      if (!db) return getEmptyClubDatabase();
    }
  } else {
    db = restoreFromBackups(dbFile, [backupFile]);
    if (!db) {
      db = isDefaultClub ? getInitialData() : getEmptyClubDatabase();
      try {
        fs.writeFileSync(dbFile, JSON.stringify(db, null, 2), 'utf-8');
      } catch {
        // System plików tylko do odczytu (np. Vercel)
      }
    }
  }

  clubInMemoryCache.set(clubId, { data: db, fetchedAt: Date.now() });
  return db;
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
          const localDb = readLocalDatabase(clubId);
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

  const local = readLocalDatabase(clubId);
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
  const club = await getClubByIdAsync(clubId);
  const isOwnTeam = createOwnTeamMatcher(club ? { name: club.name, shortName: club.shortName } : null);
  const ownStanding = (db.leagueTable || []).find((t) => isOwnTeam(t.teamName));
  if (!db.seasonsArchive) db.seasonsArchive = [];

  const totalMatches = db.matches.length;
  const matchesWon = db.matches.filter(m => m.teamSetsWon > m.opponentSetsWon).length;
  const matchesLost = db.matches.filter(m => m.teamSetsWon < m.opponentSetsWon).length;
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
      leagueStanding: ownStanding ? `${ownStanding.position}. miejsce${club?.leagueName ? ` - ${club.leagueName}` : ''}` : undefined,
      totalPointsScored,
      mvpLeader: mvpUser ? `${mvpUser.name} (${mvpUser.stats?.mvpCount || 0} MVP)` : undefined,
      topScorer: topScorerUser ? `${topScorerUser.name} (${topScorerUser.stats?.totalPoints || 0} pkt)` : undefined
    },
    snapshot: {
      matches: structuredClone(db.matches || []),
      events: structuredClone(db.events || []),
      leagueReports: structuredClone(db.leagueReports || []),
      fees: structuredClone(db.fees || []),
      payments: structuredClone(db.payments || []),
      treasuryExpenses: structuredClone(db.treasuryExpenses || []),
      leagueTable: db.leagueTable ? structuredClone(db.leagueTable) : undefined,
      scoutingReports: db.scoutingReports ? structuredClone(db.scoutingReports) : undefined,
      tactics: db.tactics ? structuredClone(db.tactics) : [],
      tacticalMaterials: db.tacticalMaterials ? structuredClone(db.tacticalMaterials) : [],
      leaguePhotos: db.leaguePhotos ? structuredClone(db.leaguePhotos) : [],
      announcements: db.announcements ? structuredClone(db.announcements) : [],
      polls: db.polls ? structuredClone(db.polls) : [],
      users: withoutPasswordHashes(structuredClone(db.users || [])),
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

  db.matches = structuredClone(archive.snapshot.matches || []);
  db.events = structuredClone(archive.snapshot.events || []);
  db.leagueReports = structuredClone(archive.snapshot.leagueReports || []);
  db.fees = structuredClone(archive.snapshot.fees || []);
  db.payments = structuredClone(archive.snapshot.payments || []);
  db.treasuryExpenses = structuredClone(archive.snapshot.treasuryExpenses || []);

  if (archive.snapshot.leagueTable) {
    db.leagueTable = structuredClone(archive.snapshot.leagueTable);
  }
  if (archive.snapshot.tactics && archive.snapshot.tactics.length > 0) {
    db.tactics = structuredClone(archive.snapshot.tactics);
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
