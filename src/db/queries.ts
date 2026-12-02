import crypto from 'node:crypto';
import { db } from './index.ts';
import {
  users,
  opnameRecords,
  workspaceSyncLogs,
  masterSkus,
  dccAssignments,
  countingTransactions,
  taAudits,
  recountRequests,
  jbgChatMessages,
  syncQueue,
  activityLogs,
  dccTargetSettings,
  excelImports,
  excelImportSheets,
  excelImportErrors,
  excelReferenceSummaries,
  dccResetConfigs,
  dccResetLogs,
  appsheetConfigs,
  dccAssets,
  dccBaskets,
  cleansingDdnItems,
  warehouseScanLogs,
  userPresence,
  hubMusicStates,
  dccScheduleRequests,
  baReports,
  systemBroadcasts,
  hubComplianceTasks,
  hubNotes,
} from './schema.ts';
import { and, asc, desc, eq, gte, ilike, inArray, lt, lte, ne, or, sql } from 'drizzle-orm';
import { isSuperAdmin } from '../utils/astroHubs.ts';
import {
  computeCountingFormula,
  evaluateWmsShelfLife,
  getJakartaDateString,
  normalizeProductType,
  normalizeRole,
} from '../utils/rolePermissions.ts';
import type { CountingFraudFlag } from '../types.ts';

function sanitizeRoleForRegistration(requestedRole?: string, email?: string | null) {
  if (isSuperAdmin(email)) {
    return {
      role: 'super_admin',
      requestedRole: 'super_admin',
      isApproved: true,
      isActive: true,
    };
  }
  const norm = normalizeRole(requestedRole, email);
  return {
    role: norm,
    requestedRole: norm,
    isApproved: false, // Mandatory Super Admin approval for new registrants
    isActive: true,
  };
}

/**
 * Upserts a user in PostgreSQL Cloud SQL upon login (atomic, concurrency-safe).
 */
