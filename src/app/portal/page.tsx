'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useClub } from '@/context/ClubContext';
import {
  Users,
  ArrowRight,
  LogIn,
  Crown,
} from 'lucide-react';

export default function PortalLandingPage() {
  const { user } = useAuth();
  const { isSuperAdmin } = useClub();

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 flex-1 flex items-center justify-center py-10 sm:py-16">
      <section className="w-full relative overflow-hidden rounded-[28px] sm:rounded-[32px] bg-white text-slate-900 border border-slate-200 shadow-xl shadow-slate-900/5 text-center">
        <div className="h-1.5 w-full bg-gradient-to-r from-slate-900 via-amber-500 to-slate-900" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(61,104,242,0.08),transparent_55%)]" />

        <div className="relative z-10 max-w-2xl mx-auto px-6 py-12 sm:px-14 sm:py-16 space-y-6">
          <h1 className="text-3xl sm:text-5xl font-black uppercase tracking-tight font-athletic leading-[1.06] text-slate-900">
            Portal drużyn{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-slate-900 to-amber-500">
              siatkarskich
            </span>
          </h1>
          <p className="text-base text-slate-600">
            Treningi, mecze, taktyka i składki Twojej drużyny w jednym miejscu.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            {user ? (
              isSuperAdmin ? (
                <Link
                  href="/superadmin"
                  className="w-full sm:w-auto h-11 px-6 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-black text-xs sm:text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-md shadow-sky-600/20 transition active:scale-95"
                >
                  <Crown className="w-4 h-4" />
                  <span>Panel SuperAdmina</span>
                </Link>
              ) : (
                <Link
                  href="/"
                  className="w-full sm:w-auto h-11 px-6 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-black text-xs sm:text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-md shadow-sky-600/20 transition active:scale-95"
                >
                  <span>Przejdź do mojego klubu</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              )
            ) : (
              <>
                <Link
                  href="/login"
                  className="w-full sm:w-auto h-11 px-6 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-black text-xs sm:text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-md shadow-sky-600/20 transition active:scale-95"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Zaloguj się</span>
                </Link>
                <Link
                  href="/register"
                  className="w-full sm:w-auto h-11 px-5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition"
                >
                  <Users className="w-4 h-4 text-sky-600" />
                  <span>Dołącz kodem</span>
                </Link>
              </>
            )}
          </div>

          {!user && (
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 pt-6 text-left border-t border-slate-200">
              {[
                { title: 'Mam już konto', text: 'Wybierz „Zaloguj się” i podaj swój e-mail oraz hasło.' },
                { title: 'Jestem tu pierwszy raz', text: 'Poproś trenera o kod zaproszenia i wybierz „Dołącz kodem”.' },
              ].map((item) => (
                <li key={item.title}>
                  <span className="block text-sm font-bold text-slate-900">{item.title}</span>
                  <span className="block text-sm text-slate-600">{item.text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
