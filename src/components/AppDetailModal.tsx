import { Check, Clock, Download, Lock, ShieldCheck, X } from 'lucide-react';
import type { AppPanel } from '../types.ts';
import { AppLogo } from './AppLogo.tsx';

interface AppDetailModalProps {
  app: AppPanel | null;
  unlocked: boolean;
  pending?: boolean;
  downloadingId: number | null;
  onClose: () => void;
  onDownload: (app: AppPanel) => void;
  onUnlockClick: (app: AppPanel) => void;
}

export function AppDetailModal({
  app,
  unlocked,
  pending = false,
  downloadingId,
  onClose,
  onDownload,
  onUnlockClick,
}: AppDetailModalProps) {
  if (!app) return null;

  const isBusy = downloadingId === app.id;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/35 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-detail-title"
      onClick={onClose}
    >
      <div
        className="glass-surface-elevated w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl p-6 sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-6 border-b border-slate-200/80">
          <div className="flex items-center gap-4 min-w-0">
            <AppLogo name={app.name} logoUrl={app.logoUrl} size="lg" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>{app.category}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">v{app.version}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{app.fileSizeLabel}</span>
              </div>
              <h2
                id="app-detail-title"
                className="text-2xl font-semibold text-slate-900 mt-1 truncate"
              >
                {app.name}
              </h2>
              <p className="text-xs text-indigo-600 mt-1 flex items-center gap-1.5 font-medium">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Authorized distribution release · ₹199 per APK</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close app details"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-900/5 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-6 space-y-6">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Overview</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{app.fullDescription}</p>
          </div>

          {app.highlights.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Included Capabilities</h3>
              <ul className="mt-3 space-y-2.5">
                {app.highlights.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-600">
                    <Check className="w-4 h-4 text-indigo-600 mt-0.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-3 gap-4 pt-5 border-t border-slate-200/80">
            <div>
              <p className="text-xs text-slate-500">Release Version</p>
              <p className="mt-1 text-sm font-mono tabular-nums text-slate-900">v{app.version}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Package Size</p>
              <p className="mt-1 text-sm font-mono tabular-nums text-slate-900">{app.fileSizeLabel}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">APK Price</p>
              <p className="mt-1 text-sm font-mono tabular-nums text-slate-900">₹199</p>
            </div>
          </div>

          {!unlocked && (
            <div className="rounded-xl bg-white/80 border border-indigo-200/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {pending
                    ? `${app.name} Verification Pending`
                    : `Unlock ${app.name} APK – ₹199`}
                </p>
                <p className="text-xs text-slate-600 mt-1">
                  {pending
                    ? `Your ₹199 UPI proof for ${app.name} is waiting for admin review. Once approved, download unlocks immediately.`
                    : `Pay ₹199 via UPI QR and submit your UTR or screenshot. Once verified by admin, ${app.name} APK unlocks for download.`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onUnlockClick(app)}
                className="px-5 py-2.5 text-sm font-semibold rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-white transition-all whitespace-nowrap shrink-0 shadow-sm"
              >
                {pending ? 'Submit Another Proof' : 'Pay ₹199 via UPI'}
              </button>
            </div>
          )}
        </div>

        <div className="mt-8 pt-5 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 text-sm font-medium rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-900/5 transition-colors whitespace-nowrap shrink-0"
          >
            Back to Panels
          </button>

          {unlocked ? (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onDownload(app)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:opacity-60 text-white transition-all whitespace-nowrap shrink-0 shadow-sm"
            >
              <Download className="w-4 h-4" />
              <span>{isBusy ? 'Generating Secure Link…' : 'Download APK'}</span>
            </button>
          ) : pending ? (
            <button
              type="button"
              onClick={() => onUnlockClick(app)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Clock className="w-4 h-4" />
              <span>Pending Admin Verification</span>
            </button>
          ) : (
            <button
              type="button"
              aria-label={`Unlock ${app.name} APK`}
              onClick={() => onUnlockClick(app)}
              className="inline-flex items-center justify-center px-5 py-2.5 text-sm font-semibold rounded-xl bg-white/85 hover:bg-white border border-slate-200/90 text-slate-700 transition-colors whitespace-nowrap shrink-0 shadow-xs"
            >
              <Lock className="w-4 h-4 text-amber-500" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
