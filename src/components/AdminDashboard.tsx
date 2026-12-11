import { useEffect, useState, type FormEvent } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Image as ImageIcon,
  KeyRound,
  LayoutGrid,
  Lock,
  LogOut,
  Plus,
  Search,
  Shield,
  Trash2,
  Upload,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { apiRequest, fetchProtectedImageUrl, setMemoryToken } from '../lib/api.ts';
import type {
  AdminOverviewData,
  AdminUserRow,
  AppPanel,
  DownloadRecord,
  UpiPaymentRecord,
  UserProfile,
} from '../types.ts';
import { AppLogo } from './AppLogo.tsx';

interface AdminDashboardProps {
  user: UserProfile | null;
  onAuthenticated: (user: UserProfile) => void;
  onLogout: () => void;
  onCatalogChanged: () => void;
  onBackToSite: () => void;
}

type AdminTab = 'overview' | 'payments' | 'apps' | 'users' | 'downloads';

interface BootstrapStatus {
  hasEnvPasscode: boolean;
  hasAdminAccount: boolean;
  needsBootstrap: boolean;
}

const CATEGORIES = [
  'Payment Panels',
  'Merchant Tools',
  'Analytics',
  'Settlement',
  'Utility Panels',
  'Game APKs',
];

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

export function AdminDashboard({
  user,
  onAuthenticated,
  onLogout,
  onCatalogChanged,
  onBackToSite,
}: AdminDashboardProps) {
  const isAdmin = user?.role === 'admin';

  // Admin auth / bootstrap state
  const [bootstrap, setBootstrap] = useState<BootstrapStatus | null>(null);
  const [adminName, setAdminName] = useState('');
  const [adminMobile, setAdminMobile] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminPasscode, setAdminPasscode] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Admin console state
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [adminApps, setAdminApps] = useState<AppPanel[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUserRow[]>([]);
  const [adminPayments, setAdminPayments] = useState<UpiPaymentRecord[]>([]);
  const [adminDownloads, setAdminDownloads] = useState<{
    recent: DownloadRecord[];
    perApp: Array<{
      id: number;
      name: string;
      category: string;
      version: string;
      downloadCount: number;
      isPublished: boolean;
    }>;
  }>({ recent: [], perApp: [] });

  const [loadingTab, setLoadingTab] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Filters
  const [userSearch, setUserSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>(
    'all',
  );

  // Payment screenshot lightbox + rejection modal
  const [screenshotModal, setScreenshotModal] = useState<{
    payment: UpiPaymentRecord;
    blobUrl: string;
  } | null>(null);
  const [loadingProofId, setLoadingProofId] = useState<number | null>(null);
  const [reviewingId, setReviewingId] = useState<number | null>(null);
  const [rejectTarget, setRejectTarget] = useState<UpiPaymentRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // App create / edit modal
  const [appModalOpen, setAppModalOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<AppPanel | null>(null);
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState(CATEGORIES[0]);
  const [formVersion, setFormVersion] = useState('1.0.0');
  const [formFileSize, setFormFileSize] = useState('14.0 MB');
  const [formShortDesc, setFormShortDesc] = useState('');
  const [formFullDesc, setFormFullDesc] = useState('');
  const [formHighlights, setFormHighlights] = useState('');
  const [formPublished, setFormPublished] = useState(true);
  const [formAuthorized, setFormAuthorized] = useState(true);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [apkFile, setApkFile] = useState<File | null>(null);
  const [formApkUrl, setFormApkUrl] = useState('');
  const [savingApp, setSavingApp] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  useEffect(() => {
    if (!isAdmin) {
      void apiRequest<BootstrapStatus>('/api/admin/bootstrap-status')
        .then(setBootstrap)
        .catch(() => {});
    }
  }, [isAdmin]);

  const loadAdminTab = async (tab: AdminTab) => {
    if (!isAdmin) return;
    setLoadingTab(true);
    setActionError(null);
    try {
      if (tab === 'overview') {
        const data = await apiRequest<AdminOverviewData>('/api/admin/overview');
        setOverview(data);
      } else if (tab === 'apps') {
        const data = await apiRequest<{ apps: AppPanel[] }>('/api/admin/apps');
        setAdminApps(data.apps);
      } else if (tab === 'users') {
        const data = await apiRequest<{ users: AdminUserRow[] }>('/api/admin/users');
        setAdminUsers(data.users);
      } else if (tab === 'payments') {
        const data = await apiRequest<{ payments: UpiPaymentRecord[] }>('/api/admin/payments');
        setAdminPayments(data.payments);
      } else if (tab === 'downloads') {
        const data = await apiRequest<{
          recent: DownloadRecord[];
          perApp: Array<{
            id: number;
            name: string;
            category: string;
            version: string;
            downloadCount: number;
            isPublished: boolean;
          }>;
        }>('/api/admin/downloads');
        setAdminDownloads(data);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to load admin data.');
    } finally {
      setLoadingTab(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      void loadAdminTab(activeTab);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, activeTab]);

  const closeScreenshotModal = () => {
    if (screenshotModal?.blobUrl) {
      URL.revokeObjectURL(screenshotModal.blobUrl);
    }
    setScreenshotModal(null);
  };

  const handleOpenScreenshot = async (payment: UpiPaymentRecord) => {
    setLoadingProofId(payment.id);
    setActionError(null);
    try {
      const blobUrl = await fetchProtectedImageUrl(`/api/admin/payments/${payment.id}/screenshot`);
      setScreenshotModal({ payment, blobUrl });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to load payment screenshot.');
    } finally {
      setLoadingProofId(null);
    }
  };

  const handleReviewPayment = async (
    payment: UpiPaymentRecord,
    decision: 'approved' | 'rejected',
    note?: string,
  ) => {
    setReviewingId(payment.id);
    setActionError(null);
    setActionSuccess(null);
    try {
      await apiRequest(`/api/admin/payments/${payment.id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, adminNote: note }),
      });
      setRejectTarget(null);
      setRejectReason('');
      if (screenshotModal?.payment.id === payment.id) {
        closeScreenshotModal();
      }
      setActionSuccess(
        decision === 'approved'
          ? `Approved ₹${payment.amountInr} UPI payment (#${payment.id}) and unlocked ${payment.appName || 'APK'} for ${payment.payerName}.`
          : `Rejected payment submission #${payment.id}. APK download remains locked.`,
      );
      await loadAdminTab('payments');
      if (overview) {
        void apiRequest<AdminOverviewData>('/api/admin/overview').then(setOverview).catch(() => {});
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to submit review decision.');
    } finally {
      setReviewingId(null);
    }
  };

  const handleBootstrap = async (e: FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/admin/bootstrap', {
        method: 'POST',
        body: JSON.stringify({
          fullName: adminName,
          mobile: adminMobile,
          password: adminPassword,
        }),
      });
      setMemoryToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Admin setup failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAdminLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      const payload = bootstrap?.hasEnvPasscode
        ? { mode: 'passcode', passcode: adminPasscode }
        : { mode: 'credentials', mobile: adminMobile, password: adminPassword };
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setMemoryToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Admin login failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const openCreateModal = () => {
    setEditingApp(null);
    setFormName('');
    setFormCategory(CATEGORIES[0]);
    setFormVersion('1.0.0');
    setFormFileSize('14.0 MB');
    setFormShortDesc('');
    setFormFullDesc('');
    setFormHighlights('Authorized Android panel release\nVerified package integrity');
    setFormPublished(true);
    setFormAuthorized(true);
    setLogoFile(null);
    setApkFile(null);
    setFormApkUrl('');
    setAppModalOpen(true);
  };

  const openEditModal = (item: AppPanel) => {
    setEditingApp(item);
    setFormName(item.name);
    setFormCategory(item.category);
    setFormVersion(item.version);
    setFormFileSize(item.fileSizeLabel);
    setFormShortDesc(item.shortDescription);
    setFormFullDesc(item.fullDescription);
    setFormHighlights(item.highlights.join('\n'));
    setFormPublished(item.isPublished);
    setFormAuthorized(item.isAuthorized);
    setLogoFile(null);
    setApkFile(null);
    setFormApkUrl(item.apkDownloadUrl || '');
    setAppModalOpen(true);
  };

  const handleSaveApp = async (e: FormEvent) => {
    e.preventDefault();
    setSavingApp(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const fd = new FormData();
      fd.append('name', formName);
      fd.append('category', formCategory);
      fd.append('version', formVersion);
      fd.append('fileSizeLabel', formFileSize);
      fd.append('shortDescription', formShortDesc);
      fd.append('fullDescription', formFullDesc);
      fd.append('highlights', formHighlights);
      fd.append('isPublished', String(formPublished));
      fd.append('isAuthorized', String(formAuthorized));
      fd.append('apkDownloadUrl', formApkUrl.trim());
      if (logoFile) fd.append('logo', logoFile);
      if (apkFile) fd.append('apk', apkFile);

      if (editingApp) {
        await apiRequest<{ app: AppPanel }>(`/api/admin/apps/${editingApp.id}`, {
          method: 'PUT',
          body: fd,
        });
        setActionSuccess(`Updated "${formName}" successfully.`);
      } else {
        await apiRequest<{ app: AppPanel }>('/api/admin/apps', {
          method: 'POST',
          body: fd,
        });
        setActionSuccess(`Added "${formName}" to CHANDAN PANNEL STORE.`);
      }

      setAppModalOpen(false);
      await loadAdminTab('apps');
      onCatalogChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save app panel.');
    } finally {
      setSavingApp(false);
    }
  };

  const handleTogglePublish = async (item: AppPanel) => {
    setActionError(null);
    try {
      await apiRequest(`/api/admin/apps/${item.id}/publish`, {
        method: 'PATCH',
        body: JSON.stringify({ isPublished: !item.isPublished }),
      });
      setActionSuccess(
        `"${item.name}" is now ${!item.isPublished ? 'published' : 'unpublished'}.`,
      );
      await loadAdminTab('apps');
      onCatalogChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update publish status.');
    }
  };

  const handleDeleteApp = async (id: number) => {
    setActionError(null);
    try {
      await apiRequest(`/api/admin/apps/${id}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      setActionSuccess('App panel deleted.');
      await loadAdminTab('apps');
      onCatalogChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete app panel.');
    }
  };

  const handleToggleUserAccess = async (target: AdminUserRow) => {
    setActionError(null);
    const nextGrant = !(target.hasLifetimeAccess && target.membershipStatus === 'lifetime');
    try {
      await apiRequest(`/api/admin/users/${target.id}/access`, {
        method: 'PATCH',
        body: JSON.stringify({ hasLifetimeAccess: nextGrant }),
      });
      setActionSuccess(
        `${nextGrant ? 'Granted all-APK' : 'Revoked all'} access for ${target.fullName}.`,
      );
      await loadAdminTab('users');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update user access.');
    }
  };

  // =========================================================================
  // GATE: ADMIN LOGIN OR FIRST-RUN ADMIN CLAIM
  // =========================================================================
  if (!isAdmin) {
    return (
      <div className="max-w-md mx-auto px-4 py-14">
        <div className="glass-surface-elevated rounded-2xl p-6 sm:p-8">
          <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center mb-5">
            <Shield className="w-6 h-6 text-indigo-600" />
          </div>

          {bootstrap?.needsBootstrap ? (
            <>
              <p className="text-xs font-medium text-indigo-600">One-Time First-Run Setup</p>
              <h1 className="text-2xl font-semibold text-slate-900 mt-1">
                Claim Admin Console Access
              </h1>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Set up the primary administrator account for CHANDAN PANNEL STORE to verify ₹199 per-APK UPI proofs and manage apps.
              </p>

              {authError && (
                <div className="mt-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-700">
                  {authError}
                </div>
              )}

              <form onSubmit={handleBootstrap} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Admin Name</label>
                  <input
                    type="text"
                    required
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="Site Owner Name"
                    className="mt-1.5 w-full rounded-xl bg-white/85 border border-slate-200/90 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Admin Mobile Number
                  </label>
                  <input
                    type="tel"
                    required
                    value={adminMobile}
                    onChange={(e) => setAdminMobile(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="mt-1.5 w-full rounded-xl bg-white/85 border border-slate-200/90 px-4 py-2.5 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Admin Password (Min 8 characters)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Create a strong admin password"
                    className="mt-1.5 w-full rounded-xl bg-white/85 border border-slate-200/90 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:opacity-60 text-sm font-semibold text-white transition-all shadow-md shadow-indigo-500/20"
                >
                  {authBusy ? 'Initializing Admin…' : 'Claim Admin Account'}
                </button>
              </form>
            </>
          ) : (
            <>
              <p className="text-xs font-medium text-indigo-600">Protected Control Center</p>
              <h1 className="text-2xl font-semibold text-slate-900 mt-1">Admin Panel Login</h1>
              <p className="text-sm text-slate-600 mt-2">
                Only authorized CHANDAN PANNEL STORE administrators can verify UPI proofs, manage APKs, and control user access.
              </p>

              {authError && (
                <div className="mt-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-700">
                  {authError}
                </div>
              )}

              <form onSubmit={handleAdminLogin} className="mt-6 space-y-4">
                {bootstrap?.hasEnvPasscode ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Admin Passcode
                    </label>
                    <div className="relative mt-1.5">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        required
                        value={adminPasscode}
                        onChange={(e) => setAdminPasscode(e.target.value)}
                        placeholder="Enter configured ADMIN_PASSCODE"
                        className="w-full rounded-xl bg-white/85 border border-slate-200/90 pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Admin Mobile Number
                      </label>
                      <input
                        type="tel"
                        required
                        value={adminMobile}
                        onChange={(e) => setAdminMobile(e.target.value)}
                        placeholder="10-digit admin mobile"
                        className="mt-1.5 w-full rounded-xl bg-white/85 border border-slate-200/90 px-4 py-2.5 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Admin Password
                      </label>
                      <input
                        type="password"
                        required
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        placeholder="Enter admin password"
                        className="mt-1.5 w-full rounded-xl bg-white/85 border border-slate-200/90 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </>
                )}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:opacity-60 text-sm font-semibold text-white transition-all shadow-md shadow-indigo-500/20"
                >
                  {authBusy ? 'Verifying…' : 'Sign In as Admin'}
                </button>
              </form>
            </>
          )}

          <button
            type="button"
            onClick={onBackToSite}
            className="mt-5 w-full py-2 text-xs text-slate-500 hover:text-slate-900 transition-colors"
          >
            Return to Marketplace
          </button>
        </div>
      </div>
    );
  }

  const filteredUsers = adminUsers.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.fullName.toLowerCase().includes(q) ||
      (u.mobile || '').includes(q) ||
      (u.email || '').toLowerCase().includes(q)
    );
  });

  const filteredPayments = adminPayments.filter((p) => {
    if (paymentFilter === 'all') return true;
    return p.status === paymentFilter;
  });

  const pendingCount = adminPayments.filter((p) => p.status === 'pending').length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col lg:flex-row gap-6">
        {/* Sidebar Navigation */}
        <aside className="lg:w-64 shrink-0">
          <div className="glass-surface rounded-2xl p-4 space-y-1.5 lg:sticky lg:top-24">
            <div className="px-3 py-2.5 border-b border-slate-200/80 mb-2">
              <p className="text-xs text-indigo-600 font-medium">Admin Console</p>
              <p className="text-sm font-semibold text-slate-900 truncate mt-0.5">{user.fullName}</p>
            </div>

            {(
              [
                { id: 'overview', label: 'Overview', icon: BarChart3 },
                { id: 'payments', label: 'UPI Verification', icon: CreditCard },
                { id: 'apps', label: 'App Panels & APKs', icon: LayoutGrid },
                { id: 'users', label: 'Users & Access', icon: Users },
                { id: 'downloads', label: 'Download Stats', icon: Download },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-700 hover:bg-slate-900/[0.04] hover:text-slate-950'
                  }`}
                >
                  <span className="inline-flex items-center gap-3">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'payments' &&
                    (overview?.stats.pendingPayments || pendingCount) > 0 && (
                      <span className="font-mono text-xs tabular-nums text-amber-700">
                        {overview?.stats.pendingPayments ?? pendingCount}
                      </span>
                    )}
                </button>
              );
            })}

            <div className="pt-3 mt-3 border-t border-slate-200/80 space-y-1.5">
              <button
                type="button"
                onClick={onBackToSite}
                className="w-full text-left px-3.5 py-2 rounded-xl text-xs font-medium text-slate-500 hover:text-slate-950 hover:bg-slate-900/[0.04] transition-colors"
              >
                View Live Marketplace
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-medium text-red-700 hover:bg-red-500/10 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Main Admin Content */}
        <main className="flex-1 min-w-0 space-y-6">
          {actionError && (
            <div className="rounded-xl bg-red-50 border border-red-500/30 px-4 py-3 text-sm text-red-700">
              {actionError}
            </div>
          )}
          {actionSuccess && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-500/30 px-4 py-3 text-sm text-emerald-800">
              {actionSuccess}
            </div>
          )}

          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold text-slate-900">Marketplace Overview</h1>
                  <p className="text-xs text-slate-500 mt-1">
                    Live PostgreSQL records
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('payments')}
                    className="px-4 py-2.5 rounded-xl bg-slate-900/[0.04] hover:bg-slate-900/[0.08] border border-slate-200/80 text-xs font-semibold text-slate-900 whitespace-nowrap shrink-0"
                  >
                    Review UPI Proofs
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('apps');
                      openCreateModal();
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add New App</span>
                  </button>
                </div>
              </div>

              {loadingTab || !overview ? (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="glass-surface h-28 rounded-2xl animate-pulse" />
                  ))}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="glass-surface rounded-2xl p-5">
                      <p className="text-xs text-slate-500">Approved UPI Revenue</p>
                      <p className="mt-2 text-2xl font-mono font-semibold tabular-nums text-slate-900">
                        ₹{overview.stats.totalRevenueInr.toLocaleString('en-IN')}
                      </p>
                      <p className="mt-1 text-xs text-emerald-600 font-mono tabular-nums">
                        {overview.stats.approvedPayments} approved · {overview.stats.rejectedPayments} rejected
                      </p>
                    </div>
                    <div className="glass-surface rounded-2xl p-5">
                      <p className="text-xs text-slate-500">Pending Verifications</p>
                      <p className="mt-2 text-2xl font-mono font-semibold tabular-nums text-amber-700">
                        {overview.stats.pendingPayments}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">UTR / Screenshot queue</p>
                    </div>
                    <div className="glass-surface rounded-2xl p-5">
                      <p className="text-xs text-slate-500">Users & Unlocked</p>
                      <p className="mt-2 text-2xl font-mono font-semibold tabular-nums text-slate-900">
                        {overview.stats.lifetimeUsers} / {overview.stats.totalUsers}
                      </p>
                      <p className="mt-1 text-xs text-indigo-600">Users with unlocked APKs</p>
                    </div>
                    <div className="glass-surface rounded-2xl p-5">
                      <p className="text-xs text-slate-500">Total APK Downloads</p>
                      <p className="mt-2 text-2xl font-mono font-semibold tabular-nums text-slate-900">
                        {overview.stats.totalDownloads.toLocaleString('en-IN')}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {overview.stats.publishedApps}/{overview.stats.totalApps} panels live
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="glass-surface rounded-2xl p-6">
                      <h2 className="text-base font-semibold text-slate-900 mb-4">
                        Top App Panels by Downloads
                      </h2>
                      <div className="divide-y divide-slate-200/60">
                        {overview.topApps.map((a) => (
                          <div key={a.id} className="py-3 flex items-center justify-between gap-4">
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 truncate">{a.name}</p>
                              <p className="text-xs text-slate-500">
                                {a.category} · {a.isPublished ? 'Published' : 'Hidden'}
                              </p>
                            </div>
                            <span className="font-mono text-sm tabular-nums text-indigo-600 shrink-0">
                              {a.downloadCount.toLocaleString('en-IN')}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="glass-surface rounded-2xl p-6">
                      <h2 className="text-base font-semibold text-slate-900 mb-4">
                        Recent Authorized Downloads
                      </h2>
                      {overview.recentDownloads.length === 0 ? (
                        <p className="text-sm text-slate-500 py-8 text-center">
                          No APK downloads logged yet.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-200/60">
                          {overview.recentDownloads.map((d) => (
                            <div key={d.id} className="py-3 flex items-center justify-between gap-4">
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-slate-900 truncate">
                                  {d.appNameSnapshot}
                                </p>
                                <p className="text-xs font-mono text-slate-500">
                                  v{d.appVersionSnapshot}
                                </p>
                              </div>
                              <span className="font-mono text-xs tabular-nums text-slate-500 shrink-0">
                                {formatDateTime(d.downloadedAt)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* UPI PAYMENT VERIFICATION TAB */}
          {activeTab === 'payments' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold text-slate-900">
                    UPI Payment Verification
                  </h1>
                  <p className="text-xs text-slate-500 mt-1">
                    Inspect submitted 12-digit UTR numbers and screenshots before unlocking ₹199 per-APK downloads.
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 rounded-xl bg-white/85 border border-slate-200/80">
                  {(['all', 'pending', 'approved', 'rejected'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setPaymentFilter(status)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                        paymentFilter === status
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {status === 'all'
                        ? 'All'
                        : status === 'pending'
                          ? 'Pending'
                          : status === 'approved'
                            ? 'Approved'
                            : 'Rejected'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="glass-surface rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200/80 text-slate-500 bg-white/[0.02]">
                        <th className="py-3.5 px-4 font-medium">Payer & Mobile</th>
                        <th className="py-3.5 px-4 font-medium">UTR / Screenshot Proof</th>
                        <th className="py-3.5 px-4 font-medium">Amount</th>
                        <th className="py-3.5 px-4 font-medium">Status</th>
                        <th className="py-3.5 px-4 text-right font-medium">Verification Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60">
                      {loadingTab ? (
                        <tr>
                          <td colSpan={5} className="py-10 text-center text-slate-500">
                            Loading UPI verification queue…
                          </td>
                        </tr>
                      ) : filteredPayments.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-10 text-center text-slate-500">
                            No UPI payment submissions match this filter.
                          </td>
                        </tr>
                      ) : (
                        filteredPayments.map((p) => {
                          const isBusy = reviewingId === p.id;
                          return (
                            <tr key={p.id} className="hover:bg-white/70">
                              <td className="py-3.5 px-4">
                                <p className="font-semibold text-slate-900">{p.payerName}</p>
                                <p className="font-mono text-slate-700 mt-0.5">
                                  {/^\d{10}$/.test(p.payerMobile) ? `+91 ${p.payerMobile}` : p.payerMobile}
                                </p>
                                {p.appName && (
                                  <p className="text-[11px] font-medium text-indigo-600 mt-0.5">
                                    APK: {p.appName}
                                  </p>
                                )}
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  {formatDateTime(p.createdAt)}
                                </p>
                              </td>
                              <td className="py-3.5 px-4 space-y-1.5">
                                {p.utrNumber ? (
                                  <p className="font-mono text-indigo-700">
                                    UTR: <span className="text-slate-900">{p.utrNumber}</span>
                                  </p>
                                ) : (
                                  <p className="text-slate-500">No UTR entered</p>
                                )}
                                {p.hasScreenshot && (
                                  <button
                                    type="button"
                                    disabled={loadingProofId === p.id}
                                    onClick={() => void handleOpenScreenshot(p)}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-500/25 border border-indigo-400/30 text-indigo-700 text-[11px] font-medium transition-colors"
                                  >
                                    <ImageIcon className="w-3.5 h-3.5" />
                                    <span>
                                      {loadingProofId === p.id
                                        ? 'Loading…'
                                        : 'View Screenshot'}
                                    </span>
                                  </button>
                                )}
                                {p.adminNote && (
                                  <p className="text-[11px] text-slate-500 max-w-xs">
                                    Note: {p.adminNote}
                                  </p>
                                )}
                              </td>
                              <td className="py-3.5 px-4 font-mono tabular-nums text-slate-900 whitespace-nowrap">
                                ₹{p.amountInr}
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap">
                                {p.status === 'approved' ? (
                                  <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Approved
                                  </span>
                                ) : p.status === 'rejected' ? (
                                  <span className="inline-flex items-center gap-1 text-red-400 font-medium">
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
                              <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                {p.status === 'pending' ? (
                                  <div className="inline-flex items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleReviewPayment(p, 'approved')}
                                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                                    >
                                      {isBusy ? 'Saving…' : 'Approve & Unlock APK'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => {
                                        setRejectTarget(p);
                                        setRejectReason('');
                                      }}
                                      className="px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-500/25 border border-red-500/30 text-red-700 text-xs font-medium transition-colors"
                                    >
                                      Reject
                                    </button>
                                  </div>
                                ) : p.status === 'rejected' ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleReviewPayment(p, 'approved')}
                                    className="px-3 py-1.5 rounded-lg bg-slate-900/[0.04] hover:bg-slate-900/[0.08] border border-slate-200/80 text-slate-800 text-xs font-medium"
                                  >
                                    Approve Anyway
                                  </button>
                                ) : (
                                  <span className="text-[11px] font-mono text-slate-500">
                                    {formatDateTime(p.verifiedAt)}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* APPS MANAGER TAB */}
          {activeTab === 'apps' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold text-slate-900">App Panels & APK Storage</h1>
                  <p className="text-xs text-slate-500 mt-1">
                    Upload authorized logos and private APK files. Only published, authorized entries appear to users.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add New App</span>
                </button>
              </div>

              <div className="glass-surface rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200/80 text-slate-500 bg-white/[0.02]">
                        <th className="py-3.5 px-4 font-medium">App Panel</th>
                        <th className="py-3.5 px-4 font-medium">Version / Size</th>
                        <th className="py-3.5 px-4 font-medium">APK File</th>
                        <th className="py-3.5 px-4 font-medium">Status</th>
                        <th className="py-3.5 px-4 text-right font-medium">Downloads</th>
                        <th className="py-3.5 px-4 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60">
                      {loadingTab ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-500">
                            Loading app panels…
                          </td>
                        </tr>
                      ) : adminApps.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-10 text-center text-slate-500">
                            No apps created yet. Click &ldquo;Add New App&rdquo; to publish your first panel.
                          </td>
                        </tr>
                      ) : (
                        adminApps.map((item) => (
                          <tr key={item.id} className="hover:bg-white/70">
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-3">
                                <AppLogo name={item.name} logoUrl={item.logoUrl} size="sm" />
                                <div className="min-w-0">
                                  <p className="font-semibold text-sm text-slate-900 truncate">
                                    {item.name}
                                  </p>
                                  <p className="text-slate-500 truncate max-w-[220px]">
                                    {item.category}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                              v{item.version} · {item.fileSizeLabel}
                            </td>
                            <td className="py-3.5 px-4">
                              {item.hasUploadedApk ? (
                                <span className="text-emerald-700 font-mono truncate block max-w-[160px]">
                                  {item.apkOriginalName || 'Uploaded .apk'}
                                </span>
                              ) : (
                                <span className="text-slate-500">Sample release manifest</span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              {item.isPublished ? (
                                <span className="text-emerald-600 font-medium">Published</span>
                              ) : (
                                <span className="text-amber-700 font-medium">Unpublished</span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900">
                              {item.downloadCount.toLocaleString('en-IN')}
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(item)}
                                  title="Edit app details"
                                  className="p-2 rounded-lg bg-slate-900/[0.04] hover:bg-slate-900/[0.08] text-slate-800 transition-colors"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleTogglePublish(item)}
                                  title={item.isPublished ? 'Unpublish app' : 'Publish app'}
                                  className="p-2 rounded-lg bg-slate-900/[0.04] hover:bg-slate-900/[0.08] text-slate-800 transition-colors"
                                >
                                  {item.isPublished ? (
                                    <EyeOff className="w-3.5 h-3.5" />
                                  ) : (
                                    <Eye className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                {confirmDeleteId === item.id ? (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteApp(item.id)}
                                    className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-[11px] font-semibold"
                                  >
                                    Confirm
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(item.id)}
                                    title="Delete app"
                                    className="p-2 rounded-lg bg-red-500/10 hover:bg-red-100 text-red-700 transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* USERS TAB */}
          {activeTab === 'users' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold text-slate-900">Users & Access Control</h1>
                  <p className="text-xs text-slate-500 mt-1">
                    Inspect individual accounts and grant or revoke ₹199 lifetime APK access.
                  </p>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search name, mobile, email"
                    className="w-full rounded-xl bg-white/85 border border-slate-200/80 pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-indigo-400"
                  />
                </div>
              </div>

              <div className="glass-surface rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200/80 text-slate-500 bg-white/[0.02]">
                        <th className="py-3.5 px-4 font-medium">User</th>
                        <th className="py-3.5 px-4 font-medium">Mobile</th>
                        <th className="py-3.5 px-4 font-medium">Membership</th>
                        <th className="py-3.5 px-4 text-right font-medium">Downloads</th>
                        <th className="py-3.5 px-4 text-right font-medium">Access Control</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60">
                      {filteredUsers.map((u) => {
                        const fullAccess = u.hasLifetimeAccess && u.membershipStatus === 'lifetime';
                        const hasAnyAccess = fullAccess || (u.unlockedAppCount ?? 0) > 0;
                        return (
                          <tr key={u.id} className="hover:bg-white/70">
                            <td className="py-3.5 px-4">
                              <p className="font-semibold text-slate-900">
                                {u.fullName}{' '}
                                {u.role === 'admin' && (
                                  <span className="text-indigo-600 font-normal">· Admin</span>
                                )}
                              </p>
                              <p className="text-slate-500">
                                {u.unlockedAppNames?.length
                                  ? `Unlocked: ${u.unlockedAppNames.join(', ')}`
                                  : u.email || 'Mobile account'}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700">
                              {u.mobile || '—'}
                            </td>
                            <td className="py-3.5 px-4">
                              {fullAccess ? (
                                <span className="inline-flex items-center gap-1.5 text-emerald-600 font-medium">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  All APKs Unlocked
                                </span>
                              ) : (u.unlockedAppCount ?? 0) > 0 ? (
                                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  {u.unlockedAppCount} APK{u.unlockedAppCount === 1 ? '' : 's'} Unlocked
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 text-slate-500 font-medium">
                                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                                  {u.membershipStatus === 'revoked' ? 'Revoked' : 'Locked'}
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900">
                              {u.downloadCount}
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleToggleUserAccess(u)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                                  hasAnyAccess
                                    ? 'bg-red-50 hover:bg-red-100 text-red-700 border border-red-500/25'
                                    : 'bg-indigo-50 hover:bg-indigo-600/35 text-indigo-700 border border-indigo-400/30'
                                }`}
                              >
                                {hasAnyAccess ? 'Revoke Access' : 'Grant All APKs'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* DOWNLOAD STATS TAB */}
          {activeTab === 'downloads' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-semibold text-slate-900">Download Statistics</h1>
                <p className="text-xs text-slate-500 mt-1">
                  Per-panel download counters and verified member download audit log.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="glass-surface rounded-2xl p-6">
                  <h2 className="text-base font-semibold text-slate-900 mb-4">Downloads by App Panel</h2>
                  <div className="divide-y divide-slate-200/60">
                    {adminDownloads.perApp.map((a) => (
                      <div key={a.id} className="py-3 flex items-center justify-between gap-4">
                        <div>
                          <p className="text-sm font-medium text-slate-900">{a.name}</p>
                          <p className="text-xs text-slate-500">
                            {a.category} · <span className="font-mono">v{a.version}</span>
                          </p>
                        </div>
                        <span className="text-base font-mono font-semibold tabular-nums text-indigo-600">
                          {a.downloadCount.toLocaleString('en-IN')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="glass-surface rounded-2xl p-6">
                  <h2 className="text-base font-semibold text-slate-900 mb-4">Download Audit Log</h2>
                  {adminDownloads.recent.length === 0 ? (
                    <p className="text-sm text-slate-500 py-8 text-center">
                      No verified APK downloads recorded yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200/60 max-h-[420px] overflow-y-auto">
                      {adminDownloads.recent.map((d) => (
                        <div key={d.id} className="py-3 flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">{d.appName}</p>
                            <p className="text-xs text-slate-500 truncate">
                              {d.userName} {d.userMobile ? `· ${d.userMobile}` : ''}
                            </p>
                          </div>
                          <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                            {formatDateTime(d.downloadedAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* PAYMENT SCREENSHOT PREVIEW MODAL */}
      {screenshotModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={closeScreenshotModal}
        >
          <div
            className="glass-surface-elevated w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200/80">
              <div>
                <p className="text-xs text-indigo-600 font-medium">
                  Payment Proof #{screenshotModal.payment.id} · ₹{screenshotModal.payment.amountInr}
                  {screenshotModal.payment.appName ? ` · ${screenshotModal.payment.appName}` : ''}
                </p>
                <h2 className="text-lg font-semibold text-slate-900 mt-0.5">
                  {screenshotModal.payment.payerName} (
                  {/^\d{10}$/.test(screenshotModal.payment.payerMobile)
                    ? `+91 ${screenshotModal.payment.payerMobile}`
                    : screenshotModal.payment.payerMobile}
                  )
                </h2>
                {screenshotModal.payment.utrNumber && (
                  <p className="text-xs font-mono text-slate-700 mt-1">
                    UTR: {screenshotModal.payment.utrNumber}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={closeScreenshotModal}
                aria-label="Close screenshot preview"
                className="p-2 rounded-lg text-slate-500 hover:text-slate-950 hover:bg-slate-900/[0.08]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl bg-[#050811] border border-slate-200/80 overflow-hidden flex items-center justify-center p-2">
              <img
                src={screenshotModal.blobUrl}
                alt="Submitted UPI payment screenshot"
                className="max-h-[55vh] w-auto object-contain rounded-lg"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-200/80">
              <button
                type="button"
                onClick={closeScreenshotModal}
                className="px-4 py-2 text-xs font-medium rounded-xl text-slate-700 hover:bg-slate-900/[0.08]"
              >
                Close
              </button>
              {screenshotModal.payment.status !== 'approved' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const target = screenshotModal.payment;
                      closeScreenshotModal();
                      setRejectTarget(target);
                      setRejectReason('');
                    }}
                    className="px-4 py-2 text-xs font-semibold rounded-xl bg-red-50 hover:bg-red-500/25 border border-red-500/30 text-red-700"
                  >
                    Reject Proof
                  </button>
                  <button
                    type="button"
                    disabled={reviewingId === screenshotModal.payment.id}
                    onClick={() => void handleReviewPayment(screenshotModal.payment, 'approved')}
                    className="px-5 py-2 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white"
                  >
                    Approve & Unlock {screenshotModal.payment.appName || 'APK'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* REJECT PAYMENT REASON MODAL */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/35 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setRejectTarget(null)}
        >
          <div
            className="glass-surface-elevated w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold text-slate-900">
              Reject Payment #{rejectTarget.id}
            </h2>
            <p className="text-xs text-slate-500">
              Provide a short reason so {rejectTarget.payerName} knows why verification was rejected. Their APK downloads will remain locked.
            </p>
            <input
              type="text"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. UTR not found in UPI statement"
              className="w-full rounded-xl bg-white/85 border border-slate-200/80 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-red-400"
            />
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-4 py-2 text-xs font-medium rounded-xl text-slate-700 hover:bg-slate-900/[0.08]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={reviewingId === rejectTarget.id}
                onClick={() =>
                  void handleReviewPayment(rejectTarget, 'rejected', rejectReason.trim() || undefined)
                }
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-red-600 hover:bg-red-500 text-white"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT APP MODAL */}
      {appModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/35 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setAppModalOpen(false)}
        >
          <div
            className="glass-surface-elevated w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl p-6 sm:p-8 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-5 border-b border-slate-200/80">
              <h2 className="text-xl font-semibold text-slate-900">
                {editingApp ? `Edit ${editingApp.name}` : 'Add New Authorized App Panel'}
              </h2>
              <button
                type="button"
                onClick={() => setAppModalOpen(false)}
                aria-label="Close app editor"
                className="p-2 rounded-lg text-slate-500 hover:text-slate-950 hover:bg-slate-900/[0.08]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveApp} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">App Name</label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Rush Pay"
                    className="mt-1.5 w-full rounded-xl bg-white/85 border border-slate-200/80 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-indigo-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Category</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="mt-1.5 w-full rounded-xl bg-white/85 border border-slate-200/80 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-indigo-400"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Version</label>
                  <input
                    type="text"
                    required
                    value={formVersion}
                    onChange={(e) => setFormVersion(e.target.value)}
                    placeholder="1.0.0"
                    className="mt-1.5 w-full rounded-xl bg-white/85 border border-slate-200/80 px-3.5 py-2.5 text-sm font-mono text-slate-900 focus:outline-none focus:border-indigo-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Display Size (auto-updated if APK uploaded)
                  </label>
                  <input
                    type="text"
                    value={formFileSize}
                    onChange={(e) => setFormFileSize(e.target.value)}
                    placeholder="14.5 MB"
                    className="mt-1.5 w-full rounded-xl bg-white/85 border border-slate-200/80 px-3.5 py-2.5 text-sm font-mono text-slate-900 focus:outline-none focus:border-indigo-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Short Description (shown on marketplace cards)
                </label>
                <input
                  type="text"
                  required
                  maxLength={220}
                  value={formShortDesc}
                  onChange={(e) => setFormShortDesc(e.target.value)}
                  placeholder="Concise summary of this app panel"
                  className="mt-1.5 w-full rounded-xl bg-white/85 border border-slate-200/80 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-indigo-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Full Description (shown in View Details modal)
                </label>
                <textarea
                  rows={3}
                  required
                  value={formFullDesc}
                  onChange={(e) => setFormFullDesc(e.target.value)}
                  className="mt-1.5 w-full rounded-xl bg-white/85 border border-slate-200/80 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-indigo-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Key Highlights (one per line)
                </label>
                <textarea
                  rows={3}
                  value={formHighlights}
                  onChange={(e) => setFormHighlights(e.target.value)}
                  className="mt-1.5 w-full rounded-xl bg-white/85 border border-slate-200/80 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-indigo-400"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <label className="block rounded-xl bg-white/85 border border-dashed border-slate-300 p-4 cursor-pointer hover:border-indigo-400/50 transition-colors">
                  <span className="flex items-center gap-2 text-xs font-medium text-slate-800">
                    <Upload className="w-4 h-4 text-indigo-400" />
                    Upload App Logo (PNG/JPG/WebP)
                  </span>
                  <span className="block text-[11px] text-slate-500 mt-1 truncate">
                    {logoFile ? logoFile.name : 'Optional — keep current logo'}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => setLogoFile(e.target.files?.[0] || null)}
                  />
                </label>

                <label className="block rounded-xl bg-white/85 border border-dashed border-slate-300 p-4 cursor-pointer hover:border-indigo-400/50 transition-colors">
                  <span className="flex items-center gap-2 text-xs font-medium text-slate-800">
                    <Upload className="w-4 h-4 text-violet-400" />
                    Upload Authorized .APK File
                  </span>
                  <span className="block text-[11px] text-slate-500 mt-1 truncate">
                    {apkFile ? apkFile.name : 'Stored privately · served via signed URL'}
                  </span>
                  <input
                    type="file"
                    accept=".apk,application/vnd.android.package-archive"
                    className="hidden"
                    onChange={(e) => setApkFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Hosted APK HTTPS URL (Optional — recommended on Vercel for large APKs &gt; 3.5 MB)
                </label>
                <input
                  type="url"
                  value={formApkUrl}
                  onChange={(e) => setFormApkUrl(e.target.value)}
                  placeholder="https://cdn.yourdomain.com/releases/app-v1.apk"
                  className="mt-1.5 w-full rounded-xl bg-white/85 border border-slate-200/80 px-3.5 py-2.5 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-400"
                />
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-2">
                <label className="inline-flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formPublished}
                    onChange={(e) => setFormPublished(e.target.checked)}
                    className="rounded border-white/20 bg-white/85 text-indigo-600"
                  />
                  <span>Publish immediately on marketplace</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formAuthorized}
                    onChange={(e) => setFormAuthorized(e.target.checked)}
                    className="rounded border-white/20 bg-white/85 text-indigo-600"
                  />
                  <span>Confirm website owner is authorized to distribute this APK</span>
                </label>
              </div>

              <div className="pt-5 border-t border-slate-200/80 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setAppModalOpen(false)}
                  className="px-4 py-2.5 text-xs font-medium rounded-xl text-slate-700 hover:bg-slate-900/[0.08]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingApp}
                  className="px-5 py-2.5 text-xs font-semibold rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:opacity-60 text-white"
                >
                  {savingApp ? 'Saving…' : editingApp ? 'Save Changes' : 'Publish App Panel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
