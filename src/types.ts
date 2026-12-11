export interface UserProfile {
  id: number;
  uid: string | null;
  fullName: string;
  mobile: string | null;
  email: string | null;
  role: 'user' | 'admin' | string;
  hasLifetimeAccess: boolean;
  membershipStatus: 'free' | 'lifetime' | 'revoked' | string;
  purchasedAt: string | null;
  createdAt: string;
  unlockedAppIds?: number[];
  pendingAppIds?: number[];
}

export interface AppPanel {
  id: number;
  slug: string;
  name: string;
  category: string;
  shortDescription: string;
  fullDescription: string;
  version: string;
  fileSizeLabel: string;
  logoUrl: string | null;
  isPublished: boolean;
  isAuthorized: boolean;
  downloadCount: number;
  highlights: string[];
  hasUploadedApk?: boolean;
  apkOriginalName?: string | null;
  apkDownloadUrl?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpiPaymentConfig {
  upiId: string;
  payeeName: string;
  amountInr: number;
  currency: string;
  uniqueCode: string;
  upiUri: string;
  qrDataUrl: string;
}

export interface UpiPaymentRecord {
  id: number;
  userId?: number;
  userName?: string;
  userEmail?: string | null;
  appId?: number | null;
  appName?: string | null;
  payerName: string;
  payerMobile: string;
  upiId: string;
  utrNumber: string | null;
  hasScreenshot: boolean;
  screenshotOriginalName: string | null;
  amountInr: number;
  currency: string;
  status: 'pending' | 'approved' | 'rejected' | string;
  adminNote: string | null;
  createdAt: string;
  verifiedAt: string | null;
}

export interface DownloadRecord {
  id: number;
  appId: number;
  appNameSnapshot?: string;
  appVersionSnapshot?: string;
  appName?: string;
  appVersion?: string;
  userId?: number;
  userName?: string;
  userMobile?: string | null;
  downloadedAt: string;
}

export interface AdminUserRow extends UserProfile {
  downloadCount: number;
  unlockedAppCount: number;
  unlockedAppNames: string[];
}

export interface AdminOverviewData {
  stats: {
    totalApps: number;
    publishedApps: number;
    totalUsers: number;
    lifetimeUsers: number;
    pendingPayments: number;
    approvedPayments: number;
    rejectedPayments: number;
    totalRevenueInr: number;
    totalDownloads: number;
  };
  topApps: Array<{
    id: number;
    name: string;
    category: string;
    downloadCount: number;
    isPublished: boolean;
  }>;
  recentDownloads: Array<{
    id: number;
    appId: number;
    appNameSnapshot: string;
    appVersionSnapshot: string;
    downloadedAt: string;
  }>;
}

export type LegalDocKey =
  | 'about'
  | 'contact'
  | 'privacy'
  | 'terms'
  | 'refund'
  | 'disclaimer';

export type ActiveView = 'home' | 'game' | 'profile' | 'dashboard' | 'admin';
