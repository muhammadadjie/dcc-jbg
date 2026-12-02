import 'dotenv/config';
import express, { Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import { requireAuth, AuthRequest, signManualSessionToken } from './src/middleware/auth.ts';
import {
  getCloudSqlStats,
  getAllOpnameRecords,
  upsertOpnameRecords,
  getAllUsers,
  getOrCreateUser,
  getUserByUid,
  registerUserProfile,
  manualRegisterUser,
  manualLoginUser,
  sanitizeUserOutput,
  updateOwnUserProfile,
  updateUserManagement,
  getRecentWorkspaceLogs,
  logWorkspaceAction,
  bulkUpsertMasterSkus,
  queryMasterSkus,
  getRandomMasterSkus,
  createLeaderPullAssignments,
  queryAssignments,
  updateAssignmentStatus,
  saveOrSubmitCounting,
  getCountingHistory,
  createTaAuditDecision,
  getTaAuditsAndRecounts,
  getProgressMetrics,
  upsertTargetSettings,
  getJbgChatMessages,
  sendJbgChatMessage,
  softDeleteChatMessage,
  getMonitoringData,
  recordExcelImportSession,
  saveExcelReferenceSummaries,
  getExcelImportsWithSheets,
  getExcelImportErrors,
  updateSingleMasterSku,
  importCountingHistoryBatchWithRaw,
  resolveOnlineProductImage,
  batchResolveProductImages,
  getTeamMonitoringAndFraud,
  getResetConfigAndLogs,
  upsertResetConfig,
  executeOperationalReset,
  runDueScheduledResets,
  getAppsheetConfig,
  upsertAppsheetConfig,
  syncToAppsheetOrScript,
  processInboundAppsheetWebhook,
  finalizeReplaceHubMasterSkus,
  deleteMasterSkuByKey,
  deleteMasterSkusBatch,
  deleteAssignmentById,
  deleteCountingById,
  deleteTaAuditById,
  deleteExcelImportById,
  getDccAssets,
  upsertDccAsset,
  deleteDccAsset,
  getDccBaskets,
  upsertDccBasket,
  deleteDccBasket,
  getCleansingDdnItems,
  upsertCleansingDdnItem,
  deleteCleansingDdnItem,
  syncMsltcOperationalBundle,
  getWarehouseScanLogs,
  createWarehouseScanLog,
  deleteWarehouseScanLog,
  upsertUserPresence,
  getActiveUserPresence,
  getHubMusicState,
  updateHubMusicState,
  getNotificationFeed,
  createScheduleRequest,
  getScheduleRequests,
  reviewScheduleRequest,
  deleteScheduleRequest,
  buildBaMetricsSnapshot,
  getBaReports,
  saveBaReport,
  deleteBaReport,
  getSystemBroadcasts,
  createSystemBroadcast,
  deleteSystemBroadcast,
  getComplianceTasks,
  createComplianceTask,
  updateComplianceTaskStatus,
  deleteComplianceTask,
  getHubNotes,
  saveHubNote,
  deleteHubNote,
} from './src/db/queries.ts';
import {
  generateBaReportDraft,
  parseSlocLabelPrompt,
  summarizeUpdateBroadcast,
} from './src/utils/geminiServer.ts';
import { isSuperAdmin } from './src/utils/astroHubs.ts';
import { getJakartaDateString, normalizeRole } from './src/utils/rolePermissions.ts';
import { OfficialRole } from './src/types.ts';

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '20mb' }));

// Lightweight in-memory rate limiting for /api/dcc endpoints (180 req/min per IP)
const rateMap = new Map<string, { count: number; resetAt: number }>();
app.use('/api/dcc', (req, res, next) => {
  const ip = req.ip || 'local';
  const now = Date.now();
  const entry = rateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    rateMap.set(ip, { count: 1, resetAt: now + 60_000 });
    return next();
  }
  entry.count += 1;
  if (entry.count > 240) {
    return res.status(429).json({ error: 'Terlalu banyak permintaan API. Coba lagi sebentar.' });
  }
  return next();
});

interface DccAuthedRequest extends AuthRequest {
  dccUser?: ReturnType<typeof sanitizeUserOutput>;
}

const resolveDccUserWithRetry = async (user: NonNullable<AuthRequest['user']>) => {
  const safeEmail = (user.email || `${user.uid}@firebase.local`).trim();
  const payload = {
    uid: user.uid,
    email: safeEmail,
    displayName: (user as any).name || user.email || 'Staff Hub',
    avatarUrl: (user as any).picture || null,
  };

  let row = await getUserByUid(user.uid);
  if (!row) {
    row = await getOrCreateUser(payload);
  } else if (isSuperAdmin(safeEmail) && (!row.isApproved || row.role !== 'super_admin')) {
    row = await getOrCreateUser(payload);
  }
  return row;
};

const attachDccUser = async (req: DccAuthedRequest, res: Response, next: NextFunction) => {
  if (!req.user?.uid) {
    return res.status(401).json({ error: 'Unauthorized: Missing verified user' });
  }
  try {
    let row;
    try {
      row = await resolveDccUserWithRetry(req.user);
    } catch (firstErr) {
      console.warn('attachDccUser first attempt failed, retrying once:', (firstErr as any)?.message);
      await new Promise((r) => setTimeout(r, 250));
      row = await resolveDccUserWithRetry(req.user);
    }

    const sanitized = sanitizeUserOutput(row);
    if (!sanitized.isActive && !isSuperAdmin(sanitized.email)) {
      return res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan oleh Super Admin.' });
    }
    req.dccUser = sanitized;
    next();
  } catch (err: any) {
    console.error('attachDccUser error:', err?.message || err);
    return res.status(500).json({
      error: 'Gagal memverifikasi profil pengguna.',
      detail: process.env.NODE_ENV !== 'production' ? String(err?.message || '') : undefined,
    });
  }
};

const requireApprovedRole = (allowedRoles: OfficialRole[]) => {
  return (req: DccAuthedRequest, res: Response, next: NextFunction) => {
    const u = req.dccUser;
    if (!u) return res.status(401).json({ error: 'Unauthorized' });
    if (isSuperAdmin(u.email)) return next();
    if (!u.isApproved) {
      return res.status(403).json({ error: 'Akun menunggu persetujuan Super Admin.' });
    }
    const effectiveRole = normalizeRole(u.role, u.email);
    if (!allowedRoles.includes(effectiveRole)) {
      return res.status(403).json({ error: `Akses ditolak untuk role ${effectiveRole}.` });
    }
    next();
  };
};

// Health Check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ============================================================================
// LEGACY / CLOUDSQL EXISTING ROUTES (PRESERVED)
// ============================================================================
app.get('/api/cloudsql/stats', async (req, res) => {
  try {
    const stats = await getCloudSqlStats();
    res.json(stats);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Database error' });
  }
});

app.get('/api/cloudsql/records', async (req, res) => {
  try {
    const records = await getAllOpnameRecords();
    res.json({ records });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Database error' });
  }
});

app.post('/api/cloudsql/sync-records', requireAuth, async (req, res) => {
  try {
    const { records } = req.body;
    const synced = await upsertOpnameRecords(records || []);
    res.json({ success: true, count: synced.length, records: synced });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Database error' });
  }
});

app.get('/api/cloudsql/users', async (req, res) => {
  try {
    const usersList = await getAllUsers();
    res.json({ users: usersList });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Database error' });
  }
});

app.post('/api/cloudsql/sync-user', async (req, res) => {
  try {
    const user = await getOrCreateUser(req.body);
    res.json({ success: true, user: sanitizeUserOutput(user) });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Database error' });
  }
});

app.get('/api/cloudsql/logs', async (req, res) => {
  try {
    const logs = await getRecentWorkspaceLogs();
    res.json({ logs });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Database error' });
  }
});

app.post('/api/cloudsql/log-action', requireAuth, async (req, res) => {
  try {
    const logged = await logWorkspaceAction(req.body);
    res.json({ success: true, log: logged });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Database error' });
  }
});

// ============================================================================
// TA HUB DCC JBG — AUTH, RBAC & USER MANAGEMENT
// ============================================================================
app.get('/api/dcc/auth/me', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  res.json({ user: req.dccUser });
});

