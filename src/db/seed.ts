import { eq } from 'drizzle-orm';
import { db, pool } from './index.ts';
import { apps, appSettings } from './schema.ts';

const SAMPLE_APPS = [
  {
    slug: 'rush-pay',
    name: 'Rush Pay',
    category: 'Payment Panels',
    shortDescription:
      'High-speed merchant payout and instant settlement panel engineered for streamlined daily operations.',
    fullDescription:
      'Rush Pay delivers an authorized operator dashboard for fast payment tracking, automated settlement batching, real-time transaction status visibility, and clean daily reconciliation exports.',
    version: '4.2.1',
    fileSizeLabel: '18.6 MB',
    logoUrl: '/src/assets/images/logo_rush_pay_1796949018286.jpg',
    isPublished: true,
    isAuthorized: true,
    highlights: JSON.stringify([
      'Instant payout queue visibility with status filters',
      'Automated daily ledger summary and settlement reports',
      'Operator PIN lock and multi-device session guard',
      'Authorized Android build verified by CHANDAN PANNEL STORE',
    ]),
  },
  {
    slug: 'razy-pay',
    name: 'Razy Pay',
    category: 'Payment Panels',
    shortDescription:
      'Unified UPI collection and smart merchant clearing console with structured commission tracking.',
    fullDescription:
      'Razy Pay equips authorized partners with a unified dashboard for monitoring collections, managing sub-merchant balances, verifying UTR settlements, and downloading clean audit statements.',
    version: '3.8.0',
    fileSizeLabel: '16.4 MB',
    logoUrl: '/src/assets/images/logo_razy_pay_1796949018703.jpg',
    isPublished: true,
    isAuthorized: true,
    highlights: JSON.stringify([
      'Real-time UPI and IMPS clearing ledger views',
      'Structured sub-account balance tracking',
      'Low-bandwidth Android runtime built for field ops',
      'Authorized Android build verified by CHANDAN PANNEL STORE',
    ]),
  },
  {
    slug: 'other-app-panel-1',
    name: 'Other App Panel 1',
    category: 'Merchant Tools',
    shortDescription:
      'Editable merchant vault panel for treasury reconciliation, balance controls, and shift handovers.',
    fullDescription:
      'A customizable authorized panel entry ready for your brand logo, description, and APK release package via the CHANDAN PANNEL STORE Admin Console. Pre-configured with merchant vault specifications.',
    version: '2.5.4',
    fileSizeLabel: '14.8 MB',
    logoUrl: '/src/assets/images/logo_panel_vault_1796949019000.jpg',
    isPublished: true,
    isAuthorized: true,
    highlights: JSON.stringify([
      'Role-scoped operator shift handover logs',
      'Offline-ready ledger cache with instant sync',
      'Fully editable name, icon, and APK in Admin Panel',
      'Authorized distribution package format',
    ]),
  },
  {
    slug: 'other-app-panel-2',
    name: 'Other App Panel 2',
    category: 'Analytics',
    shortDescription:
      'Editable performance insights panel with daily volume metrics, payout rates, and alert logs.',
    fullDescription:
      'A ready-to-customize analytics panel entry designed for tracking daily panel volume, settlement turnaround times, and merchant health. Replace logo and APK anytime in the Admin Console.',
    version: '2.1.0',
    fileSizeLabel: '12.9 MB',
    logoUrl: '/src/assets/images/logo_panel_pulse_1796949018276.jpg',
    isPublished: true,
    isAuthorized: true,
    highlights: JSON.stringify([
      'Daily, weekly, and monthly payout volume charts',
      'Configurable anomaly alerts for failed transfers',
      'Fully editable name, icon, and APK in Admin Panel',
      'Lightweight Android APK package',
    ]),
  },
  {
    slug: 'other-app-panel-3',
    name: 'Other App Panel 3',
    category: 'Settlement',
    shortDescription:
      'Editable partner settlement and batch routing console with automated payout schedules.',
    fullDescription:
      'A flexible authorized settlement panel slot built for batch payouts, partner commission splits, and bank verification workflows. Upload your custom APK and brand icon from the Admin Panel.',
    version: '1.9.3',
    fileSizeLabel: '15.1 MB',
    logoUrl: '/src/assets/images/logo_panel_nexus_1796949018600.jpg',
    isPublished: true,
    isAuthorized: true,
    highlights: JSON.stringify([
      'Scheduled payout batches with approval gates',
      'CSV statement export for accounting teams',
      'Fully editable name, icon, and APK in Admin Panel',
      'Signed release distribution support',
    ]),
  },
  {
    slug: 'other-app-panel-4',
    name: 'Other App Panel 4',
    category: 'Utility Panels',
    shortDescription:
      'Editable lightweight panel suite for receipt printing, quick support tickets, and operator tools.',
    fullDescription:
      'An authorized utility panel slot designed for fast merchant onboarding, thermal receipt sharing, and operator support tools. Customize every detail or upload a fresh APK directly in Admin Panel.',
    version: '1.4.2',
    fileSizeLabel: '11.3 MB',
    logoUrl: null,
    isPublished: true,
    isAuthorized: true,
    highlights: JSON.stringify([
      'Quick customer receipt generator and PDF export',
      'Compact Android footprint under 12 MB',
      'Fully editable name, icon, and APK in Admin Panel',
      'Ready for direct owner APK upload',
    ]),
  },
];

