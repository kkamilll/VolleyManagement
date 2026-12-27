import { SUPERADMIN_EMAIL } from './auth';
import { listClubsAsync } from './clubs';
import { readDatabaseAsync } from './db';
import type { AppDatabase, PlayerPosition, Role, User } from './types';

export const PLAYER_POSITIONS: PlayerPosition[] = [
  'Przyjmujący',
  'Atakujący',
  'Rozgrywający',
  'Środkowy',
  'Libero',
  'Sztab trenerski',
  'Zarząd',
];

const DEFAULT_POSITION: Record<Role, PlayerPosition> = {
  KIEROWNIK: 'Zarząd',
  TRENER: 'Sztab trenerski',
  ZAWODNIK: 'Przyjmujący',
};

export function resolvePosition(position: unknown, role: Role): PlayerPosition {
  return PLAYER_POSITIONS.find((p) => p === position) ?? DEFAULT_POSITION[role];
}

export function createUserId(): string {
  return `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Czy adres jest zajęty w którymkolwiek klubie. Adres SuperAdmina jest zawsze
 * zarezerwowany, choć nie ma go w żadnej bazie klubu.
 */
export async function isEmailTaken(email: string, options: { exceptClubId?: string } = {}): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (normalized === SUPERADMIN_EMAIL) return true;
  for (const club of await listClubsAsync()) {
    if (club.id === options.exceptClubId) continue;
    const db = await readDatabaseAsync(club.id);
    if (db.users.some((u) => u.email.toLowerCase() === normalized)) return true;
  }
  return false;
}

/** Dodaje konto do bazy klubu; nowy zawodnik od razu dostaje istniejące składki do opłacenia. */
export function addMember(db: AppDatabase, user: User): void {
  db.users.push(user);
  if (user.role !== 'ZAWODNIK') return;
  for (const fee of db.fees) addPendingPayment(db, fee, user);
}

export function addPendingPayment(
  db: AppDatabase,
  fee: { id: string; amount: number },
  user: Pick<User, 'id' | 'name'>,
  note?: string
): void {
  db.payments.push({
    id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    feeId: fee.id,
    userId: user.id,
    userName: user.name,
    amount: fee.amount,
    status: 'OCZEKUJE',
    ...(note ? { note } : {}),
  });
}