export async function getOrCreateUser(userData: {
  uid: string;
  email: string;
  displayName?: string | null;
  role?: string;
  avatarUrl?: string | null;
}) {
  try {
    const safeEmail = (userData.email || `${userData.uid}@firebase.local`).trim();
    const superOverride = isSuperAdmin(safeEmail);
    const existing = await db.select().from(users).where(eq(users.uid, userData.uid)).limit(1);

    if (existing.length > 0) {
      const curr = existing[0];
      const nextRole =
        superOverride && (!curr.role || curr.role === 'Stockkeeper' || curr.role === 'ic')
          ? 'super_admin'
          : curr.role;
      const updated = await db
        .update(users)
        .set({
          email: safeEmail,
          displayName: userData.displayName || curr.displayName,
          avatarUrl: userData.avatarUrl || curr.avatarUrl,
          isApproved: superOverride ? true : curr.isApproved,
          role: nextRole,
          lastLoginAt: new Date(),
        })
        .where(eq(users.uid, userData.uid))
        .returning();
      return updated[0];
    }

    const reg = sanitizeRoleForRegistration(userData.role, safeEmail);
    const result = await db
      .insert(users)
      .values({
        uid: userData.uid,
        email: safeEmail,
        displayName: userData.displayName || 'Warehouse Staff',
        fullName: superOverride ? (userData.displayName || 'Super Admin') : null,
        role: reg.role,
        requestedRole: reg.requestedRole,
        isApproved: reg.isApproved,
        isActive: reg.isActive,
        hubCode: 'JBG',
        hubName: 'Hub Jombang (JBG)',
        avatarUrl: userData.avatarUrl || null,
        lastLoginAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: safeEmail,
          displayName: userData.displayName || sql`${users.displayName}`,
          avatarUrl: userData.avatarUrl || sql`${users.avatarUrl}`,
          lastLoginAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database getOrCreateUser failed:', error);
    throw new Error('Database operation failed. Unable to sync user profile.', { cause: error });
  }
}

export function hashPin(pin: string): string {
  const clean = String(pin || '').trim();
  if (!/^\d{4,8}$/.test(clean)) {
    throw new Error('PIN wajib berupa 4 sampai 8 digit angka.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(clean, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPin(pin: string, pinHash?: string | null, legacyPlainPin?: string | null): boolean {
  const clean = String(pin || '').trim();
  if (!clean) return false;
  if (pinHash && pinHash.includes(':')) {
    const [salt, storedHex] = pinHash.split(':');
    if (salt && storedHex) {
      const derivedBuf = crypto.scryptSync(clean, salt, 64);
      const storedBuf = Buffer.from(storedHex, 'hex');
      if (derivedBuf.length === storedBuf.length && crypto.timingSafeEqual(derivedBuf, storedBuf)) {
        return true;
      }
    }
  }
  if (legacyPlainPin && legacyPlainPin.trim() === clean) {
    return true;
  }
  return false;
}

export async function getUserByUid(uid: string) {
  const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  return rows[0] || null;
}

export async function registerUserProfile(params: {
  uid: string;
  email: string;
  fullName: string;
  requestedRole: string;
  hubCode: string;
  hubName: string;
  pin?: string;
  username?: string;
  avatarUrl?: string | null;
}) {
  const safeEmail = (params.email || `${params.uid}@firebase.local`).trim().toLowerCase();
  const existing = await getUserByUid(params.uid);
  const superAdmin = isSuperAdmin(safeEmail);
  const normReq = normalizeRole(params.requestedRole, safeEmail);

  let cleanUsername: string | undefined;
  if (params.username && params.username.trim()) {
    cleanUsername = params.username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    if (cleanUsername.length < 3) {
      throw new Error('Username minimal 3 karakter (huruf, angka, titik, atau underscore).');
    }
    const conflict = await db
      .select({ uid: users.uid })
      .from(users)
      .where(and(sql`LOWER(${users.username}) = ${cleanUsername}`, ne(users.uid, params.uid)))
      .limit(1);
    if (conflict.length > 0) {
      throw new Error(`Username "${cleanUsername}" sudah dipakai pengguna lain.`);
    }
  }

  const nextPinHash = params.pin && params.pin.trim() ? hashPin(params.pin.trim()) : undefined;

  if (existing) {
    const safeRole = superAdmin
      ? 'super_admin'
      : existing.isApproved
      ? existing.role
      : normReq;
    const safeApproved = superAdmin ? true : Boolean(existing.isApproved);

    const updated = await db
      .update(users)
      .set({
        email: safeEmail,
        fullName: params.fullName,
        displayName: params.fullName,
        requestedRole: normReq,
        role: safeRole,
        rolesJson: JSON.stringify([safeRole]),
        hubCode: params.hubCode || 'JBG',
        hubName: params.hubName || 'Hub Jombang (JBG)',
        username: cleanUsername || existing.username,
        pinHash: nextPinHash || existing.pinHash,
        avatarUrl: params.avatarUrl || existing.avatarUrl,
        isApproved: safeApproved,
        lastLoginAt: new Date(),
      })
      .where(eq(users.uid, params.uid))
      .returning();
    return sanitizeUserOutput(updated[0]);
  }

  const inserted = await db
    .insert(users)
    .values({
      uid: params.uid,
      email: safeEmail,
      fullName: params.fullName,
      displayName: params.fullName,
      role: superAdmin ? 'super_admin' : normReq,
      requestedRole: normReq,
      rolesJson: JSON.stringify([superAdmin ? 'super_admin' : normReq]),
      hubCode: params.hubCode || 'JBG',
      hubName: params.hubName || 'Hub Jombang (JBG)',
      avatarUrl: params.avatarUrl || null,
      username: cleanUsername || null,
      pinHash: nextPinHash || null,
      authMethod: 'GOOGLE',
      isApproved: superAdmin,
      isActive: true,
      lastLoginAt: new Date(),
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: safeEmail,
        fullName: params.fullName,
        displayName: params.fullName,
        requestedRole: normReq,
        hubCode: params.hubCode || 'JBG',
        hubName: params.hubName || 'Hub Jombang (JBG)',
        username: cleanUsername || sql`${users.username}`,
        pinHash: nextPinHash || sql`${users.pinHash}`,
        lastLoginAt: new Date(),
      },
    })
    .returning();

  await recordActivityLog({
    actorUid: params.uid,
    actorName: params.fullName,
    actorEmail: safeEmail,
    actorRole: normReq,
    action: 'USER_REGISTERED',
    entityType: 'users',
    entityId: params.uid,
    details: `Registrasi staff baru (${normReq}) di Hub ${params.hubCode}. Status: ${superAdmin ? 'APPROVED' : 'PENDING_APPROVAL'}`,
    status: 'INFO',
  });

  return sanitizeUserOutput(inserted[0]);
}

export async function manualRegisterUser(params: {
  fullName: string;
  username: string;
  email: string;
  pin: string;
  requestedRole: string;
  hubCode: string;
  hubName: string;
}) {
  const fullName = String(params.fullName || '').trim();
  const username = String(params.username || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
  const email = String(params.email || '').trim().toLowerCase();

  if (fullName.length < 2) throw new Error('Nama lengkap wajib diisi.');
  if (username.length < 3) throw new Error('Username minimal 3 karakter (huruf, angka, titik, underscore).');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Email Google valid wajib diisi.');
  }

  const pinHash = hashPin(params.pin);

  const [byUsername, byEmail] = await Promise.all([
    db.select().from(users).where(sql`LOWER(${users.username}) = ${username}`).limit(1),
    db.select().from(users).where(sql`LOWER(${users.email}) = ${email}`).limit(1),
  ]);

  if (byUsername.length > 0) {
    throw new Error(`Username "${username}" sudah terdaftar. Gunakan username lain atau login.`);
  }

  const superAdmin = isSuperAdmin(email);
  const normReq = normalizeRole(params.requestedRole, email);

  if (byEmail.length > 0) {
    // Allow existing Google-registered user to bind Username + PIN for manual login too if not yet bound
    const curr = byEmail[0];
    if (curr.pinHash) {
      throw new Error(`Email ${email} sudah memiliki akun & PIN terdaftar. Silakan langsung login.`);
    }
    const [updated] = await db
      .update(users)
      .set({
        username,
        pinHash,
        fullName: fullName || curr.fullName,
        displayName: fullName || curr.displayName,
        lastLoginAt: new Date(),
      })
      .where(eq(users.uid, curr.uid))
      .returning();
    return sanitizeUserOutput(updated);
  }

  const uid = `MAN-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const [inserted] = await db
    .insert(users)
    .values({
      uid,
      email,
      username,
      pinHash,
      authMethod: 'MANUAL',
      fullName,
      displayName: fullName,
      role: superAdmin ? 'super_admin' : normReq,
      requestedRole: normReq,
      rolesJson: JSON.stringify([superAdmin ? 'super_admin' : normReq]),
      hubCode: params.hubCode || 'JBG',
      hubName: params.hubName || 'Hub Jombang (JBG)',
      isApproved: superAdmin,
      isActive: true,
      lastLoginAt: new Date(),
    })
    .returning();

  await recordActivityLog({
    actorUid: uid,
    actorName: fullName,
    actorEmail: email,
    actorRole: normReq,
    action: 'MANUAL_USER_REGISTERED',
    entityType: 'users',
    entityId: uid,
    details: `Pendaftaran manual @${username} (${email}) role ${normReq} Hub ${params.hubCode}.`,
    status: 'INFO',
  });

  return sanitizeUserOutput(inserted);
}

export async function manualLoginUser(params: {
  identifier: string; // username or email
  pin: string;
}) {
  const ident = String(params.identifier || '').trim().toLowerCase();
  const pin = String(params.pin || '').trim();
  if (!ident || !pin) {
    throw new Error('Username/Email dan PIN wajib diisi.');
  }

  const rows = await db
    .select()
    .from(users)
    .where(or(sql`LOWER(${users.username}) = ${ident}`, sql`LOWER(${users.email}) = ${ident}`))
    .limit(1);

  const user = rows[0];
  if (!user) {
    throw new Error('Akun tidak ditemukan. Periksa Username/Email atau daftar akun baru.');
  }
  if (user.isActive === false) {
    throw new Error('Akun Anda sedang dinonaktifkan oleh Super Admin.');
  }

  const valid = verifyPin(pin, user.pinHash, user.pin);
  if (!valid) {
    throw new Error('PIN salah. Periksa kembali PIN 4–8 digit Anda.');
  }

  // Transparently migrate legacy plaintext PIN to scrypt hash if needed
  const upgradePatch: Record<string, any> = { lastLoginAt: new Date() };
  if (!user.pinHash) {
    upgradePatch.pinHash = hashPin(pin);
    upgradePatch.pin = null;
  }

  const [updated] = await db
    .update(users)
    .set(upgradePatch)
    .where(eq(users.uid, user.uid))
    .returning();

  return sanitizeUserOutput(updated);
}

export function sanitizeUserOutput(u: typeof users.$inferSelect) {
  let roles: string[] = [];
  try {
    const parsed = u.rolesJson ? JSON.parse(u.rolesJson) : [];
    roles = Array.isArray(parsed) ? parsed.filter((r) => typeof r === 'string') : [];
  } catch {
    roles = [];
  }
  const primaryRole = normalizeRole(u.role, u.email);
  if (!roles.includes(primaryRole)) roles.unshift(primaryRole);

  const superAdmin = isSuperAdmin(u.email);
  const approved = superAdmin ? true : Boolean(u.isApproved);
  const hasFullName = Boolean(u.fullName && u.fullName.trim() && u.fullName.trim() !== 'Warehouse Staff');
  const hasCompletedRegistration = superAdmin || approved || (hasFullName && Boolean(u.pinHash || u.pin));

  // Never expose pin or pinHash in user management listings
  return {
    id: u.id,
    uid: u.uid,
    email: u.email,
    username: u.username || null,
    authMethod: u.authMethod || 'GOOGLE',
    displayName: u.displayName || u.fullName || u.username || 'Warehouse Staff',
    fullName: u.fullName || u.displayName || u.username || 'Warehouse Staff',
    role: primaryRole,
    requestedRole: normalizeRole(u.requestedRole || u.role, u.email),
    roles,
    hubCode: u.hubCode || 'JBG',
    hubName: u.hubName || 'Hub Jombang (JBG)',
    department: u.department,
    avatarUrl: u.avatarUrl,
    bio: u.bio || null,
    isApproved: approved,
    isActive: u.isActive !== false,
    hasCompletedRegistration,
    approvedBy: u.approvedBy,
    approvedAt: u.approvedAt,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
  };
}

/**
 * Fetches all registered users in PostgreSQL Cloud SQL (without sensitive fields).
 */
export async function getAllUsers() {
  try {
    const rows = await db.select().from(users).orderBy(desc(users.lastLoginAt));
    return rows.map(sanitizeUserOutput);
  } catch (error) {
    console.error('Database getAllUsers failed:', error);
    throw new Error('Database query failed. Unable to retrieve team members.', { cause: error });
  }
}

export async function updateOwnUserProfile(params: {
  uid: string;
  fullName?: string;
  username?: string;
  avatarUrl?: string | null;
  hubCode?: string;
  hubName?: string;
  department?: string;
  bio?: string | null;
  pin?: string;
}) {
  const existing = await getUserByUid(params.uid);
  if (!existing) throw new Error('Profil pengguna tidak ditemukan.');

  const updates: Record<string, any> = {};

  if (params.fullName !== undefined) {
    const cleanName = String(params.fullName).trim();
    if (cleanName.length < 2) {
      throw new Error('Nama lengkap minimal 2 karakter.');
    }
    updates.fullName = cleanName;
    updates.displayName = cleanName;
  }

  if (params.username !== undefined) {
    const cleanUsername = String(params.username).trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    if (cleanUsername) {
      if (cleanUsername.length < 3) {
        throw new Error('Username minimal 3 karakter (huruf, angka, titik, underscore).');
      }
      const conflict = await db
        .select({ uid: users.uid })
        .from(users)
        .where(and(sql`LOWER(${users.username}) = ${cleanUsername}`, ne(users.uid, params.uid)))
        .limit(1);
      if (conflict.length > 0) {
        throw new Error(`Username "${cleanUsername}" sudah dipakai pengguna lain.`);
      }
      updates.username = cleanUsername;
    }
  }

  if (params.avatarUrl !== undefined) {
    const rawAvatar = params.avatarUrl ? String(params.avatarUrl).trim() : '';
    if (!rawAvatar) {
      updates.avatarUrl = null;
    } else if (
      rawAvatar.startsWith('https://') ||
      rawAvatar.startsWith('data:image/') ||
      rawAvatar.startsWith('/assets/')
    ) {
      if (rawAvatar.length > 1_500_000) {
        throw new Error('Ukuran foto profil terlalu besar. Maksimal 1 MB.');
      }
      updates.avatarUrl = rawAvatar;
    } else {
      throw new Error('Format avatar tidak valid (gunakan upload foto atau URL https://).');
    }
  }

  if (params.hubCode !== undefined && params.hubCode.trim()) {
    updates.hubCode = params.hubCode.trim().toUpperCase();
  }
  if (params.hubName !== undefined && params.hubName.trim()) {
    updates.hubName = params.hubName.trim();
  }
  if (params.department !== undefined) {
    updates.department = String(params.department).trim() || 'Warehouse Operations';
  }
  if (params.bio !== undefined) {
    updates.bio = params.bio ? String(params.bio).trim().slice(0, 280) : null;
  }
  if (params.pin !== undefined && params.pin.trim()) {
    updates.pinHash = hashPin(params.pin.trim());
    updates.pin = null;
  }

  if (Object.keys(updates).length === 0) {
    return sanitizeUserOutput(existing);
  }

  const [updated] = await db
    .update(users)
    .set(updates)
    .where(eq(users.uid, params.uid))
    .returning();

  await recordActivityLog({
    actorUid: params.uid,
    actorName: updated.fullName || existing.fullName || 'Staff Hub',
    actorEmail: updated.email,
    actorRole: normalizeRole(updated.role, updated.email),
    action: 'USER_PROFILE_UPDATED',
    entityType: 'users',
    entityId: params.uid,
    details: `Update profil mandiri: ${Object.keys(updates).join(', ')}`,
    status: 'SUCCESS',
  });

  return sanitizeUserOutput(updated);
}

export async function updateUserManagement(params: {
  targetUid: string;
  role?: string;
  roles?: string[];
  isApproved?: boolean;
  isActive?: boolean;
  hubCode?: string;
  hubName?: string;
  actorUid: string;
  actorName: string;
}) {
  const existing = await getUserByUid(params.targetUid);
  if (!existing) throw new Error('User tidak ditemukan di database.');

  const nextRole = params.role ? normalizeRole(params.role, existing.email) : normalizeRole(existing.role, existing.email);
  const nextRoles = params.roles && params.roles.length > 0
    ? Array.from(new Set(params.roles.map((r) => normalizeRole(r, existing.email))))
    : [nextRole];

  const updated = await db
    .update(users)
    .set({
      role: nextRole,
      rolesJson: JSON.stringify(nextRoles),
      isApproved: params.isApproved !== undefined ? params.isApproved : existing.isApproved,
      isActive: params.isActive !== undefined ? params.isActive : existing.isActive,
      hubCode: params.hubCode || existing.hubCode,
      hubName: params.hubName || existing.hubName,
      approvedBy: params.isApproved ? params.actorName : existing.approvedBy,
      approvedAt: params.isApproved ? new Date() : existing.approvedAt,
    })
    .where(eq(users.uid, params.targetUid))
    .returning();

  await recordActivityLog({
    actorUid: params.actorUid,
    actorName: params.actorName,
    actorRole: 'super_admin',
    action: 'USER_UPDATED',
    entityType: 'users',
    entityId: params.targetUid,
    details: `Update user ${existing.email}: role=${nextRole}, approved=${params.isApproved ?? existing.isApproved}, active=${params.isActive ?? existing.isActive}`,
    status: 'SUCCESS',
  });

  return sanitizeUserOutput(updated[0]);
}

// ============================================================================
// MASTER SKU ENGINE (13,042+ SKUs, StockKey, Pagination, No Limit 1000)
// ============================================================================

export function makeStockKey(hubCode: string, sku: string, sloc: string): string {
  const h = (hubCode || 'JBG').toUpperCase().trim();
  const s = (sku || '').toUpperCase().trim();
  const l = (sloc || 'UNASSIGNED').toUpperCase().trim();
  return `${h}::${s}::${l}`;
}

export async function bulkUpsertMasterSkus(params: {
  items: Array<{
    locationId?: string;
    productId?: string;
    sku: string;
    productName: string;
    productType?: string;
    categoryL1?: string;
    categoryL2?: string;
    hubCode?: string;
    sloc: string;
    systemStock: number;
    availableSystem?: number;
    inventoryStatus?: string;
    dataStatus?: string;
    sourceSheet?: string;
    barcode?: string;
    frequency?: string;
    imageUrl?: string;
    rawHeaders?: string[];
    rawData?: Record<string, string>;
    sourceTimestamp?: string;
  }>;
  hubCode?: string;
  actorUid?: string;
  actorName?: string;
}) {
  const hubDefault = (params.hubCode || 'JBG').toUpperCase().trim();
  const dedupedMap = new Map<string, any>();

  for (const item of params.items) {
    const sku = String(item.sku || '').trim().toUpperCase();
    const sloc = String(item.sloc || 'UNASSIGNED').trim().toUpperCase();
    if (!sku) continue;
    const hub = (item.hubCode || hubDefault).toUpperCase().trim();
    const stockKey = makeStockKey(hub, sku, sloc);
    const sysStock = Math.max(0, Number(item.systemStock) || 0);
    const availSys = item.availableSystem !== undefined && item.availableSystem !== null
      ? Math.max(0, Number(item.availableSystem) || 0)
      : sysStock;

    dedupedMap.set(stockKey, {
      stockKey,
      locationId: item.locationId || null,
      productId: item.productId || null,
      sku,
      productName: String(item.productName || sku).trim(),
      productType: normalizeProductType(item.productType),
      categoryL1: item.categoryL1 || 'General',
      categoryL2: item.categoryL2 || 'Standard',
      hubCode: hub,
      sloc,
      systemStock: sysStock,
      availableSystem: availSys,
      inventoryStatus: item.inventoryStatus || 'Active',
      dataStatus: item.dataStatus || 'ACTIVE',
      sourceSheet: item.sourceSheet || null,
      barcode: item.barcode || null,
      frequency: item.frequency || 'Weekly',
      imageUrl: item.imageUrl && String(item.imageUrl).startsWith('https://') ? item.imageUrl : null,
      rawHeadersJson: Array.isArray(item.rawHeaders) ? JSON.stringify(item.rawHeaders) : '[]',
      rawDataJson: item.rawData && typeof item.rawData === 'object' ? JSON.stringify(item.rawData) : '{}',
      isActive: true,
      sourceTimestamp: item.sourceTimestamp || new Date().toISOString(),
      updatedAt: new Date(),
    });
  }

  const rows = Array.from(dedupedMap.values());
  const allKeys = rows.map((r) => r.stockKey);
  const existingKeys = new Set<string>();
  const KEY_CHECK_CHUNK = 500;
  for (let i = 0; i < allKeys.length; i += KEY_CHECK_CHUNK) {
    const chunkKeys = allKeys.slice(i, i + KEY_CHECK_CHUNK);
    const found = await db
      .select({ stockKey: masterSkus.stockKey })
      .from(masterSkus)
      .where(inArray(masterSkus.stockKey, chunkKeys));
    found.forEach((f) => existingKeys.add(f.stockKey));
  }

  const CHUNK_SIZE = 250;
  let upsertedCount = 0;

  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE);
    await db
      .insert(masterSkus)
      .values(chunk)
      .onConflictDoUpdate({
        target: masterSkus.stockKey,
        set: {
          locationId: sql`COALESCE(excluded.location_id, ${masterSkus.locationId})`,
          productId: sql`COALESCE(excluded.product_id, ${masterSkus.productId})`,
          productName: sql`excluded.product_name`,
          productType: sql`excluded.product_type`,
          categoryL1: sql`excluded.category_l1`,
          categoryL2: sql`excluded.category_l2`,
          systemStock: sql`excluded.system_stock`,
          availableSystem: sql`excluded.available_system`,
          inventoryStatus: sql`excluded.inventory_status`,
          dataStatus: sql`excluded.data_status`,
          sourceSheet: sql`COALESCE(excluded.source_sheet, ${masterSkus.sourceSheet})`,
          barcode: sql`COALESCE(excluded.barcode, ${masterSkus.barcode})`,
          frequency: sql`excluded.frequency`,
          imageUrl: sql`COALESCE(excluded.image_url, ${masterSkus.imageUrl})`,
          rawHeadersJson: sql`CASE WHEN excluded.raw_headers_json <> '[]' THEN excluded.raw_headers_json ELSE ${masterSkus.rawHeadersJson} END`,
          rawDataJson: sql`CASE WHEN excluded.raw_data_json <> '{}' THEN excluded.raw_data_json ELSE ${masterSkus.rawDataJson} END`,
          isActive: true,
          sourceTimestamp: sql`excluded.source_timestamp`,
          updatedAt: new Date(),
        },
      });
    upsertedCount += chunk.length;
  }

  const updatedCount = rows.filter((r) => existingKeys.has(r.stockKey)).length;
  const createdCount = rows.length - updatedCount;

  await logWorkspaceAction({
    serviceType: 'cloudsql',
    action: 'UPSERT_MASTER_SKU',
    resourceTitle: `Master SKU Sync Hub ${hubDefault}`,
    itemCount: upsertedCount,
    status: 'SUCCESS',
    details: `Mainlist sync: ${createdCount} SKU baru, ${updatedCount} SKU diperbarui (${upsertedCount} unique StockKey).`,
    performedBy: params.actorName || 'System',
    performedByUid: params.actorUid,
  });

  await recordActivityLog({
    actorUid: params.actorUid,
    actorName: params.actorName,
    action: 'MASTER_SKU_SYNC',
    entityType: 'master_skus',
    details: `Upserted ${upsertedCount} master SKUs (${createdCount} new, ${updatedCount} updated) for Hub ${hubDefault}`,
    status: 'SUCCESS',
  });

  return { upsertedCount, createdCount, updatedCount, uniqueKeys: rows.length };
}

export async function finalizeReplaceHubMasterSkus(params: {
  hubCode: string;
  keepStockKeys: string[];
  actorUid: string;
  actorName: string;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase().trim();
  const keepSet = new Set(params.keepStockKeys.map((k) => String(k).trim()));
  if (keepSet.size === 0) {
    throw new Error('Daftar SKU baru kosong — replace dibatalkan agar Mainlist tidak terhapus semua.');
  }

  const existing = await db
    .select({ stockKey: masterSkus.stockKey })
    .from(masterSkus)
    .where(eq(masterSkus.hubCode, hub));

  const toDelete = existing.map((e) => e.stockKey).filter((k) => !keepSet.has(k));
  const CHUNK = 500;
  let deletedCount = 0;

  for (let i = 0; i < toDelete.length; i += CHUNK) {
    const slice = toDelete.slice(i, i + CHUNK);
    const del = await db
      .delete(masterSkus)
      .where(and(eq(masterSkus.hubCode, hub), inArray(masterSkus.stockKey, slice)))
      .returning({ id: masterSkus.id });
    deletedCount += del.length;
  }

  await recordActivityLog({
    actorUid: params.actorUid,
    actorName: params.actorName,
    action: 'MASTER_SKU_REPLACE_CLEANUP',
    entityType: 'master_skus',
    details: `Replace Mainlist Hub ${hub}: mempertahankan ${keepSet.size} SKU aktif dari XLSX terbaru, menghapus ${deletedCount} SKU lama yang tidak ada di XLSX.`,
    status: 'WARNING',
  });

  return { hubCode: hub, keptCount: keepSet.size, deletedCount };
}

export async function deleteMasterSkuByKey(params: {
  stockKey: string;
  actorUid: string;
  actorName: string;
}) {
  const [deleted] = await db
    .delete(masterSkus)
    .where(eq(masterSkus.stockKey, params.stockKey))
    .returning();
  if (!deleted) throw new Error('SKU tidak ditemukan di Mainlist.');

  await recordActivityLog({
    actorUid: params.actorUid,
    actorName: params.actorName,
    action: 'MASTER_SKU_DELETED',
    entityType: 'master_skus',
    entityId: params.stockKey,
    details: `Hapus SKU ${deleted.sku} (${deleted.sloc}) dari Mainlist Hub ${deleted.hubCode}`,
    status: 'WARNING',
  });
  return deleted;
}

export async function deleteMasterSkusBatch(params: {
  stockKeys: string[];
  actorUid: string;
  actorName: string;
}) {
  const keys = Array.from(new Set(params.stockKeys.map((k) => String(k).trim()).filter(Boolean)));
  if (keys.length === 0) return { deletedCount: 0 };

  let deletedCount = 0;
  const CHUNK = 400;
  for (let i = 0; i < keys.length; i += CHUNK) {
    const slice = keys.slice(i, i + CHUNK);
    const del = await db
      .delete(masterSkus)
      .where(inArray(masterSkus.stockKey, slice))
      .returning({ id: masterSkus.id });
    deletedCount += del.length;
  }

  await recordActivityLog({
    actorUid: params.actorUid,
    actorName: params.actorName,
    action: 'MASTER_SKU_BATCH_DELETED',
    entityType: 'master_skus',
    details: `Hapus batch ${deletedCount} SKU dari Mainlist`,
    status: 'WARNING',
  });

  return { deletedCount };
}

export async function updateSingleMasterSku(params: {
  stockKey: string;
  productName?: string;
  productType?: string;
  sloc?: string;
  systemStock?: number;
  availableSystem?: number;
  frequency?: string;
  barcode?: string | null;
  inventoryStatus?: string;
  categoryL1?: string;
  categoryL2?: string;
  imageUrl?: string | null;
  rawData?: Record<string, string>;
  actorUid: string;
  actorName: string;
}) {
  const [existing] = await db
    .select()
    .from(masterSkus)
    .where(eq(masterSkus.stockKey, params.stockKey))
    .limit(1);
  if (!existing) {
    throw new Error('Data SKU tidak ditemukan di Mainlist.');
  }

  const nextSloc = params.sloc ? String(params.sloc).trim().toUpperCase() : existing.sloc;
  const nextStockKey = makeStockKey(existing.hubCode, existing.sku, nextSloc);
  const nextSys = params.systemStock !== undefined ? Math.max(0, Number(params.systemStock) || 0) : existing.systemStock;
  const nextAvail =
    params.availableSystem !== undefined
      ? Math.max(0, Number(params.availableSystem) || 0)
      : existing.availableSystem;

  let mergedRaw: Record<string, string> = {};
  try {
    mergedRaw = existing.rawDataJson ? JSON.parse(existing.rawDataJson) : {};
  } catch {
    mergedRaw = {};
  }
  if (params.rawData && typeof params.rawData === 'object') {
    mergedRaw = { ...mergedRaw, ...params.rawData };
  }

  const safeImg =
    params.imageUrl !== undefined
      ? params.imageUrl && params.imageUrl.startsWith('https://')
        ? params.imageUrl.trim()
        : null
      : existing.imageUrl;

  const [updated] = await db
    .update(masterSkus)
    .set({
      stockKey: nextStockKey,
      sloc: nextSloc,
      productName: params.productName ? String(params.productName).trim() : existing.productName,
      productType: params.productType ? normalizeProductType(params.productType) : existing.productType,
      systemStock: nextSys,
      availableSystem: nextAvail,
      frequency: params.frequency || existing.frequency,
      barcode: params.barcode !== undefined ? (params.barcode ? String(params.barcode).trim() : null) : existing.barcode,
      inventoryStatus: params.inventoryStatus || existing.inventoryStatus,
      categoryL1: params.categoryL1 || existing.categoryL1,
      categoryL2: params.categoryL2 || existing.categoryL2,
      imageUrl: safeImg,
      rawDataJson: JSON.stringify(mergedRaw),
      updatedAt: new Date(),
    })
    .where(eq(masterSkus.stockKey, params.stockKey))
    .returning();

  await recordActivityLog({
    actorUid: params.actorUid,
    actorName: params.actorName,
    action: 'MAINLIST_SKU_UPDATED',
    entityType: 'master_skus',
    entityId: nextStockKey,
    details: `Update Mainlist ${existing.sku}: SLOC=${nextSloc}, Sys=${nextSys}, Avail=${nextAvail}`,
    status: 'SUCCESS',
  });

  return updated;
}

export async function queryMasterSkus(params: {
  search?: string;
  productType?: string;
  sloc?: string;
  category?: string;
  inventoryStatus?: string;
  hubCode?: string;
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: string;
}) {
  const conditions: any[] = [eq(masterSkus.isActive, true)];
  if (params.hubCode && params.hubCode !== 'ALL') {
    conditions.push(eq(masterSkus.hubCode, params.hubCode));
  }
  if (params.productType && params.productType !== 'ALL') {
    conditions.push(eq(masterSkus.productType, params.productType.toUpperCase()));
  }
  if (params.sloc && params.sloc !== 'ALL') {
    conditions.push(ilike(masterSkus.sloc, `%${params.sloc}%`));
  }
  if (params.category && params.category !== 'ALL') {
    conditions.push(
      or(
        ilike(masterSkus.categoryL1, `%${params.category}%`),
        ilike(masterSkus.categoryL2, `%${params.category}%`)
      )
    );
  }
  if (params.inventoryStatus && params.inventoryStatus !== 'ALL') {
    conditions.push(eq(masterSkus.inventoryStatus, params.inventoryStatus));
  }
  if (params.search && params.search.trim()) {
    const q = `%${params.search.trim()}%`;
    conditions.push(
      or(
        ilike(masterSkus.sku, q),
        ilike(masterSkus.productName, q),
        ilike(masterSkus.sloc, q),
        ilike(masterSkus.barcode, q)
      )
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const page = Math.max(1, Number(params.page) || 1);
  const pageSize = Math.min(2000, Math.max(10, Number(params.pageSize) || 50));
  const offset = (page - 1) * pageSize;

  const orderDir = params.sortOrder === 'asc' ? asc : desc;
  const sortCol =
    params.sortBy === 'sku'
      ? masterSkus.sku
      : params.sortBy === 'productName'
      ? masterSkus.productName
      : params.sortBy === 'sloc'
      ? masterSkus.sloc
      : params.sortBy === 'availableSystem'
      ? masterSkus.availableSystem
      : masterSkus.systemStock;

  const [countResult, items, statsResult] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(masterSkus)
      .where(whereClause),
    db
      .select()
      .from(masterSkus)
      .where(whereClause)
      .orderBy(orderDir(sortCol))
      .limit(pageSize)
      .offset(offset),
    db
      .select({
        productType: masterSkus.productType,
        count: sql<number>`count(*)::int`,
      })
      .from(masterSkus)
      .where(eq(masterSkus.isActive, true))
      .groupBy(masterSkus.productType),
  ]);

  const total = countResult[0]?.count ?? 0;
  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    breakdown: statsResult,
  };
}

export async function getRandomMasterSkus(params: {
  hubCode?: string;
  productType?: string;
  sloc?: string;
  search?: string;
  count?: number;
}) {
  const conditions: any[] = [eq(masterSkus.isActive, true)];
  if (params.hubCode && params.hubCode !== 'ALL') {
    conditions.push(eq(masterSkus.hubCode, params.hubCode.toUpperCase()));
  }
  if (params.productType && params.productType !== 'ALL') {
    conditions.push(eq(masterSkus.productType, params.productType.toUpperCase()));
  }
  if (params.sloc && params.sloc !== 'ALL') {
    conditions.push(ilike(masterSkus.sloc, `%${params.sloc}%`));
  }
  if (params.search && params.search.trim()) {
    const q = `%${params.search.trim()}%`;
    conditions.push(
      or(
        ilike(masterSkus.sku, q),
        ilike(masterSkus.productName, q),
        ilike(masterSkus.sloc, q)
      )
    );
  }
  const limitCount = Math.min(5000, Math.max(1, Number(params.count) || 50));
  const items = await db
    .select()
    .from(masterSkus)
    .where(and(...conditions))
    .orderBy(sql`RANDOM()`)
    .limit(limitCount);

  return { items, count: items.length };
}

// ============================================================================
// LEADER PULL -> SHARED ASSIGNMENTS
// ============================================================================

export async function createLeaderPullAssignments(params: {
  skus: Array<{
    stockKey: string;
    sku: string;
    productName: string;
    productType: string;
    sloc: string;
    systemStock: number;
    availableSystem: number;
  }>;
  mpRole: 'ic' | 'qa' | 'ic_qa';
  picUid?: string;
  picName: string;
  picEmail?: string;
  picIcUid?: string;
  picIcName?: string;
  picIcEmail?: string;
  picQaUid?: string;
  picQaName?: string;
  picQaEmail?: string;
  leaderUid: string;
  leaderName: string;
  hubCode: string;
  dccDate: string;
  targetDate?: string;
  frequency: string;
  period: string;
  priority: string;
  leaderNotes?: string;
  requiresTaGate?: boolean;
  isRecount?: boolean;
  parentAssignmentId?: string;
  recountId?: string;
}) {
  const created: any[] = [];
  const skippedDuplicates: string[] = [];

  for (const skuItem of params.skus) {
    const pType = normalizeProductType(skuItem.productType);
    const effectiveMpRole: 'ic' | 'qa' =
      params.mpRole === 'ic_qa'
        ? pType === 'DRY'
          ? 'ic'
          : 'qa'
        : params.mpRole === 'qa'
        ? 'qa'
        : 'ic';

    const assignedPicUid =
      effectiveMpRole === 'ic'
        ? params.picIcUid ?? params.picUid
        : params.picQaUid ?? params.picUid;
    const assignedPicName =
      effectiveMpRole === 'ic'
        ? (params.picIcName || params.picName || 'Tim IC')
        : (params.picQaName || params.picName || 'Tim QA');
    const assignedPicEmail =
      effectiveMpRole === 'ic'
        ? params.picIcEmail ?? params.picEmail
        : params.picQaEmail ?? params.picEmail;

    const idempotencyKey = params.isRecount
      ? `RECOUNT::${skuItem.stockKey}::${params.period}::${assignedPicUid || assignedPicName}::${Date.now()}`
      : `ASG::${skuItem.stockKey}::${params.period}::${assignedPicUid || assignedPicName}`;

    // Duplicate protection for active assignments
    if (!params.isRecount) {
      const existingActive = await db
        .select()
        .from(dccAssignments)
        .where(
          and(
            eq(dccAssignments.stockKey, skuItem.stockKey),
            eq(dccAssignments.period, params.period),
            eq(dccAssignments.hubCode, params.hubCode),
            inArray(dccAssignments.status, ['ASSIGNED', 'IN_PROGRESS'])
          )
        )
        .limit(1);

      if (existingActive.length > 0) {
        skippedDuplicates.push(skuItem.sku);
        continue;
      }
    }

    const assignmentId = `ASG-${params.hubCode}-${Date.now().toString(36).toUpperCase()}-${Math.random()
      .toString(36)
      .slice(2, 6)
      .toUpperCase()}`;

    const [inserted] = await db
      .insert(dccAssignments)
      .values({
        assignmentId,
        stockKey: skuItem.stockKey,
        sku: skuItem.sku,
        productName: skuItem.productName,
        productType: pType,
        hubCode: params.hubCode,
        sloc: skuItem.sloc,
        systemStock: Number(skuItem.systemStock) || 0,
        availableSystem: Number(skuItem.availableSystem ?? skuItem.systemStock) || 0,
        mpRole: effectiveMpRole,
        picUid: assignedPicUid || null,
        picName: assignedPicName,
        picEmail: assignedPicEmail || null,
        leaderUid: params.leaderUid,
        leaderName: params.leaderName,
        dccDate: params.dccDate || getJakartaDateString(),
        targetDate: params.targetDate || params.dccDate || getJakartaDateString(),
        frequency: params.frequency || 'Daily',
        period: params.period || getJakartaDateString(),
        priority: params.priority || 'Normal',
        status: 'ASSIGNED',
        leaderNotes: params.leaderNotes || null,
        requiresTaGate: params.requiresTaGate !== false,
        taGateStatus: 'PENDING',
        isRecount: Boolean(params.isRecount),
        parentAssignmentId: params.parentAssignmentId || null,
        idempotencyKey,
      })
      .onConflictDoNothing()
      .returning();

    if (inserted) {
      created.push(inserted);

      // Enqueue sync record for external Sheets / AppSheet
      await enqueueSyncRecord({
        idempotencyKey: `SYNC_ASG_${inserted.assignmentId}`,
        entityType: 'assignment',
        entityId: inserted.assignmentId,
        targetSystem: 'appsheet',
        payload: inserted,
      });

      if (params.recountId) {
        await db
          .update(recountRequests)
          .set({
            newAssignmentId: inserted.assignmentId,
            status: 'REASSIGNED',
            updatedAt: new Date(),
          })
          .where(eq(recountRequests.recountId, params.recountId));
      }
    } else {
      skippedDuplicates.push(skuItem.sku);
    }
  }

  await recordActivityLog({
    actorUid: params.leaderUid,
    actorName: params.leaderName,
    action: params.isRecount ? 'RECOUNT_ASSIGNED' : 'LEADER_PULL_SUBMITTED',
    entityType: 'dcc_assignments',
    details: `Created ${created.length} assignments (${params.mpRole.toUpperCase()}), skipped ${skippedDuplicates.length} duplicates.`,
    status: 'SUCCESS',
  });

  return { created, skippedDuplicates };
}

export async function queryAssignments(params: {
  userRole: string;
  userUid: string;
  hubCode?: string;
  status?: string;
  mpRole?: string;
  frequency?: string;
  search?: string;
}) {
  const conditions: any[] = [];
  if (params.hubCode && params.hubCode !== 'ALL') {
    conditions.push(eq(dccAssignments.hubCode, params.hubCode));
  }

  // Server-side RBAC ownership isolation for IC & QA
  if (params.userRole === 'ic') {
    conditions.push(eq(dccAssignments.mpRole, 'ic'));
    conditions.push(eq(dccAssignments.productType, 'DRY'));
    conditions.push(eq(dccAssignments.picUid, params.userUid));
  } else if (params.userRole === 'qa') {
    conditions.push(eq(dccAssignments.mpRole, 'qa'));
    conditions.push(inArray(dccAssignments.productType, ['FRESH', 'FROZEN', 'CHILLER']));
    conditions.push(eq(dccAssignments.picUid, params.userUid));
  }

  if (params.status && params.status !== 'ALL') {
    conditions.push(eq(dccAssignments.status, params.status));
  }
  if (params.mpRole && params.mpRole !== 'ALL' && params.userRole !== 'ic' && params.userRole !== 'qa') {
    conditions.push(eq(dccAssignments.mpRole, params.mpRole));
  }
  if (params.frequency && params.frequency !== 'ALL') {
    conditions.push(eq(dccAssignments.frequency, params.frequency));
  }
  if (params.search && params.search.trim()) {
    const q = `%${params.search.trim()}%`;
    conditions.push(
      or(
        ilike(dccAssignments.sku, q),
        ilike(dccAssignments.productName, q),
        ilike(dccAssignments.sloc, q),
        ilike(dccAssignments.assignmentId, q),
        ilike(dccAssignments.picName, q)
      )
    );
  }

  const rows = await db
    .select()
    .from(dccAssignments)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(dccAssignments.createdAt))
    .limit(500);

  if (rows.length === 0) return [];

  const stockKeys = Array.from(new Set(rows.map((r) => r.stockKey)));
  const picUids = Array.from(new Set(rows.map((r) => r.picUid).filter((v): v is string => Boolean(v))));

  const [skuRows, picUserRows] = await Promise.all([
    db
      .select({
        stockKey: masterSkus.stockKey,
        imageUrl: masterSkus.imageUrl,
        barcode: masterSkus.barcode,
      })
      .from(masterSkus)
      .where(inArray(masterSkus.stockKey, stockKeys)),
    picUids.length > 0
      ? db
          .select({ uid: users.uid, avatarUrl: users.avatarUrl })
          .from(users)
          .where(inArray(users.uid, picUids))
      : Promise.resolve([]),
  ]);

  const skuMediaMap = new Map(skuRows.map((s) => [s.stockKey, s]));
  const picAvatarMap = new Map(picUserRows.map((u) => [u.uid, u.avatarUrl]));

  return rows.map((r) => {
    const media = skuMediaMap.get(r.stockKey);
    return {
      ...r,
      imageUrl: media?.imageUrl || null,
      barcode: media?.barcode || null,
      picAvatar: r.picUid ? picAvatarMap.get(r.picUid) || null : null,
    };
  });
}

export async function updateAssignmentStatus(params: {
  assignmentId: string;
  status: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
}) {
  const existing = await db
    .select()
    .from(dccAssignments)
    .where(eq(dccAssignments.assignmentId, params.assignmentId))
    .limit(1);

  if (!existing[0]) throw new Error('Assignment tidak ditemukan.');

  const [updated] = await db
    .update(dccAssignments)
    .set({ status: params.status, updatedAt: new Date() })
    .where(eq(dccAssignments.assignmentId, params.assignmentId))
    .returning();

  await recordActivityLog({
    actorUid: params.actorUid,
    actorName: params.actorName,
    actorRole: params.actorRole,
    action: 'ASSIGNMENT_STATUS_CHANGE',
    entityType: 'dcc_assignments',
    entityId: params.assignmentId,
    details: `Status changed to ${params.status}`,
    status: 'INFO',
  });

  return updated;
}

export async function deleteAssignmentById(params: {
  assignmentId: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
}) {
  const [existing] = await db
    .select()
    .from(dccAssignments)
    .where(eq(dccAssignments.assignmentId, params.assignmentId))
    .limit(1);
  if (!existing) throw new Error('Assignment tidak ditemukan.');

  await db.delete(recountRequests).where(eq(recountRequests.newAssignmentId, params.assignmentId));
  await db.delete(taAudits).where(eq(taAudits.assignmentId, params.assignmentId));
  await db.delete(countingTransactions).where(eq(countingTransactions.assignmentId, params.assignmentId));
  const [deleted] = await db
    .delete(dccAssignments)
    .where(eq(dccAssignments.assignmentId, params.assignmentId))
    .returning();

  await recordActivityLog({
    actorUid: params.actorUid,
    actorName: params.actorName,
    actorRole: params.actorRole,
    action: 'ASSIGNMENT_DELETED',
    entityType: 'dcc_assignments',
    entityId: params.assignmentId,
    details: `Hapus assignment ${existing.sku} (${existing.sloc}) PIC ${existing.picName}`,
    status: 'WARNING',
  });

  return deleted;
}

export async function deleteCountingById(params: {
  countingId: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
}) {
  const [existing] = await db
    .select()
    .from(countingTransactions)
    .where(eq(countingTransactions.countingId, params.countingId))
    .limit(1);
  if (!existing) throw new Error('Transaksi counting tidak ditemukan.');

  await db.delete(taAudits).where(eq(taAudits.countingId, params.countingId));
  await db.delete(recountRequests).where(eq(recountRequests.countingId, params.countingId));
  const [deleted] = await db
    .delete(countingTransactions)
    .where(eq(countingTransactions.countingId, params.countingId))
    .returning();

  await recordActivityLog({
    actorUid: params.actorUid,
    actorName: params.actorName,
    actorRole: params.actorRole,
    action: 'COUNTING_DELETED',
    entityType: 'counting_transactions',
    entityId: params.countingId,
    details: `Hapus transaksi counting ${existing.sku} (${existing.countingId})`,
    status: 'WARNING',
  });

  return deleted;
}

export async function deleteTaAuditById(params: {
  auditId: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
}) {
  const [deleted] = await db
    .delete(taAudits)
    .where(eq(taAudits.auditId, params.auditId))
    .returning();
  if (!deleted) throw new Error('Data audit TA tidak ditemukan.');

  await recordActivityLog({
    actorUid: params.actorUid,
    actorName: params.actorName,
    actorRole: params.actorRole,
    action: 'TA_AUDIT_DELETED',
    entityType: 'ta_audits',
    entityId: params.auditId,
    details: `Hapus keputusan TA Audit ${deleted.auditId} (SKU ${deleted.sku})`,
    status: 'WARNING',
  });

  return deleted;
}

export async function deleteExcelImportById(params: {
  importId: string;
  actorUid: string;
  actorName: string;
}) {
  await db.delete(excelImportErrors).where(eq(excelImportErrors.importId, params.importId));
  await db.delete(excelReferenceSummaries).where(eq(excelReferenceSummaries.importId, params.importId));
  await db.delete(excelImportSheets).where(eq(excelImportSheets.importId, params.importId));
  const [deleted] = await db
    .delete(excelImports)
    .where(eq(excelImports.importId, params.importId))
    .returning();
  if (!deleted) throw new Error('Riwayat import Excel tidak ditemukan.');

  await recordActivityLog({
    actorUid: params.actorUid,
    actorName: params.actorName,
    action: 'EXCEL_IMPORT_DELETED',
    entityType: 'excel_imports',
    entityId: params.importId,
    details: `Hapus log import Excel ${deleted.fileName}`,
    status: 'WARNING',
  });
  return deleted;
}

// ============================================================================
// COUNTING TRANSACTIONS (IMMUTABLE MULTI-BATCH, SAVE INPUT vs SUBMIT COUNTING)
// ============================================================================

export async function saveOrSubmitCounting(params: {
  assignmentId: string;
  fisikGood: number;
  fisikBad: number;
  salesQty: number;
  slocActual: string;
  slocMatchStatus: 'Match' | 'Unmatch';
  unmatchReason?: string;
  batchCode?: string;
  expiredDate?: string;
  wmsContext?: 'GENERAL' | 'INBOUND_WMS' | 'SALES_DISPLAY';
  wmsMinDays?: number | null;
  msltcStatus?: string;
  badStockReason?: string;
  remarks?: string;
  evidenceUrl?: string;
  isDraft: boolean;
  idempotencyKey?: string;
  openedAtIso?: string;
  geoLocation?: string;
  rawDataJson?: string;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  actorRole: string;
}) {
  const [assignment] = await db
    .select()
    .from(dccAssignments)
    .where(eq(dccAssignments.assignmentId, params.assignmentId))
    .limit(1);

  if (!assignment) {
    throw new Error('Assignment tidak ditemukan.');
  }

  // Ownership check for IC & QA
  if ((params.actorRole === 'ic' || params.actorRole === 'qa') && assignment.picUid && assignment.picUid !== params.actorUid) {
    throw new Error('Akses ditolak: Anda tidak berhak menghitung assignment milik PIC lain.');
  }

  // Classification check
  if (params.actorRole === 'ic' && assignment.productType !== 'DRY') {
    throw new Error('Akses ditolak: Role IC hanya menangani produk DRY.');
  }
  if (params.actorRole === 'qa' && assignment.productType === 'DRY') {
    throw new Error('Akses ditolak: Role QA hanya menangani produk FRESH / FROZEN / CHILLER.');
  }

  if (assignment.status === 'CANCELLED') {
    throw new Error('Assignment ini sudah dibatalkan oleh Leader.');
  }

  const prevCountings = await db
    .select()
    .from(countingTransactions)
    .where(eq(countingTransactions.assignmentId, assignment.assignmentId))
    .orderBy(desc(countingTransactions.versionNo));

  const nextVersion = prevCountings.length > 0 ? prevCountings[0].versionNo + 1 : 1;

  const calc = computeCountingFormula({
    fisikGood: params.fisikGood,
    fisikBad: params.fisikBad,
    salesQty: params.salesQty,
    availableSystem: assignment.availableSystem,
    slocMatchStatus: params.slocMatchStatus,
  });

  // Strict Gap (+/-), Unmatch SLOC, & Bad Stock validation upon final Submit
  if (!params.isDraft) {
    const hasGap = calc.variance !== 0;
    const hasSlocUnmatch = params.slocMatchStatus === 'Unmatch';
    const hasBadStock = (params.msltcStatus || 'SKU Aman') === 'SKU Bad' || calc.fisikBad > 0;
    const hasEvidence = Boolean(params.evidenceUrl && String(params.evidenceUrl).trim());
    const hasExplanation = Boolean(
      (params.remarks && params.remarks.trim()) ||
        (params.unmatchReason && params.unmatchReason.trim()) ||
        (params.badStockReason && params.badStockReason.trim())
    );

    if (hasGap || hasSlocUnmatch || hasBadStock) {
      if (!hasEvidence) {
        throw new Error(
          'WAJIB melampirkan Foto Bukti (Evidence) karena ditemukan Unmatch SLOC, Gap Plus/Minus, atau Bad Stock.'
        );
      }
      if (!hasExplanation) {
        throw new Error(
          'WAJIB mengisi alasan/keterangan kenapa terjadi Gap (+/-), Unmatch SLOC, atau Bad Stock sebelum Submit.'
        );
      }
      if (hasSlocUnmatch && !(params.unmatchReason && params.unmatchReason.trim())) {
        throw new Error('Alasan kenapa SLOC Unmatch wajib diisi.');
      }
      if (hasBadStock && !(params.badStockReason && params.badStockReason.trim()) && !(params.remarks && params.remarks.trim())) {
        throw new Error('Keterangan Bad Stock / Near ED wajib diisi.');
      }
    }
  }

  // Compute duration & SHA-256 photo hash & fraud/cheat anomaly signals
  const nowMs = Date.now();
  let durationSec: number | null = null;
  if (params.openedAtIso) {
    const openedMs = new Date(params.openedAtIso).getTime();
    if (!Number.isNaN(openedMs) && openedMs <= nowMs) {
      durationSec = Math.max(0, Math.round((nowMs - openedMs) / 1000));
    }
  }
  if (durationSec === null && assignment.createdAt) {
    const createdMs = new Date(assignment.createdAt).getTime();
    if (!Number.isNaN(createdMs) && createdMs <= nowMs) {
      durationSec = Math.max(0, Math.round((nowMs - createdMs) / 1000));
    }
  }

  const evidenceStr = params.evidenceUrl ? String(params.evidenceUrl).trim() : '';
  const evidenceHash = evidenceStr
    ? crypto.createHash('sha256').update(evidenceStr).digest('hex')
    : null;

  const fraudFlags: CountingFraudFlag[] = [];
  if (!params.isDraft) {
    const thirtyMinsAgo = new Date(nowMs - 30 * 60_000);
    const recentByPic = await db
      .select()
      .from(countingTransactions)
      .where(
        and(
          eq(countingTransactions.countedByUid, params.actorUid),
          eq(countingTransactions.isDraft, false),
          gte(countingTransactions.createdAt, thirtyMinsAgo)
        )
      )
      .orderBy(desc(countingTransactions.createdAt))
      .limit(25);

    const lastTx = recentByPic[0];
    const gapSinceLastSec =
      lastTx?.createdAt ? Math.round((nowMs - new Date(lastTx.createdAt).getTime()) / 1000) : null;

    // 1) Bypass / Speed-run counting (< 8s)
    if ((durationSec !== null && durationSec < 8) || (gapSinceLastSec !== null && gapSinceLastSec < 8)) {
      fraudFlags.push({
        code: 'BYPASS_FAST_COUNT',
        severity: 'CRITICAL',
        label: 'Bypass Cepat (< 8 Detik)',
        detail: `Submit diselesaikan dalam ${Math.min(durationSec ?? 99, gapSinceLastSec ?? 99)} detik — berisiko tidak menghitung fisik rak secara riil.`,
      });
    }

    // 2) "1 ED" bulk stock or suspiciously repeated identical ED across >= 4 distinct SKUs
    const edTrimmed = (params.expiredDate || '').trim();
    const remarksLower = (params.remarks || '').toLowerCase();
    if (edTrimmed) {
      const sameEdSkus = new Set(
        recentByPic
          .filter((r) => (r.expiredDate || '').trim() === edTrimmed && r.sku !== assignment.sku)
          .map((r) => r.sku)
      );
      if (sameEdSkus.size >= 3) {
        fraudFlags.push({
          code: 'SINGLE_ED_BULK_STOCK',
          severity: 'HIGH',
          label: '1 ED Berulang (Multi-SKU)',
          detail: `Tanggal ED ${edTrimmed} identik dipakai pada ${sameEdSkus.size + 1} SKU berbeda dalam 30 menit terakhir.`,
        });
      } else if (
        calc.totalFisik >= 24 &&
        prevCountings.length === 0 &&
        !remarksLower.includes('1 ed') &&
        !remarksLower.includes('single ed') &&
        !remarksLower.includes('sama')
      ) {
        fraudFlags.push({
          code: 'SINGLE_ED_BULK_STOCK',
          severity: 'MEDIUM',
          label: '1 ED Stok Besar (>= 24)',
          detail: `Qty fisik ${calc.totalFisik} pcs hanya diinput 1 Expired Date (${edTrimmed}) tanpa keterangan FEFO/multi-batch.`,
        });
      }
    }

    // 3) Blind copy of system stock (>= 5 exact system matches consecutively in 10 mins)
    const tenMinsAgo = nowMs - 10 * 60_000;
    const recentExactCopies = recentByPic.filter(
      (r) =>
        r.createdAt &&
        new Date(r.createdAt).getTime() >= tenMinsAgo &&
        r.fisikGood === r.availableSystem &&
        r.fisikBad === 0 &&
        r.salesQty === 0
    );
    if (
      calc.fisikGood === assignment.availableSystem &&
      calc.fisikBad === 0 &&
      calc.salesQty === 0 &&
      recentExactCopies.length >= 4
    ) {
      fraudFlags.push({
        code: 'BLIND_SYSTEM_COPY',
        severity: 'HIGH',
        label: 'Pola Blind Copy Sistem',
        detail: `${recentExactCopies.length + 1} SKU berturut-turut dalam 10 menit persis sama dengan Available Sistem tanpa selisih/bad stock.`,
      });
    }

    // 4) Duplicate evidence photo reused on a different SKU
    if (evidenceHash) {
      const dupPhoto = await db
        .select({ sku: countingTransactions.sku, countingId: countingTransactions.countingId })
        .from(countingTransactions)
        .where(
          and(
            eq(countingTransactions.evidenceHash, evidenceHash),
            ne(countingTransactions.sku, assignment.sku)
          )
        )
        .limit(1);
      if (dupPhoto.length > 0) {
        fraudFlags.push({
          code: 'DUPLICATE_EVIDENCE_PHOTO',
          severity: 'CRITICAL',
          label: 'Foto Bukti Duplikat',
          detail: `File foto evidence ini identik (SHA-256) dengan foto yang pernah dipakai di SKU ${dupPhoto[0].sku}.`,
        });
      }
    }

    // 5) High variance with weak explanation
    if (Math.abs(calc.variance) >= 10 && String(params.remarks || '').trim().length < 6) {
      fraudFlags.push({
        code: 'HIGH_VARIANCE_NO_EXPLANATION',
        severity: 'MEDIUM',
        label: 'Selisih Besar Minim Alasan',
        detail: `Variance ${calc.variance > 0 ? `+${calc.variance}` : calc.variance} dengan catatan kurang rinci.`,
      });
    }
  }

  const severityScore: Record<CountingFraudFlag['severity'], number> = {
    LOW: 10,
    MEDIUM: 25,
    HIGH: 45,
    CRITICAL: 65,
  };
  const fraudScore = Math.min(
    100,
    fraudFlags.reduce((acc, f) => acc + (severityScore[f.severity] || 20), 0)
  );

  // Pull original dynamic Excel row data from masterSkus if not passed explicitly
  let rowRawDataJson = params.rawDataJson || '{}';
  if (rowRawDataJson === '{}') {
    const [masterRow] = await db
      .select({ rawDataJson: masterSkus.rawDataJson })
      .from(masterSkus)
      .where(eq(masterSkus.stockKey, assignment.stockKey))
      .limit(1);
    if (masterRow?.rawDataJson) rowRawDataJson = masterRow.rawDataJson;
  }

  const countingId = `CNT-${assignment.hubCode}-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 5)
    .toUpperCase()}`;

  const idemKey =
    params.idempotencyKey ||
    `CNT::${assignment.assignmentId}::v${nextVersion}::${params.isDraft ? 'DRAFT' : 'SUBMIT'}`;

  const result = params.isDraft ? 'PENDING' : calc.result;

  const wmsCtx: 'GENERAL' | 'INBOUND_WMS' | 'SALES_DISPLAY' =
    params.wmsContext === 'INBOUND_WMS' || params.wmsContext === 'SALES_DISPLAY'
      ? params.wmsContext
      : 'GENERAL';

  const [targetRow] = await db
    .select()
    .from(dccTargetSettings)
    .where(eq(dccTargetSettings.hubCode, assignment.hubCode))
    .limit(1);

  const wmsEval = evaluateWmsShelfLife({
    expiredDate: params.expiredDate,
    productType: assignment.productType,
    wmsContext: wmsCtx,
    inboundMinDaysDry: targetRow?.inboundMinDaysDry ?? 90,
    inboundMinDaysPerishable: targetRow?.inboundMinDaysPerishable ?? 30,
    salesMinDays: targetRow?.salesMinDays ?? 14,
  });

  const resolvedMsltcStatus = params.msltcStatus || wmsEval.msltcStatus;
  const resolvedWmsMinDays = params.wmsMinDays ?? wmsEval.requiredMinDays;

  const [inserted] = await db
    .insert(countingTransactions)
    .values({
      countingId,
      assignmentId: assignment.assignmentId,
      stockKey: assignment.stockKey,
      sku: assignment.sku,
      hubCode: assignment.hubCode,
      fisikGood: calc.fisikGood,
      fisikBad: calc.fisikBad,
      salesQty: calc.salesQty,
      totalFisik: calc.totalFisik,
      systemStock: assignment.systemStock,
      availableSystem: assignment.availableSystem,
      variance: calc.variance,
      result,
      slocSystem: assignment.sloc,
      slocActual: (params.slocActual || assignment.sloc).toUpperCase().trim(),
      slocMatchStatus: params.slocMatchStatus,
      unmatchReason: params.unmatchReason || null,
      batchCode: params.batchCode || `B-${nextVersion}`,
      expiredDate: params.expiredDate || null,
      wmsContext: wmsCtx,
      wmsMinDays: resolvedWmsMinDays,
      msltcStatus: resolvedMsltcStatus,
      badStockReason: params.badStockReason || null,
      remarks: params.remarks || null,
      evidenceUrl: params.evidenceUrl || null,
      isDraft: params.isDraft,
      isRecount: assignment.isRecount,
      versionNo: nextVersion,
      countedByUid: params.actorUid,
      countedByName: params.actorName,
      countedByEmail: params.actorEmail,
      idempotencyKey: idemKey,
      fraudFlagsJson: JSON.stringify(fraudFlags),
      fraudScore,
      countingDurationSec: durationSec,
      evidenceHash,
      geoLocation: params.geoLocation || null,
      rawDataJson: rowRawDataJson,
      submittedAt: params.isDraft ? null : new Date(),
    })
    .onConflictDoNothing()
    .returning();

  const savedTx = inserted || prevCountings[0];

  const nextAssignmentStatus = params.isDraft ? 'IN_PROGRESS' : 'COMPLETED';
  await db
    .update(dccAssignments)
    .set({
      status: nextAssignmentStatus,
      updatedAt: new Date(),
    })
    .where(eq(dccAssignments.assignmentId, assignment.assignmentId));

  await upsertOpnameRecords([
    {
      taskId: assignment.assignmentId,
      sku: assignment.sku,
      productName: assignment.productName,
      sloc: assignment.sloc,
      rak: assignment.sloc.split('-').slice(0, 3).join('-') || assignment.sloc,
      systemStock: assignment.availableSystem,
      actualStock: calc.totalFisik,
      difference: calc.variance,
      discrepancyType: calc.variance < 0 ? 'LDP' : calc.variance > 0 ? 'LBH' : 'MATCH',
      status: params.isDraft ? 'IN_PROGRESS' : 'COUNTED',
      condition: params.slocMatchStatus,
      countedBy: params.actorName,
      countedByUid: params.actorUid,
      evidenceUrl: params.evidenceUrl,
      notes: params.remarks,
      locationName: assignment.hubCode,
    },
  ]);

  await enqueueSyncRecord({
    idempotencyKey: `SYNC_CNT_${savedTx.countingId}`,
    entityType: 'counting',
    entityId: savedTx.countingId,
    targetSystem: 'appsheet',
    payload: savedTx,
  });

  await recordActivityLog({
    actorUid: params.actorUid,
    actorName: params.actorName,
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    action: params.isDraft ? 'COUNTING_SAVED_DRAFT' : 'COUNTING_SUBMITTED',
    entityType: 'counting_transactions',
    entityId: savedTx.countingId,
    details: `${assignment.sku} (${assignment.assignmentId}): Total=${calc.totalFisik}, Avail=${assignment.availableSystem}, Var=${calc.variance}, Result=${result}${fraudFlags.length > 0 ? ` | ANOMALI: ${fraudFlags.map((f) => f.label).join(', ')}` : ''}`,
    status: fraudFlags.length > 0 || result === 'UNMATCH' ? 'WARNING' : 'SUCCESS',
  });

  return {
    transaction: savedTx,
    formula: calc,
    fraudFlags,
    fraudScore,
  };
}

export async function getCountingHistory(params: {
  userRole: string;
  userUid: string;
  assignmentId?: string;
  hubCode?: string;
  sku?: string;
  search?: string;
  sloc?: string;
  result?: string;
  picUid?: string;
  isRecount?: string;
  sourceType?: string;
  batchCode?: string;
  dateFrom?: string;
  dateTo?: string;
}) {
  const conditions: any[] = [];
  if (params.assignmentId) {
    conditions.push(eq(countingTransactions.assignmentId, params.assignmentId));
  }
  if (params.hubCode && params.hubCode !== 'ALL') {
    conditions.push(eq(countingTransactions.hubCode, params.hubCode));
  }
  if (params.userRole === 'ic' || params.userRole === 'qa') {
    conditions.push(eq(countingTransactions.countedByUid, params.userUid));
  } else if (params.picUid && params.picUid !== 'ALL') {
    conditions.push(eq(countingTransactions.countedByUid, params.picUid));
  }
  if (params.sku && params.sku.trim()) {
    conditions.push(ilike(countingTransactions.sku, `%${params.sku.trim()}%`));
  }
  if (params.sloc && params.sloc.trim()) {
    const sq = `%${params.sloc.trim()}%`;
    conditions.push(or(ilike(countingTransactions.slocActual, sq), ilike(countingTransactions.slocSystem, sq)));
  }
  if (params.result && params.result !== 'ALL') {
    conditions.push(eq(countingTransactions.result, params.result));
  }
  if (params.isRecount === 'true') {
    conditions.push(eq(countingTransactions.isRecount, true));
  } else if (params.isRecount === 'false') {
    conditions.push(eq(countingTransactions.isRecount, false));
  }
  if (params.sourceType && params.sourceType !== 'ALL') {
    conditions.push(eq(countingTransactions.sourceType, params.sourceType));
  }
  if (params.batchCode && params.batchCode.trim()) {
    conditions.push(ilike(countingTransactions.batchCode, `%${params.batchCode.trim()}%`));
  }

  const rows = await db
    .select()
    .from(countingTransactions)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(countingTransactions.createdAt))
    .limit(1000);

  if (rows.length === 0) return [];

  const assignmentIds = Array.from(new Set(rows.map((r) => r.assignmentId)));
  const countingIds = Array.from(new Set(rows.map((r) => r.countingId)));
  const skus = Array.from(new Set(rows.map((r) => r.sku)));
  const countedByUids = Array.from(
    new Set(rows.map((r) => r.countedByUid).filter((v): v is string => Boolean(v)))
  );

  const [asgRows, skuRows, auditRows, counterUserRows] = await Promise.all([
    db
      .select({
        assignmentId: dccAssignments.assignmentId,
        productName: dccAssignments.productName,
        productType: dccAssignments.productType,
        mpRole: dccAssignments.mpRole,
        parentAssignmentId: dccAssignments.parentAssignmentId,
      })
      .from(dccAssignments)
      .where(inArray(dccAssignments.assignmentId, assignmentIds)),
    db
      .select({
        sku: masterSkus.sku,
        productName: masterSkus.productName,
        productType: masterSkus.productType,
        imageUrl: masterSkus.imageUrl,
        rawDataJson: masterSkus.rawDataJson,
      })
      .from(masterSkus)
      .where(inArray(masterSkus.sku, skus)),
    db
      .select()
      .from(taAudits)
      .where(inArray(taAudits.countingId, countingIds))
      .orderBy(desc(taAudits.createdAt)),
    countedByUids.length > 0
      ? db
          .select({
            uid: users.uid,
            fullName: users.fullName,
            avatarUrl: users.avatarUrl,
            role: users.role,
            username: users.username,
          })
          .from(users)
          .where(inArray(users.uid, countedByUids))
      : Promise.resolve([]),
  ]);

  const asgMap = new Map(asgRows.map((a) => [a.assignmentId, a]));
  const skuMap = new Map(skuRows.map((s) => [s.sku, s]));
  const counterMap = new Map(counterUserRows.map((u) => [u.uid, u]));
  const latestAuditMap = new Map<string, (typeof auditRows)[number]>();
  for (const au of auditRows) {
    if (!latestAuditMap.has(au.countingId)) {
      latestAuditMap.set(au.countingId, au);
    }
  }

  const enriched = rows.map((r) => {
    const asg = asgMap.get(r.assignmentId);
    const skuInfo = skuMap.get(r.sku);
    const au = latestAuditMap.get(r.countingId);
    const counter = r.countedByUid ? counterMap.get(r.countedByUid) : null;
    return {
      ...r,
      countedByName: counter?.fullName || r.countedByName,
      countedByAvatar: counter?.avatarUrl || null,
      countedByRole: counter?.role || asg?.mpRole || null,
      countedByUsername: counter?.username || null,
      productName: asg?.productName || skuInfo?.productName || null,
      productType: asg?.productType || skuInfo?.productType || null,
      imageUrl: skuInfo?.imageUrl || null,
      rawDataJson: r.rawDataJson && r.rawDataJson !== '{}' ? r.rawDataJson : (skuInfo?.rawDataJson || '{}'),
      mpRole: asg?.mpRole || null,
      parentAssignmentId: asg?.parentAssignmentId || null,
      latestAudit: au
        ? {
            auditId: au.auditId,
            auditResult: au.auditResult,
            matchStatus: au.matchStatus,
            validationStatus: au.validationStatus,
            auditNotes: au.auditNotes,
            auditorName: au.auditorName,
            createdAt: au.createdAt,
          }
        : null,
    };
  });

  return enriched.filter((item) => {
    if (params.search && params.search.trim()) {
      const q = params.search.toLowerCase().trim();
      const hit =
        item.sku.toLowerCase().includes(q) ||
        (item.productName || '').toLowerCase().includes(q) ||
        item.countingId.toLowerCase().includes(q) ||
        item.assignmentId.toLowerCase().includes(q) ||
        item.slocActual.toLowerCase().includes(q) ||
        (item.countedByName || '').toLowerCase().includes(q);
      if (!hit) return false;
    }
    if (params.dateFrom || params.dateTo) {
      const dt = item.createdAt ? new Date(item.createdAt).toISOString().slice(0, 10) : '';
      if (params.dateFrom && dt && dt < params.dateFrom) return false;
      if (params.dateTo && dt && dt > params.dateTo) return false;
    }
    return true;
  });
}

// ============================================================================
// TECHNICAL AUDIT GATE, VALIDATION & IMMUTABLE RECOUNT
// ============================================================================

export async function createTaAuditDecision(params: {
  countingId: string;
  auditResult: 'CLEARED' | 'NOT_CLEARED';
  matchStatus: 'MATCH' | 'UNMATCH';
  validationStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'RECOUNT_REQUIRED';
  auditNotes?: string;
  recountReason?: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
}) {
  const [counting] = await db
    .select()
    .from(countingTransactions)
    .where(eq(countingTransactions.countingId, params.countingId))
    .limit(1);

  if (!counting) throw new Error('Transaksi counting tidak ditemukan.');

  const prevAudits = await db
    .select()
    .from(taAudits)
    .where(eq(taAudits.countingId, counting.countingId))
    .orderBy(desc(taAudits.versionNo));

  const nextVersion = prevAudits.length > 0 ? prevAudits[0].versionNo + 1 : 1;
  const auditId = `AUD-${counting.hubCode}-${Date.now().toString(36).toUpperCase()}`;

  const [insertedAudit] = await db
    .insert(taAudits)
    .values({
      auditId,
      countingId: counting.countingId,
      assignmentId: counting.assignmentId,
      stockKey: counting.stockKey,
      sku: counting.sku,
      hubCode: counting.hubCode,
      sloc: counting.slocActual || counting.slocSystem,
      auditorUid: params.actorUid,
      auditorName: params.actorName,
      auditorRole: params.actorRole,
      systemStock: counting.systemStock,
      availableSystem: counting.availableSystem,
      physicalResult: counting.totalFisik,
      variance: counting.variance,
      auditResult: params.auditResult,
      matchStatus: params.matchStatus,
      validationStatus: params.validationStatus,
      evidenceUrl: counting.evidenceUrl,
      auditNotes: params.auditNotes || null,
      versionNo: nextVersion,
    })
    .returning();

  // Enforce Audit Gate state on Assignment
  const gateStatus =
    params.auditResult === 'CLEARED' && params.matchStatus === 'MATCH'
      ? 'CLEARED'
      : 'NOT_CLEARED';

  const nextAssignmentStatus =
    params.validationStatus === 'RECOUNT_REQUIRED'
      ? 'RECOUNT_REQUESTED'
      : params.validationStatus === 'APPROVED' && gateStatus === 'CLEARED'
      ? 'COMPLETED'
      : 'IN_PROGRESS';

  await db
    .update(dccAssignments)
    .set({
      taGateStatus: gateStatus,
      status: nextAssignmentStatus,
      updatedAt: new Date(),
    })
    .where(eq(dccAssignments.assignmentId, counting.assignmentId));

  let recountReq = null;
  if (params.validationStatus === 'RECOUNT_REQUIRED') {
    const recountId = `RCNT-${counting.hubCode}-${Date.now().toString(36).toUpperCase()}`;
    const [reqRow] = await db
      .insert(recountRequests)
      .values({
        recountId,
        parentAssignmentId: counting.assignmentId,
        countingId: counting.countingId,
        auditId,
        stockKey: counting.stockKey,
        sku: counting.sku,
        hubCode: counting.hubCode,
        requestedByUid: params.actorUid,
        requestedByName: params.actorName,
        reason: params.recountReason || params.auditNotes || 'TA meminta hitung ulang (Recount Required)',
        status: 'OPEN',
      })
      .returning();
    recountReq = reqRow;
  }

  await recordActivityLog({
    actorUid: params.actorUid,
    actorName: params.actorName,
    actorRole: params.actorRole,
    action: 'TA_AUDIT_DECISION',
    entityType: 'ta_audits',
    entityId: auditId,
    details: `${counting.sku}: ${params.auditResult} + ${params.matchStatus} (${params.validationStatus})`,
    status: gateStatus === 'CLEARED' ? 'SUCCESS' : 'WARNING',
  });

  return { audit: insertedAudit, recountRequest: recountReq, gateStatus };
}

export async function getTaAuditsAndRecounts(hubCode?: string) {
  const auditCond = hubCode && hubCode !== 'ALL' ? eq(taAudits.hubCode, hubCode) : undefined;
  const recCond = hubCode && hubCode !== 'ALL' ? eq(recountRequests.hubCode, hubCode) : undefined;

  const [audits, recounts] = await Promise.all([
    db.select().from(taAudits).where(auditCond).orderBy(desc(taAudits.createdAt)).limit(500),
    db.select().from(recountRequests).where(recCond).orderBy(desc(recountRequests.createdAt)).limit(200),
  ]);
  return { audits, recounts };
}

// ============================================================================
// PROGRESS & COVERAGE ANALYTICS (UNIQUE COVERAGE vs RECOUNT ACTIVITY)
// ============================================================================

export async function getProgressMetrics(params: {
  hubCode?: string;
  periodType?: 'Daily' | 'Weekly' | 'Monthly' | 'Quarterly' | 'ALL';
  date?: string;
  picUid?: string;
  productType?: string;
  sloc?: string;
}) {
  const hub = params.hubCode && params.hubCode !== 'ALL' ? params.hubCode : 'JBG';

  const [skusCountRes, allAssignments, allCountings, allAudits, targetRows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(masterSkus)
      .where(and(eq(masterSkus.isActive, true), eq(masterSkus.hubCode, hub))),
    db.select().from(dccAssignments).where(eq(dccAssignments.hubCode, hub)),
    db.select().from(countingTransactions).where(eq(countingTransactions.hubCode, hub)),
    db.select().from(taAudits).where(eq(taAudits.hubCode, hub)),
    db.select().from(dccTargetSettings).where(eq(dccTargetSettings.hubCode, hub)).limit(1),
  ]);

  const filteredAssignments = allAssignments.filter((a) => {
    if (params.periodType && params.periodType !== 'ALL' && a.frequency !== params.periodType) return false;
    if (params.date && !a.dccDate.startsWith(params.date)) return false;
    if (params.picUid && params.picUid !== 'ALL' && a.picUid !== params.picUid) return false;
    if (params.productType && params.productType !== 'ALL' && a.productType !== params.productType) return false;
    if (params.sloc && params.sloc !== 'ALL' && !a.sloc.includes(params.sloc)) return false;
    return true;
  });

  const validAssignmentIds = new Set(filteredAssignments.map((a) => a.assignmentId));
  const filteredCountings = allCountings.filter((c) => validAssignmentIds.has(c.assignmentId) && !c.isDraft);
  const filteredAudits = allAudits.filter((au) => validAssignmentIds.has(au.assignmentId));

  const uniqueSkuAssigned = new Set(filteredAssignments.map((a) => a.stockKey)).size;
  // Unique SKU Counted strictly deduplicates by stockKey (Recount NEVER inflates Unique SKU Coverage!)
  const uniqueSkuCounted = new Set(filteredCountings.map((c) => c.stockKey)).size;
  const recountTransactions = filteredCountings.filter((c) => c.isRecount).length;
  const completedAssignments = filteredAssignments.filter((a) => a.status === 'COMPLETED').length;
  const pendingAssignments = filteredAssignments.filter((a) => a.status === 'ASSIGNED' || a.status === 'IN_PROGRESS').length;
  const matchCount = filteredCountings.filter((c) => c.result === 'MATCH').length;
  const unmatchCount = filteredCountings.filter((c) => c.result === 'UNMATCH').length;
  const clearedCount = filteredAudits.filter((a) => a.auditResult === 'CLEARED').length;
  const notClearedCount = filteredAudits.filter((a) => a.auditResult === 'NOT_CLEARED').length;

  const totalMasterSkus = skusCountRes[0]?.count ?? 0;
  const targets = targetRows[0] || {
    hubCode: hub,
    dailyTarget: 50,
    weeklyTarget: 300,
    monthlyTarget: 1200,
    quarterlyTarget: 3600,
    inboundMinDaysDry: 90,
    inboundMinDaysPerishable: 30,
    salesMinDays: 14,
  };

  return {
    hubCode: hub,
    totalMasterSkus,
    uniqueSkuAssigned,
    uniqueSkuCounted,
    totalAssignments: filteredAssignments.length,
    totalCountingTransactions: filteredCountings.length,
    recountTransactions,
    completedAssignments,
    pendingAssignments,
    matchCount,
    unmatchCount,
    clearedCount,
    notClearedCount,
    coveragePct: totalMasterSkus > 0 ? Number(((uniqueSkuCounted / totalMasterSkus) * 100).toFixed(2)) : 0,
    progressPct:
      filteredAssignments.length > 0
        ? Math.round((completedAssignments / filteredAssignments.length) * 100)
        : 0,
    targets,
  };
}

export async function upsertTargetSettings(params: {
  hubCode: string;
  dailyTarget: number;
  weeklyTarget: number;
  monthlyTarget: number;
  quarterlyTarget: number;
  inboundMinDaysDry?: number;
  inboundMinDaysPerishable?: number;
  salesMinDays?: number;
  updatedBy: string;
}) {
  const [existing] = await db
    .select()
    .from(dccTargetSettings)
    .where(eq(dccTargetSettings.hubCode, params.hubCode))
    .limit(1);

  const inbDry = Math.max(1, Number(params.inboundMinDaysDry ?? existing?.inboundMinDaysDry ?? 90));
  const inbPer = Math.max(1, Number(params.inboundMinDaysPerishable ?? existing?.inboundMinDaysPerishable ?? 30));
  const slsMin = Math.max(1, Number(params.salesMinDays ?? existing?.salesMinDays ?? 14));

  const [row] = await db
    .insert(dccTargetSettings)
    .values({
      hubCode: params.hubCode,
      dailyTarget: Math.max(1, Number(params.dailyTarget) || 50),
      weeklyTarget: Math.max(1, Number(params.weeklyTarget) || 300),
      monthlyTarget: Math.max(1, Number(params.monthlyTarget) || 1200),
      quarterlyTarget: Math.max(1, Number(params.quarterlyTarget) || 3600),
      inboundMinDaysDry: inbDry,
      inboundMinDaysPerishable: inbPer,
      salesMinDays: slsMin,
      updatedBy: params.updatedBy,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: dccTargetSettings.hubCode,
      set: {
        dailyTarget: Math.max(1, Number(params.dailyTarget) || 50),
        weeklyTarget: Math.max(1, Number(params.weeklyTarget) || 300),
        monthlyTarget: Math.max(1, Number(params.monthlyTarget) || 1200),
        quarterlyTarget: Math.max(1, Number(params.quarterlyTarget) || 3600),
        inboundMinDaysDry: inbDry,
        inboundMinDaysPerishable: inbPer,
        salesMinDays: slsMin,
        updatedBy: params.updatedBy,
        updatedAt: new Date(),
      },
    })
    .returning();
  return row;
}

// ============================================================================
// JBG CHAT (MULTI-ROOM + PRIVATE DM + REPLY + READ STATUS)
// ============================================================================

export function isUserAuthorizedForChatRoom(roomId: string, uid: string, role: string): boolean {
  if (role === 'super_admin') return true;
  if (roomId === 'hub:JBG' || roomId.startsWith('hub:')) return true;
  if (roomId === 'role:ta') return role === 'ta_leader' || role === 'ta_mobile';
  if (roomId === 'role:leader') return role === 'leader_hub' || role === 'ta_leader';
  if (roomId === 'role:ic') return role === 'ic' || role === 'leader_hub';
  if (roomId === 'role:qa') return role === 'qa' || role === 'leader_hub';
  if (roomId.startsWith('dm:')) {
    const parts = roomId.replace('dm:', '').split('__');
    return parts.includes(uid);
  }
  return false;
}

export async function getJbgChatMessages(params: {
  roomId: string;
  uid: string;
  role: string;
  search?: string;
}) {
  if (!isUserAuthorizedForChatRoom(params.roomId, params.uid, params.role)) {
    throw new Error('Anda tidak memiliki akses ke room chat ini.');
  }

  const rows = await db
    .select()
    .from(jbgChatMessages)
    .where(eq(jbgChatMessages.roomId, params.roomId))
    .orderBy(asc(jbgChatMessages.createdAt))
    .limit(200);

  const senderUids = Array.from(new Set(rows.map((m) => m.senderUid).filter(Boolean)));
  const senderRows =
    senderUids.length > 0
      ? await db
          .select({
            uid: users.uid,
            fullName: users.fullName,
            avatarUrl: users.avatarUrl,
            username: users.username,
          })
          .from(users)
          .where(inArray(users.uid, senderUids))
      : [];
  const senderMap = new Map(senderRows.map((u) => [u.uid, u]));

  const enrichedRows = rows.map((m) => {
    const sender = senderMap.get(m.senderUid);
    return {
      ...m,
      senderName: sender?.fullName || m.senderName,
      senderAvatar: sender?.avatarUrl || null,
      senderUsername: sender?.username || null,
    };
  });

  if (params.search && params.search.trim()) {
    const q = params.search.trim().toLowerCase();
    return enrichedRows.filter(
      (m) =>
        !m.isDeleted &&
        (m.text.toLowerCase().includes(q) || m.senderName.toLowerCase().includes(q))
    );
  }
  return enrichedRows;
}

export async function sendJbgChatMessage(params: {
  roomId: string;
  roomType: 'group' | 'private';
  hubCode?: string;
  senderUid: string;
  senderName: string;
  senderEmail?: string;
  senderRole: string;
  recipientUid?: string;
  replyToId?: string;
  replyPreview?: string;
  text: string;
  attachmentUrl?: string;
}) {
  if (!isUserAuthorizedForChatRoom(params.roomId, params.senderUid, params.senderRole)) {
    throw new Error('Anda tidak berhak mengirim pesan ke room ini.');
  }

  const messageId = `MSG-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5)}`;
  const [inserted] = await db
    .insert(jbgChatMessages)
    .values({
      messageId,
      roomId: params.roomId,
      roomType: params.roomType,
      hubCode: params.hubCode || 'JBG',
      senderUid: params.senderUid,
      senderName: params.senderName,
      senderEmail: params.senderEmail || null,
      senderRole: params.senderRole,
      recipientUid: params.recipientUid || null,
      replyToId: params.replyToId || null,
      replyPreview: params.replyPreview || null,
      text: params.text,
      attachmentUrl: params.attachmentUrl || null,
      readByJson: JSON.stringify([params.senderUid]),
      isDeleted: false,
    })
    .returning();
  return inserted;
}

export async function softDeleteChatMessage(params: {
  messageId: string;
  actorUid: string;
  actorRole: string;
}) {
  const [msg] = await db
    .select()
    .from(jbgChatMessages)
    .where(eq(jbgChatMessages.messageId, params.messageId))
    .limit(1);
  if (!msg) throw new Error('Pesan tidak ditemukan.');
  if (msg.senderUid !== params.actorUid && params.actorRole !== 'super_admin') {
    throw new Error('Hanya pengirim atau Super Admin yang dapat menghapus pesan ini.');
  }
  const [updated] = await db
    .update(jbgChatMessages)
    .set({ isDeleted: true, text: '[Pesan dihapus]' })
    .where(eq(jbgChatMessages.messageId, params.messageId))
    .returning();
  return updated;
}

// ============================================================================
// SYNC QUEUE, ACTIVITY LOGS, & BACKWARD-COMPATIBLE QUERIES
// ============================================================================

export async function enqueueSyncRecord(params: {
  idempotencyKey: string;
  entityType: string;
  entityId: string;
  targetSystem: string;
  payload: any;
}) {
  try {
    const [row] = await db
      .insert(syncQueue)
      .values({
        idempotencyKey: params.idempotencyKey,
        entityType: params.entityType,
        entityId: params.entityId,
        targetSystem: params.targetSystem,
        payloadJson: JSON.stringify(params.payload),
        status: 'PENDING',
        retryCount: 0,
      })
      .onConflictDoNothing()
      .returning();
    return row || null;
  } catch (err) {
    console.warn('enqueueSyncRecord notice:', err);
    return null;
  }
}

export async function getMonitoringData() {
  const [queueRows, logRows, syncLogRows] = await Promise.all([
    db.select().from(syncQueue).orderBy(desc(syncQueue.createdAt)).limit(100),
    db.select().from(activityLogs).orderBy(desc(activityLogs.createdAt)).limit(150),
    db.select().from(workspaceSyncLogs).orderBy(desc(workspaceSyncLogs.createdAt)).limit(100),
  ]);
  return { queueRows, logRows, syncLogRows };
}

export async function recordActivityLog(log: {
  actorUid?: string | null;
  actorName?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: string | null;
  status?: 'INFO' | 'SUCCESS' | 'WARNING' | 'ERROR';
}) {
  try {
    await db.insert(activityLogs).values({
      actorUid: log.actorUid || null,
      actorName: log.actorName || null,
      actorEmail: log.actorEmail || null,
      actorRole: log.actorRole || null,
      action: log.action,
      entityType: log.entityType,
      entityId: log.entityId || null,
      details: log.details || null,
      status: log.status || 'INFO',
    });
  } catch (e) {
    console.warn('recordActivityLog notice:', e);
  }
}

export async function upsertOpnameRecords(records: Array<{
  taskId: string;
  sku: string;
  productName: string;
  sloc: string;
  rak: string;
  systemStock: number;
  actualStock: number;
  difference: number;
  discrepancyType: string;
  status: string;
  condition?: string;
  countedBy?: string;
  countedByUid?: string;
  evidenceUrl?: string;
  notes?: string;
  latitude?: string;
  longitude?: string;
  locationName?: string;
  syncedToSheets?: boolean;
  syncedToAppSheet?: boolean;
}>) {
  try {
    if (!records || records.length === 0) return [];

    const results = [];
    for (const record of records) {
      const res = await db
        .insert(opnameRecords)
        .values({
          taskId: record.taskId,
          sku: record.sku,
          productName: record.productName,
          sloc: record.sloc,
          rak: record.rak,
          systemStock: record.systemStock,
          actualStock: record.actualStock,
          difference: record.difference,
          discrepancyType: record.discrepancyType,
          status: record.status,
          condition: record.condition || 'Baik',
          countedBy: record.countedBy,
          countedByUid: record.countedByUid,
          evidenceUrl: record.evidenceUrl,
          notes: record.notes,
          latitude: record.latitude,
          longitude: record.longitude,
          locationName: record.locationName,
          syncedToSheets: record.syncedToSheets || false,
          syncedToAppSheet: record.syncedToAppSheet || false,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: opnameRecords.taskId,
          set: {
            actualStock: record.actualStock,
            difference: record.difference,
            discrepancyType: record.discrepancyType,
            status: record.status,
            condition: record.condition || 'Baik',
            countedBy: record.countedBy,
            countedByUid: record.countedByUid,
            evidenceUrl: record.evidenceUrl,
            notes: record.notes,
            latitude: record.latitude,
            longitude: record.longitude,
            locationName: record.locationName,
            syncedToSheets: record.syncedToSheets || false,
            syncedToAppSheet: record.syncedToAppSheet || false,
            updatedAt: new Date(),
          },
        })
        .returning();
      results.push(res[0]);
    }
    return results;
  } catch (error) {
    console.error('Database upsertOpnameRecords failed:', error);
    throw new Error('Database operation failed. Unable to sync opname records.', { cause: error });
  }
}

export async function getAllOpnameRecords() {
  try {
    return await db.select().from(opnameRecords).orderBy(desc(opnameRecords.updatedAt));
  } catch (error) {
    console.error('Database getAllOpnameRecords failed:', error);
    throw new Error('Database query failed. Unable to fetch opname records.', { cause: error });
  }
}

export async function logWorkspaceAction(log: {
  serviceType: string;
  action: string;
  resourceId?: string;
  resourceTitle: string;
  resourceLink?: string;
  itemCount?: number;
  status: string;
  details?: string;
  performedBy?: string;
  performedByUid?: string;
}) {
  try {
    const res = await db
      .insert(workspaceSyncLogs)
      .values({
        serviceType: log.serviceType,
        action: log.action,
        resourceId: log.resourceId,
        resourceTitle: log.resourceTitle,
        resourceLink: log.resourceLink,
        itemCount: log.itemCount || 0,
        status: log.status,
        details: log.details,
        performedBy: log.performedBy,
        performedByUid: log.performedByUid,
      })
      .returning();
    return res[0];
  } catch (error) {
    console.error('Database logWorkspaceAction failed:', error);
    throw new Error('Database operation failed. Unable to record sync log.', { cause: error });
  }
}

export async function getRecentWorkspaceLogs(limit = 30) {
  try {
    return await db
      .select()
      .from(workspaceSyncLogs)
      .orderBy(desc(workspaceSyncLogs.createdAt))
      .limit(limit);
  } catch (error) {
    console.error('Database getRecentWorkspaceLogs failed:', error);
    throw new Error('Database query failed. Unable to fetch workspace logs.', { cause: error });
  }
}

export async function getCloudSqlStats() {
  try {
    const [userList, opnameList, logsList, skuCount, asgCount, cntCount] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(users),
      db.select().from(opnameRecords),
      db.select({ count: sql<number>`count(*)::int` }).from(workspaceSyncLogs),
      db.select({ count: sql<number>`count(*)::int` }).from(masterSkus),
      db.select({ count: sql<number>`count(*)::int` }).from(dccAssignments),
      db.select({ count: sql<number>`count(*)::int` }).from(countingTransactions),
    ]);

    const matchCount = opnameList.filter((r) => r.discrepancyType === 'MATCH').length;
    const ldpCount = opnameList.filter((r) => r.discrepancyType === 'LDP').length;
    const lbhCount = opnameList.filter((r) => r.discrepancyType === 'LBH').length;

    return {
      connected: true,
      instance: 'ai-studio-84f4ced2 (PostgreSQL)',
      totalUsers: userList[0]?.count ?? 0,
      totalOpnameRecords: opnameList.length,
      totalLogs: logsList[0]?.count ?? 0,
      totalMasterSkus: skuCount[0]?.count ?? 0,
      totalAssignments: asgCount[0]?.count ?? 0,
      totalCountingTransactions: cntCount[0]?.count ?? 0,
      stats: {
        match: matchCount,
        ldp: ldpCount,
        lbh: lbhCount,
      },
    };
  } catch (error) {
    console.error('Database getCloudSqlStats failed:', error);
    return {
      connected: false,
      instance: 'ai-studio-84f4ced2',
      error: error instanceof Error ? error.message : 'Connection failed',
      totalUsers: 0,
      totalOpnameRecords: 0,
      totalLogs: 0,
      totalMasterSkus: 0,
      totalAssignments: 0,
      totalCountingTransactions: 0,
      stats: { match: 0, ldp: 0, lbh: 0 },
    };
  }
}

// ============================================================================
// EXCEL DATA MANAGEMENT & IMPORT AUDIT QUERIES
// ============================================================================

export async function recordExcelImportSession(params: {
  importId?: string;
  fileName: string;
  fileSizeBytes?: number;
  hubCode: string;
  uploadedByUid: string;
  uploadedByName: string;
  status?: string;
  sheets: Array<{
    sheetName: string;
    sheetIndex: number;
    importMode: string;
    headerRowIndex: number;
    rowCount: number;
    colCount: number;
    headers: string[];
    validCount: number;
    invalidCount: number;
    duplicateCount: number;
    formulaErrorCount: number;
    sheetStatus: string;
    mapping: Record<string, any>;
  }>;
  errors?: Array<{
    sheetName: string;
    rowNumber: number;
    columnName?: string;
    sku?: string;
    errorType: string;
    rawValue?: string;
    message: string;
  }>;
}) {
  const importId =
    params.importId ||
    `IMP-${(params.hubCode || 'JBG').toUpperCase()}-${Date.now().toString(36).toUpperCase()}-${Math.random()
      .toString(36)
      .slice(2, 5)
      .toUpperCase()}`;

  const totalValidRows = params.sheets.reduce((acc, s) => acc + (Number(s.validCount) || 0), 0);
  const totalInvalidRows = params.sheets.reduce((acc, s) => acc + (Number(s.invalidCount) || 0), 0);
  const totalDuplicates = params.sheets.reduce((acc, s) => acc + (Number(s.duplicateCount) || 0), 0);
  const totalFormulaErrors = params.sheets.reduce((acc, s) => acc + (Number(s.formulaErrorCount) || 0), 0);

  const [imp] = await db
    .insert(excelImports)
    .values({
      importId,
      fileName: params.fileName,
      fileSizeBytes: Number(params.fileSizeBytes) || 0,
      totalSheets: params.sheets.length,
      totalValidRows,
      totalInvalidRows,
      totalDuplicates,
      totalFormulaErrors,
      status: params.status || (totalFormulaErrors > 0 || totalInvalidRows > 0 ? 'PARTIAL' : 'COMPLETED'),
      uploadedByUid: params.uploadedByUid,
      uploadedByName: params.uploadedByName,
      hubCode: (params.hubCode || 'JBG').toUpperCase(),
    })
    .onConflictDoUpdate({
      target: excelImports.importId,
      set: {
        totalSheets: params.sheets.length,
        totalValidRows,
        totalInvalidRows,
        totalDuplicates,
        totalFormulaErrors,
        status: params.status || 'COMPLETED',
      },
    })
    .returning();

  if (params.sheets.length > 0) {
    await db.insert(excelImportSheets).values(
      params.sheets.map((s) => ({
        importId,
        sheetName: s.sheetName,
        sheetIndex: Number(s.sheetIndex) || 0,
        importMode: s.importMode || 'SKIP_SHEET',
        headerRowIndex: Number(s.headerRowIndex) || 0,
        rowCount: Number(s.rowCount) || 0,
        colCount: Number(s.colCount) || 0,
        headersJson: JSON.stringify(s.headers || []),
        validCount: Number(s.validCount) || 0,
        invalidCount: Number(s.invalidCount) || 0,
        duplicateCount: Number(s.duplicateCount) || 0,
        formulaErrorCount: Number(s.formulaErrorCount) || 0,
        sheetStatus: s.sheetStatus || 'READY',
        mappingJson: JSON.stringify(s.mapping || {}),
      }))
    );
  }

  const errs = (params.errors || []).slice(0, 500);
  if (errs.length > 0) {
    const CHUNK = 100;
    for (let i = 0; i < errs.length; i += CHUNK) {
      await db.insert(excelImportErrors).values(
        errs.slice(i, i + CHUNK).map((e) => ({
          importId,
          sheetName: e.sheetName,
          rowNumber: Number(e.rowNumber) || 0,
          columnName: e.columnName || null,
          sku: e.sku || null,
          errorType: e.errorType || 'INVALID_VALUE',
          rawValue: e.rawValue || null,
          message: e.message,
        }))
      );
    }
  }

  await recordActivityLog({
    actorUid: params.uploadedByUid,
    actorName: params.uploadedByName,
    action: 'EXCEL_IMPORT_LOGGED',
    entityType: 'excel_imports',
    entityId: importId,
    details: `${params.fileName}: ${params.sheets.length} sheets, ${totalValidRows} valid, ${totalFormulaErrors} formula errors, ${totalDuplicates} duplicates.`,
    status: totalFormulaErrors > 0 ? 'WARNING' : 'SUCCESS',
  });

  return imp;
}

export async function importCountingHistoryBatch(params: {
  importId: string;
  hubCode: string;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  rows: Array<{
    sku: string;
    productName: string;
    productType?: string;
    slocSystem: string;
    slocActual: string;
    slocMatchStatus: 'Match' | 'Unmatch';
    qtySystem: number;
    qtyActual: number;
    variance: number;
    ketSloc?: string;
    actionTaken?: string;
    remarks?: string;
    remarksSloc?: string;
    sourceTimestamp?: string;
    sourceSheet: string;
    sourceType?: 'IMPORTED_HISTORY' | 'BACKUP_HISTORY';
  }>;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  const insertedCountList: string[] = [];

  for (let idx = 0; idx < params.rows.length; idx++) {
    const r = params.rows[idx];
    const sku = String(r.sku || '').trim().toUpperCase();
    if (!sku) continue;
    const slocSys = String(r.slocSystem || 'UNASSIGNED').trim().toUpperCase();
    const slocAct = String(r.slocActual || slocSys).trim().toUpperCase();
    const stockKey = makeStockKey(hub, sku, slocSys);
    const variance = Number(r.variance) ?? (Number(r.qtyActual) - Number(r.qtySystem));
    const isMatch = variance === 0 && r.slocMatchStatus === 'Match';
    const srcType = r.sourceType === 'BACKUP_HISTORY' ? 'BACKUP_HISTORY' : 'IMPORTED_HISTORY';
    const idemKey = `HIST::${params.importId}::${r.sourceSheet}::${idx}::${sku}::${slocAct}`;
    const countingId = `CNT-IMP-${hub}-${Date.now().toString(36).toUpperCase()}-${idx}`;
    const assignmentId = `HIST-${params.importId}-${r.sourceSheet.replace(/[^A-Z0-9]/gi, '').slice(0, 8).toUpperCase()}`;

    const [row] = await db
      .insert(countingTransactions)
      .values({
        countingId,
        assignmentId,
        stockKey,
        sku,
        hubCode: hub,
        fisikGood: Math.max(0, Number(r.qtyActual) || 0),
        fisikBad: 0,
        salesQty: 0,
        totalFisik: Math.max(0, Number(r.qtyActual) || 0),
        systemStock: Math.max(0, Number(r.qtySystem) || 0),
        availableSystem: Math.max(0, Number(r.qtySystem) || 0),
        variance,
        result: isMatch ? 'MATCH' : 'UNMATCH',
        slocSystem: slocSys,
        slocActual: slocAct,
        slocMatchStatus: r.slocMatchStatus === 'Unmatch' ? 'Unmatch' : 'Match',
        unmatchReason: r.slocMatchStatus === 'Unmatch' ? (r.ketSloc || r.remarksSloc || 'SLOC tidak cocok (Excel)') : null,
        ketSloc: r.ketSloc || null,
        actionTaken: r.actionTaken || null,
        remarksSloc: r.remarksSloc || null,
        batchCode: r.sourceSheet,
        remarks: r.remarks || (r.productName ? `[${r.sourceSheet}] ${r.productName}` : r.sourceSheet),
        isDraft: false,
        isRecount: false,
        versionNo: 1,
        sourceType: srcType,
        countedByUid: params.actorUid,
        countedByName: `${params.actorName} (${r.sourceSheet})`,
        countedByEmail: params.actorEmail,
        idempotencyKey: idemKey,
        submittedAt: new Date(),
      })
      .onConflictDoNothing()
      .returning();

    if (row) insertedCountList.push(row.countingId);
  }

  return { importedCount: insertedCountList.length };
}

export async function saveExcelReferenceSummaries(params: {
  importId: string;
  hubCode: string;
  sheetName: string;
  rows: Array<Record<string, any>>;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  if (!params.rows || params.rows.length === 0) return { savedCount: 0 };

  const values = params.rows.slice(0, 300).map((r, i) => ({
    summaryId: `SUM-${params.importId}-${params.sheetName.replace(/[^A-Z0-9]/gi, '').slice(0, 10)}-${i}`,
    importId: params.importId,
    sheetName: params.sheetName,
    rowIndex: Number(r._row) || i + 1,
    rowDataJson: JSON.stringify(r),
    hubCode: hub,
  }));

  await db.insert(excelReferenceSummaries).values(values).onConflictDoNothing();
  return { savedCount: values.length };
}

export async function getExcelImportsWithSheets(hubCode?: string) {
  const cond = hubCode && hubCode !== 'ALL' ? eq(excelImports.hubCode, hubCode) : undefined;
  const imports = await db
    .select()
    .from(excelImports)
    .where(cond)
    .orderBy(desc(excelImports.createdAt))
    .limit(50);

  if (imports.length === 0) {
    return { imports: [], sheets: [], referenceSummaries: [] };
  }

  const importIds = imports.map((i) => i.importId);
  const [sheets, referenceSummaries] = await Promise.all([
    db
      .select()
      .from(excelImportSheets)
      .where(inArray(excelImportSheets.importId, importIds))
      .orderBy(asc(excelImportSheets.sheetIndex)),
    db
      .select()
      .from(excelReferenceSummaries)
      .where(inArray(excelReferenceSummaries.importId, importIds))
      .orderBy(desc(excelReferenceSummaries.createdAt))
      .limit(200),
  ]);

  return { imports, sheets, referenceSummaries };
}

export async function getExcelImportErrors(params: {
  importId?: string;
  sheetName?: string;
  errorType?: string;
}) {
  const conditions: any[] = [];
  if (params.importId && params.importId !== 'ALL') {
    conditions.push(eq(excelImportErrors.importId, params.importId));
  }
  if (params.sheetName && params.sheetName !== 'ALL') {
    conditions.push(eq(excelImportErrors.sheetName, params.sheetName));
  }
  if (params.errorType && params.errorType !== 'ALL') {
    conditions.push(eq(excelImportErrors.errorType, params.errorType));
  }

  return await db
    .select()
    .from(excelImportErrors)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(excelImportErrors.createdAt))
    .limit(500);
}

// Preserve rawData in imported Excel counting history
export async function importCountingHistoryBatchWithRaw(params: {
  importId: string;
  hubCode: string;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  rows: Array<{
    sku: string;
    productName: string;
    productType?: string;
    slocSystem: string;
    slocActual: string;
    slocMatchStatus: 'Match' | 'Unmatch';
    qtySystem: number;
    qtyActual: number;
    variance: number;
    ketSloc?: string;
    actionTaken?: string;
    remarks?: string;
    remarksSloc?: string;
    sourceTimestamp?: string;
    sourceSheet: string;
    sourceType?: 'IMPORTED_HISTORY' | 'BACKUP_HISTORY';
    rawData?: Record<string, string>;
  }>;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  const insertedCountList: string[] = [];

  for (let idx = 0; idx < params.rows.length; idx++) {
    const r = params.rows[idx];
    const sku = String(r.sku || '').trim().toUpperCase();
    if (!sku) continue;
    const slocSys = String(r.slocSystem || 'UNASSIGNED').trim().toUpperCase();
    const slocAct = String(r.slocActual || slocSys).trim().toUpperCase();
    const stockKey = makeStockKey(hub, sku, slocSys);
    const variance = Number(r.variance) ?? (Number(r.qtyActual) - Number(r.qtySystem));
    const isMatch = variance === 0 && r.slocMatchStatus === 'Match';
    const srcType = r.sourceType === 'BACKUP_HISTORY' ? 'BACKUP_HISTORY' : 'IMPORTED_HISTORY';
    const idemKey = `HIST::${params.importId}::${r.sourceSheet}::${idx}::${sku}::${slocAct}`;
    const countingId = `CNT-IMP-${hub}-${Date.now().toString(36).toUpperCase()}-${idx}`;
    const assignmentId = `HIST-${params.importId}-${r.sourceSheet.replace(/[^A-Z0-9]/gi, '').slice(0, 8).toUpperCase()}`;

    const [row] = await db
      .insert(countingTransactions)
      .values({
        countingId,
        assignmentId,
        stockKey,
        sku,
        hubCode: hub,
        fisikGood: Math.max(0, Number(r.qtyActual) || 0),
        fisikBad: 0,
        salesQty: 0,
        totalFisik: Math.max(0, Number(r.qtyActual) || 0),
        systemStock: Math.max(0, Number(r.qtySystem) || 0),
        availableSystem: Math.max(0, Number(r.qtySystem) || 0),
        variance,
        result: isMatch ? 'MATCH' : 'UNMATCH',
        slocSystem: slocSys,
        slocActual: slocAct,
        slocMatchStatus: r.slocMatchStatus === 'Unmatch' ? 'Unmatch' : 'Match',
        unmatchReason: r.slocMatchStatus === 'Unmatch' ? (r.ketSloc || r.remarksSloc || 'SLOC tidak cocok (Excel)') : null,
        ketSloc: r.ketSloc || null,
        actionTaken: r.actionTaken || null,
        remarksSloc: r.remarksSloc || null,
        batchCode: r.sourceSheet,
        remarks: r.remarks || (r.productName ? `[${r.sourceSheet}] ${r.productName}` : r.sourceSheet),
        rawDataJson: r.rawData ? JSON.stringify(r.rawData) : '{}',
        isDraft: false,
        isRecount: false,
        versionNo: 1,
        sourceType: srcType,
        countedByUid: params.actorUid,
        countedByName: `${params.actorName} (${r.sourceSheet})`,
        countedByEmail: params.actorEmail,
        idempotencyKey: idemKey,
        submittedAt: new Date(),
      })
      .onConflictDoNothing()
      .returning();

    if (row) insertedCountList.push(row.countingId);
  }

  return { importedCount: insertedCountList.length };
}

// ============================================================================
// ONLINE PRODUCT IMAGE RESOLVER (astronaut.id priority + OpenFoodFacts + Wikipedia)
// ============================================================================

function isSafeHttpsImageUrl(urlStr?: string | null): boolean {
  if (!urlStr || typeof urlStr !== 'string') return false;
  try {
    const parsed = new URL(urlStr.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host.endsWith('.local')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function cleanProductSearchTokens(rawName: string): { cleanName: string; tokens: string[] } {
  const cleanName = rawName
    .replace(/\[.*?\]|\(.*?\)/g, ' ')
    .replace(/\b\d+\s*(gr|gram|g|ml|ltr|l|kg|pcs|pack|sachet|btl|kaleng|dus|karton)\b/gi, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const stopWords = new Set([
    'dan', 'isi', 'rasa', 'kemasan', 'baru', 'promo', 'pack', 'pcs', 'gr', 'ml', 'kg', 'ltr',
    'untuk', 'dengan', 'yang', 'atau', 'mini', 'jumbo', 'special', 'edition', 'astro',
  ]);
  const tokens = Array.from(
    new Set(
      cleanName
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length >= 2 && !stopWords.has(t))
    )
  );
  return { cleanName, tokens };
}

async function searchAstronautIdImage(
  productName: string,
  signal: AbortSignal
): Promise<{ url: string; source: string } | null> {
  const { cleanName, tokens } = cleanProductSearchTokens(productName);
  if (!cleanName || tokens.length === 0) return null;

  const minTokenHits = Math.min(2, tokens.length);
  const queryTerm = tokens.slice(0, 4).join(' ');
  const searchEndpoints = [
    `https://www.astronaut.id/search?q=${encodeURIComponent(queryTerm)}`,
    `https://astronaut.id/search?q=${encodeURIComponent(queryTerm)}`,
  ];

  for (const endpoint of searchEndpoints) {
    const res = await fetch(endpoint, {
      signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; TA-HUB-DCC-JBG/1.0)',
        Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
      },
    }).catch(() => null);

    if (!res?.ok) continue;
    const html = await res.text().catch(() => '');
    if (!html) continue;

    // 1. Check Next.js __NEXT_DATA__ JSON payload if present
    const nextDataMatch = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    if (nextDataMatch?.[1]) {
      try {
        const jsonStr = nextDataMatch[1];
        const candidates: Array<{ img: string; label: string; score: number; matched: number }> = [];
        const walk = (node: any) => {
          if (!node || typeof node !== 'object') return;
          if (Array.isArray(node)) {
            for (const item of node) walk(item);
            return;
          }
          const img =
            node.imageUrl ||
            node.image_url ||
            node.image ||
            node.thumbnail ||
            node.photo ||
            (Array.isArray(node.images) ? node.images[0] : null);
          const title = String(node.name || node.title || node.productName || node.product_name || '');
          if (typeof img === 'string' && isSafeHttpsImageUrl(img) && !/logo|favicon|banner|icon/i.test(img)) {
            const titleLower = title.toLowerCase();
            let score = 0;
            let matched = 0;
            for (const tk of tokens) {
              const inTitle = titleLower.includes(tk);
              const inImg = img.toLowerCase().includes(tk);
              if (inTitle || inImg) matched += 1;
              if (inTitle) score += 2;
              if (inImg) score += 1;
            }
            if (matched >= minTokenHits && score >= 2) {
              candidates.push({ img, label: title, score, matched });
            }
          }
          for (const k of Object.keys(node)) {
            walk(node[k]);
          }
        };
        walk(JSON.parse(jsonStr));
        candidates.sort((a, b) => b.matched - a.matched || b.score - a.score);
        if (candidates[0]) {
          return { url: candidates[0].img, source: 'astronaut_id' };
        }
      } catch {
        // fallback to HTML attribute scan
      }
    }

    // 2. Scan HTML <img src="..." alt="..."> tags for matching product images
    const imgTagRegex = /<img\b[^>]*>/gi;
    const matches = html.match(imgTagRegex) || [];
    const scoredImgs: Array<{ src: string; score: number; matched: number }> = [];
    for (const tag of matches) {
      const srcMatch = tag.match(/\b(?:src|data-src)=["']([^"']+)["']/i);
      const altMatch = tag.match(/\balt=["']([^"']*)["']/i);
      if (!srcMatch?.[1]) continue;
      let candidateSrc = srcMatch[1].trim();
      if (candidateSrc.startsWith('//')) candidateSrc = `https:${candidateSrc}`;
      else if (candidateSrc.startsWith('/')) candidateSrc = `https://www.astronaut.id${candidateSrc}`;
      if (!isSafeHttpsImageUrl(candidateSrc)) continue;
      if (/logo|icon|avatar|badge|banner|placeholder|sprite|\.svg($|\?)/i.test(candidateSrc)) continue;

      const altLower = (altMatch?.[1] || '').toLowerCase();
      const srcLower = candidateSrc.toLowerCase();
      let score = 0;
      let matched = 0;
      for (const tk of tokens) {
        const inAlt = altLower.includes(tk);
        const inSrc = srcLower.includes(tk);
        if (inAlt || inSrc) matched += 1;
        if (inAlt) score += 3;
        if (inSrc) score += 1;
      }
      if (matched >= minTokenHits && score >= 3) {
        scoredImgs.push({ src: candidateSrc, score, matched });
      }
    }
    scoredImgs.sort((a, b) => b.matched - a.matched || b.score - a.score);
    if (scoredImgs[0]) {
      return { url: scoredImgs[0].src, source: 'astronaut_id' };
    }
  }
  return null;
}