app.patch('/api/dcc/auth/profile', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const updated = await updateOwnUserProfile({
      uid: req.dccUser!.uid,
      fullName: req.body.fullName,
      username: req.body.username,
      avatarUrl: req.body.avatarUrl,
      hubCode: req.body.hubCode,
      hubName: req.body.hubName,
      department: req.body.department,
      bio: req.body.bio,
      pin: req.body.pin,
    });
    res.json({ success: true, user: updated });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Gagal memperbarui profil.' });
  }
});

app.post('/api/dcc/auth/register', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { fullName, requestedRole, hubCode, hubName, pin, username } = req.body;
    if (!fullName || !String(fullName).trim()) {
      return res.status(400).json({ error: 'Nama lengkap wajib diisi.' });
    }
    const saved = await registerUserProfile({
      uid: req.user!.uid,
      email: req.user!.email || '',
      fullName: String(fullName).trim(),
      requestedRole: String(requestedRole || 'ic'),
      hubCode: String(hubCode || 'JBG'),
      hubName: String(hubName || 'Hub Jombang (JBG)'),
      pin: pin ? String(pin) : undefined,
      username: username ? String(username) : undefined,
      avatarUrl: (req.user as any).picture || null,
    });
    res.json({ user: saved });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Gagal registrasi profil.' });
  }
});

app.post('/api/dcc/auth/manual-register', async (req, res) => {
  try {
    const { fullName, username, email, pin, requestedRole, hubCode, hubName } = req.body;
    const saved = await manualRegisterUser({
      fullName: String(fullName || ''),
      username: String(username || ''),
      email: String(email || ''),
      pin: String(pin || ''),
      requestedRole: String(requestedRole || 'ic'),
      hubCode: String(hubCode || 'JBG'),
      hubName: String(hubName || 'Hub Jombang (JBG)'),
    });
    const token = signManualSessionToken({
      uid: saved.uid,
      email: saved.email,
      role: saved.role,
    });
    res.json({ user: saved, token });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Gagal mendaftar akun manual.' });
  }
});

app.post('/api/dcc/auth/manual-login', async (req, res) => {
  try {
    const identifier = String(req.body.identifier || req.body.username || req.body.email || '').trim();
    const pin = String(req.body.pin || '').trim();
    const user = await manualLoginUser({ identifier, pin });
    const token = signManualSessionToken({
      uid: user.uid,
      email: user.email,
      role: user.role,
    });
    res.json({ user, token });
  } catch (err: any) {
    res.status(401).json({ error: err.message || 'Username/Email atau PIN tidak valid.' });
  }
});

