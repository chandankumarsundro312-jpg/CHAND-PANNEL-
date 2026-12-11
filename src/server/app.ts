import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import QRCode from 'qrcode';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { and, desc, eq, ilike, isNotNull, ne, or, sql } from 'drizzle-orm';

import { db, isDatabaseConfigured } from '../db/index.ts';
import {
  apps,
  appSettings,
  downloads,
  upiPayments,
  userAppUnlocks,
  users,
} from '../db/schema.ts';
import { ensureDatabaseSchema, ensureSampleAppsSeeded } from '../db/seed.ts';
import {
  hashPassword,
  isValidHttpsUrl,
  isValidSafeUrl,
  normalizeMobile,
  safeCompareStrings,
  signDownloadToken,
  signSessionToken,
  verifyDownloadToken,
  verifyPassword,
} from '../lib/security.ts';
import {
  optionalAuth,
  requireAdmin,
  requireAuth,
  toSafeUser,
  type AuthRequest,
  type SafeUserRecord,
} from '../middleware/auth.ts';

const APK_PRICE_INR = 199;
const MERCHANT_UPI_ID = 'razypy@ptyes';
const MERCHANT_PAYEE_NAME = 'CHANDAN PANNEL STORE';
const IS_VERCEL = Boolean(process.env['VERCEL']);

const STORAGE_ROOT = IS_VERCEL
  ? path.join('/tmp', 'chandan_pannel_storage')
  : process.cwd();
const PRIVATE_APK_DIR = path.resolve(STORAGE_ROOT, 'private_storage', 'apks');
const PRIVATE_PROOF_DIR = path.resolve(STORAGE_ROOT, 'private_storage', 'payment_proofs');
const PUBLIC_LOGO_DIR = path.resolve(STORAGE_ROOT, 'public_uploads', 'logos');

function ensureWritableDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function detectImageMimeFromBytes(buf: Buffer): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function mimeToExt(mime: 'image/png' | 'image/jpeg' | 'image/webp'): string {
  if (mime === 'image/png') return '.png';
  if (mime === 'image/webp') return '.webp';
  return '.jpg';
}

function parseValidatedImageDataUrl(
  raw: string,
): { mime: 'image/png' | 'image/jpeg' | 'image/webp'; buffer: Buffer } | null {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(raw);
  if (!match) return null;
  const mime = match[1] as 'image/png' | 'image/jpeg' | 'image/webp';
  const buffer = Buffer.from(match[2], 'base64');
  const detected = detectImageMimeFromBytes(buffer);
  if (!detected || detected !== mime) return null;
  return { mime, buffer };
}

function generateQrUniqueCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[bytes[i]! % chars.length];
  }
  return `CP-${suffix}`;
}

function buildUpiUri(appName?: string, uniqueCode?: string): string {
  const codePrefix = uniqueCode ? `${uniqueCode} - ` : '';
  const note = appName
    ? `${codePrefix}CHANDAN PANNEL STORE ${appName}`
    : `${codePrefix}CHANDAN PANNEL STORE APK`;
  const params = new URLSearchParams({
    pa: MERCHANT_UPI_ID,
    pn: MERCHANT_PAYEE_NAME,
    am: String(APK_PRICE_INR),
    cu: 'INR',
    tn: note.slice(0, 50),
  });
  return `upi://pay?${params.toString()}`;
}

async function getUserAccessSummary(userId: number): Promise<{
  unlockedAppIds: number[];
  pendingAppIds: number[];
}> {
  const [unlockRows, pendingRows] = await Promise.all([
    db
      .select({ appId: userAppUnlocks.appId })
      .from(userAppUnlocks)
      .where(eq(userAppUnlocks.userId, userId)),
    db
      .select({ appId: upiPayments.appId })
      .from(upiPayments)
      .where(and(eq(upiPayments.userId, userId), eq(upiPayments.status, 'pending'))),
  ]);

  const unlockedSet = new Set<number>(unlockRows.map((r) => r.appId));
  const pendingSet = new Set<number>();
  for (const r of pendingRows) {
    if (r.appId && !unlockedSet.has(r.appId)) {
      pendingSet.add(r.appId);
    }
  }

  return {
    unlockedAppIds: Array.from(unlockedSet),
    pendingAppIds: Array.from(pendingSet),
  };
}

async function userHasAppAccess(
  user: Pick<SafeUserRecord, 'id' | 'role' | 'hasLifetimeAccess' | 'membershipStatus'>,
  appId: number,
): Promise<boolean> {
  if (user.role === 'admin') return true;
  if (user.hasLifetimeAccess && user.membershipStatus === 'lifetime') return true;
  const rows = await db
    .select({ id: userAppUnlocks.id })
    .from(userAppUnlocks)
    .where(and(eq(userAppUnlocks.userId, user.id), eq(userAppUnlocks.appId, appId)))
    .limit(1);
  return rows.length > 0;
}

function safeJsonParseArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function toPublicAppDto(appRow: typeof apps.$inferSelect, isAdminView = false) {
  const hostedApkUrl =
    isAdminView && appRow.apkStorageKey?.startsWith('https://')
      ? appRow.apkStorageKey
      : null;

  return {
    id: appRow.id,
    slug: appRow.slug,
    name: appRow.name,
    category: appRow.category,
    shortDescription: appRow.shortDescription,
    fullDescription: appRow.fullDescription,
    version: appRow.version,
    fileSizeLabel: appRow.fileSizeLabel,
    logoUrl: appRow.logoUrl,
    isPublished: appRow.isPublished,
    isAuthorized: appRow.isAuthorized,
    downloadCount: appRow.downloadCount,
    highlights: safeJsonParseArray(appRow.highlights),
    hasUploadedApk: Boolean(appRow.apkStorageKey),
    apkOriginalName: isAdminView ? appRow.apkOriginalName : null,
    apkDownloadUrl: hostedApkUrl,
    createdAt: appRow.createdAt,
    updatedAt: appRow.updatedAt,
  };
}

function slugify(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${clean || 'panel'}-${crypto.randomBytes(3).toString('hex')}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function parseBoolField(val: boolean | string | undefined, fallback: boolean): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    return val === 'true' || val === '1' || val === 'on';
  }
  return fallback;
}

async function cleanupStoredApk(apkStorageKey: string | null | undefined): Promise<void> {
  if (!apkStorageKey) return;
  if (apkStorageKey.startsWith('https://')) return;
  if (apkStorageKey.startsWith('db:')) {
    const dbKey = apkStorageKey.slice('db:'.length);
    if (dbKey.startsWith('apk_blob_')) {
      await db.delete(appSettings).where(eq(appSettings.key, dbKey)).catch(() => {});
    }
    return;
  }
  if (!IS_VERCEL) {
    const resolved = path.resolve(PRIVATE_APK_DIR, path.basename(apkStorageKey));
    if (resolved.startsWith(PRIVATE_APK_DIR + path.sep) && fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  }
}

// Memory-backed Multer (Vercel read-only filesystem safe + enables magic-byte validation)
const adminAssetUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: IS_VERCEL ? 4 * 1024 * 1024 : 100 * 1024 * 1024,
    files: 2,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (file.fieldname === 'logo') {
      const allowedImage =
        ['.png', '.jpg', '.jpeg', '.webp'].includes(ext) &&
        file.mimetype.startsWith('image/');
      if (!allowedImage) {
        cb(new Error('Logo must be a valid PNG, JPG, or WebP image.'));
        return;
      }
      cb(null, true);
      return;
    }
    if (file.fieldname === 'apk') {
      if (ext !== '.apk') {
        cb(new Error('Package upload must have a .apk file extension.'));
        return;
      }
      cb(null, true);
      return;
    }
    cb(new Error('Invalid upload field.'));
  },
});

const paymentProofUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: IS_VERCEL ? 4 * 1024 * 1024 : 6 * 1024 * 1024,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowedImage =
      ['.png', '.jpg', '.jpeg', '.webp'].includes(ext) &&
      file.mimetype.startsWith('image/');
    if (!allowedImage) {
      cb(new Error('Payment screenshot must be a valid PNG, JPG, or WebP image.'));
      return;
    }
    cb(null, true);
  },
});

// Validation Schemas
const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(80).optional(),
  mobile: z.string().trim().min(10).max(15).optional(),
});

const submitUpiSchema = z.object({
  appId: z.coerce.number().int().positive('Please select the APK panel you paid for.'),
  payerName: z.string().trim().max(80).optional().or(z.literal('')),
  payerMobile: z.string().trim().max(15).optional().or(z.literal('')),
  utrNumber: z.string().trim().max(40).optional().or(z.literal('')),
});

const mobileAccessSchema = z.object({
  mobile: z.string().trim().min(6, 'Enter your 12-digit UTR or 10-digit mobile number').max(40),
});

const reviewPaymentSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  adminNote: z.string().trim().max(240).optional().or(z.literal('')),
});

const adminBootstrapSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  mobile: z.string().trim().min(10).max(15),
  password: z.string().min(8, 'Admin password must be at least 8 characters').max(128),
});

const adminLoginSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('passcode'),
    passcode: z.string().min(4).max(128),
  }),
  z.object({
    mode: z.literal('credentials'),
    mobile: z.string().trim().min(10).max(15),
    password: z.string().min(1).max(128),
  }),
]);

const appUpsertSchema = z.object({
  name: z.string().trim().min(2, 'App name is required').max(80),
  category: z.string().trim().min(2).max(50),
  shortDescription: z.string().trim().min(8, 'Short description is too brief').max(240),
  fullDescription: z.string().trim().min(10).max(2000),
  version: z.string().trim().min(1).max(32).default('1.0.0'),
  fileSizeLabel: z.string().trim().min(1).max(32).optional(),
  logoUrl: z.string().trim().max(500).optional().nullable(),
  apkDownloadUrl: z.string().trim().max(1000).optional().or(z.literal('')),
  isPublished: z.union([z.boolean(), z.string()]).optional(),
  isAuthorized: z.union([z.boolean(), z.string()]).optional(),
  highlights: z.string().max(2000).optional(),
});