export async function resolveOnlineProductImage(params: {
  sku: string;
  productName?: string;
  barcode?: string;
  hubCode?: string;
  forceRefresh?: boolean;
}) {
  const skuClean = String(params.sku || '').trim().toUpperCase();
  const hub = (params.hubCode || 'JBG').toUpperCase();

  // 1. Check PostgreSQL cache unless forceRefresh requested
  const cached = await db
    .select({ imageUrl: masterSkus.imageUrl, barcode: masterSkus.barcode, productName: masterSkus.productName })
    .from(masterSkus)
    .where(and(eq(masterSkus.sku, skuClean), eq(masterSkus.hubCode, hub)))
    .limit(1);

  if (!params.forceRefresh && cached[0]?.imageUrl && isSafeHttpsImageUrl(cached[0].imageUrl)) {
    return { imageUrl: cached[0].imageUrl, source: 'cache' };
  }

  let foundUrl: string | null = null;
  let source = 'none';

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7500);

  try {
    const rawProductName = String(params.productName || cached[0]?.productName || skuClean);

    // 2. Priority: Search astronaut.id by clean product name tokens
    if (rawProductName.length >= 3) {
      const astroMatch = await searchAstronautIdImage(rawProductName, controller.signal);
      if (astroMatch) {
        foundUrl = astroMatch.url;
        source = astroMatch.source;
      }
    }

    // 3. Fallback: Barcode lookup via Open Food Facts if numeric (EAN-8 / EAN-13 / UPC)
    const candidateBarcode = String(params.barcode || cached[0]?.barcode || skuClean).replace(/[^0-9]/g, '');
    if (!foundUrl && candidateBarcode.length >= 8 && candidateBarcode.length <= 14) {
      const bcRes = await fetch(
        `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(candidateBarcode)}.json?fields=product_name,image_front_small_url,image_front_url,image_url`,
        { signal: controller.signal }
      ).catch(() => null);
      if (bcRes?.ok) {
        const bcJson: any = await bcRes.json().catch(() => null);
        const cand =
          bcJson?.product?.image_front_small_url ||
          bcJson?.product?.image_front_url ||
          bcJson?.product?.image_url;
        if (isSafeHttpsImageUrl(cand)) {
          foundUrl = cand;
          source = 'openfoodfacts_barcode';
        }
      }
    }

    // 4. Fallback: search Open Food Facts by clean product name + STRICT token overlap check (never accept score === 0)
    const { cleanName, tokens } = cleanProductSearchTokens(rawProductName);
    const minMatched = Math.min(2, tokens.length);
    if (!foundUrl && cleanName.length >= 3 && tokens.length >= 1) {
      const searchRes = await fetch(
        `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(tokens.slice(0, 4).join(' '))}&search_simple=1&action=process&json=1&page_size=8`,
        { signal: controller.signal }
      ).catch(() => null);
      if (searchRes?.ok) {
        const sJson: any = await searchRes.json().catch(() => null);
        const products: any[] = Array.isArray(sJson?.products) ? sJson.products : [];
        let bestCand: { url: string; score: number } | null = null;
        for (const p of products) {
          const cand = p?.image_front_small_url || p?.image_front_url || p?.image_url;
          if (!isSafeHttpsImageUrl(cand)) continue;
          const pLabel = `${p?.product_name || ''} ${p?.product_name_id || ''} ${p?.brands || ''}`.toLowerCase();
          let score = 0;
          for (const tk of tokens) {
            if (pLabel.includes(tk)) score += 1;
          }
          if (score >= minMatched && (!bestCand || score > bestCand.score)) {
            bestCand = { url: cand, score };
          }
        }
        if (bestCand) {
          foundUrl = bestCand.url;
          source = 'openfoodfacts_search';
        }
      }
    }

    // 5. Fallback: Wikipedia summary thumbnail ONLY when article title strictly matches tokens
    if (!foundUrl && cleanName.length >= 3 && tokens.length >= 1) {
      const firstTwoWords = tokens.slice(0, 2).join(' ');
      const wikiRes = await fetch(
        `https://id.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(firstTwoWords)}&gsrlimit=2&prop=pageimages&format=json&pithumbsize=240`,
        { signal: controller.signal }
      ).catch(() => null);
      if (wikiRes?.ok) {
        const wJson: any = await wikiRes.json().catch(() => null);
        const pages = wJson?.query?.pages ? Object.values(wJson.query.pages) : [];
        for (const pg of pages as any[]) {
          const cand = pg?.thumbnail?.source;
          const pgTitle = String(pg?.title || '').toLowerCase();
          const titleMatches = tokens.filter((tk) => pgTitle.includes(tk)).length;
          if (isSafeHttpsImageUrl(cand) && titleMatches >= Math.min(2, tokens.length)) {
            foundUrl = cand;
            source = 'wikipedia';
            break;
          }
        }
      }
    }
  } finally {
    clearTimeout(timeout);
  }

  if (skuClean) {
    if (foundUrl) {
      await db
        .update(masterSkus)
        .set({ imageUrl: foundUrl, updatedAt: new Date() })
        .where(and(eq(masterSkus.sku, skuClean), eq(masterSkus.hubCode, hub)));
    } else if (params.forceRefresh) {
      // Clear mismatched cached image when forceRefresh finds no strict match
      await db
        .update(masterSkus)
        .set({ imageUrl: null, updatedAt: new Date() })
        .where(and(eq(masterSkus.sku, skuClean), eq(masterSkus.hubCode, hub)));
    }
  }

  return { imageUrl: foundUrl, source };
}

