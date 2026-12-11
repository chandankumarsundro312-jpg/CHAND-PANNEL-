import { useEffect, useState, type FormEvent } from 'react';
import {
  Download,
  LogOut,
  Phone,
  User as UserIcon,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type { DownloadRecord, UpiPaymentRecord, UserProfile } from '../types.ts';

interface ProfileViewProps {
  user: UserProfile | null;
  onUserUpdated: (user: UserProfile) => void;
  onLogout: () => void;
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

export function ProfileView({
  user,
  onUserUpdated,
  onLogout,
}: ProfileViewProps) {
  const [downloads, setDownloads] = useState<DownloadRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [mobile, setMobile] = useState(user?.mobile || '');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  useEffect(() => {
    setFullName(user?.fullName || '');
    setMobile(user?.mobile || '');
  }, [user?.fullName, user?.mobile]);

  useEffect(() => {
    if (!user) {
      setDownloads([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void apiRequest<{
      user: UserProfile;
      payments: UpiPaymentRecord[];
      downloads: DownloadRecord[];
    }>('/api/auth/me')
      .then((res) => {
        if (cancelled) return;
        onUserUpdated(res.user);
        setDownloads(res.downloads);
      })
      .catch((err) => {
        console.error('Failed to load profile history:', err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setSaveError(null);
    setSaveSuccess(null);
    try {
      const payload: Record<string, string> = { fullName: fullName.trim() };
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
      setSaveSuccess('Profile updated.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const initials = (user?.fullName || '')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      {/* Profile Header */}
      <section className="glass-surface rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center text-lg font-semibold text-white shrink-0 shadow-sm">
            {initials ? initials : <UserIcon className="w-6 h-6 text-white" />}
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 truncate">
              {user ? user.fullName : 'Guest User'}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              {user?.mobile && (
                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-700">
                  <Phone className="w-3.5 h-3.5 text-indigo-600" />
                  +91 {user.mobile}
                </span>
              )}
              {user && (
                <>
                  {user.mobile && <span aria-hidden="true">·</span>}
                  <span>Joined {formatDate(user.createdAt)}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {user && (
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-xs font-semibold text-red-700 transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        )}
      </section>

      {/* Edit Contact Details (when session is active) */}
      {user && (
        <form onSubmit={handleSaveProfile} className="glass-surface rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Profile Details</h2>

          {saveError && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-700">
              {saveError}
            </div>
          )}
          {saveSuccess && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-800">
              {saveSuccess}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="profile-name" className="block text-xs font-medium text-slate-700">
                Name
              </label>
              <input
                id="profile-name"
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-xl bg-white/85 border border-slate-200/90 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-indigo-500 shadow-xs"
              />
            </div>
            <div>
              <label htmlFor="profile-mobile" className="block text-xs font-medium text-slate-700">
                Mobile Number
              </label>
              <input
                id="profile-mobile"
                type="tel"
                inputMode="numeric"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="10-digit mobile number"
                className="mt-1.5 w-full min-h-[44px] rounded-xl bg-white/85 border border-slate-200/90 px-3.5 py-2.5 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 shadow-xs"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:opacity-60 text-xs font-semibold text-white transition-all shadow-md shadow-indigo-500/20"
          >
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </form>
      )}

      {/* Download History */}
      <section className="glass-surface rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Download History</h2>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {downloads.length} records
          </span>
        </div>

        {loading && downloads.length === 0 ? (
          <div className="space-y-2.5">
            {[1, 2].map((n) => (
              <div key={n} className="h-12 rounded-xl bg-slate-200/60 animate-pulse" />
            ))}
          </div>
        ) : downloads.length === 0 ? (
          <p className="text-sm text-slate-500 py-4 text-center">No downloads recorded yet.</p>
        ) : (
          <div className="divide-y divide-slate-200/80">
            {downloads.map((d) => (
              <div key={d.id} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Download className="w-4 h-4 text-indigo-600 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {d.appName || d.appNameSnapshot || 'APK Panel'}
                    </p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      v{d.appVersion || d.appVersionSnapshot || '1.0'}
                    </p>
                  </div>
                </div>
                <span className="text-xs text-slate-500 shrink-0">
                  {formatDateTime(d.downloadedAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
