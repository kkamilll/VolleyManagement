/**
 * Rozpoznawanie "naszej drużyny" w danych importowanych z zewnątrz
 * (VolleyStation, tabele ligowe, terminarze), na podstawie nazwy aktywnego klubu.
 *
 * Wcześniej aplikacja szukała na sztywno frazy "angel", przez co dla innych
 * klubów import nie rozpoznawał ich drużyny.
 *
 * - Serwer: zawsze twórz matcher jawnie przez `createOwnTeamMatcher(club)`.
 * - Klient: `ClubProvider` wywołuje `setActiveOwnTeam(club)`, a komponenty
 *   używają `isOwnTeam(name)` / `getOwnTeamName()`.
 */

export interface OwnTeamIdentity {
  name?: string | null;
  shortName?: string | null;
  logoUrl?: string | null;
}

export type OwnTeamMatcher = (teamName?: string | null) => boolean;

const DEFAULT_IDENTITY: OwnTeamIdentity = {
  name: 'Angels ZTP',
  shortName: 'ANGELS ZTP',
  logoUrl: '/logo.jpg',
};

// Słowa zbyt ogólne, by na ich podstawie identyfikować drużynę
const GENERIC_WORDS = new Set([
  'ks', 'uks', 'mks', 'luks', 'azs', 'sks', 'gks', 'tks', 'aks', 'klub', 'club', 'team', 'druzyna',
  'volley', 'volleyball', 'siatkowka', 'siatkarski', 'siatkarska', 'sport', 'sportowy', 'sportowa',
  'amatorska', 'amatorski', 'liga', 'the', 'fc', 'vc', 'ztp',
]);

export function normalizeForMatch(value?: string | null): string {
  if (!value) return '';
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function distinctiveTokens(value?: string | null): string[] {
  return normalizeForMatch(value)
    .split(' ')
    .filter((t) => t.length >= 4 && !GENERIC_WORDS.has(t));
}

export function createOwnTeamMatcher(identity?: OwnTeamIdentity | null): OwnTeamMatcher {
  const id = identity && (identity.name || identity.shortName) ? identity : DEFAULT_IDENTITY;
  const fullNames = [id.name, id.shortName]
    .map(normalizeForMatch)
    .filter((n) => n.length >= 3);
  // Pierwsze charakterystyczne słowo nazwy (np. "angels" z "Angels ZTP")
  const keyToken = distinctiveTokens(id.name)[0] || distinctiveTokens(id.shortName)[0];

  return (teamName?: string | null) => {
    const n = normalizeForMatch(teamName);
    if (!n) return false;
    const padded = ` ${n} `;
    if (fullNames.some((f) => padded.includes(` ${f} `) || n === f)) return true;
    if (keyToken && n.includes(keyToken)) return true;
    return false;
  };
}

// ---- Stan po stronie klienta (jedna przeglądarka = jeden aktywny klub) ----

let activeIdentity: OwnTeamIdentity = DEFAULT_IDENTITY;
let activeMatcher: OwnTeamMatcher = createOwnTeamMatcher(DEFAULT_IDENTITY);

export function setActiveOwnTeam(identity?: OwnTeamIdentity | null): void {
  activeIdentity = identity && (identity.name || identity.shortName) ? identity : DEFAULT_IDENTITY;
  activeMatcher = createOwnTeamMatcher(activeIdentity);
}

/** Czy podana nazwa drużyny to drużyna aktywnego klubu (użycie po stronie klienta). */
export function isOwnTeam(teamName?: string | null): boolean {
  return activeMatcher(teamName);
}

export function getOwnTeamName(): string {
  return activeIdentity.name || activeIdentity.shortName || DEFAULT_IDENTITY.name!;
}

export function getOwnTeamLogo(): string | null {
  return activeIdentity.logoUrl || null;
}
