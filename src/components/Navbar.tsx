'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useClub } from '@/context/ClubContext';
import { useSeasonArchive } from '@/lib/season-archive-context';
import {
  Users,
  LogOut,
  Volleyball,
  ChevronDown,
  Flame,
  Crown,
  Bell,
  CheckCircle,
  CheckCircle2,
  AlertTriangle,
  Megaphone,
  Clock,
  ArrowRight,
  X,
  Menu,
  FolderArchive,
  Camera,
  Building2,
  Plus,
  LogIn,
} from 'lucide-react';
import { Announcement } from '@/lib/types';
import UserProfileModal from '@/components/UserProfileModal';
import { getOwnTeamName } from '@/lib/own-team';
import { safeUrl } from '@/lib/safe-url';
import { getDesktopNav, isSectionActive, type AppSection } from '@/lib/app-sections';
import { OPEN_PROFILE_EVENT } from '@/components/GettingStarted';

type MenuEntry = Pick<AppSection, 'href' | 'label' | 'description'> & { icon?: AppSection['icon'] };

/** Pozycja rozwijanego menu: nazwa i jedno zdanie, co tam jest. */
function MenuLink({ href, label, description, icon: Icon, active, onClick }: MenuEntry & { active?: boolean; onClick?: () => void }) {
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`flex items-start gap-3 px-3 py-2.5 rounded-xl transition ${active ? 'bg-sky-50' : 'hover:bg-slate-50'}`}
    >
      {Icon && <Icon className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />}
      <span>
        <span className="block text-sm font-bold text-slate-900">{label}</span>
        <span className="block text-xs text-slate-600">{description}</span>
      </span>
    </Link>
  );
}