const GAME_APK_APPS = [
  {
    slug: 'free-fire',
    name: 'Free Fire',
    category: 'Game APKs',
    shortDescription:
      'Authorized Free Fire Android APK package ready for fast installation and verified per-APK download access.',
    fullDescription:
      'Free Fire APK package distributed through CHANDAN PANNEL STORE. Unlock individual download access for ₹199 via UPI QR and admin verification, or replace with your custom Android release build anytime from the Admin Console.',
    version: '1.106.1',
    fileSizeLabel: '64.5 MB',
    logoUrl: '/src/assets/images/logo_free_fire_panel_1796952563713.jpg',
    isPublished: true,
    isAuthorized: true,
    highlights: JSON.stringify([
      'Optimized Android APK package for smooth mobile performance',
      'Direct verified download link unlocked after ₹199 UPI approval',
      'Editable version, icon, and .apk binary in Admin Panel',
      'Authorized distribution entry by CHANDAN PANNEL STORE',
    ]),
  },
  {
    slug: 'bgmi',
    name: 'BGMI',
    category: 'Game APKs',
    shortDescription:
      'Authorized BGMI Android APK package engineered for quick setup and secure per-APK download delivery.',
    fullDescription:
      'BGMI APK package listed in the CHANDAN PANNEL STORE Game section. Pay ₹199 via UPI QR to unlock direct download access after admin approval, and update the APK file or metadata anytime in the Admin Console.',
    version: '3.4.0',
    fileSizeLabel: '82.0 MB',
    logoUrl: '/src/assets/images/logo_bgmi_panel_1796952564894.jpg',
    isPublished: true,
    isAuthorized: true,
    highlights: JSON.stringify([
      'High-speed direct APK package delivery for Android devices',
      'Individual ₹199 per-APK unlock verified by store admin',
      'Editable name, logo, description, and .apk binary in Admin Panel',
      'Authorized distribution entry by CHANDAN PANNEL STORE',
    ]),
  },
];