app.get('/api/dcc/users', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const all = await getAllUsers();
    const role = normalizeRole(req.dccUser!.role, req.dccUser!.email);
    if (role === 'super_admin' || role === 'leader_hub' || role === 'ta_leader') {
      return res.json({ users: all });
    }
    // Non-admin receives active team directory for chat & display only
    return res.json({
      users: all
        .filter((u) => u.isActive)
        .map((u) => ({
          uid: u.uid,
          username: u.username || null,
          fullName: u.fullName,
          displayName: u.displayName,
          avatarUrl: u.avatarUrl || null,
          role: u.role,
          hubCode: u.hubCode,
          hubName: u.hubName,
          isApproved: u.isApproved,
          isActive: u.isActive,
        })),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.patch(
  '/api/dcc/users/:uid',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin']),
  async (req: DccAuthedRequest, res) => {
    try {
      const updated = await updateUserManagement({
        targetUid: req.params.uid,
        role: req.body.role,
        roles: req.body.roles,
        isApproved: req.body.isApproved,
        isActive: req.body.isActive,
        hubCode: req.body.hubCode,
        hubName: req.body.hubName,
        actorUid: req.dccUser!.uid,
        actorName: req.dccUser!.fullName,
      });
      res.json({ user: updated });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

// ============================================================================
// MASTER SKU (13,042+ SCALE, STOCKKEY, PAGINATION)
// ============================================================================
app.get('/api/dcc/master-skus', requireAuth, attachDccUser, requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader', 'ta_mobile']), async (req: DccAuthedRequest, res) => {
  try {
    const data = await queryMasterSkus({
      search: req.query.search as string,
      productType: req.query.productType as string,
      sloc: req.query.sloc as string,
      category: req.query.category as string,
      inventoryStatus: req.query.inventoryStatus as string,
      hubCode: (req.query.hubCode as string) || 'JBG',
      page: Number(req.query.page) || 1,
      pageSize: Number(req.query.pageSize) || 50,
      sortBy: req.query.sortBy as string,
      sortOrder: req.query.sortOrder as string,
    });
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get(
  '/api/dcc/master-skus/random',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader', 'ta_mobile', 'ic', 'qa']),
  async (req: DccAuthedRequest, res) => {
    try {
      const data = await getRandomMasterSkus({
        hubCode: (req.query.hubCode as string) || req.dccUser?.hubCode || 'JBG',
        productType: req.query.productType as string,
        sloc: req.query.sloc as string,
        search: req.query.search as string,
        count: Number(req.query.count) || 50,
      });
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  }
);

app.post(
  '/api/dcc/master-skus/bulk',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub']),
  async (req: DccAuthedRequest, res) => {
    try {
      const { items, hubCode } = req.body;
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'Daftar SKU kosong.' });
      }
      const result = await bulkUpsertMasterSkus({
        items,
        hubCode: hubCode || req.dccUser!.hubCode || 'JBG',
        actorUid: req.dccUser!.uid,
        actorName: req.dccUser!.fullName,
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  }
);

app.patch(
  '/api/dcc/master-skus/:stockKey',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub']),
  async (req: DccAuthedRequest, res) => {
    try {
      const updated = await updateSingleMasterSku({
        stockKey: decodeURIComponent(req.params.stockKey),
        productName: req.body.productName,
        productType: req.body.productType,
        sloc: req.body.sloc,
        systemStock: req.body.systemStock !== undefined ? Number(req.body.systemStock) : undefined,
        availableSystem: req.body.availableSystem !== undefined ? Number(req.body.availableSystem) : undefined,
        frequency: req.body.frequency,
        barcode: req.body.barcode,
        inventoryStatus: req.body.inventoryStatus,
        categoryL1: req.body.categoryL1,
        categoryL2: req.body.categoryL2,
        imageUrl: req.body.imageUrl,
        rawData: req.body.rawData,
        actorUid: req.dccUser!.uid,
        actorName: req.dccUser!.fullName,
      });
      res.json({ success: true, sku: updated });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.post(
  '/api/dcc/master-skus/finalize-replace',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub']),
  async (req: DccAuthedRequest, res) => {
    try {
      const { hubCode, keepStockKeys } = req.body;
      if (!Array.isArray(keepStockKeys) || keepStockKeys.length === 0) {
        return res.status(400).json({ error: 'Daftar StockKey baru wajib dikirim.' });
      }
      const result = await finalizeReplaceHubMasterSkus({
        hubCode: hubCode || req.dccUser!.hubCode || 'JBG',
        keepStockKeys,
        actorUid: req.dccUser!.uid,
        actorName: req.dccUser!.fullName,
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.post(
  '/api/dcc/master-skus/delete-batch',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub']),
  async (req: DccAuthedRequest, res) => {
    try {
      const { stockKeys } = req.body;
      if (!Array.isArray(stockKeys) || stockKeys.length === 0) {
        return res.status(400).json({ error: 'Pilih minimal 1 SKU untuk dihapus.' });
      }
      const result = await deleteMasterSkusBatch({
        stockKeys,
        actorUid: req.dccUser!.uid,
        actorName: req.dccUser!.fullName,
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.delete(
  '/api/dcc/master-skus/:stockKey',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub']),
  async (req: DccAuthedRequest, res) => {
    try {
      const deleted = await deleteMasterSkuByKey({
        stockKey: decodeURIComponent(req.params.stockKey),
        actorUid: req.dccUser!.uid,
        actorName: req.dccUser!.fullName,
      });
      res.json({ success: true, deleted });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.post('/api/dcc/product-image/resolve', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const sku = String(req.body.sku || '').trim();
    if (!sku) return res.status(400).json({ error: 'SKU wajib diisi.' });
    const data = await resolveOnlineProductImage({
      sku,
      productName: req.body.productName,
      barcode: req.body.barcode,
      hubCode: req.body.hubCode || req.dccUser?.hubCode || 'JBG',
      forceRefresh: Boolean(req.body.forceRefresh),
    });
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post(
  '/api/dcc/product-image/batch',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader']),
  async (req: DccAuthedRequest, res) => {
    try {
      const data = await batchResolveProductImages({
        hubCode: (req.body.hubCode as string) || req.dccUser?.hubCode || 'JBG',
        limit: Number(req.body.limit) || 12,
        forceRefresh: Boolean(req.body.forceRefresh),
      });
      res.json({ success: true, ...data });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  }
);

// ============================================================================
// LEADER PULL & SHARED ASSIGNMENTS
// ============================================================================
app.get('/api/dcc/assignments', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const u = req.dccUser!;
    if (!u.isApproved && !isSuperAdmin(u.email)) {
      return res.status(403).json({ error: 'Akun menunggu persetujuan.' });
    }
    const role = normalizeRole(u.role, u.email);
    const rows = await queryAssignments({
      userRole: role,
      userUid: u.uid,
      hubCode: (req.query.hubCode as string) || 'JBG',
      status: req.query.status as string,
      mpRole: req.query.mpRole as string,
      frequency: req.query.frequency as string,
      search: req.query.search as string,
    });
    res.json({ assignments: rows });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post(
  '/api/dcc/assignments/pull',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub']),
  async (req: DccAuthedRequest, res) => {
    try {
      const {
        skus,
        mpRole,
        picUid,
        picName,
        picEmail,
        picIcUid,
        picIcName,
        picIcEmail,
        picQaUid,
        picQaName,
        picQaEmail,
        hubCode,
        dccDate,
        targetDate,
        frequency,
        period,
        priority,
        leaderNotes,
        requiresTaGate,
        isRecount,
        parentAssignmentId,
        recountId,
      } = req.body;

      if (!Array.isArray(skus) || skus.length === 0) {
        return res.status(400).json({ error: 'Pilih minimal 1 SKU untuk ditarik.' });
      }
      const modeMp: 'ic' | 'qa' | 'ic_qa' =
        mpRole === 'ic_qa' ? 'ic_qa' : mpRole === 'qa' ? 'qa' : 'ic';

      if (modeMp === 'ic_qa') {
        const hasDry = skus.some((s: any) => String(s.productType || 'DRY').toUpperCase() === 'DRY');
        const hasPerishable = skus.some((s: any) => String(s.productType || 'DRY').toUpperCase() !== 'DRY');
        if (hasDry && !picIcName && !picName) {
          return res.status(400).json({ error: 'PIC IC (DRY) wajib dipilih karena daftar berisi produk DRY.' });
        }
        if (hasPerishable && !picQaName && !picName) {
          return res.status(400).json({ error: 'PIC QA (Perishable) wajib dipilih karena daftar berisi produk FRESH/FROZEN/CHILLER.' });
        }
      } else if (!picName) {
        return res.status(400).json({ error: 'PIC IC/QA wajib dipilih.' });
      }

      const result = await createLeaderPullAssignments({
        skus,
        mpRole: modeMp,
        picUid,
        picName: picName || picIcName || picQaName || 'Tim Pelaksana',
        picEmail,
        picIcUid,
        picIcName,
        picIcEmail,
        picQaUid,
        picQaName,
        picQaEmail,
        leaderUid: req.dccUser!.uid,
        leaderName: req.dccUser!.fullName,
        hubCode: hubCode || 'JBG',
        dccDate,
        targetDate,
        frequency: frequency || 'Daily',
        period: period || dccDate,
        priority: priority || 'Normal',
        leaderNotes,
        requiresTaGate: requiresTaGate !== false,
        isRecount: Boolean(isRecount),
        parentAssignmentId,
        recountId,
      });

      // Trigger real AppSheet auto-sync on Leader Pull if enabled
      const hub = hubCode || 'JBG';
      try {
        const asCfg = await getAppsheetConfig(hub);
        if (asCfg.autoSyncOnPull && result.created.length > 0) {
          syncToAppsheetOrScript({
            hubCode: hub,
            targets: ['assignments'],
            actorUid: req.dccUser!.uid,
            actorName: req.dccUser!.fullName,
          }).catch((e) => console.warn('Auto-sync on pull error:', e?.message || e));
        }
      } catch {
        // non-blocking
      }

      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.patch(
  '/api/dcc/assignments/:assignmentId/status',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader']),
  async (req: DccAuthedRequest, res) => {
    try {
      const updated = await updateAssignmentStatus({
        assignmentId: req.params.assignmentId,
        status: String(req.body.status || 'CANCELLED'),
        actorUid: req.dccUser!.uid,
        actorName: req.dccUser!.fullName,
        actorRole: normalizeRole(req.dccUser!.role, req.dccUser!.email),
      });
      res.json({ assignment: updated });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.delete(
  '/api/dcc/assignments/:assignmentId',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader']),
  async (req: DccAuthedRequest, res) => {
    try {
      const deleted = await deleteAssignmentById({
        assignmentId: req.params.assignmentId,
        actorUid: req.dccUser!.uid,
        actorName: req.dccUser!.fullName,
        actorRole: normalizeRole(req.dccUser!.role, req.dccUser!.email),
      });
      res.json({ success: true, deleted });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

// ============================================================================
// EXCEL DATA MANAGEMENT & MULTI-SHEET IMPORT LOGGING
// ============================================================================
app.post(
  '/api/dcc/excel-imports',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub']),
  async (req: DccAuthedRequest, res) => {
    try {
      const { importId, fileName, fileSizeBytes, hubCode, status, sheets, errors } = req.body;
      if (!fileName || !Array.isArray(sheets)) {
        return res.status(400).json({ error: 'Metadata workbook Excel tidak lengkap.' });
      }
      const imp = await recordExcelImportSession({
        importId,
        fileName: String(fileName),
        fileSizeBytes: Number(fileSizeBytes) || 0,
        hubCode: hubCode || req.dccUser!.hubCode || 'JBG',
        uploadedByUid: req.dccUser!.uid,
        uploadedByName: req.dccUser!.fullName,
        status,
        sheets,
        errors,
      });
      res.json({ success: true, importRecord: imp });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  }
);

app.post(
  '/api/dcc/excel-imports/counting-history',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub']),
  async (req: DccAuthedRequest, res) => {
    try {
      const { importId, hubCode, rows } = req.body;
      if (!importId || !Array.isArray(rows) || rows.length === 0) {
        return res.status(400).json({ error: 'Data riwayat counting Excel kosong.' });
      }
      const result = await importCountingHistoryBatchWithRaw({
        importId: String(importId),
        hubCode: hubCode || req.dccUser!.hubCode || 'JBG',
        actorUid: req.dccUser!.uid,
        actorName: req.dccUser!.fullName,
        actorEmail: req.dccUser!.email,
        rows,
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  }
);

app.post(
  '/api/dcc/excel-imports/reference-summary',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub']),
  async (req: DccAuthedRequest, res) => {
    try {
      const { importId, hubCode, sheetName, rows } = req.body;
      if (!importId || !sheetName || !Array.isArray(rows)) {
        return res.status(400).json({ error: 'Data summary reference tidak lengkap.' });
      }
      const result = await saveExcelReferenceSummaries({
        importId: String(importId),
        hubCode: hubCode || req.dccUser!.hubCode || 'JBG',
        sheetName: String(sheetName),
        rows,
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  }
);

app.get(
  '/api/dcc/excel-imports',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub']),
  async (req: DccAuthedRequest, res) => {
    try {
      const data = await getExcelImportsWithSheets((req.query.hubCode as string) || 'ALL');
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  }
);

app.get(
  '/api/dcc/excel-errors',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub']),
  async (req: DccAuthedRequest, res) => {
    try {
      const errors = await getExcelImportErrors({
        importId: req.query.importId as string,
        sheetName: req.query.sheetName as string,
        errorType: req.query.errorType as string,
      });
      res.json({ errors });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  }
);

app.delete(
  '/api/dcc/excel-imports/:importId',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub']),
  async (req: DccAuthedRequest, res) => {
    try {
      const deleted = await deleteExcelImportById({
        importId: req.params.importId,
        actorUid: req.dccUser!.uid,
        actorName: req.dccUser!.fullName,
      });
      res.json({ success: true, deleted });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

// ============================================================================
// COUNTING TRANSACTIONS (SAVE INPUT vs SUBMIT COUNTING + FILTERED HISTORY)
// ============================================================================
app.get('/api/dcc/counting', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const role = normalizeRole(req.dccUser!.role, req.dccUser!.email);
    const rows = await getCountingHistory({
      userRole: role,
      userUid: req.dccUser!.uid,
      assignmentId: req.query.assignmentId as string,
      hubCode: (req.query.hubCode as string) || 'JBG',
      sku: req.query.sku as string,
      search: req.query.search as string,
      sloc: req.query.sloc as string,
      result: req.query.result as string,
      picUid: req.query.picUid as string,
      isRecount: req.query.isRecount as string,
      sourceType: req.query.sourceType as string,
      batchCode: req.query.batchCode as string,
      dateFrom: req.query.dateFrom as string,
      dateTo: req.query.dateTo as string,
    });
    res.json({ transactions: rows });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post(
  '/api/dcc/counting',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'ic', 'qa', 'leader_hub']),
  async (req: DccAuthedRequest, res) => {
    try {
      const role = normalizeRole(req.dccUser!.role, req.dccUser!.email);
      const data = await saveOrSubmitCounting({
        assignmentId: req.body.assignmentId,
        fisikGood: Number(req.body.fisikGood) || 0,
        fisikBad: Number(req.body.fisikBad) || 0,
        salesQty: Number(req.body.salesQty) || 0,
        slocActual: req.body.slocActual,
        slocMatchStatus: req.body.slocMatchStatus === 'Unmatch' ? 'Unmatch' : 'Match',
        unmatchReason: req.body.unmatchReason,
        batchCode: req.body.batchCode,
        expiredDate: req.body.expiredDate,
        wmsContext: req.body.wmsContext,
        wmsMinDays: req.body.wmsMinDays !== undefined ? Number(req.body.wmsMinDays) : undefined,
        msltcStatus: req.body.msltcStatus,
        badStockReason: req.body.badStockReason,
        remarks: req.body.remarks,
        evidenceUrl: req.body.evidenceUrl,
        isDraft: Boolean(req.body.isDraft),
        idempotencyKey: req.body.idempotencyKey,
        openedAtIso: req.body.openedAtIso,
        geoLocation: req.body.geoLocation,
        rawDataJson: req.body.rawDataJson,
        actorUid: req.dccUser!.uid,
        actorName: req.dccUser!.fullName,
        actorEmail: req.dccUser!.email,
        actorRole: role,
      });

      if (!req.body.isDraft && data.transaction?.hubCode) {
        try {
          const asCfg = await getAppsheetConfig(data.transaction.hubCode);
          if (asCfg.autoSyncOnSubmit) {
            syncToAppsheetOrScript({
              hubCode: data.transaction.hubCode,
              targets: ['counting'],
              actorUid: req.dccUser!.uid,
              actorName: req.dccUser!.fullName,
            }).catch((e) => console.warn('Auto-sync on submit error:', e?.message || e));
          }
        } catch {
          // non-blocking
        }
      }

      res.json({ success: true, ...data });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.delete(
  '/api/dcc/counting/:countingId',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin']),
  async (req: DccAuthedRequest, res) => {
    try {
      const deleted = await deleteCountingById({
        countingId: req.params.countingId,
        actorUid: req.dccUser!.uid,
        actorName: req.dccUser!.fullName,
        actorRole: normalizeRole(req.dccUser!.role, req.dccUser!.email),
      });
      res.json({ success: true, deleted });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

// ============================================================================
// TECHNICAL AUDIT GATE, VALIDATION & RECOUNT
// ============================================================================
app.get(
  '/api/dcc/ta-audits',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'ta_leader', 'ta_mobile', 'leader_hub']),
  async (req: DccAuthedRequest, res) => {
    try {
      const data = await getTaAuditsAndRecounts((req.query.hubCode as string) || 'JBG');
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  }
);

app.post(
  '/api/dcc/ta-audits',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'ta_leader', 'ta_mobile']),
  async (req: DccAuthedRequest, res) => {
    try {
      const role = normalizeRole(req.dccUser!.role, req.dccUser!.email);
      const data = await createTaAuditDecision({
        countingId: req.body.countingId,
        auditResult: req.body.auditResult === 'CLEARED' ? 'CLEARED' : 'NOT_CLEARED',
        matchStatus: req.body.matchStatus === 'MATCH' ? 'MATCH' : 'UNMATCH',
        validationStatus: req.body.validationStatus || 'PENDING',
        auditNotes: req.body.auditNotes,
        recountReason: req.body.recountReason,
        actorUid: req.dccUser!.uid,
        actorName: req.dccUser!.fullName,
        actorRole: role,
      });
      res.json({ success: true, ...data });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.delete(
  '/api/dcc/ta-audits/:auditId',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin']),
  async (req: DccAuthedRequest, res) => {
    try {
      const deleted = await deleteTaAuditById({
        auditId: req.params.auditId,
        actorUid: req.dccUser!.uid,
        actorName: req.dccUser!.fullName,
        actorRole: normalizeRole(req.dccUser!.role, req.dccUser!.email),
      });
      res.json({ success: true, deleted });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

// ============================================================================
// PROGRESS, TARGETS & MONITORING
// ============================================================================
app.get('/api/dcc/progress', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const metrics = await getProgressMetrics({
      hubCode: (req.query.hubCode as string) || 'JBG',
      periodType: (req.query.periodType as any) || 'ALL',
      date: req.query.date as string,
      picUid: req.query.picUid as string,
      productType: req.query.productType as string,
      sloc: req.query.sloc as string,
    });
    res.json(metrics);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put(
  '/api/dcc/targets',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader']),
  async (req: DccAuthedRequest, res) => {
    try {
      const row = await upsertTargetSettings({
        hubCode: req.body.hubCode || 'JBG',
        dailyTarget: Number(req.body.dailyTarget),
        weeklyTarget: Number(req.body.weeklyTarget),
        monthlyTarget: Number(req.body.monthlyTarget),
        quarterlyTarget: Number(req.body.quarterlyTarget),
        inboundMinDaysDry:
          req.body.inboundMinDaysDry !== undefined ? Number(req.body.inboundMinDaysDry) : undefined,
        inboundMinDaysPerishable:
          req.body.inboundMinDaysPerishable !== undefined ? Number(req.body.inboundMinDaysPerishable) : undefined,
        salesMinDays:
          req.body.salesMinDays !== undefined ? Number(req.body.salesMinDays) : undefined,
        updatedBy: req.dccUser!.fullName,
      });
      res.json({ target: row });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.get(
  '/api/dcc/monitoring',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'ta_leader', 'leader_hub']),
  async (req: DccAuthedRequest, res) => {
    try {
      const data = await getMonitoringData();
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  }
);

// All-Leader PIC Activity, WIB Timestamp & Fraud/Bypass/1-ED Detection Dashboard
app.get(
  '/api/dcc/team-monitoring',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader', 'ta_mobile']),
  async (req: DccAuthedRequest, res) => {
    try {
      const data = await getTeamMonitoringAndFraud((req.query.hubCode as string) || req.dccUser?.hubCode || 'JBG');
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  }
);

// ============================================================================
// SCHEDULED & MANUAL DATA RESET (WIB / Asia/Jakarta)
// ============================================================================
app.get(
  '/api/dcc/reset-config',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader']),
  async (req: DccAuthedRequest, res) => {
    try {
      const data = await getResetConfigAndLogs((req.query.hubCode as string) || req.dccUser?.hubCode || 'JBG');
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  }
);

app.put(
  '/api/dcc/reset-config',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub']),
  async (req: DccAuthedRequest, res) => {
    try {
      const saved = await upsertResetConfig({
        hubCode: req.body.hubCode || req.dccUser?.hubCode || 'JBG',
        resetFrequency: req.body.resetFrequency || 'MANUAL',
        resetTimeWib: req.body.resetTimeWib || '00:00',
        resetDayOfWeek: req.body.resetDayOfWeek !== undefined ? Number(req.body.resetDayOfWeek) : 1,
        scheduledAtWib: req.body.scheduledAtWib || null,
        resetScope: req.body.resetScope || 'ASSIGNMENTS_AND_COUNTING',
        autoResetEnabled: Boolean(req.body.autoResetEnabled),
        actorName: req.dccUser!.fullName,
      });
      res.json({ success: true, config: saved });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.post(
  '/api/dcc/reset-execute',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub']),
  async (req: DccAuthedRequest, res) => {
    try {
      const scope = req.body.scope || 'ASSIGNMENTS_AND_COUNTING';
      if (scope === 'MASTER_SKU_ONLY' || scope === 'ALL_OPERATIONAL') {
        const effRole = normalizeRole(req.dccUser!.role, req.dccUser!.email);
        if (effRole !== 'super_admin' && !isSuperAdmin(req.dccUser!.email)) {
          return res.status(403).json({
            error: 'Reset Master SKU / Total Operasional hanya diizinkan untuk Super Admin.',
          });
        }
      }
      const log = await executeOperationalReset({
        hubCode: req.body.hubCode || req.dccUser?.hubCode || 'JBG',
        scope,
        triggerMode: 'MANUAL',
        cutoffBeforeWib: req.body.cutoffBeforeWib || null,
        reason: req.body.reason,
        actorUid: req.dccUser!.uid,
        actorName: req.dccUser!.fullName,
      });
      res.json({ success: true, log });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

// ============================================================================
// REAL TWO-WAY APPSHEET & APPS SCRIPT SYNC
// ============================================================================
app.get(
  '/api/dcc/appsheet/config',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader']),
  async (req: DccAuthedRequest, res) => {
    try {
      const config = await getAppsheetConfig((req.query.hubCode as string) || req.dccUser?.hubCode || 'JBG');
      res.json({ config });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  }
);

app.put(
  '/api/dcc/appsheet/config',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub']),
  async (req: DccAuthedRequest, res) => {
    try {
      const config = await upsertAppsheetConfig({
        hubCode: req.body.hubCode || req.dccUser?.hubCode || 'JBG',
        appId: req.body.appId,
        accessKey: req.body.accessKey,
        webhookUrl: req.body.webhookUrl,
        inboundSecret: req.body.inboundSecret,
        tableMasterSku: req.body.tableMasterSku,
        tableAssignments: req.body.tableAssignments,
        tableCounting: req.body.tableCounting,
        tableTaAudits: req.body.tableTaAudits,
        autoSyncOnSubmit: req.body.autoSyncOnSubmit,
        autoSyncOnPull: req.body.autoSyncOnPull,
        actorName: req.dccUser!.fullName,
      });
      res.json({ success: true, config });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.post(
  '/api/dcc/appsheet/sync',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader']),
  async (req: DccAuthedRequest, res) => {
    try {
      const result = await syncToAppsheetOrScript({
        hubCode: req.body.hubCode || req.dccUser?.hubCode || 'JBG',
        targets: Array.isArray(req.body.targets) ? req.body.targets : ['counting', 'assignments', 'ta_audits'],
        actorUid: req.dccUser!.uid,
        actorName: req.dccUser!.fullName,
      });
      res.status(result.success ? 200 : 502).json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

// Authenticated inbound webhook from AppSheet / Google Apps Script
app.post('/api/dcc/webhooks/appsheet', async (req, res) => {
  try {
    const secret = String(req.headers['x-appsheet-secret'] || '');
    const hubCode = String(req.body?.hubCode || req.query.hubCode || 'JBG');
    const eventType = String(req.body?.eventType || 'PING');
    const result = await processInboundAppsheetWebhook({
      hubCode,
      secretHeader: secret,
      eventType,
      payload: req.body?.payload || req.body,
    });
    res.json({ success: true, result });
  } catch (err: any) {
    res.status(401).json({ error: err.message || 'Unauthorized webhook' });
  }
});

// ============================================================================
// JBG CHAT (MULTI-ROOM, PRIVATE DM, REPLY, RBAC)
// ============================================================================
app.get('/api/dcc/chat', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const role = normalizeRole(req.dccUser!.role, req.dccUser!.email);
    const messages = await getJbgChatMessages({
      roomId: (req.query.roomId as string) || 'hub:JBG',
      uid: req.dccUser!.uid,
      role,
      search: req.query.search as string,
    });
    res.json({ messages });
  } catch (err: any) {
    res.status(403).json({ error: err.message });
  }
});

app.post('/api/dcc/chat', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const role = normalizeRole(req.dccUser!.role, req.dccUser!.email);
    const text = String(req.body.text || '').trim();
    if (!text) return res.status(400).json({ error: 'Pesan tidak boleh kosong.' });

    const message = await sendJbgChatMessage({
      roomId: String(req.body.roomId || 'hub:JBG'),
      roomType: req.body.roomType === 'private' ? 'private' : 'group',
      hubCode: req.body.hubCode || req.dccUser!.hubCode || 'JBG',
      senderUid: req.dccUser!.uid,
      senderName: req.dccUser!.fullName,
      senderEmail: req.dccUser!.email,
      senderRole: role,
      recipientUid: req.body.recipientUid,
      replyToId: req.body.replyToId,
      replyPreview: req.body.replyPreview,
      text,
      attachmentUrl: req.body.attachmentUrl,
    });
    res.json({ message });
  } catch (err: any) {
    res.status(403).json({ error: err.message });
  }
});

app.delete('/api/dcc/chat/:messageId', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const role = normalizeRole(req.dccUser!.role, req.dccUser!.email);
    const updated = await softDeleteChatMessage({
      messageId: req.params.messageId,
      actorUid: req.dccUser!.uid,
      actorRole: role,
    });
      res.json({ message: updated });
    } catch (err: any) {
      res.status(403).json({ error: err.message });
    }
  });

// ============================================================================
// DCC ASSETS, BASKETS, CLEANSING DDN & MSLTC V5 SYNC
// ============================================================================
app.get('/api/dcc/projects/assets', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const assets = await getDccAssets((req.query.hubCode as string) || req.dccUser?.hubCode || 'JBG');
    res.json({ assets });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post(
  '/api/dcc/projects/assets',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader', 'ta_mobile', 'ic', 'qa']),
  async (req: DccAuthedRequest, res) => {
    try {
      const assetName = String(req.body.name || req.body.assetName || '').trim();
      if (!assetName) {
        return res.status(400).json({ error: 'Nama Asset wajib diisi.' });
      }
      const saved = await upsertDccAsset({
        assetId: req.body.assetId,
        hubCode: req.body.hubCode || req.dccUser?.hubCode || 'JBG',
        name: assetName,
        category: String(req.body.category || 'Operasional'),
        condition: String(req.body.condition || 'Baik (Normal)'),
        qtySystem: Number(req.body.qtySystem ?? req.body.quantity ?? 1),
        qtyActual: Number(req.body.qtyActual ?? req.body.quantity ?? 1),
        evidenceUrl: req.body.evidenceUrl,
        notes: req.body.notes,
        verifiedBy: req.body.verifiedBy || req.dccUser!.fullName,
        actorUid: req.dccUser!.uid,
        actorName: req.dccUser!.fullName,
      });
      res.json({ success: true, asset: saved });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.delete(
  '/api/dcc/projects/assets/:assetId',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader']),
  async (req: DccAuthedRequest, res) => {
    try {
      const deleted = await deleteDccAsset(req.params.assetId, req.dccUser!.uid, req.dccUser!.fullName);
      res.json({ success: true, deleted });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.get('/api/dcc/projects/baskets', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const baskets = await getDccBaskets((req.query.hubCode as string) || req.dccUser?.hubCode || 'JBG');
    res.json({ baskets });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post(
  '/api/dcc/projects/baskets',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader', 'ta_mobile', 'ic', 'qa']),
  async (req: DccAuthedRequest, res) => {
    try {
      const basketType = String(req.body.basketType || '').trim();
      if (!basketType) {
        return res.status(400).json({ error: 'Tipe Keranjang wajib diisi.' });
      }
      const saved = await upsertDccBasket({
        basketId: req.body.basketId,
        hubCode: req.body.hubCode || req.dccUser?.hubCode || 'JBG',
        basketType,
        standard: String(req.body.standard || 'Halal Segregation Standard'),
        systemQty: Number(req.body.systemQty ?? req.body.capacityQty ?? 0),
        goodQty: Number(req.body.goodQty ?? req.body.currentQty ?? 0),
        badQty: Number(req.body.badQty ?? 0),
        notes: req.body.notes,
        verifiedBy: req.body.verifiedBy || req.dccUser!.fullName,
        actorUid: req.dccUser!.uid,
        actorName: req.dccUser!.fullName,
      });
      res.json({ success: true, basket: saved });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.delete(
  '/api/dcc/projects/baskets/:basketId',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader']),
  async (req: DccAuthedRequest, res) => {
    try {
      const deleted = await deleteDccBasket(req.params.basketId, req.dccUser!.uid, req.dccUser!.fullName);
      res.json({ success: true, deleted });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.get('/api/dcc/projects/ddn', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const items = await getCleansingDdnItems((req.query.hubCode as string) || req.dccUser?.hubCode || 'JBG');
    res.json({ items });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post(
  '/api/dcc/projects/ddn',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader', 'ta_mobile', 'ic', 'qa']),
  async (req: DccAuthedRequest, res) => {
    try {
      const doNum = String(req.body.doNumber || req.body.ddnNumber || '').trim();
      const sku = String(req.body.sku || '').trim();
      if (!doNum || !sku) {
        return res.status(400).json({ error: 'Nomor DO/DDN & SKU wajib diisi.' });
      }
      const saved = await upsertCleansingDdnItem({
        ddnId: req.body.ddnId,
        hubCode: req.body.hubCode || req.dccUser?.hubCode || 'JBG',
        doNumber: doNum,
        vendor: String(req.body.vendor || 'DC Vendor'),
        sku,
        productName: String(req.body.productName || sku),
        qtyDo: Number(req.body.qtyDo ?? 0),
        qtyReceived: Number(req.body.qtyReceived ?? 0),
        gapQty: req.body.gapQty !== undefined ? Number(req.body.gapQty) : undefined,
        status: String(req.body.status || 'Farming Pending'),
        ddnDate: req.body.ddnDate,
        resolutionNotes: req.body.resolutionNotes || req.body.notes,
        actorUid: req.dccUser!.uid,
        actorName: req.dccUser!.fullName,
      });
      res.json({ success: true, item: saved });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.delete(
  '/api/dcc/projects/ddn/:ddnId',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader']),
  async (req: DccAuthedRequest, res) => {
    try {
      const deleted = await deleteCleansingDdnItem(req.params.ddnId, req.dccUser!.uid, req.dccUser!.fullName);
      res.json({ success: true, deleted });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.post(
  '/api/dcc/msltc/sync',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader', 'ta_mobile']),
  async (req: DccAuthedRequest, res) => {
    try {
      const result = await syncMsltcOperationalBundle({
        hubCode: req.body.hubCode || req.dccUser?.hubCode || 'JBG',
        wmsContext: req.body.wmsContext,
        pushToAppsheet: Boolean(req.body.pushToAppsheet),
        actorUid: req.dccUser!.uid,
        actorName: req.dccUser!.fullName,
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

// ============================================================================
// WAREHOUSE SCAN OPERATIONS (INBOUND / PUTAWAY / REPLENISH - SEPARATE MODE)
// ============================================================================
app.get('/api/dcc/warehouse-scans', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const scans = await getWarehouseScanLogs({
      hubCode: (req.query.hubCode as string) || req.dccUser?.hubCode || 'JBG',
      scanMode: req.query.scanMode as string,
      search: req.query.search as string,
    });
    res.json({ scans });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post(
  '/api/dcc/warehouse-scans',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader', 'ta_mobile', 'ic', 'qa']),
  async (req: DccAuthedRequest, res) => {
    try {
      const saved = await createWarehouseScanLog({
        hubCode: req.body.hubCode || req.dccUser?.hubCode || 'JBG',
        scanMode: req.body.scanMode || 'INBOUND',
        sku: req.body.sku,
        barcode: req.body.barcode,
        productName: req.body.productName,
        productType: req.body.productType,
        slocFrom: req.body.slocFrom,
        slocTo: req.body.slocTo,
        qty: Number(req.body.qty) || 1,
        expiredDate: req.body.expiredDate,
        notes: req.body.notes,
        photoUrl: req.body.photoUrl || req.body.evidenceUrl,
        geoLocation: req.body.geoLocation,
        operatorUid: req.dccUser!.uid,
        operatorName: req.dccUser!.fullName,
      });
      res.json({ success: true, scan: saved });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.delete(
  '/api/dcc/warehouse-scans/:scanId',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader']),
  async (req: DccAuthedRequest, res) => {
    try {
      const deleted = await deleteWarehouseScanLog(req.params.scanId, req.dccUser!.uid, req.dccUser!.fullName);
      res.json({ success: true, deleted });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

// ============================================================================
// REAL-TIME ONLINE PRESENCE, FLOATING NOTIFICATIONS & SYNCED HUB MUSIC
// ============================================================================
app.get('/api/dcc/presence', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const users = await getActiveUserPresence((req.query.hubCode as string) || req.dccUser?.hubCode || 'JBG');
    res.json({ users });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/dcc/presence', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const role = normalizeRole(req.dccUser!.role, req.dccUser!.email);
    const saved = await upsertUserPresence({
      uid: req.dccUser!.uid,
      email: req.dccUser!.email,
      fullName: req.dccUser!.fullName,
      role,
      hubCode: req.body.hubCode || req.dccUser?.hubCode || 'JBG',
      activeTab: String(req.body.activeTab || 'counting'),
      activeTabLabel: String(req.body.activeTabLabel || 'Operasional'),
    });
    const users = await getActiveUserPresence(req.body.hubCode || req.dccUser?.hubCode || 'JBG');
    res.json({ presence: saved, users });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/dcc/music', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const state = await getHubMusicState((req.query.hubCode as string) || req.dccUser?.hubCode || 'JBG');
    res.json({ music: state, serverNowMs: Date.now() });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/dcc/music', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const rawType = String(req.body.sourceType || 'SYNTH_RADIO').toUpperCase();
    const allowedType: 'SYNTH_RADIO' | 'YOUTUBE' | 'MP4_VIDEO' | 'STREAM_URL' =
      rawType === 'YOUTUBE' || rawType === 'MP4_VIDEO' || rawType === 'STREAM_URL'
        ? rawType
        : 'SYNTH_RADIO';
    const saved = await updateHubMusicState({
      hubCode: req.body.hubCode || req.dccUser?.hubCode || 'JBG',
      trackTitle: String(req.body.trackTitle || 'Lo-Fi Gudang Chill Beat'),
      sourceType: allowedType,
      presetId: String(req.body.presetId || 'lofi_chill'),
      trackUrl: req.body.trackUrl || req.body.streamUrl || null,
      isPlaying: Boolean(req.body.isPlaying),
      positionSec: Number(req.body.positionSec) || 0,
      actorUid: req.dccUser!.uid,
      actorName: req.dccUser!.fullName,
    });
    res.json({ music: saved, serverNowMs: Date.now() });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/dcc/notifications/feed', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const role = normalizeRole(req.dccUser!.role, req.dccUser!.email);
    const feed = await getNotificationFeed({
      uid: req.dccUser!.uid,
      role,
      hubCode: (req.query.hubCode as string) || req.dccUser?.hubCode || 'JBG',
    });
    res.json(feed);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// REQ SCHEDULE (IC / QA / SK -> LEADER)
// ============================================================================
app.get('/api/dcc/schedule-requests', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const role = normalizeRole(req.dccUser!.role, req.dccUser!.email);
    const requests = await getScheduleRequests({
      hubCode: (req.query.hubCode as string) || req.dccUser?.hubCode || 'JBG',
      userRole: role,
      userUid: req.dccUser!.uid,
      status: req.query.status as string,
    });
    res.json({ requests });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post(
  '/api/dcc/schedule-requests',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader', 'ta_mobile', 'ic', 'qa']),
  async (req: DccAuthedRequest, res) => {
    try {
      const role = normalizeRole(req.dccUser!.role, req.dccUser!.email);
      const mpRole: 'ic' | 'qa' =
        req.body.mpRole === 'qa' || (req.body.mpRole !== 'ic' && role === 'qa') ? 'qa' : 'ic';
      const saved = await createScheduleRequest({
        hubCode: req.body.hubCode || req.dccUser?.hubCode || 'JBG',
        requesterUid: req.dccUser!.uid,
        requesterName: req.dccUser!.fullName,
        requesterRole: role,
        mpRole,
        requestedDate: String(req.body.requestedDate || getJakartaDateString()),
        shiftName: String(req.body.shiftName || 'Shift Pagi'),
        productTypeFilter: String(req.body.productTypeFilter || (mpRole === 'ic' ? 'DRY' : 'ALL')),
        requestedCount: Number(req.body.requestedCount) || 50,
        selectionMode: req.body.selectionMode === 'MANUAL' ? 'MANUAL' : 'RANDOM',
        skus: Array.isArray(req.body.skus) ? req.body.skus : [],
        notes: req.body.notes ? String(req.body.notes) : undefined,
      });
      res.json({ success: true, request: saved });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.patch(
  '/api/dcc/schedule-requests/:requestId',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader']),
  async (req: DccAuthedRequest, res) => {
    try {
      const decision = req.body.decision === 'REJECTED' ? 'REJECTED' : 'APPROVED';
      const result = await reviewScheduleRequest({
        requestId: req.params.requestId,
        decision,
        leaderUid: req.dccUser!.uid,
        leaderName: req.dccUser!.fullName,
        leaderNotes: req.body.leaderNotes ? String(req.body.leaderNotes) : undefined,
      });
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.delete(
  '/api/dcc/schedule-requests/:requestId',
  requireAuth,
  attachDccUser,
  async (req: DccAuthedRequest, res) => {
    try {
      const deleted = await deleteScheduleRequest(req.params.requestId);
      res.json({ success: true, deleted });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

// ============================================================================
// BA ONLINE SEMENTARA (AI DRAFT + POSTGRES PERSISTENCE)
// ============================================================================
app.get('/api/dcc/ba-reports', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const hub = (req.query.hubCode as string) || req.dccUser?.hubCode || 'JBG';
    const [reports, snapshot] = await Promise.all([
      getBaReports(hub),
      buildBaMetricsSnapshot(hub),
    ]);
    res.json({ reports, snapshot });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post(
  '/api/dcc/ba-reports/generate',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader', 'ta_mobile']),
  async (req: DccAuthedRequest, res) => {
    try {
      const hub = (req.body.hubCode as string) || req.dccUser?.hubCode || 'JBG';
      const periodLabel = String(req.body.periodLabel || getJakartaDateString());
      const shiftName = String(req.body.shiftName || 'Shift Operasional');
      const promptNotes = req.body.promptNotes ? String(req.body.promptNotes) : '';
      const title =
        String(req.body.title || '').trim() ||
        `BA Sementara DCC & TA Hub ${hub} — ${periodLabel} (${shiftName})`;

      const snapshot = await buildBaMetricsSnapshot(hub);
      const role = normalizeRole(req.dccUser!.role, req.dccUser!.email);
      const summaryMarkdown = await generateBaReportDraft({
        hubCode: hub,
        periodLabel,
        shiftName,
        authorName: req.dccUser!.fullName,
        authorRole: role,
        promptNotes,
        metricsSnapshot: snapshot,
      });

      const saved = await saveBaReport({
        hubCode: hub,
        title,
        periodLabel,
        shiftName,
        draftMode: 'AI_GENERATED',
        authorUid: req.dccUser!.uid,
        authorName: req.dccUser!.fullName,
        authorRole: role,
        metricsSnapshot: snapshot,
        summaryMarkdown,
        promptNotes,
        status: 'DRAFT',
      });

      res.json({ success: true, report: saved, snapshot });
    } catch (err: any) {
      res.status(502).json({ error: err.message || 'Gagal menyusun BA Online dengan AI.' });
    }
  }
);

app.post(
  '/api/dcc/ba-reports',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader', 'ta_mobile']),
  async (req: DccAuthedRequest, res) => {
    try {
      const hub = (req.body.hubCode as string) || req.dccUser?.hubCode || 'JBG';
      const role = normalizeRole(req.dccUser!.role, req.dccUser!.email);
      const summaryMarkdown = String(req.body.summaryMarkdown || '').trim();
      if (!summaryMarkdown) {
        return res.status(400).json({ error: 'Isi dokumen BA tidak boleh kosong.' });
      }
      const saved = await saveBaReport({
        baId: req.body.baId ? String(req.body.baId) : undefined,
        hubCode: hub,
        title: String(req.body.title || `BA Sementara ${hub}`),
        periodLabel: String(req.body.periodLabel || getJakartaDateString()),
        shiftName: String(req.body.shiftName || 'Shift Operasional'),
        draftMode: req.body.draftMode === 'MANUAL' ? 'MANUAL' : 'AI_GENERATED',
        authorUid: req.dccUser!.uid,
        authorName: req.dccUser!.fullName,
        authorRole: role,
        metricsSnapshot: req.body.metricsSnapshot,
        summaryMarkdown,
        promptNotes: req.body.promptNotes ? String(req.body.promptNotes) : undefined,
        status: req.body.status === 'FINAL' ? 'FINAL' : 'DRAFT',
      });
      res.json({ success: true, report: saved });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

app.delete(
  '/api/dcc/ba-reports/:baId',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader']),
  async (req: DccAuthedRequest, res) => {
    try {
      const deleted = await deleteBaReport(req.params.baId);
      res.json({ success: true, deleted });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

// ============================================================================
// GLOBAL SYSTEM BROADCASTS (KENDALA LAPANGAN & UPDATE WEB VIA FILE / PROMPT)
// ============================================================================
app.get('/api/dcc/broadcasts', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const broadcasts = await getSystemBroadcasts(
      (req.query.hubCode as string) || req.dccUser?.hubCode || 'JBG'
    );
    res.json({ broadcasts });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/dcc/broadcasts', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const role = normalizeRole(req.dccUser!.role, req.dccUser!.email);
    const category =
      req.body.category === 'UPDATE_WEB' || req.body.category === 'PENGUMUMAN'
        ? req.body.category
        : 'KENDALA';

    if (
      (category === 'UPDATE_WEB' || category === 'PENGUMUMAN') &&
      !['super_admin', 'leader_hub', 'ta_leader', 'ta_mobile'].includes(role) &&
      !isSuperAdmin(req.dccUser!.email)
    ) {
      return res.status(403).json({
        error: 'Hanya Super Admin, Leader HUB, atau Tim TA yang dapat merilis Update Web / Pengumuman Resmi.',
      });
    }

    const title = String(req.body.title || '').trim();
    const message = String(req.body.message || '').trim();
    if (!title || !message) {
      return res.status(400).json({ error: 'Judul dan isi laporan/pengumuman wajib diisi.' });
    }

    const hub = String(req.body.hubCode || req.dccUser?.hubCode || 'JBG').toUpperCase();
    let aiSummary: string | undefined;
    if (req.body.summarizeWithAi && (req.body.promptCommand || message)) {
      aiSummary = await summarizeUpdateBroadcast({
        category,
        title,
        message,
        promptCommand: req.body.promptCommand ? String(req.body.promptCommand) : undefined,
        attachmentName: req.body.attachmentName ? String(req.body.attachmentName) : undefined,
        hubCode: hub,
      });
    }

    const saved = await createSystemBroadcast({
      hubCode: hub,
      category,
      title,
      message,
      severity:
        req.body.severity === 'CRITICAL' || req.body.severity === 'INFO'
          ? req.body.severity
          : 'WARNING',
      attachmentName: req.body.attachmentName ? String(req.body.attachmentName) : undefined,
      attachmentDataUrl: req.body.attachmentDataUrl ? String(req.body.attachmentDataUrl) : undefined,
      promptCommand: req.body.promptCommand ? String(req.body.promptCommand) : undefined,
      aiSummary,
      isPinned: Boolean(req.body.isPinned),
      createdByUid: req.dccUser!.uid,
      createdByName: req.dccUser!.fullName,
      createdByRole: role,
    });

    res.json({ success: true, broadcast: saved });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.delete(
  '/api/dcc/broadcasts/:broadcastId',
  requireAuth,
  attachDccUser,
  requireApprovedRole(['super_admin', 'leader_hub', 'ta_leader']),
  async (req: DccAuthedRequest, res) => {
    try {
      const deleted = await deleteSystemBroadcast(req.params.broadcastId);
      res.json({ success: true, deleted });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  }
);

// ============================================================================
// AI SLOC LABEL PROMPT PARSER (CETAK LABEL SLOC)
// ============================================================================
app.post('/api/dcc/sloc-labels/parse-prompt', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const prompt = String(req.body.prompt || '').trim();
    if (!prompt) {
      return res.status(400).json({ error: 'Prompt label SLOC wajib diisi.' });
    }
    const labels = await parseSlocLabelPrompt({
      prompt,
      hubCode: String(req.body.hubCode || req.dccUser?.hubCode || 'JBG').toUpperCase(),
    });
    res.json({ success: true, labels });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Gagal memproses prompt label SLOC.' });
  }
});

// ============================================================================
// COMPLIANCE, KOMPLAIN & TUGAS ANTAR ROLE
// ============================================================================
app.get('/api/dcc/compliance-tasks', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const role = normalizeRole(req.dccUser!.role, req.dccUser!.email);
    const tasks = await getComplianceTasks({
      hubCode: (req.query.hubCode as string) || req.dccUser?.hubCode || 'JBG',
      ticketType: req.query.ticketType as string,
      status: req.query.status as string,
      targetRole: req.query.targetRole as string,
      userRole: role,
      userUid: req.dccUser!.uid,
    });
    res.json({ tasks });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/dcc/compliance-tasks', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const role = normalizeRole(req.dccUser!.role, req.dccUser!.email);
    const title = String(req.body.title || '').trim();
    const description = String(req.body.description || '').trim();
    if (!title || !description) {
      return res.status(400).json({ error: 'Judul dan uraian masalah/tugas wajib diisi.' });
    }
    const task = await createComplianceTask({
      hubCode: req.body.hubCode || req.dccUser?.hubCode || 'JBG',
      ticketType:
        req.body.ticketType === 'COMPLIANCE' || req.body.ticketType === 'KOMPLAIN'
          ? req.body.ticketType
          : 'TUGAS_ANTAR_ROLE',
      priority:
        req.body.priority === 'LOW' || req.body.priority === 'HIGH' || req.body.priority === 'URGENT'
          ? req.body.priority
          : 'NORMAL',
      title,
      description,
      fromUid: req.dccUser!.uid,
      fromName: req.dccUser!.fullName,
      fromRole: role,
      fromAvatar: req.dccUser!.avatarUrl || null,
      targetRole: String(req.body.targetRole || 'ALL'),
      targetUid: req.body.targetUid ? String(req.body.targetUid) : null,
      targetName: req.body.targetName ? String(req.body.targetName) : null,
      relatedSku: req.body.relatedSku ? String(req.body.relatedSku) : null,
      relatedSloc: req.body.relatedSloc ? String(req.body.relatedSloc) : null,
      evidenceUrl: req.body.evidenceUrl ? String(req.body.evidenceUrl) : null,
      dueDate: req.body.dueDate ? String(req.body.dueDate) : null,
    });
    res.json({ success: true, task });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/dcc/compliance-tasks/:ticketId', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const role = normalizeRole(req.dccUser!.role, req.dccUser!.email);
    const statusRaw = String(req.body.status || 'IN_PROGRESS');
    const validStatus =
      statusRaw === 'OPEN' || statusRaw === 'IN_PROGRESS' || statusRaw === 'RESOLVED' || statusRaw === 'CLOSED'
        ? statusRaw
        : 'IN_PROGRESS';
    const task = await updateComplianceTaskStatus({
      ticketId: req.params.ticketId,
      status: validStatus,
      resolutionNotes: req.body.resolutionNotes !== undefined ? String(req.body.resolutionNotes) : undefined,
      actorUid: req.dccUser!.uid,
      actorName: req.dccUser!.fullName,
      actorRole: role,
    });
    res.json({ success: true, task });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/dcc/compliance-tasks/:ticketId', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const role = normalizeRole(req.dccUser!.role, req.dccUser!.email);
    const deleted = await deleteComplianceTask({
      ticketId: req.params.ticketId,
      actorUid: req.dccUser!.uid,
      actorRole: role,
    });
    res.json({ success: true, deleted });
  } catch (err: any) {
    res.status(403).json({ error: err.message });
  }
});

// ============================================================================
// NOTED APP (STRICT PRIVATE BY DEFAULT UNLESS SHARED)
// ============================================================================
app.get('/api/dcc/notes', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const role = normalizeRole(req.dccUser!.role, req.dccUser!.email);
    const notes = await getHubNotes({
      hubCode: (req.query.hubCode as string) || req.dccUser?.hubCode || 'JBG',
      userUid: req.dccUser!.uid,
      userRole: role,
      filterScope: (req.query.scope as any) || 'ALL_ACCESSIBLE',
    });
    res.json({ notes });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/dcc/notes', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const role = normalizeRole(req.dccUser!.role, req.dccUser!.email);
    const title = String(req.body.title || '').trim();
    const content = String(req.body.content || '');
    if (!title) {
      return res.status(400).json({ error: 'Judul catatan wajib diisi.' });
    }
    const visRaw = String(req.body.visibility || 'PRIVATE');
    const visibility =
      visRaw === 'SHARED_USERS' || visRaw === 'SHARED_ROLE' || visRaw === 'PUBLIC_HUB' ? visRaw : 'PRIVATE';

    const note = await saveHubNote({
      noteId: req.body.noteId ? String(req.body.noteId) : undefined,
      hubCode: req.body.hubCode || req.dccUser?.hubCode || 'JBG',
      authorUid: req.dccUser!.uid,
      authorName: req.dccUser!.fullName,
      authorRole: role,
      authorAvatar: req.dccUser!.avatarUrl || null,
      title,
      content,
      category: req.body.category ? String(req.body.category) : 'Umum',
      colorTag: req.body.colorTag ? String(req.body.colorTag) : 'slate',
      visibility,
      sharedWithUids: Array.isArray(req.body.sharedWithUids) ? req.body.sharedWithUids : [],
      sharedWithRoles: Array.isArray(req.body.sharedWithRoles) ? req.body.sharedWithRoles : [],
      isPinned: Boolean(req.body.isPinned),
      attachmentName: req.body.attachmentName ?? undefined,
      attachmentDataUrl: req.body.attachmentDataUrl ?? undefined,
    });
    res.json({ success: true, note });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/dcc/notes/:noteId', requireAuth, attachDccUser, async (req: DccAuthedRequest, res) => {
  try {
    const deleted = await deleteHubNote({
      noteId: req.params.noteId,
      actorUid: req.dccUser!.uid,
    });
    res.json({ success: true, deleted });
  } catch (err: any) {
    res.status(403).json({ error: err.message });
  }
});

// Vite dev middleware or production static serving (HMR/WS disabled cleanly for AI Studio iframe)
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll(\`link[rel="stylesheet"][data-vite-dev-id="\${CSS.escape(id)}"]\`).forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return \`\${pathname}?\${queryToInject}\${search ? '&' + search.slice(1) : ''}\${hash || ''}\`;
}
export class ErrorOverlay extends HTMLElement {}
`);
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static('dist'));
    app.get('*', (req, res) => {
      res.sendFile('dist/index.html', { root: '.' });
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
    // Check scheduled WIB resets every 60 seconds
    setInterval(() => {
      runDueScheduledResets().catch((err) => console.error('Reset scheduler tick error:', err));
    }, 60_000);
  });
}

startServer();
