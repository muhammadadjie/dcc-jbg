import crypto from 'node:crypto';
import { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { DecodedIdToken } from 'firebase-admin/auth';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { eq } from 'drizzle-orm';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

// Runtime secret for HMAC-signed manual username+PIN tokens (uses SESSION_SECRET or ephemeral 256-bit process key)
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET;
  if (envSecret && envSecret.trim().length >= 16) return envSecret.trim();
  return EPHEMERAL_SESSION_SECRET;
}

export interface ManualSessionPayload {
  uid: string;
  email: string;
  role: string;
  exp: number;
}

export function signManualSessionToken(payload: {
  uid: string;
  email: string;
  role: string;
  ttlHours?: number;
}): string {
  const ttlMs = (payload.ttlHours ?? 24 * 7) * 60 * 60 * 1000;
  const body: ManualSessionPayload = {
    uid: payload.uid,
    email: payload.email,
    role: payload.role,
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `manual.${encoded}.${sig}`;
}

export function verifyManualSessionToken(token: string): ManualSessionPayload | null {
  if (!token || !token.startsWith('manual.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as ManualSessionPayload;
    if (!parsed?.uid || !parsed?.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }

  const token = authHeader.split('Bearer ')[1];

  // Support HMAC manual username+PIN Bearer tokens alongside Firebase Google ID tokens
  if (token.startsWith('manual.')) {
    const payload = verifyManualSessionToken(token);
    if (!payload) {
      return res.status(401).json({ error: 'Sesi manual tidak valid atau sudah kedaluwarsa. Silakan login ulang.' });
    }
    try {
      const [dbUser] = await db.select().from(users).where(eq(users.uid, payload.uid)).limit(1);
      if (!dbUser || dbUser.isActive === false) {
        return res.status(401).json({ error: 'Akun manual tidak ditemukan atau dinonaktifkan.' });
      }
      req.user = {
        uid: dbUser.uid,
        email: dbUser.email,
        name: dbUser.fullName || dbUser.displayName || dbUser.username || 'Staff Hub',
        picture: dbUser.avatarUrl || undefined,
      } as unknown as DecodedIdToken;
      return next();
    } catch (err) {
      console.error('Error verifying manual token user:', err);
      return res.status(500).json({ error: 'Gagal memverifikasi sesi manual.' });
    }
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};