export async function batchResolveProductImages(params: {
  hubCode?: string;
  limit?: number;
  forceRefresh?: boolean;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  const maxBatch = Math.min(30, Math.max(1, Number(params.limit) || 12));
  const conds: any[] = [eq(masterSkus.hubCode, hub), eq(masterSkus.isActive, true)];
  if (!params.forceRefresh) {
    conds.push(sql`${masterSkus.imageUrl} IS NULL`);
  }

  const pendingRows = await db
    .select({
      sku: masterSkus.sku,
      productName: masterSkus.productName,
      barcode: masterSkus.barcode,
    })
    .from(masterSkus)
    .where(and(...conds))
    .limit(maxBatch);

  let resolvedCount = 0;
  const results: Array<{ sku: string; imageUrl: string | null; source: string }> = [];

  for (const row of pendingRows) {
    const r = await resolveOnlineProductImage({
      sku: row.sku,
      productName: row.productName,
      barcode: row.barcode || undefined,
      hubCode: hub,
      forceRefresh: Boolean(params.forceRefresh),
    });
    if (r.imageUrl) resolvedCount += 1;
    results.push({ sku: row.sku, ...r });
  }

  return { scanned: pendingRows.length, resolvedCount, results };
}

// ============================================================================
// ALL-LEADER TEAM MONITORING & FRAUD/ANOMALY SUMMARY
// ============================================================================

export async function getTeamMonitoringAndFraud(hubCode?: string) {
  const hub = hubCode && hubCode !== 'ALL' ? hubCode.toUpperCase() : 'JBG';

  const [allAssignments, allCountings, allUsers] = await Promise.all([
    db.select().from(dccAssignments).where(eq(dccAssignments.hubCode, hub)),
    db
      .select()
      .from(countingTransactions)
      .where(and(eq(countingTransactions.hubCode, hub), eq(countingTransactions.isDraft, false)))
      .orderBy(desc(countingTransactions.createdAt))
      .limit(500),
    db.select().from(users),
  ]);

  const userMap = new Map(allUsers.map((u) => [u.uid, sanitizeUserOutput(u)]));
  const asgMap = new Map(allAssignments.map((a) => [a.assignmentId, a]));

  const picMap = new Map<
    string,
    {
      uid: string;
      name: string;
      role: string;
      assignedCount: number;
      completedCount: number;
      matchCount: number;
      unmatchCount: number;
      totalDurationSec: number;
      durationCount: number;
      flaggedCount: number;
      lastActivityAt: string | null;
    }
  >();

  for (const asg of allAssignments) {
    const key = asg.picUid || asg.picName || 'UNKNOWN';
    if (!picMap.has(key)) {
      const u = asg.picUid ? userMap.get(asg.picUid) : null;
      picMap.set(key, {
        uid: key,
        name: u?.fullName || asg.picName || key,
        role: (u?.role || asg.mpRole || 'ic').toUpperCase(),
        assignedCount: 0,
        completedCount: 0,
        matchCount: 0,
        unmatchCount: 0,
        totalDurationSec: 0,
        durationCount: 0,
        flaggedCount: 0,
        lastActivityAt: null,
      });
    }
    const stat = picMap.get(key)!;
    stat.assignedCount += 1;
    if (asg.status === 'COMPLETED') stat.completedCount += 1;
  }

  const flaggedTransactions: any[] = [];
  const recentSubmissions: any[] = [];

  for (const tx of allCountings) {
    const key = tx.countedByUid || tx.countedByName || 'UNKNOWN';
    if (!picMap.has(key)) {
      const u = tx.countedByUid ? userMap.get(tx.countedByUid) : null;
      picMap.set(key, {
        uid: key,
        name: u?.fullName || tx.countedByName || key,
        role: (u?.role || asgMap.get(tx.assignmentId)?.mpRole || 'ic').toUpperCase(),
        assignedCount: 0,
        completedCount: 0,
        matchCount: 0,
        unmatchCount: 0,
        totalDurationSec: 0,
        durationCount: 0,
        flaggedCount: 0,
        lastActivityAt: null,
      });
    }
    const stat = picMap.get(key)!;
    if (tx.result === 'MATCH') stat.matchCount += 1;
    if (tx.result === 'UNMATCH') stat.unmatchCount += 1;
    if (tx.countingDurationSec !== null && tx.countingDurationSec !== undefined) {
      stat.totalDurationSec += tx.countingDurationSec;
      stat.durationCount += 1;
    }
    const tsIso = tx.submittedAt
      ? new Date(tx.submittedAt).toISOString()
      : tx.createdAt
      ? new Date(tx.createdAt).toISOString()
      : null;
    if (tsIso && (!stat.lastActivityAt || tsIso > stat.lastActivityAt)) {
      stat.lastActivityAt = tsIso;
    }

    let parsedFlags: any[] = [];
    try {
      parsedFlags = tx.fraudFlagsJson ? JSON.parse(tx.fraudFlagsJson) : [];
    } catch {
      parsedFlags = [];
    }

    const enrichedTx = {
      ...tx,
      productName: asgMap.get(tx.assignmentId)?.productName || tx.sku,
      productType: asgMap.get(tx.assignmentId)?.productType || null,
    };

    if (recentSubmissions.length < 40) {
      recentSubmissions.push(enrichedTx);
    }

    if (Array.isArray(parsedFlags) && parsedFlags.length > 0) {
      stat.flaggedCount += 1;
      if (flaggedTransactions.length < 100) {
        flaggedTransactions.push(enrichedTx);
      }
    }
  }

  const picStats = Array.from(picMap.values())
    .map((s) => ({
      uid: s.uid,
      name: s.name,
      role: s.role,
      assignedCount: s.assignedCount,
      completedCount: s.completedCount,
      matchCount: s.matchCount,
      unmatchCount: s.unmatchCount,
      avgDurationSec: s.durationCount > 0 ? Math.round(s.totalDurationSec / s.durationCount) : null,
      flaggedCount: s.flaggedCount,
      lastActivityAt: s.lastActivityAt,
    }))
    .sort((a, b) => b.flaggedCount - a.flaggedCount || b.completedCount - a.completedCount);

  return {
    hubCode: hub,
    picStats,
    flaggedTransactions,
    recentSubmissions,
  };
}

// ============================================================================
// SCHEDULED & MANUAL DATA RESET ENGINE (WIB / Asia/Jakarta)
// ============================================================================

export function computeNextResetUtcDate(params: {
  resetFrequency: string;
  resetTimeWib: string;
  resetDayOfWeek?: number;
  scheduledAtWib?: string | null;
  autoResetEnabled: boolean;
}): Date | null {
  if (!params.autoResetEnabled || params.resetFrequency === 'MANUAL') return null;

  if (params.resetFrequency === 'CUSTOM_DATETIME' && params.scheduledAtWib) {
    const normalized = params.scheduledAtWib.includes('+') || params.scheduledAtWib.endsWith('Z')
      ? params.scheduledAtWib
      : `${params.scheduledAtWib.length === 16 ? `${params.scheduledAtWib}:00` : params.scheduledAtWib}+07:00`;
    const dt = new Date(normalized);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  const [hhStr, mmStr] = String(params.resetTimeWib || '00:00').split(':');
  const hh = Math.min(23, Math.max(0, Number(hhStr) || 0));
  const mm = Math.min(59, Math.max(0, Number(mmStr) || 0));
  const pad = (n: number) => String(n).padStart(2, '0');

  const nowJakartaDate = getJakartaDateString(); // YYYY-MM-DD in WIB
  let candidate = new Date(`${nowJakartaDate}T${pad(hh)}:${pad(mm)}:00+07:00`);
  if (Number.isNaN(candidate.getTime())) return null;

  if (params.resetFrequency === 'DAILY') {
    if (candidate.getTime() <= Date.now()) {
      candidate = new Date(candidate.getTime() + 24 * 3600_000);
    }
    return candidate;
  }

  if (params.resetFrequency === 'WEEKLY') {
    const targetDow = Math.min(6, Math.max(0, Number(params.resetDayOfWeek ?? 1))); // 0=Sun..6=Sat
    const jktDay = new Date(`${nowJakartaDate}T12:00:00+07:00`).getUTCDay();
    let diffDays = (targetDow - jktDay + 7) % 7;
    let wkCand = new Date(candidate.getTime() + diffDays * 24 * 3600_000);
    if (wkCand.getTime() <= Date.now()) {
      wkCand = new Date(wkCand.getTime() + 7 * 24 * 3600_000);
    }
    return wkCand;
  }

  if (params.resetFrequency === 'MONTHLY') {
    const [y, m] = nowJakartaDate.split('-').map(Number);
    let moCand = new Date(`${y}-${pad(m)}-01T${pad(hh)}:${pad(mm)}:00+07:00`);
    if (moCand.getTime() <= Date.now()) {
      const nextMonth = m === 12 ? 1 : m + 1;
      const nextYear = m === 12 ? y + 1 : y;
      moCand = new Date(`${nextYear}-${pad(nextMonth)}-01T${pad(hh)}:${pad(mm)}:00+07:00`);
    }
    return moCand;
  }

  return null;
}

export async function getResetConfigAndLogs(hubCode: string = 'JBG') {
  const hub = (hubCode || 'JBG').toUpperCase();
  const [configs, logs] = await Promise.all([
    db.select().from(dccResetConfigs).where(eq(dccResetConfigs.hubCode, hub)).limit(1),
    db
      .select()
      .from(dccResetLogs)
      .where(eq(dccResetLogs.hubCode, hub))
      .orderBy(desc(dccResetLogs.createdAt))
      .limit(30),
  ]);

  const config = configs[0] || {
    hubCode: hub,
    resetFrequency: 'MANUAL',
    resetTimeWib: '00:00',
    resetDayOfWeek: 1,
    scheduledAtWib: null,
    resetScope: 'ASSIGNMENTS_AND_COUNTING',
    autoResetEnabled: false,
    nextScheduledResetAt: null,
    lastResetAt: null,
    lastResetBy: null,
  };

  return { config, logs };
}

export async function upsertResetConfig(params: {
  hubCode: string;
  resetFrequency: string;
  resetTimeWib: string;
  resetDayOfWeek?: number;
  scheduledAtWib?: string | null;
  resetScope: string;
  autoResetEnabled: boolean;
  actorName: string;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  const nextReset = computeNextResetUtcDate({
    resetFrequency: params.resetFrequency,
    resetTimeWib: params.resetTimeWib,
    resetDayOfWeek: params.resetDayOfWeek,
    scheduledAtWib: params.scheduledAtWib,
    autoResetEnabled: params.autoResetEnabled,
  });

  const [saved] = await db
    .insert(dccResetConfigs)
    .values({
      hubCode: hub,
      resetFrequency: params.resetFrequency || 'MANUAL',
      resetTimeWib: params.resetTimeWib || '00:00',
      resetDayOfWeek: params.resetDayOfWeek ?? 1,
      scheduledAtWib: params.scheduledAtWib || null,
      resetScope: params.resetScope || 'ASSIGNMENTS_AND_COUNTING',
      autoResetEnabled: Boolean(params.autoResetEnabled),
      nextScheduledResetAt: nextReset,
      updatedBy: params.actorName,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: dccResetConfigs.hubCode,
      set: {
        resetFrequency: params.resetFrequency || 'MANUAL',
        resetTimeWib: params.resetTimeWib || '00:00',
        resetDayOfWeek: params.resetDayOfWeek ?? 1,
        scheduledAtWib: params.scheduledAtWib || null,
        resetScope: params.resetScope || 'ASSIGNMENTS_AND_COUNTING',
        autoResetEnabled: Boolean(params.autoResetEnabled),
        nextScheduledResetAt: nextReset,
        updatedBy: params.actorName,
        updatedAt: new Date(),
      },
    })
    .returning();

  return saved;
}

export async function executeOperationalReset(params: {
  hubCode: string;
  scope:
    | 'ASSIGNMENTS_ONLY'
    | 'ASSIGNMENTS_AND_COUNTING'
    | 'MASTER_SKU_ONLY'
    | 'ALL_OPERATIONAL';
  triggerMode: 'MANUAL' | 'SCHEDULED';
  cutoffBeforeWib?: string | null;
  reason?: string;
  actorUid?: string | null;
  actorName: string;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  let cutoffDate: Date | null = null;
  if (params.cutoffBeforeWib && params.cutoffBeforeWib.trim()) {
    const raw = params.cutoffBeforeWib.trim();
    const norm = raw.includes('+') || raw.endsWith('Z') ? raw : `${raw.length === 16 ? `${raw}:00` : raw}+07:00`;
    const parsed = new Date(norm);
    if (!Number.isNaN(parsed.getTime())) cutoffDate = parsed;
  }

  let affectedAssignments = 0;
  let affectedCountings = 0;
  let affectedAudits = 0;
  let affectedSkus = 0;

  if (
    params.scope === 'ASSIGNMENTS_AND_COUNTING' ||
    params.scope === 'ALL_OPERATIONAL'
  ) {
    const audCond = cutoffDate
      ? and(eq(taAudits.hubCode, hub), lt(taAudits.createdAt, cutoffDate))
      : eq(taAudits.hubCode, hub);
    const delAud = await db.delete(taAudits).where(audCond).returning({ id: taAudits.id });
    affectedAudits = delAud.length;

    const recCond = cutoffDate
      ? and(eq(recountRequests.hubCode, hub), lt(recountRequests.createdAt, cutoffDate))
      : eq(recountRequests.hubCode, hub);
    await db.delete(recountRequests).where(recCond);

    const cntCond = cutoffDate
      ? and(eq(countingTransactions.hubCode, hub), lt(countingTransactions.createdAt, cutoffDate))
      : eq(countingTransactions.hubCode, hub);
    const delCnt = await db
      .delete(countingTransactions)
      .where(cntCond)
      .returning({ id: countingTransactions.id });
    affectedCountings = delCnt.length;
  }

  if (
    params.scope === 'ASSIGNMENTS_ONLY' ||
    params.scope === 'ASSIGNMENTS_AND_COUNTING' ||
    params.scope === 'ALL_OPERATIONAL'
  ) {
    const asgCond = cutoffDate
      ? and(eq(dccAssignments.hubCode, hub), lt(dccAssignments.createdAt, cutoffDate))
      : eq(dccAssignments.hubCode, hub);
    const delAsg = await db
      .delete(dccAssignments)
      .where(asgCond)
      .returning({ id: dccAssignments.id });
    affectedAssignments = delAsg.length;
  }

  if (params.scope === 'MASTER_SKU_ONLY' || params.scope === 'ALL_OPERATIONAL') {
    const delSku = await db
      .delete(masterSkus)
      .where(eq(masterSkus.hubCode, hub))
      .returning({ id: masterSkus.id });
    affectedSkus = delSku.length;
  }

  const resetId = `RST-${hub}-${Date.now().toString(36).toUpperCase()}`;
  const [logRow] = await db
    .insert(dccResetLogs)
    .values({
      resetId,
      hubCode: hub,
      scope: params.scope,
      triggerMode: params.triggerMode,
      cutoffBeforeWib: params.cutoffBeforeWib || null,
      affectedAssignments,
      affectedCountings,
      affectedAudits,
      affectedSkus,
      reason: params.reason || `Reset ${params.scope} (${params.triggerMode})`,
      triggeredByUid: params.actorUid || null,
      triggeredByName: params.actorName,
    })
    .returning();

  await db
    .update(dccResetConfigs)
    .set({
      lastResetAt: new Date(),
      lastResetBy: params.actorName,
      updatedAt: new Date(),
    })
    .where(eq(dccResetConfigs.hubCode, hub));

  await recordActivityLog({
    actorUid: params.actorUid,
    actorName: params.actorName,
    action: `DATA_RESET_${params.triggerMode}`,
    entityType: 'dcc_reset_logs',
    entityId: resetId,
    details: `Reset Hub ${hub} [${params.scope}]: Assignment=${affectedAssignments}, Counting=${affectedCountings}, Audit=${affectedAudits}, SKU=${affectedSkus}`,
    status: 'WARNING',
  });

  return logRow;
}

export async function runDueScheduledResets() {
  const now = new Date();
  const dueConfigs = await db
    .select()
    .from(dccResetConfigs)
    .where(and(eq(dccResetConfigs.autoResetEnabled, true), lte(dccResetConfigs.nextScheduledResetAt, now)));

  for (const cfg of dueConfigs) {
    try {
      await executeOperationalReset({
        hubCode: cfg.hubCode,
        scope: (cfg.resetScope as any) || 'ASSIGNMENTS_AND_COUNTING',
        triggerMode: 'SCHEDULED',
        reason: `Jadwal otomatis (${cfg.resetFrequency} @ ${cfg.resetTimeWib} WIB)`,
        actorUid: 'SYSTEM_SCHEDULER',
        actorName: 'Scheduler WIB',
      });

      const isOneTime = cfg.resetFrequency === 'CUSTOM_DATETIME';
      const nextAt = isOneTime
        ? null
        : computeNextResetUtcDate({
            resetFrequency: cfg.resetFrequency,
            resetTimeWib: cfg.resetTimeWib,
            resetDayOfWeek: cfg.resetDayOfWeek ?? 1,
            autoResetEnabled: true,
          });

      await db
        .update(dccResetConfigs)
        .set({
          autoResetEnabled: !isOneTime,
          nextScheduledResetAt: nextAt,
          updatedAt: new Date(),
        })
        .where(eq(dccResetConfigs.hubCode, cfg.hubCode));
    } catch (err) {
      console.error('Scheduled reset failed for hub', cfg.hubCode, err);
    }
  }
}

// ============================================================================
// REAL TWO-WAY APPSHEET & APPS SCRIPT SYNC (SSRF-SAFE, NO DEMO FALLBACK)
// ============================================================================

export function validateExternalHttpsUrl(rawUrl?: string | null): URL {
  const str = String(rawUrl || '').trim();
  if (!str) throw new Error('URL Webhook / AppSheet kosong.');
  let parsed: URL;
  try {
    parsed = new URL(str);
  } catch {
    throw new Error('Format URL Webhook / Apps Script tidak valid.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('URL Webhook / Apps Script wajib menggunakan protokol HTTPS yang aman.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('URL tidak boleh mengarah ke jaringan lokal/internal (SSRF protection).');
  }
  return parsed;
}

function sanitizeAppsheetConfigOutput(row: typeof appsheetConfigs.$inferSelect | null, hubCode: string) {
  if (!row) {
    return {
      hubCode,
      appId: '',
      hasAccessKey: false,
      accessKeyMasked: '',
      webhookUrl: '',
      hasInboundSecret: false,
      tableMasterSku: 'SKU_MASTER',
      tableAssignments: 'DCC_ASSIGNMENTS',
      tableCounting: 'COUNTING_TRANSACTIONS',
      tableTaAudits: 'TA_AUDITS',
      autoSyncOnSubmit: false,
      autoSyncOnPull: false,
      lastSyncAt: null,
      lastSyncStatus: null,
      lastSyncMessage: null,
    };
  }
  const ak = row.accessKey || '';
  return {
    id: row.id,
    hubCode: row.hubCode,
    appId: row.appId || '',
    hasAccessKey: Boolean(ak),
    accessKeyMasked: ak ? `${ak.slice(0, 4)}••••${ak.slice(-4)}` : '',
    webhookUrl: row.webhookUrl || '',
    hasInboundSecret: Boolean(row.inboundSecret),
    tableMasterSku: row.tableMasterSku || 'SKU_MASTER',
    tableAssignments: row.tableAssignments || 'DCC_ASSIGNMENTS',
    tableCounting: row.tableCounting || 'COUNTING_TRANSACTIONS',
    tableTaAudits: row.tableTaAudits || 'TA_AUDITS',
    autoSyncOnSubmit: Boolean(row.autoSyncOnSubmit),
    autoSyncOnPull: Boolean(row.autoSyncOnPull),
    lastSyncAt: row.lastSyncAt,
    lastSyncStatus: row.lastSyncStatus,
    lastSyncMessage: row.lastSyncMessage,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt,
  };
}

export async function getAppsheetConfig(hubCode: string = 'JBG') {
  const hub = (hubCode || 'JBG').toUpperCase();
  const rows = await db.select().from(appsheetConfigs).where(eq(appsheetConfigs.hubCode, hub)).limit(1);
  return sanitizeAppsheetConfigOutput(rows[0] || null, hub);
}

export async function upsertAppsheetConfig(params: {
  hubCode: string;
  appId?: string;
  accessKey?: string;
  webhookUrl?: string;
  inboundSecret?: string;
  tableMasterSku?: string;
  tableAssignments?: string;
  tableCounting?: string;
  tableTaAudits?: string;
  autoSyncOnSubmit?: boolean;
  autoSyncOnPull?: boolean;
  actorName: string;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  if (params.webhookUrl && params.webhookUrl.trim()) {
    validateExternalHttpsUrl(params.webhookUrl.trim());
  }

  const existing = await db.select().from(appsheetConfigs).where(eq(appsheetConfigs.hubCode, hub)).limit(1);
  const curr = existing[0];

  const [saved] = await db
    .insert(appsheetConfigs)
    .values({
      hubCode: hub,
      appId: (params.appId ?? curr?.appId ?? '').trim(),
      accessKey: params.accessKey !== undefined && params.accessKey.trim() !== '' ? params.accessKey.trim() : (curr?.accessKey || ''),
      webhookUrl: (params.webhookUrl ?? curr?.webhookUrl ?? '').trim(),
      inboundSecret:
        params.inboundSecret !== undefined && params.inboundSecret.trim() !== ''
          ? params.inboundSecret.trim()
          : curr?.inboundSecret || '',
      tableMasterSku: (params.tableMasterSku || curr?.tableMasterSku || 'SKU_MASTER').trim(),
      tableAssignments: (params.tableAssignments || curr?.tableAssignments || 'DCC_ASSIGNMENTS').trim(),
      tableCounting: (params.tableCounting || curr?.tableCounting || 'COUNTING_TRANSACTIONS').trim(),
      tableTaAudits: (params.tableTaAudits || curr?.tableTaAudits || 'TA_AUDITS').trim(),
      autoSyncOnSubmit: params.autoSyncOnSubmit ?? curr?.autoSyncOnSubmit ?? false,
      autoSyncOnPull: params.autoSyncOnPull ?? curr?.autoSyncOnPull ?? false,
      updatedBy: params.actorName,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: appsheetConfigs.hubCode,
      set: {
        appId: (params.appId ?? curr?.appId ?? '').trim(),
        accessKey: params.accessKey !== undefined && params.accessKey.trim() !== '' ? params.accessKey.trim() : (curr?.accessKey || ''),
        webhookUrl: (params.webhookUrl ?? curr?.webhookUrl ?? '').trim(),
        inboundSecret:
          params.inboundSecret !== undefined && params.inboundSecret.trim() !== ''
            ? params.inboundSecret.trim()
            : curr?.inboundSecret || '',
        tableMasterSku: (params.tableMasterSku || curr?.tableMasterSku || 'SKU_MASTER').trim(),
        tableAssignments: (params.tableAssignments || curr?.tableAssignments || 'DCC_ASSIGNMENTS').trim(),
        tableCounting: (params.tableCounting || curr?.tableCounting || 'COUNTING_TRANSACTIONS').trim(),
        tableTaAudits: (params.tableTaAudits || curr?.tableTaAudits || 'TA_AUDITS').trim(),
        autoSyncOnSubmit: params.autoSyncOnSubmit ?? curr?.autoSyncOnSubmit ?? false,
        autoSyncOnPull: params.autoSyncOnPull ?? curr?.autoSyncOnPull ?? false,
        updatedBy: params.actorName,
        updatedAt: new Date(),
      },
    })
    .returning();

  return sanitizeAppsheetConfigOutput(saved, hub);
}

export async function syncToAppsheetOrScript(params: {
  hubCode: string;
  targets: Array<
    'master_skus' | 'assignments' | 'counting' | 'ta_audits' | 'warehouse_scans' | 'assets' | 'baskets' | 'ddn'
  >;
  actorUid?: string;
  actorName: string;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  const [cfg] = await db.select().from(appsheetConfigs).where(eq(appsheetConfigs.hubCode, hub)).limit(1);

  const hasAppSheetApi = Boolean(cfg?.appId && cfg?.accessKey);
  const hasWebhook = Boolean(cfg?.webhookUrl);

  if (!cfg || (!hasAppSheetApi && !hasWebhook)) {
    throw new Error(
      'Konfigurasi AppSheet API atau Webhook Google Apps Script belum diisi untuk Hub ini. Silakan lengkapi di pengaturan Sinkronisasi AppSheet terlebih dahulu.'
    );
  }

  let safeWebhookUrl: string | null = null;
  if (hasWebhook) {
    safeWebhookUrl = validateExternalHttpsUrl(cfg.webhookUrl!).toString();
  }

  const targets = params.targets.length > 0 ? params.targets : ['counting', 'assignments', 'ta_audits'];
  const payloadBundle: Record<string, any[]> = {};
  let totalRows = 0;

  if (targets.includes('master_skus')) {
    const skus = await db
      .select()
      .from(masterSkus)
      .where(and(eq(masterSkus.hubCode, hub), eq(masterSkus.isActive, true)))
      .limit(500);
    payloadBundle[cfg.tableMasterSku || 'SKU_MASTER'] = skus.map((s) => ({
      Stock_Key: s.stockKey,
      Hub_Code: s.hubCode,
      SKU: s.sku,
      Product_Name: s.productName,
      Product_Type: s.productType,
      SLoc: s.sloc,
      System_Stock: s.systemStock,
      Available_System: s.availableSystem,
      Frequency: s.frequency,
      Barcode: s.barcode || '',
      Image_URL: s.imageUrl || '',
      Updated_At: s.updatedAt,
    }));
    totalRows += skus.length;
  }

  if (targets.includes('assignments')) {
    const asgs = await db
      .select()
      .from(dccAssignments)
      .where(eq(dccAssignments.hubCode, hub))
      .orderBy(desc(dccAssignments.createdAt))
      .limit(500);
    payloadBundle[cfg.tableAssignments || 'DCC_ASSIGNMENTS'] = asgs.map((a) => ({
      Assignment_ID: a.assignmentId,
      Stock_Key: a.stockKey,
      SKU: a.sku,
      Product_Name: a.productName,
      Product_Type: a.productType,
      Hub_Code: a.hubCode,
      SLoc: a.sloc,
      System_Stock: a.systemStock,
      Available_System: a.availableSystem,
      MP_Role: a.mpRole,
      PIC_Name: a.picName,
      DCC_Date: a.dccDate,
      Frequency: a.frequency,
      Status: a.status,
      TA_Gate_Status: a.taGateStatus,
    }));
    totalRows += asgs.length;
  }

  if (targets.includes('counting')) {
    const cnts = await db
      .select()
      .from(countingTransactions)
      .where(and(eq(countingTransactions.hubCode, hub), eq(countingTransactions.isDraft, false)))
      .orderBy(desc(countingTransactions.createdAt))
      .limit(500);
    payloadBundle[cfg.tableCounting || 'COUNTING_TRANSACTIONS'] = cnts.map((c) => ({
      Counting_ID: c.countingId,
      Assignment_ID: c.assignmentId,
      Stock_Key: c.stockKey,
      SKU: c.sku,
      Hub_Code: c.hubCode,
      SLoc_System: c.slocSystem,
      SLoc_Actual: c.slocActual,
      SLoc_Match: c.slocMatchStatus,
      Fisik_Good: c.fisikGood,
      Fisik_Bad: c.fisikBad,
      Sales_Qty: c.salesQty,
      Total_Fisik: c.totalFisik,
      Available_System: c.availableSystem,
      Variance: c.variance,
      Result: c.result,
      Expired_Date: c.expiredDate || '',
      WMS_Context: c.wmsContext || 'GENERAL',
      WMS_Min_Days: c.wmsMinDays ?? '',
      MSLTC_Status: c.msltcStatus || 'SKU Aman',
      PIC_Counting: c.countedByName || '',
      GeoLocation_GPS: c.geoLocation || '',
      Duration_Sec: c.countingDurationSec ?? '',
      Fraud_Score: c.fraudScore ?? 0,
      Timestamp_WIB: c.submittedAt || c.createdAt,
    }));
    totalRows += cnts.length;
  }

  if (targets.includes('ta_audits')) {
    const auds = await db
      .select()
      .from(taAudits)
      .where(eq(taAudits.hubCode, hub))
      .orderBy(desc(taAudits.createdAt))
      .limit(500);
    payloadBundle[cfg.tableTaAudits || 'TA_AUDITS'] = auds.map((au) => ({
      Audit_ID: au.auditId,
      Counting_ID: au.countingId,
      Assignment_ID: au.assignmentId,
      SKU: au.sku,
      SLoc: au.sloc,
      Physical_Result: au.physicalResult,
      Variance: au.variance,
      Audit_Result: au.auditResult,
      Match_Status: au.matchStatus,
      Validation_Status: au.validationStatus,
      Auditor: au.auditorName || '',
      Notes: au.auditNotes || '',
      Created_At: au.createdAt,
    }));
    totalRows += auds.length;
  }

  if (targets.includes('warehouse_scans')) {
    const scans = await db
      .select()
      .from(warehouseScanLogs)
      .where(eq(warehouseScanLogs.hubCode, hub))
      .orderBy(desc(warehouseScanLogs.createdAt))
      .limit(500);
    payloadBundle['WAREHOUSE_SCANS'] = scans.map((s) => ({
      Scan_ID: s.scanId,
      Hub_Code: s.hubCode,
      Scan_Mode: s.scanMode,
      SKU: s.sku,
      Product_Name: s.productName,
      Product_Type: s.productType,
      SLOC_From: s.slocFrom || '',
      SLOC_To: s.slocTo || '',
      Qty: s.qty,
      Expired_Date: s.expiredDate || '',
      Remaining_Days: s.remainingDays ?? '',
      Min_Days_Required: s.wmsMinDaysRequired ?? '',
      Shelf_Life_Decision: s.shelfLifeDecision,
      Operator_Name: s.scannedByName || '',
      GeoLocation_GPS: s.geoLocation || '',
      Notes: s.notes || '',
      Created_At: s.createdAt,
    }));
    totalRows += scans.length;
  }

  if (targets.includes('assets')) {
    const rows = await db.select().from(dccAssets).where(eq(dccAssets.hubCode, hub)).limit(300);
    payloadBundle['DCC_ASSETS'] = rows.map((a) => ({
      Asset_ID: a.assetId,
      Hub_Code: a.hubCode,
      Name: a.name,
      Category: a.category,
      Condition: a.condition,
      Qty_System: a.qtySystem,
      Qty_Actual: a.qtyActual,
      Variance: a.variance,
      Verified_By: a.verifiedBy || '',
      Notes: a.notes || '',
      Verified_At: a.verifiedAt,
    }));
    totalRows += rows.length;
  }

  if (targets.includes('baskets')) {
    const rows = await db.select().from(dccBaskets).where(eq(dccBaskets.hubCode, hub)).limit(300);
    payloadBundle['DCC_BASKETS'] = rows.map((b) => ({
      Basket_ID: b.basketId,
      Hub_Code: b.hubCode,
      Basket_Type: b.basketType,
      Standard: b.standard,
      System_Qty: b.systemQty,
      Good_Qty: b.goodQty,
      Bad_Qty: b.badQty,
      Verified_By: b.verifiedBy || '',
      Notes: b.notes || '',
      Verified_At: b.verifiedAt,
    }));
    totalRows += rows.length;
  }

  if (targets.includes('ddn')) {
    const rows = await db.select().from(cleansingDdnItems).where(eq(cleansingDdnItems.hubCode, hub)).limit(300);
    payloadBundle['CLEANSING_DDN'] = rows.map((d) => ({
      DDN_ID: d.ddnId,
      Hub_Code: d.hubCode,
      DO_Number: d.doNumber,
      Vendor: d.vendor,
      SKU: d.sku,
      Product_Name: d.productName,
      Qty_DO: d.qtyDo,
      Qty_Received: d.qtyReceived,
      Gap_Qty: d.gapQty,
      Status: d.status,
      DDN_Date: d.ddnDate,
      Resolved_By: d.resolvedBy || '',
      Resolution_Notes: d.resolutionNotes || '',
    }));
    totalRows += rows.length;
  }

  const dispatchErrors: string[] = [];
  const dispatchNotes: string[] = [];

  // 1) AppSheet REST API v2 real HTTP calls
  if (hasAppSheetApi) {
    for (const [tableName, rows] of Object.entries(payloadBundle)) {
      if (rows.length === 0) continue;
      const endpoint = `https://api.appsheet.com/api/v2/apps/${encodeURIComponent(cfg.appId!)}/tables/${encodeURIComponent(tableName)}/Action`;
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ApplicationAccessKey: cfg.accessKey!,
        },
        body: JSON.stringify({
          Action: 'Add',
          Properties: { Locale: 'id-ID', Timezone: 'SE Asia Standard Time' },
          Rows: rows.slice(0, 200),
        }),
      }).catch((e) => ({ ok: false, status: 0, text: async () => String(e?.message || e) } as any));

      if (resp.ok) {
        dispatchNotes.push(`AppSheet [${tableName}]: ${rows.length} baris terkirim (HTTP ${resp.status}).`);
      } else {
        const errBody = await resp.text().catch(() => '');
        dispatchErrors.push(`AppSheet [${tableName}] HTTP ${resp.status}: ${errBody.slice(0, 140)}`);
      }
    }
  }

  // 2) Google Apps Script / External Webhook real HTTPS POST
  if (safeWebhookUrl) {
    const resp = await fetch(safeWebhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'AddOrUpdateBatch',
        hubCode: hub,
        appId: cfg.appId || undefined,
        syncedAt: new Date().toISOString(),
        syncedBy: params.actorName,
        tables: payloadBundle,
      }),
    }).catch((e) => ({ ok: false, status: 0, text: async () => String(e?.message || e) } as any));

    if (resp.ok) {
      dispatchNotes.push(`Apps Script Webhook: HTTP ${resp.status} OK (${totalRows} total baris).`);
    } else {
      const errBody = await resp.text().catch(() => '');
      dispatchErrors.push(`Webhook HTTP ${resp.status}: ${errBody.slice(0, 160)}`);
    }
  }

  const succeeded = dispatchErrors.length === 0 && dispatchNotes.length > 0;
  const message = succeeded
    ? dispatchNotes.join(' | ')
    : dispatchErrors.length > 0
    ? dispatchErrors.join(' | ')
    : 'Tidak ada data baru untuk dikirim.';

  await db
    .update(appsheetConfigs)
    .set({
      lastSyncAt: new Date(),
      lastSyncStatus: succeeded ? 'SUCCESS' : dispatchErrors.length > 0 ? 'FAILED' : 'INFO',
      lastSyncMessage: message,
      updatedAt: new Date(),
    })
    .where(eq(appsheetConfigs.hubCode, hub));

  await db
    .update(syncQueue)
    .set({
      status: succeeded ? 'SUCCESS' : 'FAILED',
      retryCount: sql`${syncQueue.retryCount} + 1`,
      errorMessage: succeeded ? null : message,
      lastAttemptAt: new Date(),
    })
    .where(eq(syncQueue.status, 'PENDING'));

  await logWorkspaceAction({
    serviceType: 'appsheet',
    action: 'APPSHEET_REAL_SYNC',
    resourceTitle: `Sync AppSheet / Apps Script Hub ${hub}`,
    itemCount: totalRows,
    status: succeeded ? 'SUCCESS' : 'FAILED',
    details: message,
    performedBy: params.actorName,
    performedByUid: params.actorUid,
  });

  if (!succeeded && dispatchErrors.length > 0) {
    return { success: false, rowsSynced: 0, message, notes: dispatchNotes, errors: dispatchErrors };
  }

  return { success: true, rowsSynced: totalRows, message, notes: dispatchNotes, errors: [] };
}

export async function processInboundAppsheetWebhook(params: {
  hubCode: string;
  secretHeader?: string;
  eventType: string;
  payload: any;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  const [cfg] = await db.select().from(appsheetConfigs).where(eq(appsheetConfigs.hubCode, hub)).limit(1);
  if (!cfg?.inboundSecret || cfg.inboundSecret !== params.secretHeader) {
    throw new Error('Unauthorized webhook secret.');
  }

  if (params.eventType === 'TA_AUDIT_UPDATE' && params.payload?.countingId) {
    return await createTaAuditDecision({
      countingId: String(params.payload.countingId),
      auditResult: params.payload.auditResult === 'CLEARED' ? 'CLEARED' : 'NOT_CLEARED',
      matchStatus: params.payload.matchStatus === 'MATCH' ? 'MATCH' : 'UNMATCH',
      validationStatus: params.payload.validationStatus || 'APPROVED',
      auditNotes: params.payload.auditNotes || 'Sinkronisasi balik dari AppSheet',
      actorUid: 'APPSHEET_WEBHOOK',
      actorName: params.payload.auditorName || 'AppSheet Sync',
      actorRole: 'ta_leader',
    });
  }

  if (params.eventType === 'COUNTING_UPSERT' && params.payload) {
    const items = Array.isArray(params.payload.items) ? params.payload.items : [params.payload];
    const processed: string[] = [];

    for (const item of items) {
      const assignmentId = String(item.assignmentId || item.Assignment_ID || '').trim();
      const skuRaw = String(item.sku || item.SKU || '').trim().toUpperCase();
      if (!assignmentId && !skuRaw) continue;

      let targetAsgId = assignmentId;
      if (!targetAsgId && skuRaw) {
        const [foundAsg] = await db
          .select()
          .from(dccAssignments)
          .where(and(eq(dccAssignments.hubCode, hub), eq(dccAssignments.sku, skuRaw)))
          .orderBy(desc(dccAssignments.createdAt))
          .limit(1);
        if (foundAsg) targetAsgId = foundAsg.assignmentId;
      }

      if (targetAsgId) {
        try {
          const res = await saveOrSubmitCounting({
            assignmentId: targetAsgId,
            fisikGood: Math.max(0, Number(item.fisikGood ?? item.Fisik_Good ?? item.actualQty ?? 0) || 0),
            fisikBad: Math.max(0, Number(item.fisikBad ?? item.Fisik_Bad ?? 0) || 0),
            salesQty: Math.max(0, Number(item.salesQty ?? item.Sales_Qty ?? 0) || 0),
            slocActual: String(item.slocActual || item.SLoc_Actual || item.sloc || 'UNASSIGNED').toUpperCase(),
            slocMatchStatus:
              String(item.slocMatchStatus || item.SLoc_Match || 'Match').toLowerCase() === 'unmatch'
                ? 'Unmatch'
                : 'Match',
            unmatchReason: item.unmatchReason || item.Unmatch_Reason || undefined,
            batchCode: item.batchCode || item.Batch_Code || 'APPSHEET',
            expiredDate: item.expiredDate || item.Expired_Date || undefined,
            wmsContext: item.wmsContext || item.WMS_Context || 'GENERAL',
            msltcStatus: item.msltcStatus || item.MSLTC_Status || undefined,
            badStockReason: item.badStockReason || item.Bad_Stock_Reason || undefined,
            remarks: item.remarks || item.Remarks || 'Disinkronkan langsung dari AppSheet Counting',
            evidenceUrl: item.evidenceUrl || item.Evidence_URL || undefined,
            isDraft: false,
            geoLocation: item.geoLocation || item.GeoLocation_GPS || undefined,
            actorUid: 'APPSHEET_COUNTING',
            actorName: String(item.countedByName || item.PIC_Counting || 'AppSheet PIC'),
            actorEmail: String(item.countedByEmail || 'appsheet@sync.local'),
            actorRole: 'leader_hub',
          });
          processed.push(res.transaction.countingId);
          continue;
        } catch {
          // Fallback to direct counting log insert if assignment missing or strict rule bypassed via AppSheet
        }
      }

      if (skuRaw) {
        const countingId = String(item.countingId || item.Counting_ID || `CNT-AS-${Date.now().toString(36).toUpperCase()}`);
        const slocSys = String(item.slocSystem || item.SLoc_System || item.slocActual || 'UNASSIGNED').toUpperCase();
        const slocAct = String(item.slocActual || item.SLoc_Actual || slocSys).toUpperCase();
        const fg = Math.max(0, Number(item.fisikGood ?? item.Fisik_Good ?? 0) || 0);
        const fb = Math.max(0, Number(item.fisikBad ?? item.Fisik_Bad ?? 0) || 0);
        const sq = Math.max(0, Number(item.salesQty ?? item.Sales_Qty ?? 0) || 0);
        const totalFisik = fg + fb + sq;
        const availSys = Math.max(0, Number(item.availableSystem ?? item.Available_System ?? totalFisik) || 0);
        const variance = totalFisik - availSys;
        const result = variance === 0 && slocSys === slocAct ? 'MATCH' : 'UNMATCH';

        await db
          .insert(countingTransactions)
          .values({
            countingId,
            assignmentId: targetAsgId || `AS-${skuRaw}-${Date.now().toString(36).toUpperCase()}`,
            stockKey: makeStockKey(hub, skuRaw, slocSys),
            sku: skuRaw,
            hubCode: hub,
            fisikGood: fg,
            fisikBad: fb,
            salesQty: sq,
            totalFisik,
            systemStock: availSys,
            availableSystem: availSys,
            variance,
            result,
            slocSystem: slocSys,
            slocActual: slocAct,
            slocMatchStatus: slocSys === slocAct ? 'Match' : 'Unmatch',
            unmatchReason: item.unmatchReason || null,
            batchCode: item.batchCode || 'APPSHEET',
            expiredDate: item.expiredDate || null,
            wmsContext: item.wmsContext || 'GENERAL',
            msltcStatus: item.msltcStatus || 'SKU Aman',
            remarks: item.remarks || 'Sync langsung AppSheet',
            evidenceUrl: item.evidenceUrl || null,
            isDraft: false,
            isRecount: false,
            versionNo: 1,
            sourceType: 'APPSHEET_SYNC',
            countedByUid: 'APPSHEET_COUNTING',
            countedByName: String(item.countedByName || item.PIC_Counting || 'AppSheet PIC'),
            countedByEmail: 'appsheet@sync.local',
            idempotencyKey: `AS::${countingId}`,
            geoLocation: item.geoLocation || null,
            submittedAt: new Date(),
          })
          .onConflictDoNothing();
        processed.push(countingId);
      }
    }

    return { syncedCountings: processed.length, countingIds: processed };
  }

  if (params.eventType === 'WAREHOUSE_SCAN_UPSERT' && params.payload) {
    const items = Array.isArray(params.payload.items) ? params.payload.items : [params.payload];
    const createdIds: string[] = [];
    for (const item of items) {
      if (!item.sku && !item.SKU) continue;
      const saved = await createWarehouseScanLog({
        hubCode: hub,
        scanMode: item.scanMode || item.Scan_Mode || 'INBOUND',
        sku: String(item.sku || item.SKU).toUpperCase(),
        barcode: item.barcode || item.Barcode,
        productName: item.productName || item.Product_Name || String(item.sku || item.SKU),
        productType: item.productType || item.Product_Type || 'DRY',
        slocFrom: item.slocFrom || item.SLOC_From,
        slocTo: item.slocTo || item.SLOC_To,
        qty: Number(item.qty || item.Qty) || 1,
        expiredDate: item.expiredDate || item.Expired_Date,
        notes: item.notes || item.Notes || 'Sync dari AppSheet',
        geoLocation: item.geoLocation || item.GeoLocation_GPS,
        operatorUid: 'APPSHEET_WEBHOOK',
        operatorName: item.operatorName || item.Operator_Name || 'AppSheet Scanner',
      });
      createdIds.push(saved.scanId);
    }
    return { syncedScans: createdIds.length, scanIds: createdIds };
  }

  if (params.eventType === 'MASTER_SKU_UPSERT' && Array.isArray(params.payload?.items)) {
    return await bulkUpsertMasterSkus({
      items: params.payload.items,
      hubCode: hub,
      actorUid: 'APPSHEET_WEBHOOK',
      actorName: 'AppSheet Webhook',
    });
  }

  return { acknowledged: true, eventType: params.eventType };
}

// ============================================================================
// DCC ASSETS, BASKETS (HALAL/NON-HALAL), CLEANSING DDN & MSLTC V5 SYNC
// ============================================================================

export async function getDccAssets(hubCode: string = 'JBG') {
  const hub = (hubCode || 'JBG').toUpperCase();
  return await db
    .select()
    .from(dccAssets)
    .where(eq(dccAssets.hubCode, hub))
    .orderBy(desc(dccAssets.updatedAt));
}

export async function upsertDccAsset(params: {
  assetId?: string;
  hubCode?: string;
  name: string;
  category?: string;
  condition?: string;
  qtySystem: number;
  qtyActual: number;
  evidenceUrl?: string;
  notes?: string;
  verifiedBy?: string;
  actorUid?: string;
  actorName: string;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  const assetId =
    params.assetId ||
    `AST-${hub}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const qtySys = Math.max(0, Number(params.qtySystem) || 0);
  const qtyAct = Math.max(0, Number(params.qtyActual) || 0);
  const variance = qtyAct - qtySys;

  const [saved] = await db
    .insert(dccAssets)
    .values({
      assetId,
      hubCode: hub,
      name: params.name.trim(),
      category: params.category || 'Operasional',
      condition: params.condition || 'Baik (Normal)',
      qtySystem: qtySys,
      qtyActual: qtyAct,
      variance,
      evidenceUrl: params.evidenceUrl || null,
      notes: params.notes || null,
      verifiedBy: params.verifiedBy || params.actorName,
      verifiedAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: dccAssets.assetId,
      set: {
        name: params.name.trim(),
        category: params.category || 'Operasional',
        condition: params.condition || 'Baik (Normal)',
        qtySystem: qtySys,
        qtyActual: qtyAct,
        variance,
        evidenceUrl: params.evidenceUrl || null,
        notes: params.notes || null,
        verifiedBy: params.verifiedBy || params.actorName,
        verifiedAt: new Date(),
        updatedAt: new Date(),
      },
    })
    .returning();

  await recordActivityLog({
    actorUid: params.actorUid,
    actorName: params.actorName,
    action: 'DCC_ASSET_UPSERT',
    entityType: 'dcc_assets',
    entityId: saved.assetId,
    details: `${saved.name} (${saved.qtyActual}/${saved.qtySystem}, ${saved.condition})`,
    status: variance === 0 ? 'SUCCESS' : 'WARNING',
  });

  return saved;
}

export async function deleteDccAsset(assetId: string, actorUid: string, actorName: string) {
  const [deleted] = await db.delete(dccAssets).where(eq(dccAssets.assetId, assetId)).returning();
  if (!deleted) throw new Error('Asset tidak ditemukan.');
  await recordActivityLog({
    actorUid,
    actorName,
    action: 'DCC_ASSET_DELETED',
    entityType: 'dcc_assets',
    entityId: assetId,
    details: `Hapus asset ${deleted.name}`,
    status: 'WARNING',
  });
  return deleted;
}

export async function getDccBaskets(hubCode: string = 'JBG') {
  const hub = (hubCode || 'JBG').toUpperCase();
  return await db
    .select()
    .from(dccBaskets)
    .where(eq(dccBaskets.hubCode, hub))
    .orderBy(desc(dccBaskets.updatedAt));
}

export async function upsertDccBasket(params: {
  basketId?: string;
  hubCode?: string;
  basketType: string;
  standard?: string;
  systemQty: number;
  goodQty: number;
  badQty: number;
  notes?: string;
  verifiedBy?: string;
  actorUid?: string;
  actorName: string;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  const basketId =
    params.basketId ||
    `BSK-${hub}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

  const sysQty = Math.max(0, Number(params.systemQty) || 0);
  const goodQty = Math.max(0, Number(params.goodQty) || 0);
  const badQty = Math.max(0, Number(params.badQty) || 0);

  const [saved] = await db
    .insert(dccBaskets)
    .values({
      basketId,
      hubCode: hub,
      basketType: params.basketType.trim(),
      standard: params.standard || 'Halal Segregation Standard',
      systemQty: sysQty,
      goodQty,
      badQty,
      notes: params.notes || null,
      verifiedBy: params.verifiedBy || params.actorName,
      verifiedAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: dccBaskets.basketId,
      set: {
        basketType: params.basketType.trim(),
        standard: params.standard || 'Halal Segregation Standard',
        systemQty: sysQty,
        goodQty,
        badQty,
        notes: params.notes || null,
        verifiedBy: params.verifiedBy || params.actorName,
        verifiedAt: new Date(),
        updatedAt: new Date(),
      },
    })
    .returning();

  await recordActivityLog({
    actorUid: params.actorUid,
    actorName: params.actorName,
    action: 'DCC_BASKET_UPSERT',
    entityType: 'dcc_baskets',
    entityId: saved.basketId,
    details: `${saved.basketType}: Good=${saved.goodQty}, Bad=${saved.badQty}, Sys=${saved.systemQty}`,
    status: badQty > 0 ? 'WARNING' : 'SUCCESS',
  });

  return saved;
}

export async function deleteDccBasket(basketId: string, actorUid: string, actorName: string) {
  const [deleted] = await db.delete(dccBaskets).where(eq(dccBaskets.basketId, basketId)).returning();
  if (!deleted) throw new Error('Basket tidak ditemukan.');
  await recordActivityLog({
    actorUid,
    actorName,
    action: 'DCC_BASKET_DELETED',
    entityType: 'dcc_baskets',
    entityId: basketId,
    details: `Hapus basket ${deleted.basketType}`,
    status: 'WARNING',
  });
  return deleted;
}

export async function getCleansingDdnItems(hubCode: string = 'JBG') {
  const hub = (hubCode || 'JBG').toUpperCase();
  return await db
    .select()
    .from(cleansingDdnItems)
    .where(eq(cleansingDdnItems.hubCode, hub))
    .orderBy(desc(cleansingDdnItems.createdAt));
}

export async function upsertCleansingDdnItem(params: {
  ddnId?: string;
  hubCode?: string;
  doNumber: string;
  vendor?: string;
  sku: string;
  productName?: string;
  qtyDo: number;
  qtyReceived: number;
  gapQty?: number;
  status?: string;
  ddnDate?: string;
  resolutionNotes?: string;
  actorUid?: string;
  actorName: string;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  const ddnId =
    params.ddnId ||
    `DDN-${hub}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const isClosed = params.status === 'Resolved Clean' || params.status === 'CLOSED';
  const qtyDo = Number(params.qtyDo) || 0;
  const qtyReceived = Number(params.qtyReceived) || 0;
  const gapQty = params.gapQty !== undefined ? Number(params.gapQty) : qtyReceived - qtyDo;
  const ddnDate = params.ddnDate || getJakartaDateString();

  const [saved] = await db
    .insert(cleansingDdnItems)
    .values({
      ddnId,
      hubCode: hub,
      doNumber: params.doNumber.trim().toUpperCase(),
      vendor: (params.vendor || 'DC Vendor').trim(),
      sku: params.sku.trim().toUpperCase(),
      productName: (params.productName || params.sku).trim(),
      qtyDo,
      qtyReceived,
      gapQty,
      status: isClosed ? 'Resolved Clean' : 'Farming Pending',
      ddnDate,
      resolutionNotes: params.resolutionNotes || null,
      resolvedBy: isClosed ? params.actorName : null,
      resolvedAt: isClosed ? new Date() : null,
    })
    .onConflictDoUpdate({
      target: cleansingDdnItems.ddnId,
      set: {
        doNumber: params.doNumber.trim().toUpperCase(),
        vendor: (params.vendor || 'DC Vendor').trim(),
        sku: params.sku.trim().toUpperCase(),
        productName: (params.productName || params.sku).trim(),
        qtyDo,
        qtyReceived,
        gapQty,
        status: isClosed ? 'Resolved Clean' : 'Farming Pending',
        ddnDate,
        resolutionNotes: params.resolutionNotes || null,
        resolvedBy: isClosed ? params.actorName : null,
        resolvedAt: isClosed ? new Date() : null,
      },
    })
    .returning();

  await recordActivityLog({
    actorUid: params.actorUid,
    actorName: params.actorName,
    action: 'CLEANSING_DDN_UPSERT',
    entityType: 'cleansing_ddn_items',
    entityId: saved.ddnId,
    details: `${saved.doNumber} | SKU ${saved.sku} | Status=${saved.status}`,
    status: isClosed ? 'SUCCESS' : 'INFO',
  });

  return saved;
}

export async function deleteCleansingDdnItem(ddnId: string, actorUid: string, actorName: string) {
  const [deleted] = await db.delete(cleansingDdnItems).where(eq(cleansingDdnItems.ddnId, ddnId)).returning();
  if (!deleted) throw new Error('Data Cleansing DDN tidak ditemukan.');
  await recordActivityLog({
    actorUid,
    actorName,
    action: 'CLEANSING_DDN_DELETED',
    entityType: 'cleansing_ddn_items',
    entityId: ddnId,
    details: `Hapus DDN ${deleted.doNumber} (${deleted.sku})`,
    status: 'WARNING',
  });
  return deleted;
}

export async function syncMsltcOperationalBundle(params: {
  hubCode?: string;
  wmsContext?: 'GENERAL' | 'INBOUND_WMS' | 'SALES_DISPLAY';
  pushToAppsheet?: boolean;
  actorUid: string;
  actorName: string;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  const [targetRow] = await db
    .select()
    .from(dccTargetSettings)
    .where(eq(dccTargetSettings.hubCode, hub))
    .limit(1);

  const [cntRows, scanRows, assetsRows, basketsRows, ddnRows] = await Promise.all([
    db.select().from(countingTransactions).where(and(eq(countingTransactions.hubCode, hub), eq(countingTransactions.isDraft, false))),
    db.select().from(warehouseScanLogs).where(eq(warehouseScanLogs.hubCode, hub)),
    db.select().from(dccAssets).where(eq(dccAssets.hubCode, hub)),
    db.select().from(dccBaskets).where(eq(dccBaskets.hubCode, hub)),
    db.select().from(cleansingDdnItems).where(eq(cleansingDdnItems.hubCode, hub)),
  ]);

  let updatedShelfCount = 0;
  let nearEdCount = 0;
  let badExpiredCount = 0;
  let holdInboundCount = 0;
  let autoDdnCreated = 0;

  for (const tx of cntRows) {
    if (!tx.expiredDate) continue;
    const evalRes = evaluateWmsShelfLife({
      expiredDate: tx.expiredDate,
      productType: 'DRY',
      wmsContext: params.wmsContext || (tx.wmsContext as any) || 'GENERAL',
      fisikBad: tx.fisikBad,
      inboundMinDaysDry: targetRow?.inboundMinDaysDry ?? 90,
      inboundMinDaysPerishable: targetRow?.inboundMinDaysPerishable ?? 30,
      salesMinDays: targetRow?.salesMinDays ?? 14,
    });
    if (evalRes.decisionCode.includes('NEAR_ED')) nearEdCount += 1;
    if (evalRes.decisionCode.includes('REJECT') || evalRes.msltcStatus === 'SKU Bad') badExpiredCount += 1;
    if (evalRes.decisionCode.includes('HOLD')) holdInboundCount += 1;

    if (tx.msltcStatus !== evalRes.msltcStatus || tx.wmsMinDays !== evalRes.requiredMinDays) {
      await db
        .update(countingTransactions)
        .set({
          msltcStatus: evalRes.msltcStatus,
          wmsMinDays: evalRes.requiredMinDays,
        })
        .where(eq(countingTransactions.countingId, tx.countingId));
      updatedShelfCount += 1;
    }

    if (evalRes.msltcStatus === 'SKU Bad' || Math.abs(tx.variance) >= 10) {
      const existingDdn = ddnRows.find((d) => d.sku === tx.sku && d.status !== 'Resolved Clean');
      if (!existingDdn) {
        const ddnId = `DDN-AUTO-${hub}-${tx.sku}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
        const todayStr = getJakartaDateString();
        await db
          .insert(cleansingDdnItems)
          .values({
            ddnId,
            hubCode: hub,
            doNumber: `DO/MSLTC/${todayStr.replace(/-/g, '')}/${tx.sku.slice(-4)}`,
            vendor: `SLOC ${tx.slocActual} (${evalRes.decisionLabel})`,
            sku: tx.sku,
            productName: tx.sku,
            qtyDo: tx.availableSystem,
            qtyReceived: tx.totalFisik,
            gapQty: tx.variance !== 0 ? tx.variance : -Math.max(1, tx.fisikBad),
            status: 'Farming Pending',
            ddnDate: todayStr,
            resolutionNotes: `Auto-sync MSLTC v5 dari ${tx.countingId}: ${evalRes.guidance}`,
          })
          .onConflictDoNothing();
        autoDdnCreated += 1;
      }
    }
  }

  let appsheetResult: any = null;
  if (params.pushToAppsheet) {
    try {
      appsheetResult = await syncToAppsheetOrScript({
        hubCode: hub,
        targets: ['counting', 'warehouse_scans', 'assets', 'baskets', 'ddn'],
        actorUid: params.actorUid,
        actorName: params.actorName,
      });
    } catch (e: any) {
      appsheetResult = { success: false, message: e?.message || 'AppSheet belum dikonfigurasi' };
    }
  }

  await recordActivityLog({
    actorUid: params.actorUid,
    actorName: params.actorName,
    action: 'MSLTC_V5_SYNC',
    entityType: 'counting_transactions',
    details: `MSLTC V5 Hub ${hub}: Recalc=${updatedShelfCount}, NearED=${nearEdCount}, HoldInbound=${holdInboundCount}, Bad=${badExpiredCount}, AutoDDN=${autoDdnCreated}`,
    status: 'SUCCESS',
  });

  return {
    hubCode: hub,
    totalCountingsChecked: cntRows.length,
    totalScans: scanRows.length,
    totalAssets: assetsRows.length,
    totalBaskets: basketsRows.length,
    totalDdn: ddnRows.length + autoDdnCreated,
    updatedShelfCount,
    nearEdCount,
    holdInboundCount,
    badExpiredCount,
    autoDdnCreated,
    appsheetResult,
  };
}

// ============================================================================
// WAREHOUSE SCAN OPERATIONS (INBOUND / PUTAWAY / REPLENISH - SEPARATE MODE)
// ============================================================================

export async function getWarehouseScanLogs(params: {
  hubCode?: string;
  scanMode?: string;
  search?: string;
}) {
  const conditions: any[] = [];
  if (params.hubCode && params.hubCode !== 'ALL') {
    conditions.push(eq(warehouseScanLogs.hubCode, params.hubCode.toUpperCase()));
  }
  if (params.scanMode && params.scanMode !== 'ALL') {
    conditions.push(eq(warehouseScanLogs.scanMode, params.scanMode.toUpperCase()));
  }
  const rows = await db
    .select()
    .from(warehouseScanLogs)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(warehouseScanLogs.createdAt))
    .limit(500);

  if (params.search && params.search.trim()) {
    const q = params.search.toLowerCase().trim();
    return rows.filter(
      (r) =>
        r.sku.toLowerCase().includes(q) ||
        r.productName.toLowerCase().includes(q) ||
        (r.slocFrom || '').toLowerCase().includes(q) ||
        (r.slocTo || '').toLowerCase().includes(q) ||
        (r.scannedByName || '').toLowerCase().includes(q)
    );
  }
  return rows;
}

