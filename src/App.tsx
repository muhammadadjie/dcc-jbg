import React, { useState, useEffect, useCallback } from 'react';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { motion, AnimatePresence } from 'framer-motion';
import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  writeBatch,
  query,
} from 'firebase/firestore';
import {
  auth,
  db,
  signInWithGoogle,
  signOutUser,
  testConnection,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  RoleType,
  OfficialRole,
  ProjectType,
  DccTask,
  DccBatch,
  ActivityNotification,
  UserProfile,
  EmailSettings,
  EmailLog,
  TaskCondition,
  SlocMatchStatus,
  MsltcStatus,
  SkuBatchEntry,
  TaStatus,
  MasterSkuRecord,
} from './types';
import { isSuperAdmin } from './utils/astroHubs';
import { ParsedItem } from './utils/fileParser';
import {
  AppNavTab,
  canUserAccessTab,
  getDefaultTabForRole,
  normalizeRole,
} from './utils/rolePermissions';
import { apiFetch, setManualSessionToken, clearManualSessionToken } from './utils/dccApi';

// Operational Views
import { Header, DesktopSidebar } from './components/Header';
import { AuthScreen } from './components/AuthScreen';
import { DataManagementView } from './components/DataManagementView';
import { MasterSkuView } from './components/MasterSkuView';
import { LeaderPullView } from './components/LeaderPullView';
import { CountingMobileView } from './components/CountingMobileView';
import { CountingHistoryView } from './components/CountingHistoryView';
import { TaAuditView } from './components/TaAuditView';
import { ProgressReportsView } from './components/ProgressReportsView';
import { JbgChatView } from './components/JbgChatView';
import { SuperAdminView } from './components/SuperAdminView';
import { WarehouseOpsView } from './components/WarehouseOpsView';
import { QrSlocStudioView } from './components/QrSlocStudioView';
import { ComplianceNotesView } from './components/ComplianceNotesView';
import { TutorialView } from './components/TutorialView';
import { PresenceNotificationBar } from './components/PresenceNotificationBar';

// Existing / Legacy MSLTC Views
import { Dashboard } from './components/Dashboard';
import { LeaderView } from './components/LeaderView';
import { StockkeeperView } from './components/StockkeeperView';
import { QaIcView } from './components/QaIcView';
import { TaView } from './components/TaView';
import { ProjectTabs } from './components/ProjectTabs';
import { ProjectSubViews } from './components/ProjectSubViews';

// Modals
import { ProfileModal, ProfileUpdatePayload } from './components/ProfileModal';
import { NotificationModal } from './components/NotificationModal';
import { EmailConfigModal } from './components/EmailConfigModal';
import { SlocGuideModal } from './components/SlocGuideModal';
import { SmartTextSorterModal } from './components/SmartTextSorterModal';
import { DatabaseInspectorModal } from './components/DatabaseInspectorModal';
import { RealMeetingModal } from './components/RealMeetingModal';
import { TeamRosterModal } from './components/TeamRosterModal';
import { AppSheetSyncModal } from './components/AppSheetSyncModal';
import { GoogleWorkspaceModal } from './components/GoogleWorkspaceModal';
import { AuthOnboardingModal } from './components/AuthOnboardingModal';
import { requestAuditGeoLocation } from './utils/permissionManager';

const DEFAULT_EMAIL_SETTINGS: EmailSettings = {
  recipients: 'leader.jbg@astronauts.id, ta.lead@astronauts.id',
  notifyOnDiscrepancy: true,
  notifyOnBatchComplete: true,
  notifyOnTaApproval: true,
  autoSendReportPdf: true,
  senderName: 'Sistem TA HUB DCC JBG',
};

