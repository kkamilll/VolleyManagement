import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans, Outfit } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/context/AuthContext';
import { ClubProvider } from '@/context/ClubContext';
import { SeasonArchiveProvider } from '@/lib/season-archive-context';
import ArchiveModeBanner from '@/components/ArchiveModeBanner';
import Navbar from '@/components/Navbar';
import BottomNav from '@/components/BottomNav';
import Footer from '@/components/Footer';
import UnreadAnnouncementPopup from '@/components/UnreadAnnouncementPopup';
import AuthGuard from '@/components/AuthGuard';
import { ToastProvider } from '@/components/ToastProvider';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-sans',
  display: 'swap',
});

const outfit = Outfit({
  subsets: ['latin', 'latin-ext'],
  weight: ['600', '700', '800', '900'],
  variable: '--font-display',
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'VolleyManagement — portal drużyn siatkarskich',
    template: '%s · VolleyManagement',
  },
  description: 'System zarządzania drużyną siatkarską: terminarz i obecności, mecze ligowe, statystyki VolleyStation, taktyka, treningi oraz składki.',
  applicationName: 'VolleyManagement',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'VolleyManagement',
  },
  icons: {
    icon: [
      { url: '/logo.jpg' },
      { url: '/icon-192.jpg', sizes: '192x192', type: 'image/jpeg' },
      { url: '/icon-512.jpg', sizes: '512x512', type: 'image/jpeg' }
    ],
    apple: [
      { url: '/apple-touch-icon.jpg', sizes: '180x180', type: 'image/jpeg' }
    ]
  },
};

export const viewport: Viewport = {
  themeColor: '#f8fafc',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pl" className={`theme-light light ${plusJakartaSans.variable} ${outfit.variable}`}>
      <head>
        <meta name="mobile-web-app-capable" content="yes" />
      </head>
      <body className="font-sans antialiased flex flex-col min-h-screen bg-[#f8fafc] text-slate-900 selection:bg-amber-400 selection:text-slate-950 relative">
        <div className="cyber-court-bg" />
        <div className="court-lines-overlay" />

        <div className="relative z-10 flex flex-col min-h-screen">
          <ToastProvider>
            <AuthProvider>
              <ClubProvider>
                <AuthGuard>
                  <SeasonArchiveProvider>
                    <ArchiveModeBanner />
                    <UnreadAnnouncementPopup />
                    <Navbar />
                    <main className="flex-1 flex flex-col">
                      {children}
                    </main>
                    <Footer />
                    <BottomNav />
                  </SeasonArchiveProvider>
                </AuthGuard>
              </ClubProvider>
            </AuthProvider>
          </ToastProvider>
        </div>
      </body>
    </html>
  );
}