/** Pozycja górnego menu. Podmenu otwiera się po najechaniu myszą i po wejściu klawiaturą. */
function NavItem({
  section,
  label,
  items,
  active,
  alignRight,
}: {
  section?: AppSection;
  label?: string;
  items?: MenuEntry[];
  active: boolean;
  alignRight?: boolean;
}) {
  const submenu = items || section?.children;
  const className = `flex items-center gap-1 px-2.5 min-[1440px]:px-3.5 py-2 rounded-xl text-sm font-bold whitespace-nowrap transition ${
    active ? 'bg-sky-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
  }`;
  const content = (
    <>
      {section?.label || label}
      {submenu && <ChevronDown className={`w-3.5 h-3.5 ${active ? 'text-white/80' : 'text-slate-400'}`} />}
    </>
  );

  return (
    <div className="relative group shrink-0">
      {section ? (
        <Link href={section.href} title={section.description} aria-current={active ? 'page' : undefined} className={className}>
          {content}
        </Link>
      ) : (
        <button type="button" aria-haspopup="true" className={className}>
          {content}
        </button>
      )}
      {submenu && (
        <div className={`absolute top-full pt-1.5 hidden group-hover:block group-focus-within:block z-50 ${alignRight ? 'right-0' : 'left-0'}`}>
          <div className="w-72 bg-white border border-slate-200 rounded-2xl shadow-xl p-1.5">
            {submenu.map((item) => (
              <MenuLink key={item.href} {...item} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Navbar() {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { club, theme, allClubs, isSuperAdmin, switchClub } = useClub();
  const { isArchiveMode, activeSeason } = useSeasonArchive();
  const [showClubSwitcher, setShowClubSwitcher] = useState(false);

  const [showProfileModal, setShowProfileModal] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('angels_theme');
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('theme-light', 'light');
    }
  }, []);

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [browserNotificationPerm, setBrowserNotificationPerm] = useState<string>('default');
  const prevUnreadRef = React.useRef<number | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setBrowserNotificationPerm(Notification.permission);
    }
  }, []);

  const requestBrowserNotifications = async () => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const perm = await Notification.requestPermission();
        setBrowserNotificationPerm(perm);
        if (perm === 'granted') {
          new Notification(club?.name || getOwnTeamName(), {
            body: 'Powiadomienia włączone! Będziesz informowany o nowych meczach i ankietach.',
            icon: '/logo.jpg',
          });
        }
      } catch (e) {
        console.error('Error requesting notification permission:', e);
      }
    }
  };

  const isSuperAdminUser =
    Boolean((user as { isSuperAdmin?: boolean } | null)?.isSuperAdmin) ||
    user?.id === 'platform_superadmin';

  const fetchAnnouncements = async () => {
    if (!user || isSuperAdminUser) {
      setAnnouncements([]);
      setUnreadCount(0);
      return;
    }
    try {
      const res = await fetch('/api/announcements');
      if (res.ok) {
        const data = await res.json();
        const incomingAnnouncements: Announcement[] = data.announcements || [];
        const incomingUnread: number = data.unreadCount || 0;

        if (
          prevUnreadRef.current !== null && 
          incomingUnread > prevUnreadRef.current && 
          typeof window !== 'undefined' && 
          'Notification' in window && 
          Notification.permission === 'granted'
        ) {
          const newest = incomingAnnouncements[0];
          if (newest) {
            new Notification(`${club?.name || 'VolleyHub'}: ${newest.title}`, {
              body: newest.content,
              icon: club?.logoUrl || '/logo.jpg',
            });
          }
        }

        prevUnreadRef.current = incomingUnread;
        setAnnouncements(incomingAnnouncements);
        setUnreadCount(incomingUnread);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    if (!user || isSuperAdminUser) {
      setAnnouncements([]);
      setUnreadCount(0);
      return;
    }
    fetchAnnouncements();
    const interval = setInterval(fetchAnnouncements, 15000);

    const onRead = () => fetchAnnouncements();
    window.addEventListener('announcementRead', onRead);

    return () => {
      clearInterval(interval);
      window.removeEventListener('announcementRead', onRead);
    };
  }, [user, isSuperAdminUser]);

  // Pulpit („Zacznij tutaj”) otwiera profil tym samym oknem co przycisk w nagłówku
  useEffect(() => {
    const open = () => setShowProfileModal(true);
    window.addEventListener(OPEN_PROFILE_EVENT, open);
    return () => window.removeEventListener(OPEN_PROFILE_EVENT, open);
  }, []);

  const desktopNav = getDesktopNav(user);

  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [pathname]);

  const handleMarkAsRead = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/announcements/${id}/read`, { method: 'POST' });
      if (res.ok) {
        await fetchAnnouncements();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      const unread = announcements.filter(a => user && !a.readBy.some(r => r.userId === user.id));
      await Promise.all(unread.map(a => fetch(`/api/announcements/${a.id}/read`, { method: 'POST' })));
      await fetchAnnouncements();
    } catch (e) {
      console.error(e);
    }
  };

  if (pathname === '/login' || pathname === '/register') {
    return null;
  }

  if (user && isSuperAdmin) {
    return (
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md text-slate-900 shadow-sm border-b border-slate-200">
        <div className="h-[3px] w-full bg-gradient-to-r from-slate-900 via-amber-500 to-slate-900" />
        <div className="max-w-[2000px] mx-auto px-3 sm:px-6 lg:px-10 xl:px-12 flex items-center justify-between h-16">
          <Link href="/superadmin" className="flex items-center gap-2.5 group min-w-0">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shadow-sm">
              <Crown className="w-5 h-5" />
            </div>
            <div className="flex flex-col leading-tight">
              <span className="font-black text-base sm:text-lg tracking-wider uppercase font-athletic text-slate-900">
                SUPERADMIN
              </span>
              <span className="text-[9px] sm:text-[10px] font-extrabold text-sky-600 tracking-widest uppercase">
                PORTAL DRUŻYN
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Link
              href="/superadmin"
              aria-label="Kluby"
              className={`h-9 px-2.5 sm:px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition border ${
                pathname === '/superadmin'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span className="hidden min-[380px]:inline">Kluby</span>
            </Link>
            <Link
              href="/portal"
              aria-label="Strona Portalu"
              className={`h-9 px-2.5 sm:px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition border ${
                pathname === '/portal'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
              }`}
            >
              <Volleyball className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Strona Portalu</span>
              
            </Link>
            <button
              type="button"
              onClick={logout}
              aria-label="Wyloguj"
              title="Wyloguj"
              className="h-9 px-2.5 sm:px-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Wyloguj</span>
            </button>
          </div>
        </div>
      </header>
    );
  }

  if (!user && (pathname === '/portal' || pathname === '/create-club')) {
    return (
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md text-slate-800 shadow-sm border-b border-slate-200">
        <div className="h-[2.5px] w-full bg-gradient-to-r from-slate-950 via-amber-500 to-slate-950" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between h-16">
          <Link href="/portal" className="flex items-center gap-2.5 group">
            <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center shadow-sm border border-sky-600">
              <Volleyball className="w-5 h-5" />
            </div>
            <div className="flex flex-col leading-tight">
              <span className="whitespace-nowrap font-black text-base sm:text-lg tracking-wider uppercase font-athletic text-slate-900">
                PORTAL DRUŻYN
              </span>
              <span className="text-[9px] sm:text-[10px] font-extrabold text-amber-600 tracking-widest uppercase">
                SIATKÓWKA
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <Link
              href="/register"
              className="hidden sm:inline-flex h-10 px-3.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 font-bold text-xs items-center gap-1.5 transition"
            >
              <Users className="w-3.5 h-3.5 text-amber-600" />
              <span>Dołącz kodem</span>
            </Link>
            <Link
              href="/login"
              className="h-10 px-3.5 sm:px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white border border-sky-600 font-black text-xs uppercase tracking-wider whitespace-nowrap inline-flex items-center gap-1.5 shadow-sm transition"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Zaloguj się</span>
            </Link>
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="print:hidden sticky top-0 z-40 bg-white/95 backdrop-blur-md text-slate-800 shadow-sm border-b border-slate-200">
      <div className={`h-[2.5px] w-full bg-gradient-to-r ${theme.ribbonClass}`} />
      <div className="w-full">
        <div className="max-w-[2000px] mx-auto px-3 sm:px-6 lg:px-10 xl:px-12 flex items-center justify-between h-16">
          <div className="flex items-center gap-2.5 shrink-0">
            <Link href="/" className="flex items-center gap-2.5 sm:gap-3 group shrink-0">
              <div className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl ${club?.logoUrl ? 'bg-white p-0.5' : `${theme.badgeBgClass} ${theme.badgeTextClass}`} shadow-sm border border-slate-200 group-hover:border-amber-400 group-hover:shadow-md transition overflow-hidden shrink-0 flex items-center justify-center`}>
                {club?.logoUrl ? (
                  <img 
                    src={club.logoUrl} 
                    alt={club.name} 
                    className="w-full h-full object-cover rounded-[10px]"
                  />
                ) : (
                  <Volleyball className="w-5 h-5" />
                )}
              </div>
              <div className="flex flex-col shrink-0 leading-tight">
                <span className="font-black text-base sm:text-lg tracking-wider uppercase font-athletic text-slate-900 group-hover:text-amber-600 transition whitespace-nowrap max-w-[160px] sm:max-w-[220px] truncate">
                  {club?.shortName || 'ANGELS ZTP'}
                </span>
                <span className="hidden sm:inline-block text-[9px] sm:text-[10px] font-extrabold text-amber-600 tracking-widest uppercase whitespace-nowrap">
                  {club?.subtitle || 'VOLLEYBALL TEAM'}
                </span>
              </div>
            </Link>

            {isSuperAdmin && (
              <div className="relative hidden md:block">
                <button
                  type="button"
                  onClick={() => setShowClubSwitcher((v) => !v)}
                  className="h-9 px-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-black uppercase tracking-wider inline-flex items-center gap-1.5 transition cursor-pointer"
                  title="Przełącz aktywny klub klienta (SuperAdmin)"
                >
                  <Building2 className="w-3.5 h-3.5 text-amber-600" />
                  <span>Kluby ({allClubs.length})</span>
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showClubSwitcher ? 'rotate-180' : ''}`} />
                </button>

                {showClubSwitcher && (
                  <div className="absolute left-0 top-full mt-2 w-72 bg-white border border-slate-200 rounded-2xl shadow-2xl p-2 z-50 space-y-1">
                    <div className="px-2.5 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">
                      Przełącz Klub Klienta
                    </div>
                    <div className="max-h-60 overflow-y-auto space-y-1">
                      {allClubs.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setShowClubSwitcher(false);
                            switchClub(c.id);
                          }}
                          className={`w-full px-3 py-2 rounded-xl text-left text-xs font-bold flex items-center justify-between gap-2 transition cursor-pointer ${
                            club?.id === c.id
                              ? 'bg-sky-600 text-white'
                              : 'text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate">{c.name}</div>
                            {c.city && (
                              <div className="text-[10px] truncate text-slate-400">
                                {c.city}
                              </div>
                            )}
                          </div>
                          {club?.id === c.id && <CheckCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                        </button>
                      ))}
                    </div>
                    <div className="pt-1 border-t border-slate-100 grid grid-cols-2 gap-1.5">
                      <Link
                        href="/superadmin"
                        onClick={() => setShowClubSwitcher(false)}
                        className="h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold flex items-center justify-center gap-1"
                      >
                        <Crown className="w-3 h-3 text-amber-600" />
                        <span>SuperAdmin</span>
                      </Link>
                      <Link
                        href="/portal"
                        onClick={() => setShowClubSwitcher(false)}
                        className="h-8 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold flex items-center justify-center gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Portal</span>
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <nav className="hidden xl:flex items-center gap-1 shrink-0" aria-label="Główne menu">
            {desktopNav.main.map((section) => (
              <NavItem key={section.id} section={section} active={isSectionActive(section, pathname)} />
            ))}
            <NavItem
              label="Więcej"
              active={desktopNav.more.some((section) => isSectionActive(section, pathname))}
              items={desktopNav.more}
              alignRight
            />
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <div className="hidden xl:block h-6 w-px bg-slate-200 mx-0.5" />

            {isArchiveMode && (
              <Link
                href="/admin?tab=seasons"
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-amber-500/50 bg-amber-500/20 text-amber-300 text-xs font-black transition shadow-sm glow-gold shrink-0"
                title={`Tryb archiwum: ${activeSeason?.name || ''}`}
              >
                <FolderArchive className="w-3.5 h-3.5 text-amber-400" />
                <span className="text-[11px] font-mono whitespace-nowrap">
                  Archiwum: {activeSeason?.name || 'Sezon'}
                </span>
              </Link>
            )}

            <div className="relative shrink-0">
              <button
                onClick={() => setShowNotifications(!showNotifications)}
                className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 text-slate-700 transition flex items-center justify-center shadow-sm"
                title="Powiadomienia"
              >
                <Bell className="w-4 h-4 text-slate-600" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-amber-500 text-slate-950 rounded-full text-[10px] font-black flex items-center justify-center shadow-md ring-2 ring-white animate-pulse">
                    {unreadCount}
                  </span>
                )}
              </button>

              {showNotifications && (
                <div className="fixed sm:absolute right-3 sm:right-0 top-16 sm:top-full mt-2 w-[calc(100vw-1.5rem)] max-w-sm sm:w-[420px] bg-white border border-slate-200 rounded-3xl shadow-2xl p-4 z-50 text-slate-800">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-sky-50 text-sky-700 border border-sky-200 flex items-center justify-center">
                        <Bell className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-black uppercase text-slate-900 tracking-wider">
                          Powiadomienia
                        </h4>
                        <span className="text-[10px] text-slate-500 font-medium">
                          {unreadCount > 0 ? `${unreadCount} nieprzeczytanych` : 'Wszystko odczytane'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {user && unreadCount > 0 && (
                        <button
                          onClick={handleMarkAllAsRead}
                          className="text-[10px] text-sky-600 hover:text-sky-800 font-bold underline transition"
                        >
                          Odczytaj wszystkie
                        </button>
                      )}
                      <button
                        onClick={() => setShowNotifications(false)}
                        className="p-1 text-slate-400 hover:text-slate-800 rounded-lg hover:bg-slate-100 transition"
                        aria-label="Zamknij powiadomienia"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {browserNotificationPerm !== 'granted' && (
                    <div className="mt-2.5 p-2.5 rounded-2xl bg-sky-50 border border-sky-200 flex items-center justify-between gap-2 shadow-sm">
                      <div className="text-[11px] text-sky-900">
                        🔔 <strong>Włącz powiadomienia</strong> push na telefonie.
                      </div>
                      <button
                        onClick={requestBrowserNotifications}
                        className="px-2.5 py-1 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-black text-[10px] uppercase shrink-0 transition shadow-sm"
                      >
                        Włącz
                      </button>
                    </div>
                  )}

                  <div className="mt-3 max-h-[380px] overflow-y-auto space-y-3 pr-1">
                    {announcements.length === 0 ? (
                      <div className="py-8 text-center text-slate-400 space-y-1">
                        <Bell className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                        <p className="text-xs font-bold text-slate-600">Brak nowych komunikatów</p>
                        <p className="text-[11px] text-slate-400">Nowe ogłoszenia sztabu pojawią się tutaj.</p>
                      </div>
                    ) : (
                      announcements.map((ann) => {
                        const isRead = user && ann.readBy.some(r => r.userId === user.id);
                        const isUrgent = ann.priority === 'PILNY';
                        const isImportant = ann.priority === 'WAZNY';

                        return (
                          <div
                            key={ann.id}
                            onClick={() => {
                              if (ann.link) {
                                setShowNotifications(false);
                                { const target = safeUrl(ann.link); if (target) window.location.href = target; }
                              }
                            }}
                            className={`p-3.5 rounded-2xl border transition-all duration-200 space-y-2.5 ${
                              ann.link ? 'cursor-pointer hover:shadow-md' : ''
                            } ${
                              !isRead
                                ? isUrgent
                                  ? 'bg-rose-50/70 border-l-[5px] border-l-rose-500 border-rose-200 shadow-sm'
                                  : isImportant
                                  ? 'bg-amber-50/70 border-l-[5px] border-l-amber-500 border-amber-200 shadow-sm'
                                  : 'bg-white border-l-[5px] border-l-sky-500 border-slate-200 shadow-sm'
                                : 'bg-slate-50 border-slate-200 opacity-70 hover:opacity-100'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                {isUrgent ? (
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-rose-500 text-white flex items-center gap-1 shadow-sm">
                                    <AlertTriangle className="w-3 h-3 text-white" />
                                    PILNY
                                  </span>
                                ) : isImportant ? (
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-amber-500 text-slate-950 flex items-center gap-1 shadow-sm">
                                    <Megaphone className="w-3 h-3 text-slate-950" />
                                    WAŻNY
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-sky-50 text-sky-700 border border-sky-200 flex items-center gap-1">
                                    <Bell className="w-3 h-3 text-sky-600" />
                                    INFORMACJA
                                  </span>
                                )}

                                <span className="text-[10px] font-mono text-slate-500 flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-slate-400" />
                                  {new Date(ann.createdAt).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' })}
                                </span>
                              </div>

                              <div>
                                {!isRead ? (
                                  <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-sky-600 text-white shadow-sm flex items-center gap-1 animate-pulse">
                                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                                    NOWE
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-emerald-600 font-bold flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" /> Odczytano
                                  </span>
                                )}
                              </div>
                            </div>

                            <div>
                              <h5 className="text-xs sm:text-sm font-black text-slate-900 leading-snug">
                                {ann.title}
                              </h5>
                              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                                {ann.content}
                              </p>
                            </div>

                            <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-[11px]">
                              <span className="text-slate-500 text-[10.5px]">
                                Od: <strong className="text-slate-800">{ann.createdByName}</strong>
                              </span>

                              <div className="flex items-center gap-2">
                                {user && !isRead && (
                                  <button
                                    onClick={(e) => handleMarkAsRead(ann.id, e)}
                                    className="px-2 py-0.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 text-[10px] font-bold transition flex items-center gap-1"
                                  >
                                    <CheckCircle2 className="w-3 h-3" /> Potwierdź
                                  </button>
                                )}
                                {ann.link && (
                                  <span className="text-sky-600 hover:text-sky-800 font-bold flex items-center gap-0.5 text-xs">
                                    <span>Otwórz</span>
                                    <ArrowRight className="w-3 h-3" />
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <Link
                    href="/events"
                    onClick={() => setShowNotifications(false)}
                    className="block text-center mt-3 pt-2 text-xs font-bold text-sky-600 hover:text-sky-800 border-t border-slate-200"
                  >
                    Wszystkie ogłoszenia i ankiety ➔
                  </Link>
                </div>
              )}
            </div>

            {user ? (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  onClick={() => setShowProfileModal(true)}
                  className="flex items-center gap-2 sm:gap-2.5 h-9 sm:h-10 px-2 sm:px-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 shadow-sm transition text-left group cursor-pointer"
                  title="Kliknij, aby otworzyć swój profil"
                >
                  <div className="relative w-7 h-7 sm:w-8 sm:h-8 rounded-full overflow-hidden shrink-0 ring-1 ring-slate-200 group-hover:ring-amber-400 shadow-sm transition">
                    {user.avatar ? (
                      <img
                        src={user.avatar}
                        alt={user.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-tr from-slate-950 via-slate-800 to-slate-700 text-amber-400 font-black text-xs flex items-center justify-center">
                        {user.name.charAt(0)}
                      </div>
                    )}
                    <div className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white">
                      <Camera className="w-3 h-3" />
                    </div>
                  </div>

                  <div className="hidden lg:flex xl:hidden min-[1680px]:flex flex-col text-left justify-center pr-0.5">
                    <div className="flex items-center gap-1.5 leading-none">
                      <span className="text-xs font-black text-slate-900 group-hover:text-sky-700 transition">
                        {user.name}
                      </span>
                      {user.number && (
                        <span className="text-[10px] font-mono font-black text-sky-700 bg-sky-50 px-1.5 py-0.5 rounded border border-sky-200">
                          #{user.number}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 mt-1 leading-none">
                      {user.isCaptain ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 uppercase tracking-wider">
                          <Crown className="w-3 h-3 text-amber-500 shrink-0" />
                          Kapitan
                        </span>
                      ) : user.role === 'TRENER' ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-700 uppercase tracking-wider">
                          <Flame className="w-3 h-3 text-sky-500 shrink-0" />
                          Trener
                        </span>
                      ) : user.role === 'KIEROWNIK' ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 uppercase tracking-wider">
                          <Crown className="w-3 h-3 text-amber-500 shrink-0" />
                          Kierownik
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                          {user.position || 'Zawodnik'}
                        </span>
                      )}
                      {user.position && (user.isCaptain || user.role === 'TRENER' || user.role === 'KIEROWNIK') && (
                        <>
                          <span className="text-slate-300 text-[9px]">•</span>
                          <span className="text-[10px] font-medium text-slate-500">
                            {user.position}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <ChevronDown className="hidden lg:block w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700 transition -ml-0.5" />
                </button>

                <button
                  onClick={logout}
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white hover:bg-rose-50 hover:text-rose-600 border border-slate-200 hover:border-rose-200 text-slate-400 hover:text-rose-600 flex items-center justify-center transition shadow-sm"
                  title="Wyloguj z systemu"
                  aria-label="Wyloguj"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/login"
                  className="px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-700 text-white shadow-sm transition"
                >
                  Logowanie
                </Link>
                <Link
                  href="/register"
                  className="hidden xs:inline-flex px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white shadow-sm transition"
                >
                  Dołącz
                </Link>
              </div>
            )}

            <button
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="hidden md:flex xl:hidden p-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 transition shadow-sm"
              aria-label="Menu"
            >
              {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {isMobileMenuOpen && (
        <nav
          aria-label="Menu"
          className="hidden md:grid xl:hidden grid-cols-2 gap-1 bg-white border-b border-slate-200 px-4 py-4 animate-fadeIn shadow-xl"
        >
          {[...desktopNav.main, ...desktopNav.more].map((section) => (
            <MenuLink
              key={section.id}
              {...section}
              active={isSectionActive(section, pathname)}
              onClick={() => setIsMobileMenuOpen(false)}
            />
          ))}
        </nav>
      )}

      <UserProfileModal
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
      />
    </header>
  );
}