const INIT_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  uid TEXT UNIQUE,
  full_name TEXT NOT NULL,
  mobile TEXT UNIQUE,
  email TEXT,
  password_hash TEXT,
  role TEXT NOT NULL DEFAULT 'user',
  has_lifetime_access BOOLEAN NOT NULL DEFAULT FALSE,
  membership_status TEXT NOT NULL DEFAULT 'free',
  purchased_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS apps (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  short_description TEXT NOT NULL,
  full_description TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT '1.0.0',
  file_size_label TEXT NOT NULL DEFAULT '14.2 MB',
  logo_url TEXT,
  apk_storage_key TEXT,
  apk_original_name TEXT,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  is_authorized BOOLEAN NOT NULL DEFAULT TRUE,
  download_count INTEGER NOT NULL DEFAULT 0,
  highlights TEXT NOT NULL DEFAULT '[]',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS upi_payments (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  app_id INTEGER REFERENCES apps(id) ON DELETE SET NULL,
  app_name_snapshot TEXT,
  payer_name TEXT NOT NULL,
  payer_mobile TEXT NOT NULL,
  upi_id TEXT NOT NULL DEFAULT 'razypy@ptyes',
  utr_number TEXT,
  screenshot_key TEXT,
  screenshot_original_name TEXT,
  amount_inr INTEGER NOT NULL DEFAULT 199,
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'pending',
  admin_note TEXT,
  reviewed_by_admin_id INTEGER,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  verified_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_app_unlocks (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
  payment_id INTEGER REFERENCES upi_payments(id) ON DELETE SET NULL,
  granted_by_admin_id INTEGER,
  unlocked_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS user_app_unlocks_user_app_idx
  ON user_app_unlocks (user_id, app_id);

CREATE TABLE IF NOT EXISTS downloads (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
  app_name_snapshot TEXT NOT NULL,
  app_version_snapshot TEXT NOT NULL,
  ip_address TEXT,
  downloaded_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
`;

let schemaReady = false;
let schemaInFlight: Promise<void> | null = null;
let seedInFlight: Promise<void> | null = null;

export async function ensureDatabaseSchema(): Promise<void> {
  if (schemaReady) return;
  if (schemaInFlight) return schemaInFlight;

  schemaInFlight = (async () => {
    try {
      await pool.query(INIT_SCHEMA_SQL);
      schemaReady = true;
    } catch (error) {
      // On managed databases where the app role only has DML privileges (tables already pushed via Drizzle),
      // verify core tables exist before failing.
      try {
        await db.select({ id: apps.id }).from(apps).limit(1);
        schemaReady = true;
      } catch {
        throw error;
      }
    } finally {
      schemaInFlight = null;
    }
  })();

  return schemaInFlight;
}

export async function ensureSampleAppsSeeded(): Promise<void> {
  if (seedInFlight) return seedInFlight;

  seedInFlight = (async () => {
    try {
      await ensureDatabaseSchema();

      const sentinel = await db
        .select()
        .from(appSettings)
        .where(eq(appSettings.key, 'seeded_sample_apps'))
        .limit(1);

      if (sentinel.length === 0) {
        const existingApps = await db.select({ id: apps.id }).from(apps).limit(1);
        if (existingApps.length === 0) {
          for (const item of SAMPLE_APPS) {
            await db
              .insert(apps)
              .values(item)
              .onConflictDoNothing({ target: apps.slug });
          }
        }

        await db
          .insert(appSettings)
          .values({ key: 'seeded_sample_apps', value: 'true' })
          .onConflictDoNothing({ target: appSettings.key });
      }

      const gameSentinel = await db
        .select()
        .from(appSettings)
        .where(eq(appSettings.key, 'seeded_game_apks'))
        .limit(1);

      if (gameSentinel.length === 0) {
        for (const item of GAME_APK_APPS) {
          await db
            .insert(apps)
            .values(item)
            .onConflictDoNothing({ target: apps.slug });
        }

        await db
          .insert(appSettings)
          .values({ key: 'seeded_game_apks', value: 'true' })
          .onConflictDoNothing({ target: appSettings.key });
      }
    } catch (error) {
      console.error('Sample apps seed check failed:', error);
    } finally {
      seedInFlight = null;
    }
  })();

  return seedInFlight;
}