export async function createWarehouseScanLog(params: {
  hubCode?: string;
  scanMode: 'INBOUND' | 'PUTAWAY' | 'REPLENISH' | string;
  sku: string;
  barcode?: string;
  productName?: string;
  productType?: string;
  slocFrom?: string;
  slocTo?: string;
  qty: number;
  expiredDate?: string;
  notes?: string;
  photoUrl?: string;
  evidenceUrl?: string;
  geoLocation?: string;
  operatorUid: string;
  operatorName: string;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  const mode = (params.scanMode || 'INBOUND').toUpperCase();
  const skuNorm = String(params.sku || params.barcode || '').trim().toUpperCase();
  if (!skuNorm) throw new Error('SKU atau Barcode wajib diisi.');

  const [masterMatch] = await db
    .select()
    .from(masterSkus)
    .where(
      and(
        eq(masterSkus.hubCode, hub),
        or(eq(masterSkus.sku, skuNorm), eq(masterSkus.barcode, skuNorm))
      )
    )
    .limit(1);

  const resolvedSku = masterMatch?.sku || skuNorm;
  const resolvedName = (params.productName && params.productName.trim()) || masterMatch?.productName || resolvedSku;
  const resolvedType = normalizeProductType(params.productType || masterMatch?.productType, params.slocTo || params.slocFrom);

  const [targetRow] = await db
    .select()
    .from(dccTargetSettings)
    .where(eq(dccTargetSettings.hubCode, hub))
    .limit(1);

  const evalRes = evaluateWmsShelfLife({
    expiredDate: params.expiredDate,
    productType: resolvedType,
    wmsContext: mode === 'INBOUND' ? 'INBOUND_WMS' : mode === 'REPLENISH' ? 'SALES_DISPLAY' : 'GENERAL',
    inboundMinDaysDry: targetRow?.inboundMinDaysDry ?? 90,
    inboundMinDaysPerishable: targetRow?.inboundMinDaysPerishable ?? 30,
    salesMinDays: targetRow?.salesMinDays ?? 14,
  });

  const scanId = `SCN-${mode.slice(0, 3)}-${hub}-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 4)
    .toUpperCase()}`;

  const [saved] = await db
    .insert(warehouseScanLogs)
    .values({
      scanId,
      hubCode: hub,
      scanMode: mode,
      sku: resolvedSku,
      productName: resolvedName,
      productType: resolvedType,
      slocFrom: params.slocFrom ? params.slocFrom.trim().toUpperCase() : masterMatch?.sloc || null,
      slocTo: params.slocTo ? params.slocTo.trim().toUpperCase() : masterMatch?.sloc || 'STAGING',
      qty: Math.max(1, Number(params.qty) || 1),
      expiredDate: params.expiredDate || null,
      remainingDays: evalRes.remainingDays,
      wmsMinDaysRequired: params.expiredDate ? evalRes.requiredMinDays : null,
      shelfLifeDecision: params.expiredDate ? evalRes.decisionCode : `${mode}_OK`,
      photoUrl: params.photoUrl || params.evidenceUrl || null,
      geoLocation: params.geoLocation || null,
      notes: params.notes || null,
      scannedByUid: params.operatorUid,
      scannedByName: params.operatorName,
    })
    .returning();

  await recordActivityLog({
    actorUid: params.operatorUid,
    actorName: params.operatorName,
    action: `WMS_SCAN_${mode}`,
    entityType: 'warehouse_scan_logs',
    entityId: saved.scanId,
    details: `[${mode}] ${resolvedSku} qty=${saved.qty} (${saved.slocFrom || '-'} -> ${saved.slocTo || '-'}) | ${evalRes.decisionLabel}`,
    status: evalRes.isSafe ? 'SUCCESS' : 'WARNING',
  });

  return { ...saved, wmsEvaluation: evalRes };
}

export async function deleteWarehouseScanLog(scanId: string, actorUid: string, actorName: string) {
  const [deleted] = await db.delete(warehouseScanLogs).where(eq(warehouseScanLogs.scanId, scanId)).returning();
  if (!deleted) throw new Error('Log scan WMS tidak ditemukan.');
  await recordActivityLog({
    actorUid,
    actorName,
    action: 'WMS_SCAN_DELETED',
    entityType: 'warehouse_scan_logs',
    entityId: scanId,
    details: `Hapus log scan ${deleted.scanMode} ${deleted.sku}`,
    status: 'WARNING',
  });
  return deleted;
}

// ============================================================================
// REAL-TIME ONLINE PRESENCE, FLOATING NOTIFICATIONS & SYNCHRONIZED HUB MUSIC
// ============================================================================

export async function upsertUserPresence(params: {
  uid: string;
  email?: string;
  fullName: string;
  role: string;
  hubCode?: string;
  activeTab: string;
  activeTabLabel: string;
}) {
  const [saved] = await db
    .insert(userPresence)
    .values({
      uid: params.uid,
      email: params.email || null,
      fullName: params.fullName,
      role: params.role,
      hubCode: (params.hubCode || 'JBG').toUpperCase(),
      activeTab: params.activeTab,
      activeTabLabel: params.activeTabLabel,
      isOnline: true,
      lastSeenAt: new Date(),
    })
    .onConflictDoUpdate({
      target: userPresence.uid,
      set: {
        email: params.email || null,
        fullName: params.fullName,
        role: params.role,
        hubCode: (params.hubCode || 'JBG').toUpperCase(),
        activeTab: params.activeTab,
        activeTabLabel: params.activeTabLabel,
        isOnline: true,
        lastSeenAt: new Date(),
      },
    })
    .returning();
  return saved;
}

export async function getActiveUserPresence(hubCode?: string) {
  const ninetySecAgo = new Date(Date.now() - 90_000);
  const conds: any[] = [gte(userPresence.lastSeenAt, ninetySecAgo)];
  if (hubCode && hubCode !== 'ALL') {
    conds.push(eq(userPresence.hubCode, hubCode.toUpperCase()));
  }
  return await db
    .select()
    .from(userPresence)
    .where(and(...conds))
    .orderBy(desc(userPresence.lastSeenAt));
}

export async function getHubMusicState(hubCode: string = 'JBG') {
  const hub = (hubCode || 'JBG').toUpperCase();
  const [row] = await db.select().from(hubMusicStates).where(eq(hubMusicStates.hubCode, hub)).limit(1);
  if (!row) {
    return {
      hubCode: hub,
      trackTitle: 'Lo-Fi Gudang Chill Beat',
      trackUrl: '',
      sourceType: 'SYNTH_RADIO',
      presetId: 'lofi_chill',
      isPlaying: false,
      positionSec: 0,
      startedAtEpochMs: '0',
      updatedByUid: null,
      updatedByName: null,
      updatedAt: new Date().toISOString(),
    };
  }
  return row;
}

export async function updateHubMusicState(params: {
  hubCode?: string;
  trackTitle: string;
  sourceType: 'SYNTH_RADIO' | 'YOUTUBE' | 'MP4_VIDEO' | 'STREAM_URL';
  presetId?: string;
  trackUrl?: string | null;
  isPlaying: boolean;
  positionSec?: number;
  actorUid: string;
  actorName: string;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  const rawUrl = (params.trackUrl || '').trim();
  let resolvedType: 'SYNTH_RADIO' | 'YOUTUBE' | 'MP4_VIDEO' | 'STREAM_URL' =
    params.sourceType || 'SYNTH_RADIO';
  let safeUrl = '';

  if (rawUrl) {
    const parsedUrl = validateExternalHttpsUrl(rawUrl);
    safeUrl = parsedUrl.toString();
    const host = parsedUrl.hostname.toLowerCase().replace(/^www\./, '');
    const pathLower = parsedUrl.pathname.toLowerCase();
    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtu.be' ||
      host === 'youtube-nocookie.com'
    ) {
      resolvedType = 'YOUTUBE';
    } else if (pathLower.endsWith('.mp4') || pathLower.endsWith('.webm') || pathLower.endsWith('.mov')) {
      resolvedType = 'MP4_VIDEO';
    } else if (resolvedType === 'SYNTH_RADIO') {
      resolvedType = 'STREAM_URL';
    }
  } else {
    resolvedType = 'SYNTH_RADIO';
  }

  const nowEpoch = String(Date.now());

  const [saved] = await db
    .insert(hubMusicStates)
    .values({
      hubCode: hub,
      trackTitle: params.trackTitle.trim() || 'Lo-Fi Gudang Chill Beat',
      sourceType: resolvedType,
      presetId: params.presetId || 'lofi_chill',
      trackUrl: safeUrl,
      isPlaying: Boolean(params.isPlaying),
      positionSec: Math.max(0, Math.round(Number(params.positionSec) || 0)),
      startedAtEpochMs: nowEpoch,
      updatedByUid: params.actorUid,
      updatedByName: params.actorName,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: hubMusicStates.hubCode,
      set: {
        trackTitle: params.trackTitle.trim() || 'Lo-Fi Gudang Chill Beat',
        sourceType: resolvedType,
        presetId: params.presetId || 'lofi_chill',
        trackUrl: safeUrl,
        isPlaying: Boolean(params.isPlaying),
        positionSec: Math.max(0, Math.round(Number(params.positionSec) || 0)),
        startedAtEpochMs: nowEpoch,
        updatedByUid: params.actorUid,
        updatedByName: params.actorName,
        updatedAt: new Date(),
      },
    })
    .returning();

  return saved;
}

export async function getNotificationFeed(params: {
  uid: string;
  role: string;
  hubCode?: string;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  const [recentMsgs, recentRecounts, recentAnomalies, recentBroadcasts] = await Promise.all([
    db
      .select()
      .from(jbgChatMessages)
      .where(and(eq(jbgChatMessages.hubCode, hub), eq(jbgChatMessages.isDeleted, false)))
      .orderBy(desc(jbgChatMessages.createdAt))
      .limit(25),
    db
      .select()
      .from(recountRequests)
      .where(and(eq(recountRequests.hubCode, hub), inArray(recountRequests.status, ['OPEN', 'PENDING'])))
      .orderBy(desc(recountRequests.createdAt))
      .limit(10),
    db
      .select()
      .from(countingTransactions)
      .where(and(eq(countingTransactions.hubCode, hub), gte(countingTransactions.fraudScore, 25)))
      .orderBy(desc(countingTransactions.createdAt))
      .limit(10),
    db
      .select()
      .from(systemBroadcasts)
      .where(eq(systemBroadcasts.hubCode, hub))
      .orderBy(desc(systemBroadcasts.createdAt))
      .limit(15),
  ]);

  const authorizedChats = recentMsgs
    .filter((m) => isUserAuthorizedForChatRoom(m.roomId, params.uid, params.role))
    .slice(0, 12);

  const formattedAnomalies = recentAnomalies.map((a) => ({
    countingId: a.countingId,
    sku: a.sku,
    countedByName: a.countedByName,
    fraudScore: a.fraudScore,
    createdAt: a.createdAt,
  }));

  return {
    latestMessages: authorizedChats,
    openRecounts: recentRecounts,
    flaggedCountings: formattedAnomalies,
    systemBroadcasts: recentBroadcasts,
    // Preserve aliases for any legacy callers
    chats: authorizedChats,
    recounts: recentRecounts,
    anomalies: formattedAnomalies,
  };
}

// ============================================================================
// REQ SCHEDULE (IC / QA / SK -> LEADER)
// ============================================================================

export async function createScheduleRequest(params: {
  hubCode: string;
  requesterUid: string;
  requesterName: string;
  requesterRole: string;
  mpRole: 'ic' | 'qa';
  requestedDate: string;
  shiftName: string;
  productTypeFilter: string;
  requestedCount: number;
  selectionMode: 'RANDOM' | 'MANUAL';
  skus?: string[];
  notes?: string;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  const count = Math.min(5000, Math.max(1, Number(params.requestedCount) || 50));
  const requestId = `REQ-${hub}-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 5)
    .toUpperCase()}`;

  const [saved] = await db
    .insert(dccScheduleRequests)
    .values({
      requestId,
      hubCode: hub,
      requesterUid: params.requesterUid,
      requesterName: params.requesterName,
      requesterRole: params.requesterRole,
      mpRole: params.mpRole === 'qa' ? 'qa' : 'ic',
      requestedDate: params.requestedDate || getJakartaDateString(),
      shiftName: params.shiftName || 'Shift Pagi',
      productTypeFilter: (params.productTypeFilter || 'ALL').toUpperCase(),
      requestedCount: count,
      selectionMode: params.selectionMode === 'MANUAL' ? 'MANUAL' : 'RANDOM',
      skusJson: JSON.stringify(Array.isArray(params.skus) ? params.skus : []),
      notes: params.notes || null,
      status: 'PENDING',
    })
    .returning();

  await recordActivityLog({
    actorUid: params.requesterUid,
    actorName: params.requesterName,
    actorRole: params.requesterRole,
    action: 'SCHEDULE_REQUEST_CREATED',
    entityType: 'dcc_schedule_requests',
    entityId: saved.requestId,
    details: `${params.requesterName} (${params.mpRole.toUpperCase()}) request ${count} SKU (${saved.selectionMode}, ${saved.productTypeFilter}) untuk ${saved.requestedDate}.`,
    status: 'INFO',
  });

  return saved;
}

export async function getScheduleRequests(params: {
  hubCode?: string;
  userRole: string;
  userUid: string;
  status?: string;
}) {
  const conds: any[] = [];
  if (params.hubCode && params.hubCode !== 'ALL') {
    conds.push(eq(dccScheduleRequests.hubCode, params.hubCode.toUpperCase()));
  }
  if (params.userRole === 'ic' || params.userRole === 'qa') {
    conds.push(eq(dccScheduleRequests.requesterUid, params.userUid));
  }
  if (params.status && params.status !== 'ALL') {
    conds.push(eq(dccScheduleRequests.status, params.status));
  }
  return await db
    .select()
    .from(dccScheduleRequests)
    .where(conds.length > 0 ? and(...conds) : undefined)
    .orderBy(desc(dccScheduleRequests.createdAt))
    .limit(200);
}

export async function reviewScheduleRequest(params: {
  requestId: string;
  decision: 'APPROVED' | 'REJECTED';
  leaderUid: string;
  leaderName: string;
  leaderNotes?: string;
}) {
  const [reqRow] = await db
    .select()
    .from(dccScheduleRequests)
    .where(eq(dccScheduleRequests.requestId, params.requestId))
    .limit(1);

  if (!reqRow) throw new Error('Schedule Request tidak ditemukan.');
  if (reqRow.status !== 'PENDING') {
    throw new Error(`Request ${reqRow.requestId} sudah berstatus ${reqRow.status}.`);
  }

  let createdCount = 0;
  let skippedCount = 0;

  if (params.decision === 'APPROVED') {
    const requestedSkus: string[] = (() => {
      try {
        const p = JSON.parse(reqRow.skusJson || '[]');
        return Array.isArray(p) ? p.map((s) => String(s).trim().toUpperCase()).filter(Boolean) : [];
      } catch {
        return [];
      }
    })();

    let skuRows: Array<typeof masterSkus.$inferSelect> = [];
    if (reqRow.selectionMode === 'MANUAL' && requestedSkus.length > 0) {
      skuRows = await db
        .select()
        .from(masterSkus)
        .where(
          and(
            eq(masterSkus.hubCode, reqRow.hubCode),
            eq(masterSkus.isActive, true),
            inArray(masterSkus.sku, requestedSkus)
          )
        );
    } else {
      const pFilter =
        reqRow.productTypeFilter && reqRow.productTypeFilter !== 'ALL'
          ? reqRow.productTypeFilter
          : reqRow.mpRole === 'ic'
          ? 'DRY'
          : 'ALL';
      const randRes = await getRandomMasterSkus({
        hubCode: reqRow.hubCode,
        productType: pFilter,
        count: reqRow.requestedCount,
      });
      skuRows = randRes.items;
    }

    if (skuRows.length === 0) {
      throw new Error('Tidak ditemukan Master SKU aktif yang sesuai filter request untuk dibuatkan assignment.');
    }

    const pullResult = await createLeaderPullAssignments({
      skus: skuRows.map((s) => ({
        stockKey: s.stockKey,
        sku: s.sku,
        productName: s.productName,
        productType: s.productType,
        sloc: s.sloc,
        systemStock: s.systemStock,
        availableSystem: s.availableSystem,
      })),
      mpRole: reqRow.mpRole === 'qa' ? 'qa' : 'ic',
      picUid: reqRow.requesterUid,
      picName: reqRow.requesterName,
      leaderUid: params.leaderUid,
      leaderName: params.leaderName,
      hubCode: reqRow.hubCode,
      dccDate: reqRow.requestedDate,
      targetDate: reqRow.requestedDate,
      frequency: 'Daily',
      period: reqRow.requestedDate,
      priority: 'Normal',
      leaderNotes:
        params.leaderNotes ||
        `Approved Req Schedule (${reqRow.shiftName}) — ${reqRow.notes || 'Auto Assign'}`,
      requiresTaGate: true,
    });
    createdCount = pullResult.created.length;
    skippedCount = pullResult.skippedDuplicates.length;
  }

  const [updated] = await db
    .update(dccScheduleRequests)
    .set({
      status: params.decision,
      reviewedBy: params.leaderName,
      reviewedAt: new Date(),
    })
    .where(eq(dccScheduleRequests.requestId, params.requestId))
    .returning();

  await recordActivityLog({
    actorUid: params.leaderUid,
    actorName: params.leaderName,
    action: `SCHEDULE_REQUEST_${params.decision}`,
    entityType: 'dcc_schedule_requests',
    entityId: params.requestId,
    details: `${params.decision} request ${params.requestId} (${reqRow.requesterName}) — created ${createdCount} assignments, skipped ${skippedCount}.`,
    status: params.decision === 'APPROVED' ? 'SUCCESS' : 'WARNING',
  });

  return { request: updated, createdCount, skippedCount };
}

export async function deleteScheduleRequest(requestId: string) {
  const [deleted] = await db
    .delete(dccScheduleRequests)
    .where(eq(dccScheduleRequests.requestId, requestId))
    .returning();
  if (!deleted) throw new Error('Request schedule tidak ditemukan.');
  return deleted;
}

// ============================================================================
// BA ONLINE SEMENTARA & SYSTEM BROADCASTS (KENDALA / UPDATE WEB)
// ============================================================================

export async function buildBaMetricsSnapshot(hubCode: string = 'JBG') {
  const hub = (hubCode || 'JBG').toUpperCase();
  const [skuCountRes, asgRows, cntRows, auditRows, recountRows, ddnRows, scanRows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(masterSkus)
      .where(and(eq(masterSkus.hubCode, hub), eq(masterSkus.isActive, true))),
    db.select().from(dccAssignments).where(eq(dccAssignments.hubCode, hub)).limit(2000),
    db
      .select()
      .from(countingTransactions)
      .where(and(eq(countingTransactions.hubCode, hub), eq(countingTransactions.isDraft, false)))
      .orderBy(desc(countingTransactions.createdAt))
      .limit(1000),
    db.select().from(taAudits).where(eq(taAudits.hubCode, hub)).orderBy(desc(taAudits.createdAt)).limit(500),
    db.select().from(recountRequests).where(eq(recountRequests.hubCode, hub)).limit(300),
    db.select().from(cleansingDdnItems).where(eq(cleansingDdnItems.hubCode, hub)).limit(300),
    db.select().from(warehouseScanLogs).where(eq(warehouseScanLogs.hubCode, hub)).limit(300),
  ]);

  const matchCount = cntRows.filter((c) => c.result === 'MATCH').length;
  const unmatchCount = cntRows.filter((c) => c.result === 'UNMATCH').length;
  const ldpCount = cntRows.filter((c) => c.variance < 0).length;
  const lbhCount = cntRows.filter((c) => c.variance > 0).length;
  const flaggedCount = cntRows.filter((c) => c.fraudScore >= 25).length;

  return {
    hubCode: hub,
    snapshotAtWib: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }),
    masterSkuActive: skuCountRes[0]?.count ?? 0,
    assignmentsTotal: asgRows.length,
    assignmentsCompleted: asgRows.filter((a) => a.status === 'COMPLETED').length,
    assignmentsOpen: asgRows.filter((a) => a.status === 'ASSIGNED' || a.status === 'IN_PROGRESS').length,
    countingSubmittedTotal: cntRows.length,
    countingMatch: matchCount,
    countingUnmatch: unmatchCount,
    accuracyPct: cntRows.length > 0 ? Number(((matchCount / cntRows.length) * 100).toFixed(1)) : 0,
    gapMinusLdpCount: ldpCount,
    gapPlusLbhCount: lbhCount,
    fraudAnomalyFlaggedCount: flaggedCount,
    taAuditsTotal: auditRows.length,
    taClearedCount: auditRows.filter((a) => a.auditResult === 'CLEARED').length,
    taNotClearedCount: auditRows.filter((a) => a.auditResult !== 'CLEARED').length,
    recountsOpen: recountRows.filter((r) => r.status === 'OPEN' || r.status === 'PENDING').length,
    ddnPending: ddnRows.filter((d) => d.status !== 'Resolved Clean').length,
    wmsScansTotal: scanRows.length,
    topDiscrepancies: cntRows
      .filter((c) => c.variance !== 0)
      .slice(0, 8)
      .map((c) => ({
        sku: c.sku,
        sloc: c.slocActual,
        variance: c.variance,
        pic: c.countedByName,
        reason: c.unmatchReason || c.remarks || '-',
      })),
  };
}

