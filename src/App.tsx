import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Clock,
  Download,
  Gamepad2,
  Home,
  Lock,
  User,
  X,
} from 'lucide-react';
import { apiRequest, resolveApiUrl, setMemoryToken } from './lib/api.ts';
import type { ActiveView, AppPanel, UserProfile } from './types.ts';
import { AppLogo } from './components/AppLogo.tsx';
import { CheckoutModal } from './components/CheckoutModal.tsx';
import { AppDetailModal } from './components/AppDetailModal.tsx';
import { UserDashboard } from './components/UserDashboard.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { GameView } from './components/GameView.tsx';
import { ProfileView } from './components/ProfileView.tsx';

function getViewFromPathname(pathname: string): ActiveView {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  if (clean === '/game') return 'game';
  if (clean === '/profile') return 'profile';
  if (clean === '/admin') return 'admin';
  return 'home';
}

function getPathnameForView(view: ActiveView): string {
  if (view === 'game') return '/game';
  if (view === 'profile') return '/profile';
  if (view === 'admin') return '/admin';
  return '/';
}

export default function App() {
  const [view, setView] = useState<ActiveView>(() =>
    typeof window !== 'undefined' ? getViewFromPathname(window.location.pathname) : 'home',
  );
  const [user, setUser] = useState<UserProfile | null>(null);
  const [apps, setApps] = useState<AppPanel[]>([]);
  const [loadingApps, setLoadingApps] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Modals & UI feedback
  const [checkoutApp, setCheckoutApp] = useState<AppPanel | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [detailApp, setDetailApp] = useState<AppPanel | null>(null);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const catalogRef = useRef<HTMLElement | null>(null);

  const hasAllAccess = Boolean(
    user &&
      (user.role === 'admin' ||
        (user.hasLifetimeAccess && user.membershipStatus === 'lifetime')),
  );
  const unlockedAppIds = new Set<number>(user?.unlockedAppIds || []);
  const pendingAppIds = new Set<number>(user?.pendingAppIds || []);

  const isAppUnlocked = (appId: number) => hasAllAccess || unlockedAppIds.has(appId);
  const isAppPending = (appId: number) => !isAppUnlocked(appId) && pendingAppIds.has(appId);
  const isGameApk = (panel: AppPanel) => panel.category.toLowerCase().includes('game');
  const gameApps = apps.filter(isGameApk);
  const homeApps = apps.filter((panel) => !isGameApk(panel));

  const showToast = useCallback((kind: 'success' | 'error', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((current) => (current?.text === text ? null : current));
    }, 4500);
  }, []);

  const fetchCatalog = useCallback(async () => {
    setLoadingApps(true);
    setCatalogError(null);
    try {
      const res = await apiRequest<{
        apps: AppPanel[];
        unlockedAppIds?: number[];
        pendingAppIds?: number[];
      }>('/api/apps');
      setApps(res.apps);
      if (res.unlockedAppIds || res.pendingAppIds) {
        setUser((prev) =>
          prev
            ? {
                ...prev,
                unlockedAppIds: res.unlockedAppIds ?? prev.unlockedAppIds,
                pendingAppIds: res.pendingAppIds ?? prev.pendingAppIds,
              }
            : prev,
        );
      }
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Unable to load app panels.');
    } finally {
      setLoadingApps(false);
    }
  }, []);

  useEffect(() => {
    void fetchCatalog();
  }, [fetchCatalog]);

  const openCheckoutForApp = (panel: AppPanel | null) => {
    setCheckoutApp(panel ?? apps[0] ?? null);
    setCheckoutOpen(true);
  };

  const handleLogout = () => {
    setMemoryToken(null);
    setUser(null);
    setView('home');
    showToast('success', 'Session closed.');
  };

  const handleDownloadApk = async (panel: AppPanel) => {
    if (!user || !isAppUnlocked(panel.id)) {
      openCheckoutForApp(panel);
      return;
    }

    setDownloadingId(panel.id);
    try {
      const res = await apiRequest<{ downloadUrl: string; fileName: string }>(
        `/api/apps/${panel.id}/download-link`,
        { method: 'POST' },
      );

      const link = document.createElement('a');
      link.href = resolveApiUrl(res.downloadUrl);
      link.download = res.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();

      showToast('success', `Downloading ${panel.name} (${res.fileName})`);
      void fetchCatalog();
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Unable to generate secure APK download link.',
      );
    } finally {
      setDownloadingId(null);
    }
  };

  useEffect(() => {
    const onPopState = () => {
      setView(getViewFromPathname(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = (nextView: ActiveView) => {
    setView(nextView);
    const nextPath = getPathnameForView(nextView);
    if (nextView !== 'dashboard' && window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900 relative overflow-x-hidden">
      {/* Subtle luminous ambient washes behind frosted glass panels */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_75%_50%_at_12%_0%,rgba(99,102,241,0.14),transparent_58%),radial-gradient(ellipse_65%_48%_at_88%_12%,rgba(56,189,248,0.14),transparent_58%),radial-gradient(ellipse_65%_45%_at_50%_95%,rgba(167,139,250,0.12),transparent_60%)]"
      />

      {/* TOP NAVIGATION BAR */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 glass-screen-bar">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 md:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="flex items-center gap-2.5 text-base sm:text-lg font-display font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg"
          >
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-500/15 via-red-500/10 to-amber-400/15 border border-orange-400/40 flex items-center justify-center shadow-xs shrink-0">
              <svg viewBox="0 0 32 32" className="w-6 h-6" fill="none" aria-hidden="true">
                <defs>
                  <linearGradient id="chandan-fire-grad" x1="16" y1="2" x2="16" y2="30" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#FBBF24" />
                    <stop offset="48%" stopColor="#F97316" />
                    <stop offset="100%" stopColor="#E11D48" />
                  </linearGradient>
                </defs>
                <path
                  d="M16 2.2C16 2.2 21.8 7.5 22.8 13.1C23.5 11.7 24.4 10.6 25.2 9.9C26.9 12.6 27.6 15.8 27.2 19C26.5 24.8 21.8 29.4 16 29.4C10.2 29.4 5.5 24.8 4.8 19C4.3 14.8 6.4 10.8 9.2 8.2C9 10.2 9.7 11.8 10.8 12.8C10.6 8.6 13.1 4.6 16 2.2Z"
                  fill="url(#chandan-fire-grad)"
                />
                <path
                  d="M20.2 15.6C19.3 14.5 17.9 13.9 16.3 13.9C13.5 13.9 11.3 16.1 11.3 18.9C11.3 21.7 13.5 23.9 16.3 23.9C17.9 23.9 19.3 23.3 20.2 22.2"
                  stroke="#FFFFFF"
                  strokeWidth="2.9"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <span>CHANDAN PANNEL STORE</span>
          </button>

          {/* Zone 2: Desktop Navigation Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className={`hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 ${
                view === 'home'
                  ? 'text-indigo-700 font-semibold underline underline-offset-8 decoration-indigo-600'
                  : ''
              }`}
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => navigateTo('game')}
              className={`hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 ${
                view === 'game'
                  ? 'text-indigo-700 font-semibold underline underline-offset-8 decoration-indigo-600'
                  : ''
              }`}
            >
              Game
            </button>
            <button
              type="button"
              onClick={() => navigateTo('profile')}
              className={`hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 ${
                view === 'profile'
                  ? 'text-indigo-700 font-semibold underline underline-offset-8 decoration-indigo-600'
                  : ''
              }`}
            >
              Profile
            </button>
            <button
              type="button"
              onClick={() => navigateTo('admin')}
              className={`hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 ${
                view === 'admin'
                  ? 'text-indigo-700 font-semibold underline underline-offset-8 decoration-indigo-600'
                  : ''
              }`}
            >
              Admin
            </button>
          </nav>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-5 right-4 md:right-5 z-50 max-w-sm">
          <div
            role="status"
            className={`glass-surface-elevated rounded-xl px-4 py-3 text-sm flex items-center gap-3 ${
              toast.kind === 'error'
                ? 'border-red-300 text-red-800'
                : 'border-emerald-300 text-emerald-900'
            }`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="text-slate-400 hover:text-slate-900 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* VIEW ROUTER */}
      <div className="flex-1 pb-20 md:pb-0">
        {view === 'game' ? (
          <GameView
            apps={gameApps}
            loading={loadingApps}
            downloadingId={downloadingId}
            isAppUnlocked={isAppUnlocked}
            isAppPending={isAppPending}
            onViewDetails={(panel) => setDetailApp(panel)}
            onDownload={(panel) => void handleDownloadApk(panel)}
            onOpenCheckout={(panel) => openCheckoutForApp(panel)}
            onPendingClick={() => navigateTo(user ? 'dashboard' : 'profile')}
          />
        ) : view === 'profile' ? (
          <ProfileView
            user={user}
            onUserUpdated={setUser}
            onLogout={handleLogout}
          />
        ) : view === 'dashboard' && user ? (
          <UserDashboard
            user={user}
            apps={apps}
            downloadingId={downloadingId}
            onDownload={handleDownloadApk}
            onOpenCheckout={(panel) => openCheckoutForApp(panel)}
            onUserUpdated={setUser}
            onLogout={handleLogout}
            onBackToCatalog={() => navigateTo('home')}
          />
        ) : view === 'admin' ? (
          <AdminDashboard
            user={user}
            onAuthenticated={(adminUser) => {
              setUser(adminUser);
              showToast('success', `Signed in to Admin Console as ${adminUser.fullName}`);
            }}
            onLogout={handleLogout}
            onCatalogChanged={() => void fetchCatalog()}
            onBackToSite={() => navigateTo('home')}
          />
        ) : (
          <main>
            {/* APP PANEL COLLECTION SECTION */}
            <section
              ref={catalogRef}
              id="catalog"
              className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-16"
            >
              {catalogError && (
                <div className="mb-6 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 flex flex-wrap items-center justify-between gap-3">
                  <span>{catalogError}</span>
                  <button
                    type="button"
                    onClick={() => void fetchCatalog()}
                    className="px-3 py-1.5 rounded-lg bg-white border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-100 transition-colors"
                  >
                    Retry
                  </button>
                </div>
              )}

              {/* App Grid Cards */}
              {loadingApps ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <div key={n} className="glass-surface rounded-2xl h-64 animate-pulse" />
                  ))}
                </div>
              ) : catalogError && homeApps.length === 0 ? (
                <div className="glass-surface rounded-2xl p-12 text-center space-y-3">
                  <p className="text-base font-semibold text-slate-900">Unable to load app panels</p>
                  <p className="text-xs text-slate-500">
                    Check your backend API and database connection, then try again.
                  </p>
                  <button
                    type="button"
                    onClick={() => void fetchCatalog()}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 text-xs font-semibold text-white"
                  >
                    Reload Panels
                  </button>
                </div>
              ) : homeApps.length === 0 ? (
                <div className="glass-surface rounded-2xl p-12 text-center">
                  <p className="text-base font-semibold text-slate-900">No app panels available yet</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {homeApps.map((panel) => {
                    const unlocked = isAppUnlocked(panel.id);
                    const pending = isAppPending(panel.id);
                    const isBusy = downloadingId === panel.id;
                    return (
                      <article
                        key={panel.id}
                        className="glass-surface rounded-2xl p-6 flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5"
                      >
                        <div>
                          <div className="flex items-start gap-4">
                            <AppLogo name={panel.name} logoUrl={panel.logoUrl} size="md" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <h3 className="text-lg font-semibold text-slate-900 truncate">
                                  {panel.name}
                                </h3>
                                <span className="font-mono text-xs font-semibold tabular-nums text-indigo-600 shrink-0 mt-1">
                                  ₹199
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5">
                                <span>{panel.category}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">v{panel.version}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  {panel.fileSizeLabel}
                                </span>
                              </p>
                            </div>
                          </div>

                          <p className="mt-4 text-sm text-slate-600 leading-relaxed line-clamp-3">
                            {panel.shortDescription}
                          </p>
                        </div>

                        <div className="mt-6 pt-5 border-t border-slate-200/80 space-y-2.5">
                          <div className="grid grid-cols-2 gap-3">
                            <button
                              type="button"
                              onClick={() => setDetailApp(panel)}
                              className="py-2.5 px-3 rounded-xl bg-white/80 hover:bg-white border border-slate-200/90 text-xs font-semibold text-slate-800 transition-colors whitespace-nowrap shadow-xs"
                            >
                              View Details
                            </button>

                            {unlocked ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDownloadApk(panel)}
                                className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:opacity-60 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shadow-sm"
                              >
                                <Download className="w-3.5 h-3.5 shrink-0" />
                                <span>{isBusy ? 'Preparing…' : 'Download APK'}</span>
                              </button>
                            ) : pending ? (
                              <button
                                type="button"
                                onClick={() => navigateTo(user ? 'dashboard' : 'profile')}
                                className="py-2.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-xs font-semibold text-amber-800 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                              >
                                <Clock className="w-3.5 h-3.5 shrink-0" />
                                <span>Pending</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                aria-label={`Unlock ${panel.name} APK`}
                                onClick={() => openCheckoutForApp(panel)}
                                className="py-2.5 px-3 rounded-xl bg-white/80 hover:bg-white border border-slate-200/90 text-xs font-semibold text-slate-700 inline-flex items-center justify-center transition-colors whitespace-nowrap shadow-xs"
                              >
                                <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                              </button>
                            )}
                          </div>

                          {!unlocked && !pending && (
                            <button
                              type="button"
                              onClick={() => openCheckoutForApp(panel)}
                              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-xs font-semibold text-white inline-flex items-center justify-center transition-all shadow-md shadow-indigo-500/20"
                            >
                              Buy
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </main>
        )}
      </div>

      {/* MODALS */}
      <CheckoutModal
        isOpen={checkoutOpen}
        user={user}
        apps={apps}
        selectedApp={checkoutApp}
        onClose={() => setCheckoutOpen(false)}
        onSubmitted={(payment, updatedUser) => {
          if (updatedUser) {
            setUser(updatedUser);
          }
          showToast(
            'success',
            `UPI proof #${payment.id} submitted for ${payment.appName || 'APK'}! Awaiting admin approval.`,
          );
          void fetchCatalog();
        }}
      />

      <AppDetailModal
        app={detailApp}
        unlocked={detailApp ? isAppUnlocked(detailApp.id) : false}
        pending={detailApp ? isAppPending(detailApp.id) : false}
        downloadingId={downloadingId}
        onClose={() => setDetailApp(null)}
        onDownload={(panel) => void handleDownloadApk(panel)}
        onUnlockClick={(panel) => {
          setDetailApp(null);
          openCheckoutForApp(panel);
        }}
      />

      {/* MOBILE BOTTOM NAVIGATION BAR — Home · Game · Profile */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200/80 glass-screen-bar pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-3 h-14 max-w-lg mx-auto">
          <button
            type="button"
            onClick={() => navigateTo('home')}
            aria-current={view === 'home' ? 'page' : undefined}
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
              view === 'home' ? 'text-indigo-600' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {view === 'home' && (
              <span
                aria-hidden="true"
                className="absolute top-0 inset-x-6 h-0.5 rounded-full bg-indigo-600"
              />
            )}
            <Home className="w-5 h-5" />
            <span className="text-[11px] font-medium leading-none">Home</span>
          </button>

          <button
            type="button"
            onClick={() => navigateTo('game')}
            aria-current={view === 'game' ? 'page' : undefined}
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
              view === 'game' ? 'text-indigo-600' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {view === 'game' && (
              <span
                aria-hidden="true"
                className="absolute top-0 inset-x-6 h-0.5 rounded-full bg-indigo-600"
              />
            )}
            <Gamepad2 className="w-5 h-5" />
            <span className="text-[11px] font-medium leading-none">Game</span>
          </button>

          <button
            type="button"
            onClick={() => navigateTo('profile')}
            aria-current={view === 'profile' ? 'page' : undefined}
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
              view === 'profile' ? 'text-indigo-600' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {view === 'profile' && (
              <span
                aria-hidden="true"
                className="absolute top-0 inset-x-6 h-0.5 rounded-full bg-indigo-600"
              />
            )}
            <User className="w-5 h-5" />
            <span className="text-[11px] font-medium leading-none">Profile</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
