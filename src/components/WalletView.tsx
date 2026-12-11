import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type { AppPanel, DownloadRecord, UpiPaymentRecord, UserProfile } from '../types.ts';
import { AppLogo } from './AppLogo.tsx';

interface WalletViewProps {
  user: UserProfile | null;
  apps: AppPanel[];
  downloadingId: number | null;
  onDownload: (app: AppPanel) => void;
  onUserUpdated: (user: UserProfile) => void;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function WalletView({
  user,
  apps,
  downloadingId,
  onDownload,
  onUserUpdated,
}: WalletViewProps) {
  const [payments, setPayments] = useState<UpiPaymentRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const hasAllAccess = Boolean(
    user &&
      (user.role === 'admin' ||
        (user.hasLifetimeAccess && user.membershipStatus === 'lifetime')),
  );
  const unlockedSet = new Set<number>(user?.unlockedAppIds || []);
  const unlockedApps = apps.filter((app) => hasAllAccess || unlockedSet.has(app.id));

  const loadWalletData = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await apiRequest<{
        user: UserProfile;
        payments: UpiPaymentRecord[];
        downloads: DownloadRecord[];
      }>('/api/auth/me');
      onUserUpdated(res.user);
      setPayments(res.payments);
    } catch (err) {
      console.error('Failed to load wallet data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      void loadWalletData();
    } else {
      setPayments([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const approvedPayments = payments.filter((p) => p.status === 'approved');
  const pendingPayments = payments.filter((p) => p.status === 'pending');
  const totalSpentInr = approvedPayments.reduce((sum, p) => sum + (p.amountInr || 0), 0);

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* Summary Stats */}
      <section className="grid grid-cols-3 gap-3 sm:gap-5">
        <div className="glass-surface rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-slate-400">Total Paid</p>
          <p className="mt-1.5 text-xl sm:text-2xl font-semibold font-mono tabular-nums text-white">
            ₹{totalSpentInr}
          </p>
        </div>
        <div className="glass-surface rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-slate-400">Unlocked APKs</p>
          <p className="mt-1.5 text-xl sm:text-2xl font-semibold font-mono tabular-nums text-emerald-300">
            {unlockedApps.length}
          </p>
        </div>
        <div className="glass-surface rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-slate-400">Pending</p>
          <p className="mt-1.5 text-xl sm:text-2xl font-semibold font-mono tabular-nums text-amber-300">
            {pendingPayments.length}
          </p>
        </div>
      </section>

      {/* Unlocked APKs Ready to Download */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-white">Unlocked APKs</h2>
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono tabular-nums text-slate-400">
              {unlockedApps.length} ready
            </span>
            {user && (
              <button
                type="button"
                onClick={() => void loadWalletData()}
                disabled={loading}
                aria-label="Refresh wallet"
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            )}
          </div>
        </div>

        {unlockedApps.length === 0 ? (
          <div className="glass-surface rounded-2xl p-6 text-center">
            <p className="text-sm text-slate-400">No unlocked APKs yet.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {unlockedApps.map((panel) => {
              const isBusy = downloadingId === panel.id;
              return (
                <div
                  key={panel.id}
                  className="glass-surface rounded-2xl p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <AppLogo name={panel.name} logoUrl={panel.logoUrl} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{panel.name}</p>
                      <p className="text-xs text-slate-400 font-mono tabular-nums">
                        v{panel.version} · {panel.fileSizeLabel}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onDownload(panel)}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:opacity-60 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0 transition-all"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isBusy ? 'Preparing…' : 'Download'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* UPI Payment Transactions */}
      <section className="glass-surface rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">Payment History</h2>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {payments.length} transactions
          </span>
        </div>

        {loading && payments.length === 0 ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-14 rounded-xl bg-white/5 animate-pulse" />
            ))}
          </div>
        ) : payments.length === 0 ? (
          <p className="text-sm text-slate-400 py-6 text-center">
            No UPI payment submissions recorded yet.
          </p>
        ) : (
          <div className="divide-y divide-white/10">
            {payments.map((p) => (
              <div
                key={p.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 text-sm font-medium text-white">
                    <span className="truncate">{p.appName || 'APK Panel'}</span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="font-mono tabular-nums text-indigo-300 shrink-0">
                      ₹{p.amountInr}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                    {p.utrNumber && <span className="font-mono">UTR {p.utrNumber}</span>}
                    {p.utrNumber && <span aria-hidden="true">·</span>}
                    <span>{formatDateTime(p.createdAt)}</span>
                  </div>
                  {p.adminNote && (
                    <p className="text-xs text-red-300">Note: {p.adminNote}</p>
                  )}
                </div>

                <div className="shrink-0">
                  {p.status === 'approved' ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Approved</span>
                    </span>
                  ) : p.status === 'rejected' ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-300">
                      <XCircle className="w-4 h-4" />
                      <span>Rejected</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                      <Clock className="w-4 h-4" />
                      <span>Pending</span>
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