export async function getBaReports(hubCode: string = 'JBG') {
  const hub = (hubCode || 'JBG').toUpperCase();
  return await db
    .select()
    .from(baReports)
    .where(eq(baReports.hubCode, hub))
    .orderBy(desc(baReports.createdAt))
    .limit(50);
}

export async function saveBaReport(params: {
  baId?: string;
  hubCode: string;
  title: string;
  periodLabel: string;
  shiftName: string;
  draftMode: 'AI_GENERATED' | 'MANUAL';
  authorUid: string;
  authorName: string;
  authorRole: string;
  metricsSnapshot?: Record<string, any>;
  summaryMarkdown: string;
  promptNotes?: string;
  status: 'DRAFT' | 'FINAL';
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  const baId =
    params.baId ||
    `BA-${hub}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

  const [saved] = await db
    .insert(baReports)
    .values({
      baId,
      hubCode: hub,
      title: params.title.trim(),
      periodLabel: params.periodLabel.trim() || getJakartaDateString(),
      shiftName: params.shiftName.trim() || 'Shift Operasional',
      draftMode: params.draftMode === 'MANUAL' ? 'MANUAL' : 'AI_GENERATED',
      authorUid: params.authorUid,
      authorName: params.authorName,
      authorRole: params.authorRole,
      metricsSnapshotJson: JSON.stringify(params.metricsSnapshot || {}),
      summaryMarkdown: params.summaryMarkdown,
      promptNotes: params.promptNotes || null,
      status: params.status === 'FINAL' ? 'FINAL' : 'DRAFT',
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: baReports.baId,
      set: {
        title: params.title.trim(),
        periodLabel: params.periodLabel.trim() || getJakartaDateString(),
        shiftName: params.shiftName.trim() || 'Shift Operasional',
        summaryMarkdown: params.summaryMarkdown,
        promptNotes: params.promptNotes || null,
        status: params.status === 'FINAL' ? 'FINAL' : 'DRAFT',
        updatedAt: new Date(),
      },
    })
    .returning();

  await recordActivityLog({
    actorUid: params.authorUid,
    actorName: params.authorName,
    actorRole: params.authorRole,
    action: 'BA_REPORT_SAVED',
    entityType: 'ba_reports',
    entityId: saved.baId,
    details: `${saved.title} (${saved.status})`,
    status: 'SUCCESS',
  });

  return saved;
}

export async function deleteBaReport(baId: string) {
  const [deleted] = await db.delete(baReports).where(eq(baReports.baId, baId)).returning();
  if (!deleted) throw new Error('BA Report tidak ditemukan.');
  return deleted;
}

export async function getSystemBroadcasts(hubCode: string = 'JBG') {
  const hub = (hubCode || 'JBG').toUpperCase();
  return await db
    .select()
    .from(systemBroadcasts)
    .where(eq(systemBroadcasts.hubCode, hub))
    .orderBy(desc(systemBroadcasts.createdAt))
    .limit(40);
}

export async function createSystemBroadcast(params: {
  hubCode: string;
  category: 'KENDALA' | 'UPDATE_WEB' | 'PENGUMUMAN';
  title: string;
  message: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  attachmentName?: string;
  attachmentDataUrl?: string;
  promptCommand?: string;
  aiSummary?: string;
  isPinned?: boolean;
  createdByUid: string;
  createdByName: string;
  createdByRole: string;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  const broadcastId = `BRD-${hub}-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 5)
    .toUpperCase()}`;

  const [saved] = await db
    .insert(systemBroadcasts)
    .values({
      broadcastId,
      hubCode: hub,
      category: params.category || 'KENDALA',
      title: params.title.trim(),
      message: params.message.trim(),
      severity: params.severity || 'WARNING',
      attachmentName: params.attachmentName || null,
      attachmentDataUrl: params.attachmentDataUrl || null,
      promptCommand: params.promptCommand || null,
      aiSummary: params.aiSummary || null,
      isPinned: Boolean(params.isPinned),
      createdByUid: params.createdByUid,
      createdByName: params.createdByName,
      createdByRole: params.createdByRole,
    })
    .returning();

  await recordActivityLog({
    actorUid: params.createdByUid,
    actorName: params.createdByName,
    actorRole: params.createdByRole,
    action: `BROADCAST_${params.category}`,
    entityType: 'system_broadcasts',
    entityId: saved.broadcastId,
    details: `[${saved.severity}] ${saved.title}`,
    status: saved.severity === 'CRITICAL' ? 'WARNING' : 'INFO',
  });

  return saved;
}

export async function deleteSystemBroadcast(broadcastId: string) {
  const [deleted] = await db
    .delete(systemBroadcasts)
    .where(eq(systemBroadcasts.broadcastId, broadcastId))
    .returning();
  if (!deleted) throw new Error('Broadcast tidak ditemukan.');
  return deleted;
}

// ============================================================================
// COMPLIANCE, KOMPLAIN & TUGAS ANTAR ROLE + NOTED APP (PRIVATE BY DEFAULT)
// ============================================================================

export async function getComplianceTasks(params: {
  hubCode?: string;
  ticketType?: string;
  status?: string;
  targetRole?: string;
  userRole: string;
  userUid: string;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  const conditions: any[] = [eq(hubComplianceTasks.hubCode, hub)];
  if (params.ticketType && params.ticketType !== 'ALL') {
    conditions.push(eq(hubComplianceTasks.ticketType, params.ticketType));
  }
  if (params.status && params.status !== 'ALL') {
    conditions.push(eq(hubComplianceTasks.status, params.status));
  }
  if (params.targetRole && params.targetRole !== 'ALL') {
    conditions.push(eq(hubComplianceTasks.targetRole, params.targetRole));
  }

  const rows = await db
    .select()
    .from(hubComplianceTasks)
    .where(and(...conditions))
    .orderBy(desc(hubComplianceTasks.createdAt))
    .limit(200);

  return rows;
}

export async function createComplianceTask(params: {
  hubCode: string;
  ticketType: 'COMPLIANCE' | 'KOMPLAIN' | 'TUGAS_ANTAR_ROLE';
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  title: string;
  description: string;
  fromUid: string;
  fromName: string;
  fromRole: string;
  fromAvatar?: string | null;
  targetRole: string;
  targetUid?: string | null;
  targetName?: string | null;
  relatedSku?: string | null;
  relatedSloc?: string | null;
  evidenceUrl?: string | null;
  dueDate?: string | null;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  const ticketId = `TCK-${hub}-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 5)
    .toUpperCase()}`;

  const [saved] = await db
    .insert(hubComplianceTasks)
    .values({
      ticketId,
      hubCode: hub,
      ticketType: params.ticketType || 'TUGAS_ANTAR_ROLE',
      priority: params.priority || 'NORMAL',
      title: params.title.trim(),
      description: params.description.trim(),
      fromUid: params.fromUid,
      fromName: params.fromName,
      fromRole: params.fromRole,
      fromAvatar: params.fromAvatar || null,
      targetRole: params.targetRole || 'ALL',
      targetUid: params.targetUid || null,
      targetName: params.targetName || null,
      relatedSku: params.relatedSku ? params.relatedSku.trim().toUpperCase() : null,
      relatedSloc: params.relatedSloc ? params.relatedSloc.trim().toUpperCase() : null,
      evidenceUrl: params.evidenceUrl || null,
      status: 'OPEN',
      dueDate: params.dueDate || null,
    })
    .returning();

  await recordActivityLog({
    actorUid: params.fromUid,
    actorName: params.fromName,
    actorRole: params.fromRole,
    action: `COMPLIANCE_TASK_CREATED_${saved.ticketType}`,
    entityType: 'hub_compliance_tasks',
    entityId: saved.ticketId,
    details: `${saved.title} -> Role ${saved.targetRole}${saved.targetName ? ` (${saved.targetName})` : ''}`,
    status: saved.priority === 'URGENT' ? 'WARNING' : 'INFO',
  });

  return saved;
}

export async function updateComplianceTaskStatus(params: {
  ticketId: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
  resolutionNotes?: string | null;
  actorUid: string;
  actorName: string;
  actorRole: string;
}) {
  const [existing] = await db
    .select()
    .from(hubComplianceTasks)
    .where(eq(hubComplianceTasks.ticketId, params.ticketId))
    .limit(1);

  if (!existing) throw new Error('Tiket compliance/tugas tidak ditemukan.');

  const isDone = params.status === 'RESOLVED' || params.status === 'CLOSED';
  const [updated] = await db
    .update(hubComplianceTasks)
    .set({
      status: params.status,
      resolutionNotes:
        params.resolutionNotes !== undefined ? params.resolutionNotes : existing.resolutionNotes,
      resolvedByName: isDone ? params.actorName : existing.resolvedByName,
      resolvedAt: isDone ? new Date() : existing.resolvedAt,
      updatedAt: new Date(),
    })
    .where(eq(hubComplianceTasks.ticketId, params.ticketId))
    .returning();

  await recordActivityLog({
    actorUid: params.actorUid,
    actorName: params.actorName,
    actorRole: params.actorRole,
    action: 'COMPLIANCE_TASK_UPDATED',
    entityType: 'hub_compliance_tasks',
    entityId: params.ticketId,
    details: `Status tiket -> ${params.status}`,
    status: isDone ? 'SUCCESS' : 'INFO',
  });

  return updated;
}

export async function deleteComplianceTask(params: {
  ticketId: string;
  actorUid: string;
  actorRole: string;
}) {
  const [existing] = await db
    .select()
    .from(hubComplianceTasks)
    .where(eq(hubComplianceTasks.ticketId, params.ticketId))
    .limit(1);
  if (!existing) throw new Error('Tiket tidak ditemukan.');
  if (
    existing.fromUid !== params.actorUid &&
    params.actorRole !== 'super_admin' &&
    params.actorRole !== 'leader_hub' &&
    params.actorRole !== 'ta_leader'
  ) {
    throw new Error('Hanya pembuat tiket atau Leader/Super Admin yang bisa menghapus tiket ini.');
  }
  const [deleted] = await db
    .delete(hubComplianceTasks)
    .where(eq(hubComplianceTasks.ticketId, params.ticketId))
    .returning();
  return deleted;
}

function parseJsonStringArray(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function getHubNotes(params: {
  hubCode?: string;
  userUid: string;
  userRole: string;
  filterScope?: 'ALL_ACCESSIBLE' | 'MINE' | 'SHARED_WITH_ME';
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  const rows = await db
    .select()
    .from(hubNotes)
    .where(eq(hubNotes.hubCode, hub))
    .orderBy(desc(hubNotes.isPinned), desc(hubNotes.updatedAt))
    .limit(300);

  // Strict privacy enforcement: PRIVATE notes are invisible to everyone except authorUid (even super_admin!)
  const accessible = rows
    .filter((n) => {
      if (n.authorUid === params.userUid) return true;
      if (n.visibility === 'PUBLIC_HUB') return true;
      if (n.visibility === 'SHARED_ROLE') {
        const roles = parseJsonStringArray(n.sharedWithRolesJson);
        return roles.includes(params.userRole);
      }
      if (n.visibility === 'SHARED_USERS') {
        const uids = parseJsonStringArray(n.sharedWithUidsJson);
        return uids.includes(params.userUid);
      }
      return false;
    })
    .map((n) => ({
      ...n,
      sharedWithUids: parseJsonStringArray(n.sharedWithUidsJson),
      sharedWithRoles: parseJsonStringArray(n.sharedWithRolesJson),
    }));

  if (params.filterScope === 'MINE') {
    return accessible.filter((n) => n.authorUid === params.userUid);
  }
  if (params.filterScope === 'SHARED_WITH_ME') {
    return accessible.filter((n) => n.authorUid !== params.userUid);
  }
  return accessible;
}

export async function saveHubNote(params: {
  noteId?: string;
  hubCode: string;
  authorUid: string;
  authorName: string;
  authorRole: string;
  authorAvatar?: string | null;
  title: string;
  content: string;
  category?: string;
  colorTag?: string;
  visibility: 'PRIVATE' | 'SHARED_USERS' | 'SHARED_ROLE' | 'PUBLIC_HUB';
  sharedWithUids?: string[];
  sharedWithRoles?: string[];
  isPinned?: boolean;
  attachmentName?: string | null;
  attachmentDataUrl?: string | null;
}) {
  const hub = (params.hubCode || 'JBG').toUpperCase();

  if (params.noteId) {
    const [existing] = await db
      .select()
      .from(hubNotes)
      .where(eq(hubNotes.noteId, params.noteId))
      .limit(1);
    if (existing && existing.authorUid !== params.authorUid) {
      throw new Error('Hanya pemilik catatan yang dapat mengubah catatan ini.');
    }
  }

  const noteId =
    params.noteId ||
    `NOTE-${hub}-${Date.now().toString(36).toUpperCase()}-${Math.random()
      .toString(36)
      .slice(2, 5)
      .toUpperCase()}`;

  const vis: 'PRIVATE' | 'SHARED_USERS' | 'SHARED_ROLE' | 'PUBLIC_HUB' =
    params.visibility === 'SHARED_USERS' ||
    params.visibility === 'SHARED_ROLE' ||
    params.visibility === 'PUBLIC_HUB'
      ? params.visibility
      : 'PRIVATE';

  const sharedUids = vis === 'SHARED_USERS' ? Array.from(new Set(params.sharedWithUids || [])) : [];
  const sharedRoles = vis === 'SHARED_ROLE' ? Array.from(new Set(params.sharedWithRoles || [])) : [];

  const [saved] = await db
    .insert(hubNotes)
    .values({
      noteId,
      hubCode: hub,
      authorUid: params.authorUid,
      authorName: params.authorName,
      authorRole: params.authorRole,
      authorAvatar: params.authorAvatar || null,
      title: params.title.trim(),
      content: params.content,
      category: params.category?.trim() || 'Umum',
      colorTag: params.colorTag || 'slate',
      visibility: vis,
      sharedWithUidsJson: JSON.stringify(sharedUids),
      sharedWithRolesJson: JSON.stringify(sharedRoles),
      isPinned: Boolean(params.isPinned),
      attachmentName: params.attachmentName || null,
      attachmentDataUrl: params.attachmentDataUrl || null,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: hubNotes.noteId,
      set: {
        title: params.title.trim(),
        content: params.content,
        category: params.category?.trim() || 'Umum',
        colorTag: params.colorTag || 'slate',
        visibility: vis,
        sharedWithUidsJson: JSON.stringify(sharedUids),
        sharedWithRolesJson: JSON.stringify(sharedRoles),
        isPinned: Boolean(params.isPinned),
        attachmentName: params.attachmentName !== undefined ? params.attachmentName : sql`${hubNotes.attachmentName}`,
        attachmentDataUrl: params.attachmentDataUrl !== undefined ? params.attachmentDataUrl : sql`${hubNotes.attachmentDataUrl}`,
        authorAvatar: params.authorAvatar || sql`${hubNotes.authorAvatar}`,
        updatedAt: new Date(),
      },
    })
    .returning();

  return {
    ...saved,
    sharedWithUids: sharedUids,
    sharedWithRoles: sharedRoles,
  };
}

export async function deleteHubNote(params: { noteId: string; actorUid: string }) {
  const [existing] = await db
    .select()
    .from(hubNotes)
    .where(eq(hubNotes.noteId, params.noteId))
    .limit(1);
  if (!existing) throw new Error('Catatan tidak ditemukan.');
  if (existing.authorUid !== params.actorUid) {
    throw new Error('Catatan bersifat privat/milik pembuat. Hanya pemilik catatan yang dapat menghapus.');
  }
  const [deleted] = await db
    .delete(hubNotes)
    .where(eq(hubNotes.noteId, params.noteId))
    .returning();
  return deleted;
}