export default function App() {
  const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [authNotice, setAuthNotice] = useState<{ type: 'info' | 'error'; text: string } | null>(null);

  // Strict RBAC Navigation
  const [activeTab, setActiveTab] = useState<AppNavTab>('dashboard');
  const [wmsInitialMode, setWmsInitialMode] = useState<'INBOUND' | 'PUTAWAY' | 'REPLENISH'>('INBOUND');
  const [preselectedPullSkus, setPreselectedPullSkus] = useState<MasterSkuRecord[]>([]);
  const [showAstroMotion, setShowAstroMotion] = useState(true);

  // Legacy MSLTC view state (accessible inside 'legacy_msltc' tab)
  const [legacyRole, setLegacyRole] = useState<RoleType | 'dashboard'>('dashboard');
  const [currentProject, setCurrentProject] = useState<ProjectType>('msltc_v5');

  const [currentHubCode, setCurrentHubCode] = useState<string>('JBG');
  const [currentHubName, setCurrentHubName] = useState<string>('Hub Jombang (JBG)');

  // Firestore Realtime Collections (preserved)
  const [tasks, setTasks] = useState<DccTask[]>([]);
  const [batches, setBatches] = useState<DccBatch[]>([]);
  const [notifications, setNotifications] = useState<ActivityNotification[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [emailSettings, setEmailSettings] = useState<EmailSettings>(DEFAULT_EMAIL_SETTINGS);
  const [emailLogs, setEmailLogs] = useState<EmailLog[]>([]);

  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [darkMode, setDarkMode] = useState<boolean>(false);

  // Modals state
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [isEmailConfigOpen, setIsEmailConfigOpen] = useState(false);
  const [isSlocGuideOpen, setIsSlocGuideOpen] = useState(false);
  const [guideInitialCode, setGuideInitialCode] = useState<string>('L1-AMD-F4-T3-7');
  const [isTextSorterOpen, setIsTextSorterOpen] = useState(false);
  const [isDatabaseInspectorOpen, setIsDatabaseInspectorOpen] = useState(false);
  const [isRealMeetingOpen, setIsRealMeetingOpen] = useState(false);
  const [isTeamRosterOpen, setIsTeamRosterOpen] = useState(false);
  const [isAppSheetSyncOpen, setIsAppSheetSyncOpen] = useState(false);
  const [isWorkspaceOpen, setIsWorkspaceOpen] = useState(false);

  useEffect(() => {
    testConnection();
  }, []);

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  const loadAuthoritativeProfile = useCallback(async (user: FirebaseUser) => {
    try {
      const fetchSqlMe = async () => {
        try {
          return await apiFetch<{ user: UserProfile }>('/api/dcc/auth/me');
        } catch {
          await new Promise((r) => setTimeout(r, 350));
          return await apiFetch<{ user: UserProfile }>('/api/dcc/auth/me');
        }
      };

      // Authoritative Cloud SQL profile check via Firebase ID Token + Firestore check
      const [sqlSettled, fsSnap] = await Promise.all([
        fetchSqlMe().catch((err) => ({ __error: err as Error })),
        getDoc(doc(db, 'dcc_users', user.uid)).catch(() => null),
      ]);

      const sqlError = sqlSettled && '__error' in sqlSettled ? sqlSettled.__error : null;
      let sqlUser = sqlSettled && !('__error' in sqlSettled) ? sqlSettled.user : null;
      const fsData = fsSnap && fsSnap.exists() ? (fsSnap.data() as UserProfile) : null;

      // Reconcile legacy Firestore profile -> PostgreSQL if SQL lacks registration details
      if (
        fsData &&
        fsData.fullName &&
        fsData.fullName !== 'Warehouse Staff' &&
        (!sqlUser || !sqlUser.hasCompletedRegistration)
      ) {
        try {
          const synced = await apiFetch<{ user: UserProfile }>('/api/dcc/auth/register', {
            method: 'POST',
            body: JSON.stringify({
              fullName: fsData.fullName,
              requestedRole: fsData.requestedRole || fsData.role || 'ic',
              hubCode: fsData.hubCode || 'JBG',
              hubName: fsData.hubName || 'Hub Jombang (JBG)',
              pin: fsData.pin || undefined,
            }),
          });
          sqlUser = synced.user;
        } catch {
          // Keep going with fsData if backend sync fails temporarily
        }
      }

      if (sqlUser && (sqlUser.hasCompletedRegistration || sqlUser.isApproved || isSuperAdmin(user.email))) {
        const merged: UserProfile = {
          ...(fsData || {}),
          ...sqlUser,
          role: normalizeRole(sqlUser.role, user.email),
          isApproved: isSuperAdmin(user.email) ? true : Boolean(sqlUser.isApproved),
          isActive: sqlUser.isActive !== false,
        };
        setAuthNotice(null);
        setUserProfile(merged);
        if (merged.hubCode) {
          setCurrentHubCode(merged.hubCode);
          setCurrentHubName(merged.hubName || merged.hubCode);
        }
        const official = normalizeRole(merged.role, user.email);
        setActiveTab((curr) => (canUserAccessTab(official, curr) ? curr : getDefaultTabForRole(official)));
        return;
      }

      if (fsData && fsData.fullName && fsData.fullName !== 'Warehouse Staff') {
        const official = normalizeRole(fsData.role, user.email);
        const fixed: UserProfile = {
          ...fsData,
          role: official,
          isApproved: isSuperAdmin(user.email) ? true : Boolean(fsData.isApproved),
        };
        setUserProfile(fixed);
        if (fixed.hubCode) {
          setCurrentHubCode(fixed.hubCode);
          setCurrentHubName(fixed.hubName || fixed.hubCode);
        }
        setActiveTab(getDefaultTabForRole(official));
        return;
      }

      if (sqlError) {
        setAuthNotice({
          type: 'error',
          text: sqlError.message || 'Gagal memverifikasi profil pengguna. Silakan muat ulang atau coba lagi.',
        });
      }

      // User logged in with Google, but has NOT completed role & hub registration yet
      setUserProfile(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `dcc_users/${user.uid}`);
    }
  }, []);

  // Auth listener (preserves active manual session when Firebase user is null)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      if (user) {
        clearManualSessionToken();
        await loadAuthoritativeProfile(user);
      } else {
        // Only clear profile if not signed in via manual token
        setUserProfile((prev) => (prev?.authMethod === 'MANUAL' ? prev : null));
      }
      setIsAuthLoading(false);
    });
    return () => unsubscribe();
  }, [loadAuthoritativeProfile]);

  // Realtime Firestore listeners (preserved for legacy/MSLTC views & notifications)
  useEffect(() => {
    if (!currentUser) return;
    const unsubTasks = onSnapshot(
      query(collection(db, 'dcc_tasks')),
      (snap) => {
        setIsOnline(true);
        const list: DccTask[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...d.data() } as DccTask));
        setTasks(list);
      },
      (err) => {
        setIsOnline(false);
        handleFirestoreError(err, OperationType.LIST, 'dcc_tasks');
      }
    );

    const unsubBatches = onSnapshot(collection(db, 'dcc_batches'), (snap) => {
      const list: DccBatch[] = [];
      snap.forEach((d) => list.push({ id: d.id, ...d.data() } as DccBatch));
      setBatches(list);
    });

    const unsubNotifs = onSnapshot(collection(db, 'dcc_notifications'), (snap) => {
      const list: ActivityNotification[] = [];
      snap.forEach((d) => list.push({ id: d.id, ...d.data() } as ActivityNotification));
      list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      setNotifications(list);
    });

    const unsubUsers = onSnapshot(collection(db, 'dcc_users'), (snap) => {
      const list: UserProfile[] = [];
      snap.forEach((d) => list.push({ uid: d.id, ...d.data() } as UserProfile));
      setAllUsers(list);
    });

    return () => {
      unsubTasks();
      unsubBatches();
      unsubNotifs();
      unsubUsers();
    };
  }, [currentUser]);

  const handleSignInGoogle = async () => {
    setAuthNotice(null);
    try {
      const result = await signInWithGoogle();
      if (!result) {
        setAuthNotice({
          type: 'info',
          text: 'Jendela login Google ditutup sebelum selesai. Silakan klik tombol masuk lagi jika ingin melanjutkan.',
        });
      }
    } catch (error: any) {
      setAuthNotice({
        type: 'error',
        text: error?.message || 'Gagal Masuk dengan Google.',
      });
    }
  };

  const handleManualLogin = async (identifier: string, pin: string) => {
    setAuthNotice(null);
    const res = await apiFetch<{ user: UserProfile; token: string }>('/api/dcc/auth/manual-login', {
      method: 'POST',
      body: JSON.stringify({ identifier, pin }),
    });
    setManualSessionToken(res.token);
    const loaded: UserProfile = {
      ...res.user,
      authMethod: 'MANUAL',
      role: normalizeRole(res.user.role, res.user.email),
      isApproved: isSuperAdmin(res.user.email) ? true : Boolean(res.user.isApproved),
      isActive: res.user.isActive !== false,
    };
    setUserProfile(loaded);
    if (loaded.hubCode) {
      setCurrentHubCode(loaded.hubCode);
      setCurrentHubName(loaded.hubName || loaded.hubCode);
    }
    const official = normalizeRole(loaded.role, loaded.email);
    setActiveTab(getDefaultTabForRole(official));
  };

  const handleManualRegister = async (payload: {
    fullName: string;
    username: string;
    email: string;
    pin: string;
    role: RoleType;
    hubCode: string;
    hubName: string;
  }) => {
    setAuthNotice(null);
    const res = await apiFetch<{ user: UserProfile; token: string }>('/api/dcc/auth/manual-register', {
      method: 'POST',
      body: JSON.stringify({
        fullName: payload.fullName,
        username: payload.username,
        email: payload.email,
        pin: payload.pin,
        requestedRole: payload.role,
        hubCode: payload.hubCode,
        hubName: payload.hubName,
      }),
    });
    setManualSessionToken(res.token);
    const loaded: UserProfile = {
      ...res.user,
      authMethod: 'MANUAL',
      role: normalizeRole(res.user.role, res.user.email),
      isApproved: isSuperAdmin(res.user.email) ? true : Boolean(res.user.isApproved),
      isActive: res.user.isActive !== false,
    };
    setUserProfile(loaded);
    if (loaded.hubCode) {
      setCurrentHubCode(loaded.hubCode);
      setCurrentHubName(loaded.hubName || loaded.hubCode);
    }
    const official = normalizeRole(loaded.role, loaded.email);
    setActiveTab(getDefaultTabForRole(official));
  };

  const handleSignOut = async () => {
    try {
      setAuthNotice(null);
      clearManualSessionToken();
      setUserProfile(null);
      if (auth.currentUser) {
        await signOutUser();
      }
    } catch (error: any) {
      setAuthNotice({
        type: 'error',
        text: `Gagal Keluar: ${error?.message || error}`,
      });
    }
  };

  const handleRegisterProfile = async (profileData: {
    fullName: string;
    role: RoleType;
    hubCode: string;
    hubName: string;
    pin: string;
    username?: string;
  }) => {
    if (!currentUser) return;
    const apiRes = await apiFetch<{ user: UserProfile }>('/api/dcc/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        fullName: profileData.fullName,
        requestedRole: profileData.role,
        hubCode: profileData.hubCode,
        hubName: profileData.hubName,
        pin: profileData.pin,
        username: profileData.username,
      }),
    });

    const saved = apiRes.user;
    const isSuper = isSuperAdmin(currentUser.email);
    const official = normalizeRole(saved.role, currentUser.email);
    const profile: UserProfile = {
      uid: currentUser.uid,
      email: currentUser.email || '',
      username: saved.username || profileData.username || null,
      authMethod: 'GOOGLE',
      fullName: saved.fullName,
      displayName: saved.displayName,
      role: official,
      requestedRole: saved.requestedRole,
      hubCode: saved.hubCode,
      hubName: saved.hubName,
      photoUrl: currentUser.photoURL || undefined,
      isApproved: isSuper ? true : Boolean(saved.isApproved),
      isActive: saved.isActive !== false,
      createdAt: new Date().toISOString(),
    };

    await setDoc(doc(db, 'dcc_users', currentUser.uid), profile, { merge: true });
    setUserProfile(profile);
    setCurrentHubCode(profile.hubCode);
    setCurrentHubName(profile.hubName);
    setActiveTab(getDefaultTabForRole(official));
  };

  const handleApproveUser = async (targetUid: string) => {
    await apiFetch(`/api/dcc/users/${targetUid}`, {
      method: 'PATCH',
      body: JSON.stringify({ isApproved: true, isActive: true }),
    });
    await updateDoc(doc(db, 'dcc_users', targetUid), {
      isApproved: true,
      approvedBy: userProfile?.fullName || 'Super Admin',
      approvedAt: new Date().toISOString(),
    }).catch(() => {});
  };

  // Legacy Firestore upload/task handlers (for MSLTC V5 backward compatibility)
  const handleUploadTasks = async (
    items: ParsedItem[],
    batchTitle: string,
    fileName: string,
    fileType: 'excel' | 'pdf' | 'csv' | 'clipboard'
  ) => {
    const batchId = `BATCH-${Date.now()}`;
    const batch = writeBatch(db);
    batch.set(doc(db, 'dcc_batches', batchId), {
      id: batchId,
      title: batchTitle,
      fileName,
      fileType,
      totalItems: items.length,
      uploadedBy: currentUser?.uid || 'anonymous',
      uploadedByName: userProfile?.fullName || 'Leader Hub',
      createdAt: new Date().toISOString(),
    });
    items.forEach((item, idx) => {
      const taskId = `TASK-${batchId}-${idx + 1}`;
      batch.set(doc(db, 'dcc_tasks', taskId), {
        id: taskId,
        batchId,
        batchTitle,
        sku: item.sku,
        productName: item.productName,
        category: item.category || 'Reguler',
        sloc: item.sloc,
        systemQty: item.systemQty,
        status: 'Belum',
        taStatus: 'Pending',
        createdBy: currentUser?.uid,
        createdAt: new Date().toISOString(),
      });
    });
    await batch.commit();
  };

  const handleClearAllTasks = async () => {
    const batch = writeBatch(db);
    tasks.forEach((t) => batch.delete(doc(db, 'dcc_tasks', t.id)));
    batches.forEach((b) => batch.delete(doc(db, 'dcc_batches', b.id)));
    await batch.commit();
  };

  const handleScreenTask = async (
    taskId: string,
    actualQty: number,
    variance: number,
    condition: TaskCondition,
    fisikGood: number,
    fisikBad: number,
    salesQty: number,
    slocMatchStatus: SlocMatchStatus,
    unmatchReason: string,
    expiredDate: string,
    remainingMsltcDays: number | null,
    msltcStatus: MsltcStatus,
    badStockReason: string,
    notes: string,
    evidencePhotoUrl?: string,
    workingTimestamp?: string,
    entries?: SkuBatchEntry[]
  ) => {
    const updateData: Partial<DccTask> = {
      actualQty,
      variance,
      condition,
      fisikGood,
      fisikBad,
      salesQty,
      slocMatchStatus,
      unmatchReason,
      expiredDate,
      remainingMsltcDays,
      msltcStatus,
      badStockReason,
      notes,
      evidencePhotoUrl,
      entries: entries || [],
      status: 'Sudah',
      screenedBy: currentUser?.uid,
      screenedByName: userProfile?.fullName || 'Stockkeeper',
      screenedAt: new Date().toISOString(),
      workingSavedAt: workingTimestamp || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    try {
      const geo = await requestAuditGeoLocation();
      if (geo) (updateData as any).geoCoordinates = geo;
    } catch {
      // optional
    }
    await updateDoc(doc(db, 'dcc_tasks', taskId), updateData);
  };

  const handleUpdateTaStatus = async (taskId: string, taStatus: TaStatus, taNotes?: string) => {
    await updateDoc(doc(db, 'dcc_tasks', taskId), {
      taStatus,
      taNotes: taNotes || '',
      auditedBy: currentUser?.uid,
      auditedByName: userProfile?.fullName || 'Auditor TA',
      auditedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleBatchApproveMatched = async () => {
    const batch = writeBatch(db);
    tasks
      .filter((t) => (t.slocMatchStatus === 'Match' || t.condition === 'Match') && t.status === 'Sudah' && t.variance === 0 && t.taStatus !== 'Approved')
      .forEach((t) => {
        batch.update(doc(db, 'dcc_tasks', t.id), {
          taStatus: 'Approved',
          auditedBy: currentUser?.uid,
          auditedByName: userProfile?.fullName || 'Auditor TA',
          auditedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      });
    await batch.commit();
  };

  const handleSwitchHub = async (hubCode: string, hubName: string) => {
    const res = await apiFetch<{ user: UserProfile }>('/api/dcc/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ hubCode, hubName }),
    });
    const updated = res.user;
    setCurrentHubCode(updated.hubCode || hubCode);
    setCurrentHubName(updated.hubName || hubName);
    setUserProfile((prev) => (prev ? { ...prev, ...updated, hubCode: updated.hubCode || hubCode, hubName: updated.hubName || hubName } : updated));
    if (currentUser) {
      await updateDoc(doc(db, 'dcc_users', currentUser.uid), {
        hubCode: updated.hubCode || hubCode,
        hubName: updated.hubName || hubName,
      }).catch(() => {});
    }
  };

  const handleUpdateProfile = async (payload: ProfileUpdatePayload) => {
    const res = await apiFetch<{ user: UserProfile }>('/api/dcc/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({
        fullName: payload.fullName,
        username: payload.username,
        avatarUrl: payload.avatarUrl,
        hubCode: payload.hubCode,
        hubName: payload.hubName,
        department: payload.department,
        bio: payload.bio,
        pin: payload.pin || undefined,
      }),
    });
    const updated = res.user;
    setUserProfile((prev) =>
      prev
        ? {
            ...prev,
            ...updated,
            role: normalizeRole(updated.role || prev.role, updated.email || prev.email),
            authMethod: prev.authMethod || updated.authMethod,
          }
        : updated
    );
    if (updated.hubCode) {
      setCurrentHubCode(updated.hubCode);
      setCurrentHubName(updated.hubName || payload.hubName || updated.hubCode);
    }
    if (currentUser) {
      await updateDoc(doc(db, 'dcc_users', currentUser.uid), {
        fullName: updated.fullName,
        displayName: updated.displayName || updated.fullName,
        username: updated.username || null,
        avatarUrl: updated.avatarUrl || null,
        photoUrl: updated.avatarUrl || currentUser.photoURL || null,
        hubCode: updated.hubCode,
        hubName: updated.hubName,
        department: updated.department || null,
        bio: updated.bio || null,
        ...(payload.pin ? { pin: payload.pin } : {}),
      }).catch(() => {});
    }
  };

  const handleOpenSlocGuideWithCode = (sloc?: string) => {
    if (sloc) setGuideInitialCode(sloc);
    setIsSlocGuideOpen(true);
  };

  const activeEmail = currentUser?.email || userProfile?.email || '';
  const activeUid = currentUser?.uid || userProfile?.uid || '';
  const hasAuthenticatedUser = Boolean(currentUser || userProfile);
  const officialRole: OfficialRole = normalizeRole(userProfile?.role, activeEmail);
  const isApproved = Boolean(userProfile && (userProfile.isApproved || isSuperAdmin(activeEmail)));
  const isActive = userProfile?.isActive !== false || isSuperAdmin(activeEmail);

  if (isAuthLoading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-white px-4">
        <div className="relative flex flex-col items-center">
          <div className="w-28 h-28 rounded-3xl bg-gradient-to-br from-blue-600/30 via-slate-900 to-sky-500/20 border border-blue-500/30 flex items-center justify-center p-3 mb-5 shadow-2xl shadow-blue-600/20">
            <img
              src="/assets/aistudio/airo-delivery-3d_654c5ecd.png"
              alt="Logo 3D TA HUB DCC JBG"
              className="w-full h-full object-contain drop-shadow-2xl animate-astro-float"
            />
          </div>
          <h2 className="text-lg font-extrabold tracking-tight text-white">TA HUB DCC JBG</h2>
          <p className="text-xs font-medium text-sky-300 mt-1">
            Menyiapkan Workspace Operasional & Cloud SQL...
          </p>
          <div className="w-44 h-1.5 bg-slate-800 rounded-full overflow-hidden mt-4">
            <div className="h-full w-1/2 bg-gradient-to-r from-blue-500 to-sky-400 rounded-full animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (!hasAuthenticatedUser || !userProfile || !isApproved || !isActive) {
    return (
      <AuthScreen
        currentUser={currentUser}
        userProfile={userProfile}
        onSignInGoogle={handleSignInGoogle}
        onManualLogin={handleManualLogin}
        onManualRegister={handleManualRegister}
        onRegisterProfile={handleRegisterProfile}
        onSignOut={handleSignOut}
        onRefreshStatus={async () => {
          if (currentUser) {
            await loadAuthoritativeProfile(currentUser);
          } else if (userProfile) {
            const refreshed = await apiFetch<{ user: UserProfile }>('/api/dcc/auth/me');
            setUserProfile(refreshed.user);
          }
        }}
        authNotice={authNotice}
      />
    );
  }

  // Enforce RBAC on activeTab before rendering
  const safeTab: AppNavTab = canUserAccessTab(officialRole, activeTab)
    ? activeTab
    : getDefaultTabForRole(officialRole);

  const staffDisplayName = userProfile?.fullName || currentUser?.displayName || 'Staff Hub';

  return (
    <div className={`min-h-screen ${darkMode ? 'bg-slate-950 text-slate-100' : 'bg-slate-100 text-slate-900'} flex transition-colors duration-200`}>
      <DesktopSidebar
        activeTab={safeTab}
        onSelectTab={(tab) => {
          if (canUserAccessTab(officialRole, tab)) setActiveTab(tab);
        }}
        officialRole={officialRole}
        currentHubCode={currentHubCode}
        currentHubName={currentHubName}
        showAstroMotion={showAstroMotion}
        onOpenSlocGuide={() => setIsSlocGuideOpen(true)}
        onOpenTeamRoster={() => setIsTeamRosterOpen(true)}
        onOpenGoogleWorkspace={() => setIsWorkspaceOpen(true)}
        onOpenAppSheetSync={() => setIsAppSheetSyncOpen(true)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <Header
          activeTab={safeTab}
          onSelectTab={(tab) => {
            if (canUserAccessTab(officialRole, tab)) setActiveTab(tab);
          }}
          officialRole={officialRole}
          notifications={notifications}
          onOpenNotifications={() => setIsNotificationOpen(true)}
          onOpenEmailConfig={() => setIsEmailConfigOpen(true)}
          onOpenSlocGuide={() => setIsSlocGuideOpen(true)}
          onOpenRealMeeting={() => setIsRealMeetingOpen(true)}
          onOpenTextSorter={() => setIsTextSorterOpen(true)}
          onOpenDatabaseInspector={() => setIsDatabaseInspectorOpen(true)}
          onOpenTeamRoster={() => setIsTeamRosterOpen(true)}
          onOpenAppSheetSync={() => setIsAppSheetSyncOpen(true)}
          onOpenGoogleWorkspace={() => setIsWorkspaceOpen(true)}
          onOpenProfile={() => setIsProfileOpen(true)}
          userName={staffDisplayName}
          currentUser={currentUser}
          userProfile={userProfile}
          currentHubCode={currentHubCode}
          currentHubName={currentHubName}
          showAstroMotion={showAstroMotion}
          onToggleAstroMotion={() => setShowAstroMotion((prev) => !prev)}
        />

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 pb-24 lg:pb-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={safeTab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
            >
              {(safeTab === 'dashboard' || safeTab === 'reports') && (
                <ProgressReportsView
                  hubCode={currentHubCode}
                  userRole={officialRole}
                  userName={staffDisplayName}
                />
              )}

              {safeTab === 'data_management' && (
                <DataManagementView
                  hubCode={currentHubCode}
                  userRole={officialRole}
                  onGoToMasterSku={() => setActiveTab('master_sku')}
                />
              )}

              {safeTab === 'master_sku' && (
                <MasterSkuView
                  hubCode={currentHubCode}
                  userRole={officialRole}
                  onPullSelectedToLeader={(skus) => {
                    setPreselectedPullSkus(skus);
                    if (canUserAccessTab(officialRole, 'leader_pull')) {
                      setActiveTab('leader_pull');
                    }
                  }}
                />
              )}

              {safeTab === 'leader_pull' && (
                <LeaderPullView
                  hubCode={currentHubCode}
                  preselectedSkus={preselectedPullSkus}
                  onClearPreselected={() => setPreselectedPullSkus([])}
                  onGoToMasterSku={() => setActiveTab('master_sku')}
                />
              )}

              {safeTab === 'counting' && (
                <CountingMobileView
                  hubCode={currentHubCode}
                  userRole={officialRole}
                  userName={staffDisplayName}
                  onSwitchWmsMode={(mode) => {
                    setWmsInitialMode(mode);
                    if (canUserAccessTab(officialRole, 'warehouse_ops')) {
                      setActiveTab('warehouse_ops');
                    }
                  }}
                />
              )}

              {safeTab === 'counting_history' && (
                <CountingHistoryView
                  hubCode={currentHubCode}
                  userRole={officialRole}
                  userName={staffDisplayName}
                />
              )}

              {safeTab === 'ta_audit' && (
                <TaAuditView
                  hubCode={currentHubCode}
                  userRole={officialRole}
                  userName={staffDisplayName}
                />
              )}

            {safeTab === 'jbg_chat' && (
              <JbgChatView
                hubCode={currentHubCode}
                currentUid={activeUid}
                userName={staffDisplayName}
                userRole={officialRole}
              />
            )}

            {safeTab === 'super_admin' && (
              <SuperAdminView
                hubCode={currentHubCode}
                currentUserEmail={activeEmail}
              />
            )}

            {safeTab === 'warehouse_ops' && (
              <WarehouseOpsView
                hubCode={currentHubCode}
                userRole={officialRole}
                userName={staffDisplayName}
                initialMode={wmsInitialMode}
                onSwitchToCounting={
                  canUserAccessTab(officialRole, 'counting')
                    ? () => setActiveTab('counting')
                    : undefined
                }
              />
            )}

            {safeTab === 'qr_sloc_studio' && (
              <QrSlocStudioView
                hubCode={currentHubCode}
                userName={staffDisplayName}
              />
            )}

            {safeTab === 'compliance_notes' && (
              <ComplianceNotesView
                hubCode={currentHubCode}
                currentUid={activeUid}
                userName={staffDisplayName}
                userRole={officialRole}
              />
            )}

            {safeTab === 'tutorial' && (
              <TutorialView
                userRole={officialRole}
                hubCode={currentHubCode}
                onNavigateTab={(tab) => {
                  if (canUserAccessTab(officialRole, tab)) setActiveTab(tab);
                }}
              />
            )}

            {safeTab === 'legacy_msltc' && (
              <div className="space-y-4">
                <ProjectTabs currentProject={currentProject} onSelectProject={setCurrentProject} />
                {currentProject !== 'msltc_v5' ? (
                  <ProjectSubViews
                    currentProject={currentProject}
                    userName={staffDisplayName}
                    userRole={officialRole}
                    hubCode={currentHubCode}
                    hubName={currentHubName}
                  />
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200 text-xs font-bold">
                      {(['dashboard', 'leader', 'stockkeeper', 'qa_ic', 'ta'] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setLegacyRole(r)}
                          className={`px-3 py-1.5 rounded-xl cursor-pointer ${
                            legacyRole === r ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {r.toUpperCase()}
                        </button>
                      ))}
                    </div>
                    {legacyRole === 'dashboard' && (
                      <Dashboard
                        tasks={tasks}
                        notifications={notifications}
                        onNavigateToRole={(role) => setLegacyRole(role)}
                      />
                    )}
                    {legacyRole === 'leader' && (
                      <LeaderView
                        batches={batches}
                        tasks={tasks}
                        pendingUsers={allUsers.filter((u) => !u.isApproved)}
                        onApproveUser={handleApproveUser}
                        onUploadTasks={handleUploadTasks}
                        onClearAllTasks={handleClearAllTasks}
                        userName={staffDisplayName}
                        currentHubCode={currentHubCode}
                        onOpenSlocGuide={() => setIsSlocGuideOpen(true)}
                      />
                    )}
                    {legacyRole === 'stockkeeper' && (
                      <StockkeeperView
                        tasks={tasks}
                        onScreenTask={handleScreenTask}
                        userName={staffDisplayName}
                        onOpenSlocGuide={handleOpenSlocGuideWithCode}
                      />
                    )}
                    {legacyRole === 'qa_ic' && (
                      <QaIcView
                        tasks={tasks}
                        onOpenSlocGuide={handleOpenSlocGuideWithCode}
                        userName={staffDisplayName}
                      />
                    )}
                    {legacyRole === 'ta' && (
                      <TaView
                        tasks={tasks}
                        onUpdateTaStatus={handleUpdateTaStatus}
                        onBatchApproveMatched={handleBatchApproveMatched}
                        userName={staffDisplayName}
                        onOpenSlocGuide={handleOpenSlocGuideWithCode}
                      />
                    )}
                  </div>
                )}
              </div>
            )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Supporting Modals */}
      <ProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        userProfile={userProfile}
        currentUser={currentUser}
        currentHubCode={currentHubCode}
        onSwitchHub={handleSwitchHub}
        onUpdateProfile={handleUpdateProfile}
        onSignOut={handleSignOut}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode(!darkMode)}
      />

      <NotificationModal
        isOpen={isNotificationOpen}
        onClose={() => setIsNotificationOpen(false)}
        notifications={notifications}
        onMarkAllAsRead={async () => {
          const b = writeBatch(db);
          notifications.filter((n) => !n.read).forEach((n) => b.update(doc(db, 'dcc_notifications', n.id), { read: true }));
          await b.commit().catch(() => {});
        }}
        onClearNotifications={async () => {
          const b = writeBatch(db);
          notifications.forEach((n) => b.delete(doc(db, 'dcc_notifications', n.id)));
          await b.commit().catch(() => {});
        }}
      />

      <EmailConfigModal
        isOpen={isEmailConfigOpen}
        onClose={() => setIsEmailConfigOpen(false)}
        settings={emailSettings}
        onSaveSettings={async (s) => {
          setEmailSettings(s);
          await setDoc(doc(db, 'dcc_settings', 'email_config'), s).catch(() => {});
        }}
        logs={emailLogs}
        onSendTestEmail={async (recipient) => {
          setEmailLogs((prev) => [
            {
              id: `LOG-${Date.now()}`,
              recipient,
              subject: `[TEST] Notifikasi TA HUB DCC ${currentHubCode}`,
              body: `Simulasi log email untuk ${recipient}.`,
              timestamp: new Date().toLocaleString('id-ID'),
              status: 'Sent',
              type: 'Manual Report',
            },
            ...prev,
          ]);
        }}
      />

      <SlocGuideModal
        isOpen={isSlocGuideOpen}
        onClose={() => setIsSlocGuideOpen(false)}
        initialCode={guideInitialCode}
      />

      <SmartTextSorterModal
        isOpen={isTextSorterOpen}
        onClose={() => setIsTextSorterOpen(false)}
        onApplyParsedTasks={async (items, batchTitle) => {
          await handleUploadTasks(items, batchTitle, 'Spreadsheet_Clipboard_AutoSort.tsv', 'clipboard');
        }}
        userName={staffDisplayName}
      />

      <DatabaseInspectorModal
        isOpen={isDatabaseInspectorOpen}
        onClose={() => setIsDatabaseInspectorOpen(false)}
        tasks={tasks}
        users={allUsers}
        batches={batches}
        notifications={notifications}
        isOnline={isOnline}
      />

      <RealMeetingModal
        isOpen={isRealMeetingOpen}
        onClose={() => setIsRealMeetingOpen(false)}
        currentUser={currentUser}
        userProfile={userProfile}
        hubCode={currentHubCode}
        hubName={currentHubName}
      />

      <TeamRosterModal
        isOpen={isTeamRosterOpen}
        onClose={() => setIsTeamRosterOpen(false)}
        users={allUsers}
        currentHubCode={currentHubCode}
        currentUserRole={userProfile?.role}
        currentUserId={currentUser?.uid}
        onUpdateUserRoleLocally={(uid, newRole) => {
          setAllUsers((prev) => prev.map((u) => (u.uid === uid ? { ...u, role: newRole } : u)));
          if (userProfile && userProfile.uid === uid) {
            setUserProfile({ ...userProfile, role: newRole });
          }
        }}
      />

      <AppSheetSyncModal
        isOpen={isAppSheetSyncOpen}
        onClose={() => setIsAppSheetSyncOpen(false)}
        tasks={tasks}
        hubCode={currentHubCode}
      />

      <GoogleWorkspaceModal
        isOpen={isWorkspaceOpen}
        onClose={() => setIsWorkspaceOpen(false)}
        tasks={tasks}
        currentUser={currentUser}
        currentHubCode={currentHubCode}
      />

      <AuthOnboardingModal
        isOpen={Boolean(currentUser && !userProfile)}
        currentUser={currentUser}
        onCompleteOnboarding={(profile) => {
          setUserProfile(profile);
          if (profile.hubCode) {
            setCurrentHubCode(profile.hubCode);
            setCurrentHubName(profile.hubName || profile.hubCode);
          }
          setActiveTab(getDefaultTabForRole(normalizeRole(profile.role, activeEmail)));
        }}
      />
      <PresenceNotificationBar
        activeTab={safeTab}
        hubCode={currentHubCode}
        userRole={officialRole}
        currentUid={activeUid}
        onNavigateTab={(tab) => {
          if (canUserAccessTab(officialRole, tab)) setActiveTab(tab);
        }}
      />
    </div>
  );
}
