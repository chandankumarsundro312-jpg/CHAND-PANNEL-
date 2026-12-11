import { Clock, Download, Lock } from 'lucide-react';
import type { AppPanel } from '../types.ts';
import { AppLogo } from './AppLogo.tsx';

interface GameViewProps {
  apps: AppPanel[];
  loading: boolean;
  downloadingId: number | null;
  isAppUnlocked: (appId: number) => boolean;
  isAppPending: (appId: number) => boolean;
  onViewDetails: (app: AppPanel) => void;
  onDownload: (app: AppPanel) => void;
  onOpenCheckout: (app: AppPanel) => void;
  onPendingClick: () => void;
}

export function GameView({
  apps,
  loading,
  downloadingId,
  isAppUnlocked,
  isAppPending,
  onViewDetails,
  onDownload,
  onOpenCheckout,
  onPendingClick,
}: GameViewProps) {
  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-16">
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2].map((n) => (
            <div key={n} className="glass-surface rounded-2xl h-64 animate-pulse" />
          ))}
        </div>
      ) : apps.length === 0 ? (
        <div className="glass-surface rounded-2xl p-12 text-center">
          <p className="text-base font-semibold text-slate-900">No game APKs available yet</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {apps.map((panel) => {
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
                        <span className="font-mono tabular-nums">{panel.fileSizeLabel}</span>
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
                      onClick={() => onViewDetails(panel)}
                      className="py-2.5 px-3 rounded-xl bg-white/80 hover:bg-white border border-slate-200/90 text-xs font-semibold text-slate-800 transition-colors whitespace-nowrap shadow-xs"
                    >
                      View Details
                    </button>

                    {unlocked ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onDownload(panel)}
                        className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:opacity-60 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shadow-sm"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span>{isBusy ? 'Preparing…' : 'Download APK'}</span>
                      </button>
                    ) : pending ? (
                      <button
                        type="button"
                        onClick={onPendingClick}
                        className="py-2.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-xs font-semibold text-amber-800 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>Pending</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Unlock ${panel.name} APK`}
                        onClick={() => onOpenCheckout(panel)}
                        className="py-2.5 px-3 rounded-xl bg-white/80 hover:bg-white border border-slate-200/90 text-xs font-semibold text-slate-700 inline-flex items-center justify-center transition-colors whitespace-nowrap shadow-xs"
                      >
                        <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                      </button>
                    )}
                  </div>

                  {!unlocked && !pending && (
                    <button
                      type="button"
                      onClick={() => onOpenCheckout(panel)}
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
    </main>
  );
}
