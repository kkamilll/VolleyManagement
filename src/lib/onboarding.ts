import { canManageEvents, hasPermission, isClubAdmin } from './permissions';
import type { User } from './types';

/** Co już istnieje w klubie — na tej podstawie kroki odhaczają się same. */
export interface ClubProgress {
  players: number;
  upcomingEvents: number;
  tactics: number;
  fees: number;
}

export interface OnboardingStep {
  id: 'profile' | 'invite' | 'event' | 'tactic' | 'fee';
  title: string;
  description: string;
  action: string;
  /** Brak adresu oznacza okno profilu otwierane na miejscu */
  href?: string;
  done: boolean;
}

type OnboardingUser = Pick<User, 'role' | 'isCaptain' | 'permissions' | 'position' | 'number' | 'phone'>;

/** Tylu zawodników potrzeba, żeby wystawić podstawowy skład. */
export const MIN_SQUAD = 6;

/** Kroki w kolejności, w jakiej warto je zrobić; każdy widzi tylko to, do czego ma uprawnienia. */
export function getOnboardingSteps(user: OnboardingUser, progress: ClubProgress): OnboardingStep[] {
  const steps: OnboardingStep[] = [];

  if (user.role === 'ZAWODNIK') {
    steps.push({
      id: 'profile',
      title: 'Uzupełnij swój profil',
      description: 'Podaj pozycję, numer na koszulce i telefon, żeby sztab wiedział, jak ustawić skład i jak się z Tobą skontaktować.',
      action: 'Otwórz profil',
      done: Boolean(user.position && user.number && user.phone),
    });
  }

  if (user.role === 'TRENER' || isClubAdmin(user)) {
    steps.push({
      id: 'invite',
      title: 'Zbierz drużynę',
      description: `W Kadrze skopiuj kod zaproszenia i wyślij go zawodnikom albo dodaj ich ręcznie. Na początek wystarczy ${MIN_SQUAD} osób.`,
      action: 'Przejdź do Kadry',
      href: '/team',
      done: progress.players >= MIN_SQUAD,
    });
  }

  if (canManageEvents(user)) {
    steps.push({
      id: 'event',
      title: 'Zaplanuj najbliższy trening lub mecz',
      description: 'Zawodnicy zobaczą go na swoim pulpicie i zgłoszą, czy będą.',
      action: 'Dodaj wydarzenie',
      href: '/events?action=new',
      done: progress.upcomingEvents > 0,
    });
  }

  if (hasPermission(user, 'canManageTactics')) {
    steps.push({
      id: 'tactic',
      title: 'Przygotuj pierwszą taktykę',
      description: 'Rozstaw zawodników na tablicy i zapisz ustawienie. Możesz przypisać je do konkretnego meczu.',
      action: 'Otwórz tablicę',
      href: '/taktyka?tab=board',
      done: progress.tactics > 0,
    });
  }

  if (hasPermission(user, 'canManageFees')) {
    steps.push({
      id: 'fee',
      title: 'Ustal składkę',
      description: 'Podaj kwotę i termin. Aplikacja rozpisze ją na zawodników i pokaże, kto jeszcze nie zapłacił.',
      action: 'Dodaj składkę',
      href: '/fees?action=new',
      done: progress.fees > 0,
    });
  }

  return steps;
}
