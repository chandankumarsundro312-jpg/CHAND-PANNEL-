import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(),
  fullName: text('full_name').notNull(),
  mobile: text('mobile').unique(),
  email: text('email'),
  passwordHash: text('password_hash'),
  role: text('role').notNull().default('user'),
  hasLifetimeAccess: boolean('has_lifetime_access').notNull().default(false),
  membershipStatus: text('membership_status').notNull().default('free'),
  purchasedAt: timestamp('purchased_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const apps = pgTable('apps', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  shortDescription: text('short_description').notNull(),
  fullDescription: text('full_description').notNull(),
  version: text('version').notNull().default('1.0.0'),
  fileSizeLabel: text('file_size_label').notNull().default('14.2 MB'),
  logoUrl: text('logo_url'),
  apkStorageKey: text('apk_storage_key'),
  apkOriginalName: text('apk_original_name'),
  isPublished: boolean('is_published').notNull().default(true),
  isAuthorized: boolean('is_authorized').notNull().default(true),
  downloadCount: integer('download_count').notNull().default(0),
  highlights: text('highlights').notNull().default('[]'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const upiPayments = pgTable('upi_payments', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  appId: integer('app_id').references(() => apps.id, { onDelete: 'set null' }),
  appNameSnapshot: text('app_name_snapshot'),
  payerName: text('payer_name').notNull(),
  payerMobile: text('payer_mobile').notNull(),
  upiId: text('upi_id').notNull().default('razypy@ptyes'),
  utrNumber: text('utr_number'),
  screenshotKey: text('screenshot_key'),
  screenshotOriginalName: text('screenshot_original_name'),
  amountInr: integer('amount_inr').notNull().default(199),
  currency: text('currency').notNull().default('INR'),
  status: text('status').notNull().default('pending'),
  adminNote: text('admin_note'),
  reviewedByAdminId: integer('reviewed_by_admin_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  verifiedAt: timestamp('verified_at'),
});

export const userAppUnlocks = pgTable(
  'user_app_unlocks',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    appId: integer('app_id')
      .references(() => apps.id, { onDelete: 'cascade' })
      .notNull(),
    paymentId: integer('payment_id').references(() => upiPayments.id, {
      onDelete: 'set null',
    }),
    grantedByAdminId: integer('granted_by_admin_id'),
    unlockedAt: timestamp('unlocked_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_app_unlocks_user_app_idx').on(table.userId, table.appId)],
);

// Retained legacy tables for non-destructive additive schema pushes
export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  razorpayOrderId: text('razorpay_order_id').notNull().unique(),
  razorpayPaymentId: text('razorpay_payment_id'),
  razorpaySignature: text('razorpay_signature'),
  amountInr: integer('amount_inr').notNull().default(199),
  currency: text('currency').notNull().default('INR'),
  status: text('status').notNull().default('created'),
  gatewayMode: text('gateway_mode').notNull().default('sandbox_test'),
  failureReason: text('failure_reason'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  verifiedAt: timestamp('verified_at'),
});

export const passwordResets = pgTable('password_resets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  codeHash: text('code_hash').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const downloads = pgTable('downloads', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  appId: integer('app_id')
    .references(() => apps.id, { onDelete: 'cascade' })
    .notNull(),
  appNameSnapshot: text('app_name_snapshot').notNull(),
  appVersionSnapshot: text('app_version_snapshot').notNull(),
  ipAddress: text('ip_address'),
  downloadedAt: timestamp('downloaded_at').defaultNow().notNull(),
});

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  upiPayments: many(upiPayments),
  appUnlocks: many(userAppUnlocks),
  downloads: many(downloads),
}));

export const appsRelations = relations(apps, ({ many }) => ({
  appUnlocks: many(userAppUnlocks),
  downloads: many(downloads),
}));

export const upiPaymentsRelations = relations(upiPayments, ({ one }) => ({
  user: one(users, {
    fields: [upiPayments.userId],
    references: [users.id],
  }),
  app: one(apps, {
    fields: [upiPayments.appId],
    references: [apps.id],
  }),
}));

export const userAppUnlocksRelations = relations(userAppUnlocks, ({ one }) => ({
  user: one(users, {
    fields: [userAppUnlocks.userId],
    references: [users.id],
  }),
  app: one(apps, {
    fields: [userAppUnlocks.appId],
    references: [apps.id],
  }),
}));

export const downloadsRelations = relations(downloads, ({ one }) => ({
  user: one(users, {
    fields: [downloads.userId],
    references: [users.id],
  }),
  app: one(apps, {
    fields: [downloads.appId],
    references: [apps.id],
  }),
}));
