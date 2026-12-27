'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MoreHorizontal, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useClub } from '@/context/ClubContext';
import { getMobileNav, isSectionActive } from '@/lib/app-sections';

const HIDDEN_ON = ['/login', '/register', '/portal', '/create-club', '/superadmin'];

const itemClass = (active: boolean) =>
  `flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl transition ${active ? 'text-sky-700' : 'text-slate-600'}`;
const iconClass = (active: boolean) => `px-3 py-1.5 rounded-xl transition ${active ? 'bg-sky-600 text-white' : ''}`;
const labelClass = (active: boolean) => `text-[11px] ${active ? 'font-black' : 'font-semibold'}`;

export default function BottomNav() {
  const pathname = usePathname();
  const { user } = useAuth();
  const { isSuperAdmin } = useClub();
  const [showMoreMenu, setShowMoreMenu] = useState(false);

  useEffect(() => {
    setShowMoreMenu(false);
  }, [pathname]);

  if (!user || isSuperAdmin || (pathname && HIDDEN_ON.includes(pathname))) {
    return null;
  }

  const { main, more } = getMobileNav(user);
  const moreActive = showMoreMenu || more.some((section) => isSectionActive(section, pathname));

  return (
    <>
      {showMoreMenu && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex flex-col justify-end animate-fadeIn"
          onClick={() => setShowMoreMenu(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="more-menu-title"
            className="bg-white rounded-t-3xl p-4 shadow-2xl max-h-[85vh] overflow-y-auto pb-[max(1.5rem,calc(env(safe-area-inset-bottom)+1rem))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-2 pb-2">
              <h2 id="more-menu-title" className="text-lg font-black text-slate-900">
                Więcej
              </h2>
              <button
                type="button"
                onClick={() => setShowMoreMenu(false)}
                className="p-2.5 rounded-xl text-slate-600 hover:bg-slate-100 transition"
                aria-label="Zamknij"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <ul>
              {more.map((section) => {
                const { id, href, icon: Icon, label, description } = section;
                const active = isSectionActive(section, pathname);
                return (
                  <li key={id}>
                    <Link
                      href={href}
                      onClick={() => setShowMoreMenu(false)}
                      aria-current={active ? 'page' : undefined}
                      className={`flex items-center gap-3.5 p-2.5 rounded-2xl transition ${active ? 'bg-sky-50' : 'hover:bg-slate-50'}`}
                    >
                      <span className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5" />
                      </span>
                      <span>
                        <span className="block text-sm font-bold text-slate-900">{label}</span>
                        <span className="block text-xs text-slate-600">{description}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}

      <nav
        className="print:hidden md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 px-2 pt-1.5 pb-[max(0.5rem,calc(env(safe-area-inset-bottom)+0.25rem))]"
        aria-label="Nawigacja mobilna"
      >
        <div className="grid grid-cols-5 items-center">
          {main.map((section) => {
            const Icon = section.icon;
            const active = !showMoreMenu && isSectionActive(section, pathname);
            return (
              <Link key={section.id} href={section.href} aria-current={active ? 'page' : undefined} className={itemClass(active)}>
                <span className={iconClass(active)}>
                  <Icon className="w-5 h-5" />
                </span>
                <span className={labelClass(active)}>{section.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setShowMoreMenu((open) => !open)}
            aria-expanded={showMoreMenu}
            className={itemClass(moreActive)}
          >
            <span className={iconClass(moreActive)}>
              <MoreHorizontal className="w-5 h-5" />
            </span>
            <span className={labelClass(moreActive)}>Więcej</span>
          </button>
        </div>
      </nav>
    </>
  );
}
