import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Lock,
  LogOut,
  Phone,
  RefreshCw,
  ShieldCheck,
  UserCog,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type { AppPanel, DownloadRecord, UpiPaymentRecord, UserProfile } from '../types.ts';
import { AppLogo } from './AppLogo.tsx';

interface UserDashboardProps {
  user: UserProfile;
  apps: AppPanel[];
  downloadingId: number | null;
  onDownload: (app: AppPanel) => void;
  onOpenCheckout: (app: AppPanel) => void;
  onUserUpdated: (user: UserProfile) => void;
  onLogout: () => void;
  onBackToCatalog: () => void;
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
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

export function UserDashboard({
  user,
  apps,
  downloadingId,
  onDownload,
  onOpenCheckout,
  onUserUpdated,
  onLogout,
  onBackToCatalog,
}: UserDashboardProps) {
  const [payments, setPayments] = useState<UpiPaymentRecord[]>([]);
  const [downloads, setDownloads] = useState<DownloadRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingProfile, setEditingProfile] = useState(false);

  const [fullName, setFullName] = useState(user.fullName);
  const [mobile, setMobile] = useState(user.mobile || '');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);

  const hasAllAccess =
    user.role === 'admin' || (user.hasLifetimeAccess && user.membershipStatus === 'lifetime');
  const unlockedSet = new Set<number>(user.unlockedAppIds || []);
  const pendingSet = new Set<number>(user.pendingAppIds || []);

  const isAppUnlocked = (appId: number) => hasAllAccess || unlockedSet.has(appId);
  const unlockedCount = hasAllAccess ? apps.length : unlockedSet.size;

  const loadAccountData = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        user: UserProfile;
        payments: UpiPaymentRecord[];
        downloads: DownloadRecord[];
      }>('/api/auth/me');
      onUserUpdated(res.user);
      setPayments(res.payments);
      setDownloads(res.downloads);
    } catch (err) {
      console.error('Failed to refresh dashboard:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAccountData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileBusy(true);
    setProfileError(null);
    setProfileSuccess(null);
    try {
      const payload: Record<string, string> = { fullName };
      if (mobile.trim()) payload['mobile'] = mobile.trim();
      const res = await apiRequest<{ user: UserProfile }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      onUserUpdated({
        ...res.user,
        unlockedAppIds: user.unlockedAppIds,
        pendingAppIds: user.pendingAppIds,
      });
      setProfileSuccess('Profile details updated.');
      setEditingProfile(false);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setProfileBusy(false);
    }
  };

  const latestApproved = payments.find((p) => p.status === 'approved');
  const pendingPayments = payments.filter((p) => p.status === 'pending');

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200/80">
        <div>
          <p className="text-xs font-medium text-indigo-600">CHANDAN PANNEL STORE · My Downloads</p>
          <h1 className="text-3xl sm:text-4xl font-semibold text-slate-900 mt-1">
            Welcome, {user.fullName}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
            {user.mobile && (
              <>
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-slate-700">
                  <Phone className="w-3.5 h-3.5 text-indigo-600" />
                  +91 {user.mobile}
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>Joined {formatDate(user.createdAt)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => void loadAccountData()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-xl bg-white/80 hover:bg-white border border-slate-200/90 text-slate-700 transition-colors whitespace-nowrap shadow-xs"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh Status</span>
          </button>
          <button
            type="button"
            onClick={() => setEditingProfile((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-xl bg-white/80 hover:bg-white border border-slate-200/90 text-slate-700 transition-colors whitespace-nowrap shadow-xs"
          >
            <UserCog className="w-4 h-4" />
            <span>{editingProfile ? 'Close Profile' : 'Edit Profile'}</span>
          </button>
          <button
            type="button"
            onClick={onBackToCatalog}
            className="px-4 py-2 text-xs font-medium rounded-xl bg-white/80 hover:bg-white border border-slate-200/90 text-slate-700 transition-colors whitespace-nowrap shadow-xs"
          >
            Browse Panels
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {profileSuccess && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800">
          {profileSuccess}
        </div>
      )}

      {/* Profile Editor */}
      {editingProfile && (
        <form onSubmit={handleSaveProfile} className="glass-surface rounded-2xl p-6 space-y-5">
          <h2 className="text-lg font-semibold text-slate-900">Update Contact Details</h2>

          {profileError && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-700">
              {profileError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 w-full rounded-xl bg-white/85 border border-slate-200/90 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Mobile Number</label>
              <input
                type="tel"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="10-digit Indian mobile"
                className="mt-1.5 w-full rounded-xl bg-white/85 border border-slate-200/90 px-3.5 py-2.5 text-sm font-mono text-slate-900 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setEditingProfile(false)}
              className="px-4 py-2 text-xs font-medium rounded-xl text-slate-600 hover:bg-slate-900/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={profileBusy}
              className="px-5 py-2 text-xs font-semibold rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 text-white disabled:opacity-60"
            >
              {profileBusy ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </form>
      )}

      {/* 4-column Per-APK KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-surface rounded-2xl p-5">
          <p className="text-xs text-slate-500">Unlocked APKs</p>
          <p className="mt-2 text-lg font-semibold text-slate-900 flex items-center gap-2">
            {unlockedCount > 0 ? (
              <>
                <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                <span className="font-mono tabular-nums">
                  {unlockedCount} / {apps.length}
                </span>
              </>
            ) : (
              <>
                <Lock className="w-5 h-5 text-amber-500 shrink-0" />
                <span className="font-mono tabular-nums">0 / {apps.length}</span>
              </>
            )}
          </p>
        </div>

        <div className="glass-surface rounded-2xl p-5">
          <p className="text-xs text-slate-500">Pending Verifications</p>
          <p className="mt-2 text-lg font-semibold text-slate-900 flex items-center gap-2">
            <Clock className="w-5 h-5 text-amber-600 shrink-0" />
            <span className="font-mono tabular-nums">{pendingPayments.length}</span>
          </p>
        </div>

        <div className="glass-surface rounded-2xl p-5">
          <p className="text-xs text-slate-500">Last Verified</p>
          <p className="mt-2 text-lg font-semibold font-mono tabular-nums text-slate-900">
            {formatDate(latestApproved?.verifiedAt || user.purchasedAt)}
          </p>
        </div>

        <div className="glass-surface rounded-2xl p-5">
          <p className="text-xs text-slate-500">APK Pricing</p>
          <p className="mt-2 text-lg font-semibold font-mono tabular-nums text-slate-900">
            ₹199 / APK
          </p>
        </div>
      </div>

      {/* Per-APK Downloads Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">Authorized APK Panels</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Each APK unlocks individually for ₹199 via UPI QR after admin verification.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {apps.length} panels
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {apps.map((panel) => {
            const unlocked = isAppUnlocked(panel.id);
            const pending = !unlocked && pendingSet.has(panel.id);
            const isBusy = downloadingId === panel.id;
            return (
              <div
                key={panel.id}
                className="glass-surface rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-3.5">
                  <AppLogo name={panel.name} logoUrl={panel.logoUrl} size="md" />
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base font-semibold text-slate-900 truncate">{panel.name}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      <span>{panel.category}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">v{panel.version}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">{panel.fileSizeLabel}</span>
                    </p>
                  </div>
                </div>

                {unlocked ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={async () => {
                      await onDownload(panel);
                      void loadAccountData();
                    }}
                    className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:opacity-60 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-all shadow-sm"
                  >
                    <Download className="w-4 h-4" />
                    <span>{isBusy ? 'Preparing APK…' : 'Download APK'}</span>
                  </button>
                ) : pending ? (
                  <button
                    type="button"
                    onClick={() => void loadAccountData()}
                    className="w-full py-2.5 px-4 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-xs font-semibold text-amber-800 inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Pending Verification · Refresh</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-label={`Unlock ${panel.name} APK`}
                    onClick={() => onOpenCheckout(panel)}
                    className="w-full py-2.5 px-4 rounded-xl bg-white/85 hover:bg-white border border-slate-200/90 text-xs font-semibold text-slate-700 inline-flex items-center justify-center transition-colors shadow-xs"
                  >
                    <Lock className="w-4 h-4 text-amber-500" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Download History & UPI Payment Proofs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="glass-surface rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">Download History</h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {downloads.length} records
            </span>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-10 rounded-lg bg-slate-200/60 animate-pulse" />
              ))}
            </div>
          ) : downloads.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              No APK downloads recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200/80 text-slate-500">
                    <th className="py-2.5 pr-4 font-medium">Panel</th>
                    <th className="py-2.5 pr-4 font-medium">Version</th>
                    <th className="py-2.5 text-right font-medium">Downloaded</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60">
                  {downloads.map((d) => (
                    <tr key={d.id} className="hover:bg-white/60">
                      <td className="py-3 pr-4 font-medium text-slate-900">
                        {d.appNameSnapshot}
                      </td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-slate-600">
                        v{d.appVersionSnapshot}
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatDateTime(d.downloadedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="glass-surface rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">UPI Payment Submissions</h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {payments.length} records
            </span>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-10 rounded-lg bg-slate-200/60 animate-pulse" />
              ))}
            </div>
          ) : payments.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              No UPI payment proofs submitted yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200/80 text-slate-500">
                    <th className="py-2.5 pr-3 font-medium">APK &amp; Proof</th>
                    <th className="py-2.5 pr-3 font-medium">Status</th>
                    <th className="py-2.5 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60">
                  {payments.map((p) => (
                    <tr key={p.id} className="hover:bg-white/60">
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-slate-900">
                          {p.appName || 'APK Panel'}
                        </p>
                        <p className="font-mono text-slate-600 mt-0.5">
                          {p.utrNumber ? `UTR ${p.utrNumber}` : 'Screenshot Attached'}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {formatDateTime(p.verifiedAt || p.createdAt)}
                        </p>
                        {p.adminNote && (
                          <p className="text-[11px] text-slate-600 mt-1">{p.adminNote}</p>
                        )}
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap">
                        {p.status === 'approved' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Approved
                          </span>
                        ) : p.status === 'rejected' ? (
                          <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                            <XCircle className="w-3.5 h-3.5" />
                            Rejected
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                            <Clock className="w-3.5 h-3.5" />
                            Pending
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        ₹{p.amountInr}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
