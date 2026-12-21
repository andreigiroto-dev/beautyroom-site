import crypto from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import type { ObjectId } from 'mongodb';
import { getCollections, type UserDoc } from './db';
import { readSecret } from './secrets';

export const CLIENT_COOKIE_NAME = 'br_session';
export const ADMIN_COOKIE_NAME = 'br_admin_session';
export const ADMIN_PENDING_COOKIE_NAME = 'br_admin_2fa';

export const SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutos a partir do início da sessão
const CLIENT_SESSION_TTL_MS = SESSION_TTL_MS;
const ADMIN_SESSION_TTL_MS = SESSION_TTL_MS;
const ADMIN_PENDING_TTL_MS = 5 * 60 * 1000; // 5 minutos para digitar o código 2FA

const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };

// Rate limiter simples em memória para proteção contra força bruta em login/cadastro
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, maxRequests = 12, windowMs = 15 * 60 * 1000): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key);

  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    // Limpeza periódica para evitar crescimento ilimitado
    if (rateBuckets.size > 1000) {
      for (const [k, v] of rateBuckets.entries()) {
        if (now > v.resetAt) rateBuckets.delete(k);
      }
    }
    return true;
  }

  if (bucket.count >= maxRequests) {
    return false;
  }

  bucket.count += 1;
  return true;
}

export function normalizePhoneBR(raw: unknown): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 13 && digits.startsWith('55')) {
    return digits.slice(2);
  }
  if (digits.length === 12 && digits.startsWith('55')) {
    return digits.slice(2);
  }
  return digits;
}

