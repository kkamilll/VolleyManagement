import fs from 'fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearClubCache, readDatabaseAsync, writeDatabaseAsync } from '@/lib/db';
import { getClubDbFilePath } from '@/lib/clubs';

// Osobny, fikcyjny klub na każdy test — nic nie jest kasowane ani nadpisywane w cudzej bazie.
let counter = 0;
let clubId = '';

const reread = () => {
  clearClubCache(clubId);
  return readDatabaseAsync(clubId);
};

beforeEach(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  clubId = `test-recovery-${++counter}`;
  const db = await readDatabaseAsync(clubId);
  db.leagueTable = [];
  db.teamCrests = { Rywal: '/herb.png' };
  await writeDatabaseAsync(db, clubId);
  await writeDatabaseAsync(db, clubId);
});

describe('local database recovery', () => {
  it('survives a restart', async () => {
    expect((await reread()).teamCrests).toEqual({ Rywal: '/herb.png' });
  });

  it.each([
    ['damaged', '{ "users": [ {"id": "urwany zapis'],
    ['empty', ''],
  ])('restores the last copy when db.json is %s', async (_name, content) => {
    const { dbFile } = getClubDbFilePath(clubId);
    fs.writeFileSync(dbFile, content);
    expect((await reread()).teamCrests).toEqual({ Rywal: '/herb.png' });
    expect(JSON.parse(fs.readFileSync(dbFile, 'utf-8')).teamCrests).toEqual({ Rywal: '/herb.png' });
  });

  it('never overwrites a damaged file when nothing can be restored', async () => {
    const { dbFile, backupFile } = getClubDbFilePath(clubId);
    fs.writeFileSync(dbFile, 'uszkodzony plik bazy danych');
    fs.writeFileSync(backupFile, 'uszkodzona kopia zapasowa');
    expect((await reread()).users).toEqual([]);
    expect(fs.readFileSync(dbFile, 'utf-8')).toBe('uszkodzony plik bazy danych');
  });
});
