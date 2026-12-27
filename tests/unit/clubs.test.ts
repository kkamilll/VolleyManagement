import { describe, expect, it } from 'vitest';
import {
  CLUB_THEMES,
  DEFAULT_CLUB_ID,
  createClubRecordAsync,
  deleteClubRecordAsync,
  generateClubSlug,
  generateInviteCode,
  getClubByInviteCodeAsync,
  getClubTheme,
  getLeagueLabel,
  listClubs,
  updateClubRecordAsync,
} from '@/lib/clubs';

describe('generateClubSlug', () => {
  it('creates URL-safe slugs without Polish characters', () => {
    expect(generateClubSlug('Łódzkie Żubry Siatkówka')).toBe('lodzkie-zubry-siatkowka');
    expect(generateClubSlug('  !!!  ')).toBe('klub');
  });

  it('adds a numeric suffix when the slug is already taken', () => {
    expect(generateClubSlug('Angels ZTP')).toBe(`${DEFAULT_CLUB_ID}-2`);
  });
});

describe('generateInviteCode', () => {
  it('uses a 6-letter prefix and an unambiguous random suffix', () => {
    expect(generateInviteCode('Orły Poznań')).toMatch(/^ORLYPO-[A-HJKMNP-Z2-9]{6}$/);
    expect(generateInviteCode('---')).toMatch(/^VOLLEY-[A-HJKMNP-Z2-9]{6}$/);
  });
});

describe('getLeagueLabel', () => {
  it('prefers the abbreviation in brackets, then the full name', () => {
    expect(getLeagueLabel({ leagueName: 'Lubońska Amatorska Liga Siatkówki (LALS)' })).toBe('LALS');
    expect(getLeagueLabel({ leagueName: 'III Liga Pomorska' })).toBe('III Liga Pomorska');
    expect(getLeagueLabel(null)).toBe('liga');
  });
});

describe('getClubTheme', () => {
  it('returns the requested theme or falls back to the first one', () => {
    expect(getClubTheme('royal-sky').id).toBe('royal-sky');
    expect(getClubTheme('unknown')).toBe(CLUB_THEMES[0]);
  });
});

describe('club registry (local JSON storage)', () => {
  it('always contains the default club', () => {
    expect(listClubs().some((c) => c.id === DEFAULT_CLUB_ID)).toBe(true);
  });

  it('creates, finds by invite code, updates and deletes a club', async () => {
    const club = await createClubRecordAsync({
      name: 'Rekiny Gdańsk',
      city: 'Gdańsk',
      ownerName: 'Anna Nowak',
      ownerEmail: 'ANNA@example.com',
    });
    expect(club).toMatchObject({ id: 'rekiny-gdansk', ownerEmail: 'anna@example.com', plan: 'FREE', isActive: true });

    expect((await getClubByInviteCodeAsync(club.inviteCode.toLowerCase()))?.id).toBe(club.id);

    await updateClubRecordAsync(club.id, { isActive: false });
    expect(await getClubByInviteCodeAsync(club.inviteCode)).toBeUndefined();

    expect(await deleteClubRecordAsync(club.id)).toBe(true);
    expect(listClubs().some((c) => c.id === club.id)).toBe(false);
  });

  it('refuses to delete the default club', async () => {
    expect(await deleteClubRecordAsync(DEFAULT_CLUB_ID)).toBe(false);
  });
});
