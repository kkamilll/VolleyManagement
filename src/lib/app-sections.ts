import {
  Calendar,
  Camera,
  CreditCard,
  FileText,
  HelpCircle,
  LayoutDashboard,
  Shield,
  Target,
  Users,
  Volleyball,
  ClipboardList,
  type LucideIcon,
} from 'lucide-react';
import { isClubAdmin } from './permissions';
import type { User } from './types';

/**
 * Jedno źródło nazw i opisów działów aplikacji. Korzystają z niego górne menu,
 * dolna nawigacja, nagłówki stron i strona pomocy - dzięki temu ten sam dział
 * wszędzie nazywa się tak samo i jest tak samo opisany.
 */
export type SectionId =
  | 'dashboard'
  | 'events'
  | 'trainings'
  | 'competitions'
  | 'tactics'
  | 'team'
  | 'fees'
  | 'gallery'
  | 'report'
  | 'admin'
  | 'help';

export interface AppSection {
  id: SectionId;
  href: string;
  /** Krótka nazwa w menu */
  label: string;
  /** Jedno zdanie: po co tu wchodzę */
  description: string;
  icon: LucideIcon;
  /** Podstrony pokazywane po rozwinięciu w menu */
  children?: { href: string; label: string; description: string }[];
}

export const APP_SECTIONS: Record<SectionId, AppSection> = {
  dashboard: {
    id: 'dashboard',
    href: '/',
    label: 'Pulpit',
    description: 'Co masz teraz do zrobienia i co drużyna ma w planach.',
    icon: LayoutDashboard,
  },
  events: {
    id: 'events',
    href: '/events',
    label: 'Terminarz',
    description: 'Wszystkie treningi i mecze. Tutaj zgłaszasz, czy będziesz.',
    icon: Calendar,
  },
  trainings: {
    id: 'trainings',
    href: '/trening',
    label: 'Treningi',
    description: 'Plany treningów: cel zajęć, ćwiczenia i materiały.',
    icon: ClipboardList,
  },
  competitions: {
    id: 'competitions',
    href: '/rozgrywki',
    label: 'Rozgrywki',
    description: 'Wyniki, tabela i statystyki z rozegranych meczów.',
    icon: Volleyball,
    children: [
      { href: '/rozgrywki?tab=liga', label: 'Liga', description: 'Tabela, terminarz ligi i wyniki' },
      { href: '/rozgrywki?tab=sparingi', label: 'Sparingi', description: 'Mecze towarzyskie' },
      { href: '/rozgrywki?tab=turnieje', label: 'Turnieje', description: 'Zawody poza ligą' },
    ],
  },
  tactics: {
    id: 'tactics',
    href: '/taktyka',
    label: 'Taktyka',
    description: 'Ustawienia na boisku i wskazówki trenera na konkretny mecz.',
    icon: Target,
    children: [
      { href: '/taktyka?tab=board', label: 'Tablica', description: 'Boisko do rysowania ustawień' },
      { href: '/taktyka?tab=matches', label: 'Taktyki na mecze', description: 'Zapisane plany na rywali' },
    ],
  },
  team: {
    id: 'team',
    href: '/team',
    label: 'Kadra',
    description: 'Zawodnicy i sztab: pozycje, numery, telefony i statystyki.',
    icon: Users,
  },
  fees: {
    id: 'fees',
    href: '/fees',
    label: 'Składki',
    description: 'Ile i do kiedy trzeba zapłacić oraz na co idą pieniądze drużyny.',
    icon: CreditCard,
  },
  gallery: {
    id: 'gallery',
    href: '/galeria',
    label: 'Galeria',
    description: 'Zdjęcia z meczów, turniejów i życia drużyny.',
    icon: Camera,
  },
  report: {
    id: 'report',
    href: '/raport-sezonu',
    label: 'Raport sezonu',
    description: 'Podsumowanie sezonu do wydruku lub zapisania jako PDF.',
    icon: FileText,
  },
  admin: {
    id: 'admin',
    href: '/admin',
    label: 'Panel klubu',
    description: 'Kto co może robić w aplikacji, sezony i kopie zapasowe.',
    icon: Shield,
  },
  help: {
    id: 'help',
    href: '/pomoc',
    label: 'Pomoc',
    description: 'Od czego zacząć, gdzie co jest i co znaczą trudniejsze słowa.',
    icon: HelpCircle,
  },
};

type NavUser = Pick<User, 'role' | 'isCaptain' | 'permissions'> | null | undefined;

export function canOpenAdmin(user: NavUser): boolean {
  return user?.role === 'TRENER' || isClubAdmin(user);
}

/** Górne menu: najczęściej używane działy na wierzchu, reszta pod „Więcej”. */
export function getDesktopNav(user: NavUser): { main: AppSection[]; more: AppSection[] } {
  const s = APP_SECTIONS;
  return {
    main: [
      s.dashboard,
      s.events,
      s.trainings,
      s.competitions,
      s.tactics,
      s.team,
      s.fees,
      ...(canOpenAdmin(user) ? [s.admin] : []),
    ],
    more: [s.gallery, s.report, s.help],
  };
}

/** Dolne menu na telefonie: cztery działy i „Więcej” z całą resztą. */
export function getMobileNav(user: NavUser): { main: AppSection[]; more: AppSection[] } {
  const s = APP_SECTIONS;
  return {
    main: [s.dashboard, s.events, s.competitions, s.fees],
    more: [
      s.trainings,
      s.tactics,
      s.team,
      s.gallery,
      s.report,
      ...(canOpenAdmin(user) ? [s.admin] : []),
      s.help,
    ],
  };
}

export function isSectionActive(section: Pick<AppSection, 'href'>, pathname: string | null): boolean {
  if (!pathname) return false;
  if (section.href === '/') return pathname === '/';
  return pathname === section.href || pathname.startsWith(`${section.href}/`);
}
