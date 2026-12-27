'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import { useAuth } from '@/context/AuthContext';
import { APP_SECTIONS, canOpenAdmin, type SectionId } from '@/lib/app-sections';
import { hasPermission } from '@/lib/permissions';

interface Routine {
  title: string;
  text: string;
  href: string;
}

const PLAYER_ROUTINE: Routine[] = [
  { title: 'Zajrzyj na Pulpit', text: 'Na górze jest lista rzeczy do zrobienia. Jeśli jest pusta, nic Cię nie omija.', href: '/' },
  { title: 'Zgłoś obecność', text: 'Przy każdym treningu i meczu wybierz „Będę”, „Może” albo „Nie”. Odpowiedź możesz zmienić do rozpoczęcia.', href: '/events' },
  { title: 'Przed meczem przeczytaj taktykę', text: 'Trener zapisuje tam ustawienie i wskazówki na rywala.', href: '/taktyka?tab=matches' },
  { title: 'Sprawdź składki', text: 'Zobaczysz kwotę, termin i to, co jest już opłacone.', href: '/fees?tab=my_fees' },
];

const STAFF_ROUTINE: Routine[] = [
  { title: 'Dodaj trening lub mecz', text: 'W Terminarzu wybierz „Dodaj wydarzenie” i podaj datę, godzinę oraz miejsce.', href: '/events' },
  { title: 'Sprawdź, kto będzie', text: 'Rozwiń wydarzenie w Terminarzu. Lista pokazuje też osoby, które jeszcze nie odpowiedziały.', href: '/events' },
  { title: 'Przygotuj plan', text: 'Na trening rozpisz ćwiczenia w Treningach, na mecz ustawienie w Taktyce.', href: '/trening' },
  { title: 'Po meczu wpisz wynik', text: 'Zrób to w Rozgrywkach. Wyniki ligi wpisuje osoba z uprawnieniem „Mecze”.', href: '/rozgrywki' },
];

const FEE_ROUTINE: Routine = {
  title: 'Pilnuj składek',
  text: 'Dodaj składkę z terminem, a potem sprawdzaj, kto zalega. Przycisk „Przypomnij” przygotuje gotową wiadomość.',
  href: '/fees',
};

const GROUPS: { title: string; sections: SectionId[] }[] = [
  { title: 'Na co dzień', sections: ['dashboard', 'events', 'fees'] },
  { title: 'Gra i przygotowanie', sections: ['trainings', 'tactics', 'competitions'] },
  { title: 'Drużyna', sections: ['team', 'gallery', 'report', 'admin'] },
];

const FAQ = [
  {
    q: 'Nie pamiętam hasła. Co zrobić?',
    a: 'Poproś kierownika drużyny. Może ustawić Ci nowe hasło w Kadrze, w edycji Twojego profilu.',
  },
  {
    q: 'Jak zaprosić nową osobę?',
    a: 'Trener lub kierownik kopiuje kod zaproszenia w Kadrze. Nowa osoba wybiera na stronie głównej „Dołącz kodem” i zakłada konto.',
  },
  {
    q: 'Czy aplikacja pobiera pieniądze z konta?',
    a: 'Nie. Aplikacja tylko zapisuje, że składka została opłacona. Sposób przekazania pieniędzy ustal z kierownikiem.',
  },
  {
    q: 'Dlaczego nie widzę przycisku, o którym mówi trener?',
    a: 'Część przycisków widzą tylko osoby z uprawnieniami. Nadaje je kierownik w Panelu klubu.',
  },
];

const GLOSSARY = [
  ['Sparing', 'Mecz towarzyski. Nie liczy się do tabeli ligi.'],
  ['Plan treningu', 'Rozpisane zajęcia: cel, ćwiczenia, czas i potrzebny sprzęt.'],
  ['Frekwencja', 'Jak często zawodnik pojawia się na treningach i meczach.'],
  ['Rotacja (P1–P6)', 'Kolejne ustawienie drużyny na boisku. Numer mówi, w której strefie stoi rozgrywający.'],
  ['Libero', 'Zawodnik od przyjęcia i obrony, w koszulce innego koloru.'],
  ['Analiza rywala', 'Notatki o przeciwniku: jak gra i na kogo uważać.'],
  ['Raport VolleyStation', 'Statystyki meczu z programu VolleyStation. Po wgraniu raportu aplikacja odczyta wynik i punkty zawodników.'],
  ['Archiwum', 'Zakończony sezon. Można go oglądać, ale nie zmieniać.'],
];

export default function HelpPage() {
  const { user } = useAuth();
  const isStaff = canOpenAdmin(user);
  const routine = isStaff
    ? [...STAFF_ROUTINE, ...(hasPermission(user, 'canManageFees') ? [FEE_ROUTINE] : [])]
    : PLAYER_ROUTINE;

  return (
    <div className="w-full max-w-5xl mx-auto px-3 sm:px-6 pt-5 sm:pt-8 pb-28 md:pb-16 space-y-10">
      <PageHeader section="help" title="Jak korzystać z aplikacji" />

      <section aria-labelledby="routine" className="space-y-4">
        <h2 id="routine" className="text-lg font-black text-slate-900">
          {isStaff ? 'Co robić po kolei, gdy prowadzisz drużynę' : 'Co robić po kolei jako zawodnik'}
        </h2>
        <ol className="bg-white border border-slate-200 rounded-3xl divide-y divide-slate-100 overflow-hidden">
          {routine.map((step, i) => (
            <li key={step.title}>
              <Link href={step.href} className="flex items-center gap-4 p-4 sm:px-5 hover:bg-slate-50 transition group">
                <span className="w-8 h-8 rounded-full bg-sky-600 text-white font-black text-sm flex items-center justify-center shrink-0">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-slate-900">{step.title}</span>
                  <span className="block text-sm text-slate-600">{step.text}</span>
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-sky-600 shrink-0" />
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="map" className="space-y-4">
        <h2 id="map" className="text-lg font-black text-slate-900">Gdzie co jest</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {GROUPS.map((group) => (
            <div key={group.title} className="space-y-1">
              <h3 className="text-sm font-bold text-slate-500 px-2">{group.title}</h3>
              <ul>
                {group.sections
                  .filter((id) => id !== 'admin' || isStaff)
                  .map((id) => {
                    const { href, icon: Icon, label, description } = APP_SECTIONS[id];
                    return (
                      <li key={id}>
                        <Link href={href} className="flex items-start gap-3 p-2 rounded-2xl hover:bg-white transition">
                          <Icon className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />
                          <span>
                            <span className="block text-sm font-bold text-slate-900">{label}</span>
                            <span className="block text-sm text-slate-600">{description}</span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="faq" className="space-y-4">
        <h2 id="faq" className="text-lg font-black text-slate-900">Częste pytania</h2>
        <div className="bg-white border border-slate-200 rounded-3xl divide-y divide-slate-100 overflow-hidden">
          {FAQ.map(({ q, a }) => (
            <details key={q} className="group">
              <summary className="flex items-center justify-between gap-3 p-4 sm:px-5 cursor-pointer list-none text-sm font-bold text-slate-900 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
                {q}
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 transition group-open:rotate-180" />
              </summary>
              <p className="px-4 sm:px-5 pb-4 text-sm text-slate-600">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section aria-labelledby="glossary" className="space-y-4">
        <h2 id="glossary" className="text-lg font-black text-slate-900">Słowniczek</h2>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
          {GLOSSARY.map(([term, meaning]) => (
            <div key={term}>
              <dt className="text-sm font-bold text-slate-900">{term}</dt>
              <dd className="text-sm text-slate-600">{meaning}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
