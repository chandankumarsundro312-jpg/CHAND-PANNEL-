import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { verifySessionToken } from '../lib/security.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export type SafeUserRecord = {
  id: number;
  uid: string | null;
  fullName: string;
  mobile: string | null;
  email: string | null;
  role: string;
  hasLifetimeAccess: boolean;
  membershipStatus: string;
  purchasedAt: Date | null;
  createdAt: Date;
};

export interface AuthRequest extends Request {
  dbUser?: SafeUserRecord;
}

export function toSafeUser(row: typeof users.$inferSelect): SafeUserRecord {
  return {
    id: row.id,
    uid: row.uid,
    fullName: row.fullName,
    mobile: row.mobile,
    email: row.email,
    role: row.role,
    hasLifetimeAccess: row.hasLifetimeAccess,
    membershipStatus: row.membershipStatus,
    purchasedAt: row.purchasedAt,
    createdAt: row.createdAt,
  };
}

export async function resolveUserFromAuthHeader(
  authHeader: string | undefined,
): Promise<SafeUserRecord | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || !token.startsWith('ap1.')) return null;

  const payload = verifySessionToken(token);
  if (!payload) return null;

  const rows = await db
    .select()
    .from(users)
    .where(eq(users.id, payload.sub))
    .limit(1);
  return rows[0] ? toSafeUser(rows[0]) : null;
}

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const user = await resolveUserFromAuthHeader(req.headers.authorization);
    if (user) {
      req.dbUser = user;
    }
  } catch {
    // Ignore optional auth failures
  }
  next();
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const user = await resolveUserFromAuthHeader(req.headers.authorization);
    if (!user) {
      res.status(401).json({ error: 'Please enter your mobile number to access your downloads.' });
      return;
    }
    req.dbUser = user;
    next();
  } catch (error) {
    console.error('Auth verification failed:', error);
    res.status(401).json({ error: 'Invalid or expired session.' });
  }
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const user = await resolveUserFromAuthHeader(req.headers.authorization);
    if (!user) {
      res.status(401).json({ error: 'Admin authentication required.' });
      return;
    }
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden: Authorized administrator access only.' });
      return;
    }
    req.dbUser = user;
    next();
  } catch (error) {
    console.error('Admin auth verification failed:', error);
    res.status(401).json({ error: 'Invalid or expired admin session.' });
  }
};