function getAllowedOrigins(): Set<string> {
  const origins = new Set<string>();
  const rawList = [process.env['FRONTEND_ORIGIN'], process.env['APP_URL']]
    .filter((v): v is string => Boolean(v && v.trim()))
    .join(',');
  for (const part of rawList.split(',')) {
    const trimmed = part.trim().replace(/\/+$/, '');
    if (trimmed) origins.add(trimmed);
  }
  return origins;
}

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  const allowedOrigins = getAllowedOrigins();

  // Explicit origin-allowlist CORS (supports optional separate backend deployment without wildcard '*')
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please try again in a few minutes.' },
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Please wait a few minutes.' },
  });

  const paymentLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many payment proof submissions. Please wait a few minutes.' },
  });

  app.use('/api', apiLimiter);

  // Health check endpoint (verifies database connectivity without exposing secrets)
  app.get('/api/health', async (_req: Request, res: Response) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({
        ok: false,
        database: 'not_configured',
        error: 'Database environment variables are not configured on the server.',
      });
      return;
    }

    try {
      await ensureDatabaseSchema();
      const countRows = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(apps)
        .where(and(eq(apps.isPublished, true), eq(apps.isAuthorized, true)));

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        database: 'connected',
        publishedApps: countRows[0]?.count ?? 0,
        runtime: IS_VERCEL ? 'vercel' : 'node',
      });
    } catch (error) {
      console.error('Health check failed:', error);
      res.status(503).json({
        ok: false,
        database: 'disconnected',
        error: 'Database connection failed.',
      });
    }
  });

  // Serve uploaded logos safely with strict path confinement (for disk-backed deployments)
  app.get('/api/uploads/logos/:filename', (req: Request, res: Response) => {
    const filename = req.params['filename'] || '';
    if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
      res.status(400).json({ error: 'Invalid filename' });
      return;
    }
    const resolved = path.resolve(PUBLIC_LOGO_DIR, filename);
    if (!resolved.startsWith(PUBLIC_LOGO_DIR + path.sep)) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }
    if (!fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Logo not found' });
      return;
    }
    res.sendFile(resolved);
  });

  // Ensure DB schema is initialized before serving API data routes
  app.use('/api', async (_req: Request, res: Response, next: NextFunction) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({
        error:
          'Database is not configured on the server. Set DATABASE_URL in your deployment environment variables.',
      });
      return;
    }
    try {
      await ensureDatabaseSchema();
      next();
    } catch (error) {
      console.error('Database initialization error:', error);
      res.status(503).json({ error: 'Unable to connect to the database right now.' });
    }
  });

  // =========================================================================
  // MOBILE / UTR ACCESS LOOKUP & ACCOUNT DASHBOARD
  // =========================================================================

  app.post('/api/auth/mobile-access', authLimiter, async (req: Request, res: Response) => {
    try {
      const parsed = mobileAccessSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Enter your 12-digit UTR number or 10-digit mobile number.' });
        return;
      }

      const rawInput = parsed.data.mobile.trim();
      const normalizedMobile = normalizeMobile(rawInput);
      const upperUtr = rawInput.toUpperCase();

      let userRow: typeof users.$inferSelect | undefined;

      if (/^[6-9]\d{9}$/.test(normalizedMobile)) {
        const rows = await db
          .select()
          .from(users)
          .where(eq(users.mobile, normalizedMobile))
          .limit(1);
        userRow = rows[0];
      }

      if (!userRow && /^[A-Z0-9]{8,30}$/.test(upperUtr)) {
        const paymentRows = await db
          .select({ userId: upiPayments.userId })
          .from(upiPayments)
          .where(eq(upiPayments.utrNumber, upperUtr))
          .orderBy(desc(upiPayments.createdAt))
          .limit(1);
        if (paymentRows[0]) {
          const rows = await db
            .select()
            .from(users)
            .where(eq(users.id, paymentRows[0].userId))
            .limit(1);
          userRow = rows[0];
        }
      }

      if (!userRow) {
        res.status(404).json({
          error:
            'No UPI payment submission found for this UTR or mobile number yet. Select an APK and pay ₹199 to submit your proof.',
        });
        return;
      }

      if (userRow.role === 'admin') {
        res.status(403).json({
          error: 'Administrator accounts must sign in from the Admin panel.',
        });
        return;
      }

      const access = await getUserAccessSummary(userRow.id);
      const safeUser = {
        ...toSafeUser(userRow),
        unlockedAppIds: access.unlockedAppIds,
        pendingAppIds: access.pendingAppIds,
      };
      const token = signSessionToken({
        sub: safeUser.id,
        role: safeUser.role,
        mobile: safeUser.mobile,
      });

      res.json({ token, user: safeUser });
    } catch (error) {
      console.error('Mobile access error:', error);
      res.status(500).json({ error: 'Unable to check access right now.' });
    }
  });

  app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = req.dbUser!;
      const [access, userPayments, userDownloads] = await Promise.all([
        getUserAccessSummary(user.id),
        db
          .select()
          .from(upiPayments)
          .where(eq(upiPayments.userId, user.id))
          .orderBy(desc(upiPayments.createdAt))
          .limit(40),
        db
          .select({
            id: downloads.id,
            appId: downloads.appId,
            appNameSnapshot: downloads.appNameSnapshot,
            appVersionSnapshot: downloads.appVersionSnapshot,
            downloadedAt: downloads.downloadedAt,
          })
          .from(downloads)
          .where(eq(downloads.userId, user.id))
          .orderBy(desc(downloads.downloadedAt))
          .limit(50),
      ]);

      res.json({
        user: {
          ...user,
          unlockedAppIds: access.unlockedAppIds,
          pendingAppIds: access.pendingAppIds,
        },
        payments: userPayments.map((p) => ({
          id: p.id,
          appId: p.appId,
          appName: p.appNameSnapshot,
          payerName: p.payerName,
          payerMobile: p.payerMobile,
          upiId: p.upiId,
          utrNumber: p.utrNumber,
          hasScreenshot: Boolean(p.screenshotKey),
          screenshotOriginalName: p.screenshotOriginalName,
          amountInr: p.amountInr,
          currency: p.currency,
          status: p.status,
          adminNote: p.adminNote,
          createdAt: p.createdAt,
          verifiedAt: p.verifiedAt,
        })),
        downloads: userDownloads,
      });
    } catch (error) {
      console.error('Profile fetch error:', error);
      res.status(500).json({ error: 'Unable to load account dashboard.' });
    }
  });

  app.patch('/api/auth/profile', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const parsed = profileUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update' });
        return;
      }

      const currentRows = await db
        .select()
        .from(users)
        .where(eq(users.id, req.dbUser!.id))
        .limit(1);
      const current = currentRows[0];
      if (!current) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }

      const updates: Partial<typeof users.$inferInsert> = {};
      if (parsed.data.fullName) {
        updates.fullName = parsed.data.fullName;
      }
      if (parsed.data.mobile) {
        const normalized = normalizeMobile(parsed.data.mobile);
        if (!/^[6-9]\d{9}$/.test(normalized)) {
          res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
          return;
        }
        if (normalized !== current.mobile) {
          const dup = await db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.mobile, normalized))
            .limit(1);
          if (dup.length > 0) {
            res.status(409).json({ error: 'That mobile number is already linked to another account.' });
            return;
          }
          updates.mobile = normalized;
        }
      }

      if (Object.keys(updates).length === 0) {
        res.json({ user: toSafeUser(current) });
        return;
      }

      const updated = await db
        .update(users)
        .set(updates)
        .where(eq(users.id, current.id))
        .returning();

      res.json({ user: toSafeUser(updated[0]) });
    } catch (error) {
      console.error('Profile update error:', error);
      res.status(500).json({ error: 'Unable to update profile.' });
    }
  });

  // =========================================================================
  // PUBLIC APP CATALOG & SECURE APK DOWNLOADS
  // =========================================================================

  app.get('/api/apps', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      await ensureSampleAppsSeeded();

      const search = typeof req.query['search'] === 'string' ? req.query['search'].trim() : '';
      const category = typeof req.query['category'] === 'string' ? req.query['category'].trim() : '';

      const allPublished = await db
        .select()
        .from(apps)
        .where(and(eq(apps.isPublished, true), eq(apps.isAuthorized, true)))
        .orderBy(apps.id);

      const categories = Array.from(new Set(allPublished.map((a) => a.category)));

      const conditions = [eq(apps.isPublished, true), eq(apps.isAuthorized, true)];
      if (category && category !== 'All') {
        conditions.push(eq(apps.category, category));
      }
      if (search) {
        const pattern = `%${search}%`;
        conditions.push(
          or(
            ilike(apps.name, pattern),
            ilike(apps.shortDescription, pattern),
            ilike(apps.category, pattern),
          )!,
        );
      }

      const filtered = await db
        .select()
        .from(apps)
        .where(and(...conditions))
        .orderBy(apps.id);

      const access = req.dbUser
        ? await getUserAccessSummary(req.dbUser.id)
        : { unlockedAppIds: [], pendingAppIds: [] };

      res.json({
        apps: filtered.map((row) => toPublicAppDto(row, false)),
        totalApps: allPublished.length,
        categories,
        unlockedAppIds: access.unlockedAppIds,
        pendingAppIds: access.pendingAppIds,
      });
    } catch (error) {
      console.error('Fetch apps error:', error);
      res.status(500).json({ error: 'Unable to load app panels.' });
    }
  });

  app.post('/api/apps/:id/download-link', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const appId = Number(req.params['id']);
      if (!Number.isInteger(appId) || appId <= 0) {
        res.status(400).json({ error: 'Invalid app ID.' });
        return;
      }

      const freshUsers = await db
        .select()
        .from(users)
        .where(eq(users.id, req.dbUser!.id))
        .limit(1);
      const user = freshUsers[0];

      if (!user) {
        res.status(401).json({ error: 'Account not found.' });
        return;
      }

      const hasAccess = await userHasAppAccess(user, appId);
      if (!hasAccess) {
        res.status(403).json({
          error:
            'This APK is locked. Complete the ₹199 UPI payment and submit your UTR or payment screenshot for admin verification.',
          locked: true,
        });
        return;
      }

      const appRows = await db
        .select()
        .from(apps)
        .where(and(eq(apps.id, appId), eq(apps.isPublished, true), eq(apps.isAuthorized, true)))
        .limit(1);
      const appRow = appRows[0];

      if (!appRow) {
        res.status(404).json({ error: 'Authorized app panel not found.' });
        return;
      }

      const downloadToken = signDownloadToken(user.id, appRow.id);
      const fileName =
        appRow.apkOriginalName || `${appRow.slug}-v${appRow.version}-authorized.apk`;

      res.json({
        downloadUrl: `/api/downloads/stream?token=${encodeURIComponent(downloadToken)}`,
        fileName,
        expiresInSeconds: 90,
      });
    } catch (error) {
      console.error('Download link error:', error);
      res.status(500).json({ error: 'Unable to generate secure download link.' });
    }
  });

  app.get('/api/downloads/stream', async (req: Request, res: Response) => {
    try {
      const token = typeof req.query['token'] === 'string' ? req.query['token'] : '';
      const payload = verifyDownloadToken(token);
      if (!payload) {
        res
          .status(403)
          .json({ error: 'Download link is invalid or expired. Please request a fresh download link.' });
        return;
      }

      const userRows = await db
        .select()
        .from(users)
        .where(eq(users.id, payload.userId))
        .limit(1);
      const user = userRows[0];
      if (!user || !(await userHasAppAccess(user, payload.appId))) {
        res.status(403).json({ error: 'This APK is locked or UPI payment not yet approved by admin.' });
        return;
      }

      const appRows = await db
        .select()
        .from(apps)
        .where(and(eq(apps.id, payload.appId), eq(apps.isPublished, true), eq(apps.isAuthorized, true)))
        .limit(1);
      const appRow = appRows[0];
      if (!appRow) {
        res.status(404).json({ error: 'Authorized package no longer available.' });
        return;
      }

      const clientIp =
        (typeof req.headers['x-forwarded-for'] === 'string'
          ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
          : req.socket.remoteAddress) || null;

      await db.transaction(async (tx) => {
        await tx.insert(downloads).values({
          userId: user.id,
          appId: appRow.id,
          appNameSnapshot: appRow.name,
          appVersionSnapshot: appRow.version,
          ipAddress: clientIp,
        });
        await tx
          .update(apps)
          .set({ downloadCount: sql`${apps.downloadCount} + 1` })
          .where(eq(apps.id, appRow.id));
      });

      res.setHeader('Cache-Control', 'no-store');

      if (appRow.apkStorageKey) {
        // 1. Hosted external HTTPS APK URL (recommended for large APKs on Vercel)
        if (isValidHttpsUrl(appRow.apkStorageKey)) {
          res.redirect(302, appRow.apkStorageKey);
          return;
        }

        const downloadFileName = (
          appRow.apkOriginalName || `${appRow.slug}-v${appRow.version}-authorized.apk`
        ).replace(/[^a-zA-Z0-9._-]/g, '_');

        res.setHeader('Content-Type', 'application/vnd.android.package-archive');
        res.setHeader('Content-Disposition', `attachment; filename="${downloadFileName}"`);

        // 2. Database-persisted APK binary (Vercel small APK uploads)
        if (appRow.apkStorageKey.startsWith('db:')) {
          const dbKey = appRow.apkStorageKey.slice('db:'.length);
          const blobRows = await db
            .select({ value: appSettings.value })
            .from(appSettings)
            .where(eq(appSettings.key, dbKey))
            .limit(1);
          if (blobRows[0]?.value) {
            res.send(Buffer.from(blobRows[0].value, 'base64'));
            return;
          }
        } else {
          // 3. Local private disk storage (AI Studio / Render / Railway / VPS)
          const safeKey = path.basename(appRow.apkStorageKey);
          const resolved = path.resolve(PRIVATE_APK_DIR, safeKey);
          if (resolved.startsWith(PRIVATE_APK_DIR + path.sep) && fs.existsSync(resolved)) {
            fs.createReadStream(resolved).pipe(res);
            return;
          }
        }
      }

      const fallbackFileName = (
        appRow.apkOriginalName || `${appRow.slug}-v${appRow.version}-authorized.apk`
      ).replace(/[^a-zA-Z0-9._-]/g, '_');

      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${fallbackFileName}"`);

      const manifestPayload = [
        'CHANDAN PANNEL STORE — AUTHORIZED RELEASE PACKAGE MANIFEST',
        '==========================================================',
        `Panel Name      : ${appRow.name}`,
        `Category        : ${appRow.category}`,
        `Version         : ${appRow.version}`,
        `Authorized Flag : VERIFIED`,
        `License Holder  : ${user.fullName} (User #${user.id})`,
        `Access Plan     : PER-APK UNLOCK (₹199 UPI VERIFIED)`,
        `Issued At       : ${new Date().toISOString()}`,
        '',
        'Notice: Replace this sample release artifact by uploading your authorized',
        'production .apk file or setting a hosted HTTPS APK URL in the Admin Console.',
      ].join('\n');

      res.send(Buffer.from(manifestPayload, 'utf8'));
    } catch (error) {
      console.error('Download stream error:', error);
      res.status(500).json({ error: 'Download stream failed.' });
    }
  });

  // =========================================================================
  // UPI ₹199 PER-APK QR PAYMENT & PROOF SUBMISSION ROUTES
  // =========================================================================

  app.get('/api/payments/config', async (req: Request, res: Response) => {
    try {
      let appName: string | undefined;
      const appIdParam = Number(req.query['appId']);
      if (Number.isInteger(appIdParam) && appIdParam > 0) {
        const appRows = await db
          .select({ name: apps.name })
          .from(apps)
          .where(eq(apps.id, appIdParam))
          .limit(1);
        appName = appRows[0]?.name;
      }

      const uniqueCode = generateQrUniqueCode();
      const upiUri = buildUpiUri(appName, uniqueCode);
      const qrDataUrl = await QRCode.toDataURL(upiUri, {
        width: 320,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0B1224',
          light: '#FFFFFF',
        },
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        upiId: MERCHANT_UPI_ID,
        payeeName: MERCHANT_PAYEE_NAME,
        amountInr: APK_PRICE_INR,
        currency: 'INR',
        uniqueCode,
        upiUri,
        qrDataUrl,
      });
    } catch (error) {
      console.error('UPI QR generation error:', error);
      res.status(500).json({ error: 'Unable to load UPI QR configuration.' });
    }
  });

  app.post(
    '/api/payments/submit-upi',
    paymentLimiter,
    optionalAuth,
    paymentProofUpload.single('screenshot'),
    async (req: AuthRequest, res: Response) => {
      try {
        const parsed = submitUpiSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error:
              parsed.error.issues[0]?.message ||
              'Please select an APK and submit your UTR or payment screenshot.',
          });
          return;
        }

        const rawMobile = (parsed.data.payerMobile || '').trim();
        const normalizedMobile = rawMobile ? normalizeMobile(rawMobile) : '';
        if (normalizedMobile && !/^[6-9]\d{9}$/.test(normalizedMobile)) {
          res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
          return;
        }

        const rawUtr = (parsed.data.utrNumber || '').trim().toUpperCase();
        const screenshotFile = req.file;

        if (!rawUtr && !screenshotFile) {
          res.status(400).json({
            error: 'Please enter your UTR / Transaction Reference Number or upload your payment screenshot.',
          });
          return;
        }

        if (rawUtr && !/^[A-Z0-9]{8,30}$/.test(rawUtr)) {
          res.status(400).json({
            error: 'UTR / Reference Number must be 8 to 30 alphanumeric characters (e.g. 12-digit UPI UTR).',
          });
          return;
        }

        // Validate screenshot magic bytes if provided
        let storedScreenshotKey: string | null = null;
        if (screenshotFile) {
          const detectedMime = detectImageMimeFromBytes(screenshotFile.buffer);
          if (!detectedMime) {
            res.status(400).json({
              error: 'Uploaded screenshot must be a valid PNG, JPG, or WebP image.',
            });
            return;
          }

          if (IS_VERCEL) {
            storedScreenshotKey = `data:${detectedMime};base64,${screenshotFile.buffer.toString('base64')}`;
          } else {
            ensureWritableDir(PRIVATE_PROOF_DIR);
            const filename = `proof_${crypto.randomUUID()}${mimeToExt(detectedMime)}`;
            const targetPath = path.resolve(PRIVATE_PROOF_DIR, filename);
            if (!targetPath.startsWith(PRIVATE_PROOF_DIR + path.sep)) {
              res.status(400).json({ error: 'Invalid upload path.' });
              return;
            }
            fs.writeFileSync(targetPath, screenshotFile.buffer);
            storedScreenshotKey = filename;
          }
        }

        // Verify selected APK exists
        const appRows = await db
          .select()
          .from(apps)
          .where(
            and(
              eq(apps.id, parsed.data.appId),
              eq(apps.isPublished, true),
              eq(apps.isAuthorized, true),
            ),
          )
          .limit(1);
        const appRow = appRows[0];
        if (!appRow) {
          res.status(404).json({ error: 'Selected APK panel was not found.' });
          return;
        }

        // Prevent reusing an already pending or approved UTR
        if (rawUtr) {
          const dupUtr = await db
            .select({ id: upiPayments.id })
            .from(upiPayments)
            .where(and(eq(upiPayments.utrNumber, rawUtr), ne(upiPayments.status, 'rejected')))
            .limit(1);
          if (dupUtr.length > 0) {
            res.status(409).json({
              error: 'This UTR number has already been submitted. Wait for admin verification or check your downloads.',
            });
            return;
          }
        }

        const resolvedPayerName =
          (parsed.data.payerName || '').trim() ||
          req.dbUser?.fullName ||
          (rawUtr ? `UPI Buyer (${rawUtr.slice(-4)})` : 'UPI Buyer');

        let account: typeof users.$inferSelect | undefined;
        if (req.dbUser && req.dbUser.role !== 'admin') {
          const rows = await db
            .select()
            .from(users)
            .where(eq(users.id, req.dbUser.id))
            .limit(1);
          account = rows[0];
        }

        if (!account && normalizedMobile) {
          const existingByMobile = await db
            .select()
            .from(users)
            .where(eq(users.mobile, normalizedMobile))
            .limit(1);
          account = existingByMobile[0];
        }

        if (!account) {
          const insertedUser = await db
            .insert(users)
            .values({
              uid: `guest_${crypto.randomUUID()}`,
              fullName: resolvedPayerName,
              mobile: normalizedMobile || null,
              role: 'user',
            })
            .returning();
          account = insertedUser[0];
        } else if (!account.mobile && normalizedMobile) {
          const mobileInUse = await db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.mobile, normalizedMobile))
            .limit(1);
          if (mobileInUse.length === 0) {
            const updated = await db
              .update(users)
              .set({ mobile: normalizedMobile })
              .where(eq(users.id, account.id))
              .returning();
            if (updated[0]) account = updated[0];
          }
        }

        if (await userHasAppAccess(account, appRow.id)) {
          res.status(409).json({
            error: `You already have ${appRow.name} APK unlocked.`,
          });
          return;
        }

        const inserted = await db
          .insert(upiPayments)
          .values({
            userId: account.id,
            appId: appRow.id,
            appNameSnapshot: appRow.name,
            payerName: resolvedPayerName,
            payerMobile: normalizedMobile || account.mobile || 'UPI Direct',
            upiId: MERCHANT_UPI_ID,
            utrNumber: rawUtr || null,
            screenshotKey: storedScreenshotKey,
            screenshotOriginalName: screenshotFile ? screenshotFile.originalname : null,
            amountInr: APK_PRICE_INR,
            currency: 'INR',
            status: 'pending',
          })
          .returning();

        const p = inserted[0];
        const access = await getUserAccessSummary(account.id);
        const safeUser = {
          ...toSafeUser(account),
          unlockedAppIds: access.unlockedAppIds,
          pendingAppIds: access.pendingAppIds,
        };
        const token =
          account.role === 'admin'
            ? undefined
            : signSessionToken({
                sub: safeUser.id,
                role: safeUser.role,
                mobile: safeUser.mobile,
              });

        res.status(201).json({
          token,
          user: account.role === 'admin' ? undefined : safeUser,
          payment: {
            id: p.id,
            appId: p.appId,
            appName: p.appNameSnapshot,
            payerName: p.payerName,
            payerMobile: p.payerMobile,
            upiId: p.upiId,
            utrNumber: p.utrNumber,
            hasScreenshot: Boolean(p.screenshotKey),
            screenshotOriginalName: p.screenshotOriginalName,
            amountInr: p.amountInr,
            currency: p.currency,
            status: p.status,
            adminNote: p.adminNote,
            createdAt: p.createdAt,
            verifiedAt: p.verifiedAt,
          },
          message: `Payment proof for ${appRow.name} submitted! Once verified by admin, ${appRow.name} APK will unlock.`,
        });
      } catch (error) {
        console.error('Submit UPI proof error:', error);
        res.status(500).json({ error: 'Unable to submit payment proof right now.' });
      }
    },
  );

  // =========================================================================
  // ADMIN AUTH & BOOTSTRAP ROUTES
  // =========================================================================

  app.get('/api/admin/bootstrap-status', async (_req: Request, res: Response) => {
    try {
      const hasEnvPasscode = Boolean(process.env['ADMIN_PASSCODE']?.trim());
      const existingAdmins = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, 'admin'), isNotNull(users.passwordHash)))
        .limit(1);

      const hasAdminAccount = existingAdmins.length > 0;
      res.json({
        hasEnvPasscode,
        hasAdminAccount,
        needsBootstrap: !hasEnvPasscode && !hasAdminAccount,
      });
    } catch (error) {
      console.error('Bootstrap status error:', error);
      res.status(500).json({ error: 'Unable to check admin status.' });
    }
  });

  app.post('/api/admin/bootstrap', authLimiter, async (req: Request, res: Response) => {
    try {
      if (process.env['ADMIN_PASSCODE']?.trim()) {
        res
          .status(403)
          .json({ error: 'Admin passcode is configured via environment secrets. Use Admin Login.' });
        return;
      }

      const existingAdmins = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, 'admin'), isNotNull(users.passwordHash)))
        .limit(1);

      if (existingAdmins.length > 0) {
        res.status(403).json({ error: 'Admin account has already been claimed. Please log in.' });
        return;
      }

      const parsed = adminBootstrapSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid admin setup data' });
        return;
      }

      const normalizedMobile = normalizeMobile(parsed.data.mobile);
      if (!/^[6-9]\d{9}$/.test(normalizedMobile)) {
        res.status(400).json({ error: 'Enter a valid 10-digit admin mobile number.' });
        return;
      }

      const passwordHash = hashPassword(parsed.data.password);

      const existingUser = await db
        .select()
        .from(users)
        .where(eq(users.mobile, normalizedMobile))
        .limit(1);

      let adminRow: typeof users.$inferSelect;
      if (existingUser[0]) {
        const updated = await db
          .update(users)
          .set({
            fullName: parsed.data.fullName,
            passwordHash,
            role: 'admin',
            hasLifetimeAccess: true,
            membershipStatus: 'lifetime',
            purchasedAt: existingUser[0].purchasedAt || new Date(),
          })
          .where(eq(users.id, existingUser[0].id))
          .returning();
        adminRow = updated[0];
      } else {
        const inserted = await db
          .insert(users)
          .values({
            fullName: parsed.data.fullName,
            mobile: normalizedMobile,
            passwordHash,
            role: 'admin',
            hasLifetimeAccess: true,
            membershipStatus: 'lifetime',
            purchasedAt: new Date(),
          })
          .returning();
        adminRow = inserted[0];
      }

      const safeUser = toSafeUser(adminRow);
      const token = signSessionToken({
        sub: safeUser.id,
        role: safeUser.role,
        mobile: safeUser.mobile,
      });

      res.status(201).json({ token, user: safeUser });
    } catch (error) {
      console.error('Admin bootstrap error:', error);
      res.status(500).json({ error: 'Unable to complete first-run admin setup.' });
    }
  });

  app.post('/api/admin/login', authLimiter, async (req: Request, res: Response) => {
    try {
      const parsed = adminLoginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid admin login credentials.' });
        return;
      }

      if (parsed.data.mode === 'passcode') {
        const envPasscode = process.env['ADMIN_PASSCODE']?.trim();
        if (!envPasscode) {
          res.status(400).json({ error: 'Environment admin passcode is not configured.' });
          return;
        }
        if (!safeCompareStrings(parsed.data.passcode, envPasscode)) {
          res.status(401).json({ error: 'Invalid admin passcode.' });
          return;
        }

        const existingAdmin = await db
          .select()
          .from(users)
          .where(eq(users.role, 'admin'))
          .limit(1);

        let adminUser = existingAdmin[0];
        if (!adminUser) {
          const inserted = await db
            .insert(users)
            .values({
              fullName: 'CHANDAN PANNEL STORE Administrator',
              role: 'admin',
              hasLifetimeAccess: true,
              membershipStatus: 'lifetime',
              purchasedAt: new Date(),
            })
            .returning();
          adminUser = inserted[0];
        }

        const safeUser = toSafeUser(adminUser);
        const token = signSessionToken({
          sub: safeUser.id,
          role: 'admin',
          mobile: safeUser.mobile,
        });
        res.json({ token, user: safeUser });
        return;
      }

      const normalizedMobile = normalizeMobile(parsed.data.mobile);
      const rows = await db
        .select()
        .from(users)
        .where(and(eq(users.mobile, normalizedMobile), eq(users.role, 'admin')))
        .limit(1);

      const adminRow = rows[0];
      if (!adminRow || !adminRow.passwordHash || !verifyPassword(parsed.data.password, adminRow.passwordHash)) {
        res.status(401).json({ error: 'Invalid administrator mobile number or password.' });
        return;
      }

      const safeUser = toSafeUser(adminRow);
      const token = signSessionToken({
        sub: safeUser.id,
        role: safeUser.role,
        mobile: safeUser.mobile,
      });
      res.json({ token, user: safeUser });
    } catch (error) {
      console.error('Admin login error:', error);
      res.status(500).json({ error: 'Unable to authenticate administrator.' });
    }
  });

  // =========================================================================
  // PROTECTED ADMIN PANEL MANAGEMENT & UPI VERIFICATION ROUTES
  // =========================================================================

  app.get('/api/admin/overview', requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      await ensureSampleAppsSeeded();

      const [allApps, allUsers, allUpiPayments, allDownloads, allUnlocks] = await Promise.all([
        db.select().from(apps).orderBy(desc(apps.downloadCount)),
        db.select().from(users),
        db.select().from(upiPayments),
        db.select().from(downloads).orderBy(desc(downloads.downloadedAt)).limit(50),
        db.select({ userId: userAppUnlocks.userId }).from(userAppUnlocks),
      ]);

      const pendingPayments = allUpiPayments.filter((p) => p.status === 'pending');
      const approvedPayments = allUpiPayments.filter((p) => p.status === 'approved');
      const rejectedPayments = allUpiPayments.filter((p) => p.status === 'rejected');
      const totalRevenueInr = approvedPayments.reduce((sum, p) => sum + p.amountInr, 0);
      const unlockedUserIds = new Set<number>(allUnlocks.map((u) => u.userId));
      const lifetimeUsers = allUsers.filter(
        (u) =>
          (u.hasLifetimeAccess && u.membershipStatus === 'lifetime') || unlockedUserIds.has(u.id),
      ).length;
      const totalDownloads = allApps.reduce((sum, a) => sum + a.downloadCount, 0);

      res.json({
        stats: {
          totalApps: allApps.length,
          publishedApps: allApps.filter((a) => a.isPublished).length,
          totalUsers: allUsers.length,
          lifetimeUsers,
          pendingPayments: pendingPayments.length,
          approvedPayments: approvedPayments.length,
          rejectedPayments: rejectedPayments.length,
          totalRevenueInr,
          totalDownloads,
        },
        topApps: allApps.slice(0, 6).map((a) => ({
          id: a.id,
          name: a.name,
          category: a.category,
          downloadCount: a.downloadCount,
          isPublished: a.isPublished,
        })),
        recentDownloads: allDownloads.slice(0, 10),
      });
    } catch (error) {
      console.error('Admin overview error:', error);
      res.status(500).json({ error: 'Unable to load admin overview.' });
    }
  });

  app.get('/api/admin/apps', requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      await ensureSampleAppsSeeded();
      const rows = await db.select().from(apps).orderBy(apps.id);
      res.json({ apps: rows.map((r) => toPublicAppDto(r, true)) });
    } catch (error) {
      console.error('Admin list apps error:', error);
      res.status(500).json({ error: 'Unable to fetch apps.' });
    }
  });

  app.post(
    '/api/admin/apps',
    requireAdmin,
    adminAssetUpload.fields([
      { name: 'logo', maxCount: 1 },
      { name: 'apk', maxCount: 1 },
    ]),
    async (req: AuthRequest, res: Response) => {
      try {
        const parsed = appUpsertSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid app details.' });
          return;
        }

        const files = req.files as Record<string, Express.Multer.File[]> | undefined;
        const logoFile = files?.['logo']?.[0];
        const apkFile = files?.['apk']?.[0];

        let logoUrl = parsed.data.logoUrl || null;
        if (logoFile) {
          if (logoFile.size > 2 * 1024 * 1024) {
            res.status(400).json({ error: 'Logo image must be 2 MB or smaller.' });
            return;
          }
          const detectedMime = detectImageMimeFromBytes(logoFile.buffer);
          if (!detectedMime) {
            res.status(400).json({ error: 'Logo must be a valid PNG, JPG, or WebP image.' });
            return;
          }
          if (IS_VERCEL) {
            logoUrl = `data:${detectedMime};base64,${logoFile.buffer.toString('base64')}`;
          } else {
            ensureWritableDir(PUBLIC_LOGO_DIR);
            const filename = `${crypto.randomUUID()}${mimeToExt(detectedMime)}`;
            const targetPath = path.resolve(PUBLIC_LOGO_DIR, filename);
            if (!targetPath.startsWith(PUBLIC_LOGO_DIR + path.sep)) {
              res.status(400).json({ error: 'Invalid logo path.' });
              return;
            }
            fs.writeFileSync(targetPath, logoFile.buffer);
            logoUrl = `/api/uploads/logos/${filename}`;
          }
        } else if (!isValidSafeUrl(logoUrl)) {
          res.status(400).json({ error: 'Logo URL must be a valid HTTP(S) or local asset path.' });
          return;
        }

        let apkStorageKey: string | null = null;
        let apkOriginalName: string | null = null;
        let fileSizeLabel = parsed.data.fileSizeLabel || '14.0 MB';

        const hostedApkUrl = (parsed.data.apkDownloadUrl || '').trim();
        if (apkFile) {
          if (IS_VERCEL) {
            if (apkFile.size > 3.5 * 1024 * 1024) {
              res.status(400).json({
                error:
                  'On Vercel serverless, direct APK upload is limited to 3.5 MB. For larger APKs, paste a Hosted APK HTTPS URL instead.',
              });
              return;
            }
            const dbKey = `apk_blob_${crypto.randomUUID()}`;
            await db.insert(appSettings).values({
              key: dbKey,
              value: apkFile.buffer.toString('base64'),
            });
            apkStorageKey = `db:${dbKey}`;
          } else {
            ensureWritableDir(PRIVATE_APK_DIR);
            const filename = `${crypto.randomUUID()}.apk`;
            const targetPath = path.resolve(PRIVATE_APK_DIR, filename);
            if (!targetPath.startsWith(PRIVATE_APK_DIR + path.sep)) {
              res.status(400).json({ error: 'Invalid APK path.' });
              return;
            }
            fs.writeFileSync(targetPath, apkFile.buffer);
            apkStorageKey = filename;
          }
          apkOriginalName = apkFile.originalname;
          fileSizeLabel = formatBytes(apkFile.size);
        } else if (hostedApkUrl) {
          if (!isValidHttpsUrl(hostedApkUrl)) {
            res.status(400).json({
              error: 'Hosted APK URL must be a valid public HTTPS link.',
            });
            return;
          }
          apkStorageKey = hostedApkUrl;
          apkOriginalName = path.basename(new URL(hostedApkUrl).pathname) || `${slugify(parsed.data.name)}.apk`;
        }

        const highlightsList = parsed.data.highlights
          ? parsed.data.highlights
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean)
              .slice(0, 8)
          : ['Authorized distribution package verified by admin'];

        const inserted = await db
          .insert(apps)
          .values({
            slug: slugify(parsed.data.name),
            name: parsed.data.name,
            category: parsed.data.category,
            shortDescription: parsed.data.shortDescription,
            fullDescription: parsed.data.fullDescription,
            version: parsed.data.version,
            fileSizeLabel,
            logoUrl,
            apkStorageKey,
            apkOriginalName,
            isPublished: parseBoolField(parsed.data.isPublished, true),
            isAuthorized: parseBoolField(parsed.data.isAuthorized, true),
            highlights: JSON.stringify(highlightsList),
          })
          .returning();

        res.status(201).json({ app: toPublicAppDto(inserted[0], true) });
      } catch (error) {
        console.error('Admin create app error:', error);
        res.status(500).json({ error: 'Unable to create app panel.' });
      }
    },
  );

  app.put(
    '/api/admin/apps/:id',
    requireAdmin,
    adminAssetUpload.fields([
      { name: 'logo', maxCount: 1 },
      { name: 'apk', maxCount: 1 },
    ]),
    async (req: AuthRequest, res: Response) => {
      try {
        const appId = Number(req.params['id']);
        if (!Number.isInteger(appId) || appId <= 0) {
          res.status(400).json({ error: 'Invalid app ID.' });
          return;
        }

        const existingRows = await db.select().from(apps).where(eq(apps.id, appId)).limit(1);
        const existing = existingRows[0];
        if (!existing) {
          res.status(404).json({ error: 'App not found.' });
          return;
        }

        const parsed = appUpsertSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid app details.' });
          return;
        }

        const files = req.files as Record<string, Express.Multer.File[]> | undefined;
        const logoFile = files?.['logo']?.[0];
        const apkFile = files?.['apk']?.[0];

        let logoUrl = existing.logoUrl;
        if (logoFile) {
          if (logoFile.size > 2 * 1024 * 1024) {
            res.status(400).json({ error: 'Logo image must be 2 MB or smaller.' });
            return;
          }
          const detectedMime = detectImageMimeFromBytes(logoFile.buffer);
          if (!detectedMime) {
            res.status(400).json({ error: 'Logo must be a valid PNG, JPG, or WebP image.' });
            return;
          }
          if (IS_VERCEL) {
            logoUrl = `data:${detectedMime};base64,${logoFile.buffer.toString('base64')}`;
          } else {
            ensureWritableDir(PUBLIC_LOGO_DIR);
            const filename = `${crypto.randomUUID()}${mimeToExt(detectedMime)}`;
            const targetPath = path.resolve(PUBLIC_LOGO_DIR, filename);
            if (!targetPath.startsWith(PUBLIC_LOGO_DIR + path.sep)) {
              res.status(400).json({ error: 'Invalid logo path.' });
              return;
            }
            fs.writeFileSync(targetPath, logoFile.buffer);
            logoUrl = `/api/uploads/logos/${filename}`;
          }
        } else if (parsed.data.logoUrl !== undefined) {
          if (!isValidSafeUrl(parsed.data.logoUrl)) {
            res.status(400).json({ error: 'Logo URL is invalid.' });
            return;
          }
          logoUrl = parsed.data.logoUrl || null;
        }

        let apkStorageKey = existing.apkStorageKey;
        let apkOriginalName = existing.apkOriginalName;
        let fileSizeLabel = parsed.data.fileSizeLabel || existing.fileSizeLabel;

        const hostedApkUrl =
          parsed.data.apkDownloadUrl !== undefined ? parsed.data.apkDownloadUrl.trim() : undefined;

        if (apkFile) {
          if (IS_VERCEL) {
            if (apkFile.size > 3.5 * 1024 * 1024) {
              res.status(400).json({
                error:
                  'On Vercel serverless, direct APK upload is limited to 3.5 MB. For larger APKs, paste a Hosted APK HTTPS URL instead.',
              });
              return;
            }
            await cleanupStoredApk(existing.apkStorageKey);
            const dbKey = `apk_blob_${crypto.randomUUID()}`;
            await db.insert(appSettings).values({
              key: dbKey,
              value: apkFile.buffer.toString('base64'),
            });
            apkStorageKey = `db:${dbKey}`;
          } else {
            await cleanupStoredApk(existing.apkStorageKey);
            ensureWritableDir(PRIVATE_APK_DIR);
            const filename = `${crypto.randomUUID()}.apk`;
            const targetPath = path.resolve(PRIVATE_APK_DIR, filename);
            if (!targetPath.startsWith(PRIVATE_APK_DIR + path.sep)) {
              res.status(400).json({ error: 'Invalid APK path.' });
              return;
            }
            fs.writeFileSync(targetPath, apkFile.buffer);
            apkStorageKey = filename;
          }
          apkOriginalName = apkFile.originalname;
          fileSizeLabel = formatBytes(apkFile.size);
        } else if (hostedApkUrl !== undefined) {
          if (hostedApkUrl) {
            if (!isValidHttpsUrl(hostedApkUrl)) {
              res.status(400).json({
                error: 'Hosted APK URL must be a valid public HTTPS link.',
              });
              return;
            }
            if (existing.apkStorageKey !== hostedApkUrl) {
              await cleanupStoredApk(existing.apkStorageKey);
            }
            apkStorageKey = hostedApkUrl;
            apkOriginalName =
              path.basename(new URL(hostedApkUrl).pathname) || `${existing.slug}.apk`;
          } else if (existing.apkStorageKey?.startsWith('https://')) {
            apkStorageKey = null;
            apkOriginalName = null;
          }
        }

        const highlightsList =
          parsed.data.highlights !== undefined
            ? parsed.data.highlights
                .split('\n')
                .map((l) => l.trim())
                .filter(Boolean)
                .slice(0, 8)
            : safeJsonParseArray(existing.highlights);

        const updated = await db
          .update(apps)
          .set({
            name: parsed.data.name,
            category: parsed.data.category,
            shortDescription: parsed.data.shortDescription,
            fullDescription: parsed.data.fullDescription,
            version: parsed.data.version,
            fileSizeLabel,
            logoUrl,
            apkStorageKey,
            apkOriginalName,
            isPublished: parseBoolField(parsed.data.isPublished, existing.isPublished),
            isAuthorized: parseBoolField(parsed.data.isAuthorized, existing.isAuthorized),
            highlights: JSON.stringify(highlightsList),
            updatedAt: new Date(),
          })
          .where(eq(apps.id, appId))
          .returning();

        res.json({ app: toPublicAppDto(updated[0], true) });
      } catch (error) {
        console.error('Admin update app error:', error);
        res.status(500).json({ error: 'Unable to update app panel.' });
      }
    },
  );

  app.patch('/api/admin/apps/:id/publish', requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const appId = Number(req.params['id']);
      if (!Number.isInteger(appId) || appId <= 0) {
        res.status(400).json({ error: 'Invalid app ID.' });
        return;
      }

      const isPublished = Boolean(req.body?.isPublished);
      const updated = await db
        .update(apps)
        .set({ isPublished, updatedAt: new Date() })
        .where(eq(apps.id, appId))
        .returning();

      if (!updated[0]) {
        res.status(404).json({ error: 'App not found.' });
        return;
      }

      res.json({ app: toPublicAppDto(updated[0], true) });
    } catch (error) {
      console.error('Toggle publish error:', error);
      res.status(500).json({ error: 'Unable to change publish state.' });
    }
  });

  app.delete('/api/admin/apps/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const appId = Number(req.params['id']);
      if (!Number.isInteger(appId) || appId <= 0) {
        res.status(400).json({ error: 'Invalid app ID.' });
        return;
      }

      const deleted = await db.delete(apps).where(eq(apps.id, appId)).returning();
      if (!deleted[0]) {
        res.status(404).json({ error: 'App not found.' });
        return;
      }

      await cleanupStoredApk(deleted[0].apkStorageKey);

      res.json({ deleted: true, id: appId });
    } catch (error) {
      console.error('Delete app error:', error);
      res.status(500).json({ error: 'Unable to delete app.' });
    }
  });

  app.get('/api/admin/users', requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const [allUsers, dlCounts, unlockRows] = await Promise.all([
        db.select().from(users).orderBy(desc(users.createdAt)).limit(200),
        db
          .select({
            userId: downloads.userId,
            count: sql<number>`count(*)::int`,
          })
          .from(downloads)
          .groupBy(downloads.userId),
        db
          .select({
            userId: userAppUnlocks.userId,
            appId: userAppUnlocks.appId,
            appName: apps.name,
          })
          .from(userAppUnlocks)
          .innerJoin(apps, eq(userAppUnlocks.appId, apps.id)),
      ]);

      const dlMap = new Map(dlCounts.map((d) => [d.userId, d.count]));
      const unlocksByUser = new Map<number, { ids: number[]; names: string[] }>();
      for (const row of unlockRows) {
        const entry = unlocksByUser.get(row.userId) ?? { ids: [], names: [] };
        entry.ids.push(row.appId);
        entry.names.push(row.appName);
        unlocksByUser.set(row.userId, entry);
      }

      res.json({
        users: allUsers.map((u) => {
          const unlocked = unlocksByUser.get(u.id) ?? { ids: [], names: [] };
          return {
            ...toSafeUser(u),
            downloadCount: dlMap.get(u.id) || 0,
            unlockedAppIds: unlocked.ids,
            unlockedAppCount: unlocked.ids.length,
            unlockedAppNames: unlocked.names,
          };
        }),
      });
    } catch (error) {
      console.error('Admin users error:', error);
      res.status(500).json({ error: 'Unable to fetch users.' });
    }
  });

  app.patch('/api/admin/users/:id/access', requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const userId = Number(req.params['id']);
      if (!Number.isInteger(userId) || userId <= 0) {
        res.status(400).json({ error: 'Invalid user ID.' });
        return;
      }

      const grant = Boolean(req.body?.hasLifetimeAccess);
      const updated = await db.transaction(async (tx) => {
        if (!grant) {
          await tx.delete(userAppUnlocks).where(eq(userAppUnlocks.userId, userId));
        }
        return tx
          .update(users)
          .set({
            hasLifetimeAccess: grant,
            membershipStatus: grant ? 'lifetime' : 'revoked',
            purchasedAt: grant ? new Date() : null,
          })
          .where(eq(users.id, userId))
          .returning();
      });

      if (!updated[0]) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }

      res.json({ user: toSafeUser(updated[0]) });
    } catch (error) {
      console.error('Manage user access error:', error);
      res.status(500).json({ error: 'Unable to update user access.' });
    }
  });

  app.get('/api/admin/payments', requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select({
          id: upiPayments.id,
          userId: upiPayments.userId,
          userName: users.fullName,
          userEmail: users.email,
          appId: upiPayments.appId,
          appNameSnapshot: upiPayments.appNameSnapshot,
          payerName: upiPayments.payerName,
          payerMobile: upiPayments.payerMobile,
          upiId: upiPayments.upiId,
          utrNumber: upiPayments.utrNumber,
          screenshotKey: upiPayments.screenshotKey,
          screenshotOriginalName: upiPayments.screenshotOriginalName,
          amountInr: upiPayments.amountInr,
          currency: upiPayments.currency,
          status: upiPayments.status,
          adminNote: upiPayments.adminNote,
          createdAt: upiPayments.createdAt,
          verifiedAt: upiPayments.verifiedAt,
        })
        .from(upiPayments)
        .innerJoin(users, eq(upiPayments.userId, users.id))
        .orderBy(desc(upiPayments.createdAt))
        .limit(200);

      res.json({
        payments: rows.map((r) => ({
          id: r.id,
          userId: r.userId,
          userName: r.userName,
          userEmail: r.userEmail,
          appId: r.appId,
          appName: r.appNameSnapshot,
          payerName: r.payerName,
          payerMobile: r.payerMobile,
          upiId: r.upiId,
          utrNumber: r.utrNumber,
          hasScreenshot: Boolean(r.screenshotKey),
          screenshotOriginalName: r.screenshotOriginalName,
          amountInr: r.amountInr,
          currency: r.currency,
          status: r.status,
          adminNote: r.adminNote,
          createdAt: r.createdAt,
          verifiedAt: r.verifiedAt,
        })),
      });
    } catch (error) {
      console.error('Admin payments error:', error);
      res.status(500).json({ error: 'Unable to load UPI payment submissions.' });
    }
  });

  // Protected Admin-only screenshot viewer for private payment proofs
  app.get(
    '/api/admin/payments/:id/screenshot',
    requireAdmin,
    async (req: AuthRequest, res: Response) => {
      try {
        const paymentId = Number(req.params['id']);
        if (!Number.isInteger(paymentId) || paymentId <= 0) {
          res.status(400).json({ error: 'Invalid payment ID.' });
          return;
        }

        const rows = await db
          .select({ screenshotKey: upiPayments.screenshotKey })
          .from(upiPayments)
          .where(eq(upiPayments.id, paymentId))
          .limit(1);

        const key = rows[0]?.screenshotKey;
        if (!key) {
          res.status(404).json({ error: 'No screenshot uploaded for this payment.' });
          return;
        }

        // Database-persisted image (Vercel serverless mode)
        if (key.startsWith('data:image/')) {
          const parsedImg = parseValidatedImageDataUrl(key);
          if (!parsedImg) {
            res.status(404).json({ error: 'Stored screenshot format is invalid.' });
            return;
          }
          res.setHeader('Content-Type', parsedImg.mime);
          res.setHeader('Cache-Control', 'private, max-age=300');
          res.send(parsedImg.buffer);
          return;
        }

        // Disk-backed image (AI Studio / Render / Railway / VPS)
        const safeKey = path.basename(key);
        const resolved = path.resolve(PRIVATE_PROOF_DIR, safeKey);
        if (!resolved.startsWith(PRIVATE_PROOF_DIR + path.sep) || !fs.existsSync(resolved)) {
          res.status(404).json({ error: 'Payment screenshot file not found.' });
          return;
        }

        res.setHeader('Cache-Control', 'private, max-age=300');
        res.sendFile(resolved);
      } catch (error) {
        console.error('Screenshot fetch error:', error);
        res.status(500).json({ error: 'Unable to load payment screenshot.' });
      }
    },
  );

  // Admin approve or reject UPI payment submission
  app.patch(
    '/api/admin/payments/:id/review',
    requireAdmin,
    async (req: AuthRequest, res: Response) => {
      try {
        const paymentId = Number(req.params['id']);
        if (!Number.isInteger(paymentId) || paymentId <= 0) {
          res.status(400).json({ error: 'Invalid payment ID.' });
          return;
        }

        const parsed = reviewPaymentSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid review decision.' });
          return;
        }

        const rows = await db
          .select()
          .from(upiPayments)
          .where(eq(upiPayments.id, paymentId))
          .limit(1);
        const paymentRow = rows[0];
        if (!paymentRow) {
          res.status(404).json({ error: 'Payment submission not found.' });
          return;
        }

        const now = new Date();
        await db.transaction(async (tx) => {
          await tx
            .update(upiPayments)
            .set({
              status: parsed.data.decision,
              adminNote:
                parsed.data.adminNote ||
                (parsed.data.decision === 'approved'
                  ? `UPI ₹199 verified for ${paymentRow.appNameSnapshot || 'APK'}`
                  : 'Payment could not be verified. Please check UTR/screenshot and resubmit.'),
              reviewedByAdminId: req.dbUser!.id,
              verifiedAt: parsed.data.decision === 'approved' ? now : null,
            })
            .where(eq(upiPayments.id, paymentRow.id));

          if (parsed.data.decision === 'approved') {
            if (paymentRow.appId) {
              await tx
                .insert(userAppUnlocks)
                .values({
                  userId: paymentRow.userId,
                  appId: paymentRow.appId,
                  paymentId: paymentRow.id,
                  grantedByAdminId: req.dbUser!.id,
                  unlockedAt: now,
                })
                .onConflictDoNothing();
              await tx
                .update(users)
                .set({ purchasedAt: now })
                .where(eq(users.id, paymentRow.userId));
            } else {
              await tx
                .update(users)
                .set({
                  hasLifetimeAccess: true,
                  membershipStatus: 'lifetime',
                  purchasedAt: now,
                })
                .where(eq(users.id, paymentRow.userId));
            }
          }
        });

        res.json({
          reviewed: true,
          id: paymentRow.id,
          status: parsed.data.decision,
        });
      } catch (error) {
        console.error('Review payment error:', error);
        res.status(500).json({ error: 'Unable to review payment submission.' });
      }
    },
  );

  app.get('/api/admin/downloads', requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const recent = await db
        .select({
          id: downloads.id,
          appId: downloads.appId,
          appName: downloads.appNameSnapshot,
          appVersion: downloads.appVersionSnapshot,
          userId: downloads.userId,
          userName: users.fullName,
          userMobile: users.mobile,
          downloadedAt: downloads.downloadedAt,
        })
        .from(downloads)
        .innerJoin(users, eq(downloads.userId, users.id))
        .orderBy(desc(downloads.downloadedAt))
        .limit(100);

      const perApp = await db
        .select({
          id: apps.id,
          name: apps.name,
          category: apps.category,
          version: apps.version,
          downloadCount: apps.downloadCount,
          isPublished: apps.isPublished,
        })
        .from(apps)
        .orderBy(desc(apps.downloadCount));

      res.json({ recent, perApp });
    } catch (error) {
      console.error('Admin downloads error:', error);
      res.status(500).json({ error: 'Unable to load download statistics.' });
    }
  });

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    res.status(400).json({ error: message });
  });

  return app;
}