export function formatPhoneBR(digits: string): string {
  const d = normalizePhoneBR(digits);
  if (d.length === 11) {
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  }
  if (d.length === 10) {
    return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  }
  return d;
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`scrypt$${salt}$${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') {
      resolve(false);
      return;
    }
    const [, salt, hashHex] = parts;
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS, (err, derivedKey) => {
      if (err) {
        resolve(false);
        return;
      }
      const expectedBuf = Buffer.from(hashHex, 'hex');
      if (expectedBuf.length !== derivedKey.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(expectedBuf, derivedKey));
    });
  });
}

export function verifyAdminPassword(candidate: string): boolean {
  const configured = readSecret('admin_password', 'ADMIN_PASSWORD');
  if (!configured || !candidate) return false;
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(configured).digest();
  return crypto.timingSafeEqual(a, b);
}

function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function isProductionEnv(): boolean {
  return (
    (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
      ?.NODE_ENV === 'production'
  );
}

export async function createSession(
  cookies: Cookies,
  role: 'client' | 'admin' | 'admin_2fa_pending',
  userId?: ObjectId | null,
  adminUsername?: string | null
): Promise<Date> {
  const { sessions } = await getCollections();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256Hex(rawToken);
  const ttlMs =
    role === 'admin'
      ? ADMIN_SESSION_TTL_MS
      : role === 'admin_2fa_pending'
        ? ADMIN_PENDING_TTL_MS
        : CLIENT_SESSION_TTL_MS;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMs);

  await sessions.insertOne({
    tokenHash,
    role,
    userId: userId ?? null,
    adminUsername: adminUsername ?? null,
    expiresAt,
    createdAt: now
  });

  const cookieName =
    role === 'admin'
      ? ADMIN_COOKIE_NAME
      : role === 'admin_2fa_pending'
        ? ADMIN_PENDING_COOKIE_NAME
        : CLIENT_COOKIE_NAME;

  cookies.set(cookieName, rawToken, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: isProductionEnv(),
    maxAge: Math.floor(ttlMs / 1000)
  });

  return expiresAt;
}

export async function destroySession(
  cookies: Cookies,
  role: 'client' | 'admin' | 'admin_2fa_pending'
): Promise<void> {
  const cookieName =
    role === 'admin'
      ? ADMIN_COOKIE_NAME
      : role === 'admin_2fa_pending'
        ? ADMIN_PENDING_COOKIE_NAME
        : CLIENT_COOKIE_NAME;
  const rawToken = cookies.get(cookieName);
  cookies.delete(cookieName, { path: '/' });

  if (!rawToken) return;
  try {
    const { sessions } = await getCollections();
    await sessions.deleteOne({ tokenHash: sha256Hex(rawToken), role });
  } catch {
    // Silencioso se o banco não estiver disponível durante logout
  }
}

export async function getPendingAdmin2faUsername(cookies: Cookies): Promise<string | null> {
  const rawToken = cookies.get(ADMIN_PENDING_COOKIE_NAME);
  if (!rawToken || !/^[a-f0-9]{64}$/.test(rawToken)) return null;

  const { sessions } = await getCollections();
  const session = await sessions.findOne({
    tokenHash: sha256Hex(rawToken),
    role: 'admin_2fa_pending',
    expiresAt: { $gt: new Date() }
  });
  return session?.adminUsername || null;
}

export async function getAuthenticatedClientSession(
  cookies: Cookies
): Promise<{ user: UserDoc; expiresAt: Date } | null> {
  const rawToken = cookies.get(CLIENT_COOKIE_NAME);
  if (!rawToken || !/^[a-f0-9]{64}$/.test(rawToken)) return null;

  const { sessions, users } = await getCollections();
  const session = await sessions.findOne({
    tokenHash: sha256Hex(rawToken),
    role: 'client',
    expiresAt: { $gt: new Date() }
  });
  if (!session || !session.userId) return null;

  const user = await users.findOne({ _id: session.userId });
  if (!user) return null;

  return { user, expiresAt: session.expiresAt };
}

export async function getAuthenticatedClient(cookies: Cookies): Promise<UserDoc | null> {
  const auth = await getAuthenticatedClientSession(cookies);
  return auth?.user || null;
}

export async function getAuthenticatedAdminSession(cookies: Cookies): Promise<{
  admin: { username: string; displayName: string; role: 'owner' | 'admin' };
  expiresAt: Date;
} | null> {
  const rawToken = cookies.get(ADMIN_COOKIE_NAME);
  if (!rawToken || !/^[a-f0-9]{64}$/.test(rawToken)) return null;

  const { sessions, adminUsers } = await getCollections();
  const session = await sessions.findOne({
    tokenHash: sha256Hex(rawToken),
    role: 'admin',
    expiresAt: { $gt: new Date() }
  });
  if (!session || !session.adminUsername) return null;

  const admin = await adminUsers.findOne({
    username: session.adminUsername,
    isConfigured: true,
    totpEnabled: true
  });
  if (!admin) return null;

  return {
    admin: {
      username: admin.username,
      displayName: admin.displayName,
      role: admin.role
    },
    expiresAt: session.expiresAt
  };
}

export async function getAuthenticatedAdmin(
  cookies: Cookies
): Promise<{ username: string; displayName: string; role: 'owner' | 'admin' } | null> {
  const auth = await getAuthenticatedAdminSession(cookies);
  return auth?.admin || null;
}

export async function isAuthenticatedAdmin(cookies: Cookies): Promise<boolean> {
  return Boolean(await getAuthenticatedAdmin(cookies));
}

export function isPlaceholderEmail(email: string): boolean {
  return typeof email === 'string' && email.endsWith('@pendente.beautyroom.local');
}

export function serializeClient(user: UserDoc) {
  const hasWebAccount = Boolean(user.passwordHash);
  const attendanceBalance = user.pointsBalance ?? 0;
  const attendanceLifetime = user.lifetimePoints ?? 0;
  const attendanceRedeemed = user.rewardsRedeemed ?? 0;
  const referralBalance = user.referralPointsBalance ?? 0;
  const referralLifetime = user.referralLifetimePoints ?? 0;
  const referralRedeemed = user.referralRewardsRedeemed ?? 0;
  const socialBalance = user.socialPointsBalance ?? 0;
  const socialLifetime = user.socialLifetimePoints ?? 0;
  const socialRedeemed = user.socialRewardsRedeemed ?? 0;

  return {
    id: String(user._id),
    name: user.name,
    email: isPlaceholderEmail(user.email) ? '' : user.email,
    phone: user.phone,
    phoneFormatted: formatPhoneBR(user.phone),
    cpf: user.cpf || '',
    hasWebAccount,
    pointsBalance: attendanceBalance,
    lifetimePoints: attendanceLifetime,
    rewardsRedeemed: attendanceRedeemed,
    modalities: {
      attendance: {
        balance: attendanceBalance,
        lifetime: attendanceLifetime,
        redeemed: attendanceRedeemed
      },
      referral: {
        balance: referralBalance,
        lifetime: referralLifetime,
        redeemed: referralRedeemed
      },
      social: {
        balance: socialBalance,
        lifetime: socialLifetime,
        redeemed: socialRedeemed
      }
    },
    createdAt: user.createdAt?.toISOString?.() || null
  };
}
