import type { User, UserPermissions } from './types';

/**
 * Wspólna logika uprawnień — używana zarówno przez API (src/lib/auth.ts),
 * jak i przez komponenty klienckie, dzięki czemu interfejs pokazuje
 * dokładnie te akcje, na które pozwoli serwer.
 *
 * Moduł nie importuje nic serwerowego, więc można go bezpiecznie
 * używać w komponentach 'use client'.
 */

type PermissionSubject = Pick<User, 'role' | 'isCaptain' | 'permissions'> | null | undefined;

/** Kierownik, kapitan oraz konta z flagą isAdmin mają pełne uprawnienia w klubie. */
export function isClubAdmin(user: PermissionSubject): boolean {
  if (!user) return false;
  return user.role === 'KIEROWNIK' || Boolean(user.isCaptain) || Boolean(user.permissions?.isAdmin);
}

export function hasPermission(user: PermissionSubject, perm: keyof UserPermissions): boolean {
  if (!user) return false;
  if (isClubAdmin(user)) return true;

  // Indywidualne uprawnienia nadane użytkownikowi
  if (user.permissions && user.permissions[perm] !== undefined) {
    return Boolean(user.permissions[perm]);
  }

  // Domyślne uprawnienia dla ról:
  // TRENER: może układać taktyki, prowadzić treningi/sparingi, dodawać ogłoszenia i ankiety.
  // NIE MOŻE zarządzać oficjalnymi meczami ligowymi, statystykami, składkami ani kontami.
  if (user.role === 'TRENER') {
    return (
      perm === 'canManageTactics' ||
      perm === 'canManageEvents' ||
      perm === 'canPostAnnouncements' ||
      perm === 'canCreatePolls'
    );
  }

  // ZAWODNICY: tylko odczyt, zgłaszanie obecności, płatność składek
  return false;
}

/** Zarządzanie terminarzem/wydarzeniami — trener zawsze, reszta wg uprawnień (jak w /api/events). */
export function canManageEvents(user: PermissionSubject): boolean {
  if (!user) return false;
  return user.role === 'TRENER' || hasPermission(user, 'canManageEvents');
}

/** Komplet uprawnień wynikający z samej roli — do pokazania i zapisania w panelu. */
export function getRolePermissions(role: User['role']): Required<UserPermissions> {
  const can = (perm: keyof UserPermissions) => hasPermission({ role }, perm);
  return {
    canManageMatches: can('canManageMatches'),
    canManageEvents: can('canManageEvents'),
    canManageStats: can('canManageStats'),
    canManageTactics: can('canManageTactics'),
    canManageFees: can('canManageFees'),
    canPostAnnouncements: can('canPostAnnouncements'),
    canCreatePolls: can('canCreatePolls'),
    isAdmin: can('isAdmin'),
  };
}
