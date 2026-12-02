import React, { useState, useEffect } from 'react';
import {
  ShieldAlert,
  Users,
  Activity,
  Code2,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Copy,
  Download,
  Check,
  CalendarClock,
  Trash2,
  Save,
  AlertTriangle,
  Megaphone,
  Upload,
  Sparkles,
  Send,
} from 'lucide-react';
import {
  ActivityLogRecord,
  DccResetConfigRecord,
  DccResetLogRecord,
  OfficialRole,
  SyncQueueRecord,
  SystemBroadcastRecord,
  UserProfile,
} from '../types';
import { apiFetch } from '../utils/dccApi';
import { ASTRO_HUBS, isSuperAdmin } from '../utils/astroHubs';
import { OFFICIAL_ROLES } from '../utils/rolePermissions';
import { formatWibTimestamp } from '../utils/appsheetSync';

interface SuperAdminViewProps {
  hubCode: string;
  currentUserEmail?: string | null;
}

const APPS_SCRIPT_CODE_GS = `/**
 * TA HUB DCC JBG — GOOGLE APPS SCRIPT SYNC & AUTOMATION (Code.gs)
 * Hub: JBG (Jombang) | Timezone: Asia/Jakarta
 */
const TZ = 'Asia/Jakarta';
const HUB_DEFAULT = 'JBG';

function makeStockKey(hub, sku, sloc) {
  return [
    String(hub || HUB_DEFAULT).trim().toUpperCase(),
    String(sku || '').trim().toUpperCase(),
    String(sloc || 'UNASSIGNED').trim().toUpperCase(),
  ].join('::');
}

function normalizeDCCDate(val) {
  if (!val) return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  if (Object.prototype.toString.call(val) === '[object Date]') {
    return Utilities.formatDate(val, TZ, 'yyyy-MM-dd');
  }
  return String(val).slice(0, 10);
}

function setupDCC() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheets = {
    SKU_MASTER: ['StockKey','SKU','Product_Name','Product_Type','Category_L1','Category_L2','HUB','SLOC','System_Stock','Available_System','Inventory_Status','Frequency','Is_Active','Updated_At'],
    DCC_ASSIGNMENTS: ['AssignmentID','StockKey','SKU','Product_Name','Product_Type','HUB','SLOC','System_Stock','Available_System','MP_Role','PIC_Name','PIC_Email','Leader_Name','DCC_Date','Target_Date','Frequency','Period','Priority','Status','Requires_TA_Gate','TA_Gate_Status','Is_Recount','Parent_AssignmentID','Updated_At'],
    COUNTING_TRANSACTIONS: ['CountingID','AssignmentID','StockKey','SKU','HUB','Fisik_Good','Fisik_Bad','Sales_Qty','Total_Fisik','System_Stock','Available_System','Variance','Result','SLOC_System','SLOC_Actual','SLOC_Match','Unmatch_Reason','Batch_Code','Expired_Date','WMS_Context','WMS_Min_Days','MSLTC_Status','GeoLocation_GPS','Remarks','Evidence_URL','Is_Draft','Version_No','Counted_By_Email','Submitted_At'],
    TA_AUDITS: ['AuditID','CountingID','AssignmentID','StockKey','SKU','HUB','SLOC','Auditor_Name','System_Stock','Available_System','Physical_Result','Variance','Audit_Result','Match_Status','Validation_Status','Audit_Notes','Version_No','Created_At'],
    WAREHOUSE_SCANS: ['ScanID','HUB','Scan_Mode','SKU','Product_Name','Product_Type','SLOC_From','SLOC_To','Qty','Expired_Date','Remaining_Days','Min_Days_Required','Shelf_Life_Decision','Operator_Name','GeoLocation_GPS','Notes','Created_At'],
    DCC_PROGRESS: ['Hub_Code','Metric_Date','Total_Master_SKUs','Unique_SKU_Counted','Total_Counting_Tx','Recount_Tx','Coverage_Pct','Cleared_Count','Not_Cleared_Count','Updated_At'],
    DCC_LOGS: ['Timestamp_WIB','Actor','Action','Entity_Type','Entity_ID','Status','Details']
  };
  Object.keys(sheets).forEach(function(name) {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) sh.appendRow(sheets[name]);
  });
  logDCC('SYSTEM', 'SETUP_DCC', 'Spreadsheet', ss.getId(), 'SUCCESS', 'All TA HUB DCC JBG tabs verified.');
}

function refreshStocklist(rows) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName('SKU_MASTER');
  const map = {};
  (rows || []).forEach(function(r) {
    const key = makeStockKey(r.hubCode || HUB_DEFAULT, r.sku, r.sloc);
    map[key] = [key, r.sku, r.productName, r.productType, r.categoryL1 || '', r.categoryL2 || '', r.hubCode || HUB_DEFAULT, r.sloc, Number(r.systemStock)||0, Number(r.availableSystem)||0, r.inventoryStatus || 'Active', r.frequency || 'Weekly', true, Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss')];
  });
  const values = Object.values(map);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();
  if (values.length > 0) sh.getRange(2, 1, values.length, values[0].length).setValues(values);
  logDCC('SYNC', 'REFRESH_STOCKLIST', 'SKU_MASTER', HUB_DEFAULT, 'SUCCESS', 'Upserted ' + values.length + ' StockKeys.');
}

function leaderPullDCC(asg) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('DCC_ASSIGNMENTS');
  sh.appendRow([asg.assignmentId, asg.stockKey, asg.sku, asg.productName, asg.productType, asg.hubCode, asg.sloc, asg.systemStock, asg.availableSystem, asg.mpRole, asg.picName, asg.picEmail, asg.leaderName, normalizeDCCDate(asg.dccDate), normalizeDCCDate(asg.targetDate), asg.frequency, asg.period, asg.priority, asg.status, asg.requiresTaGate, asg.taGateStatus, asg.isRecount, asg.parentAssignmentId || '', Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss')]);
}

function submitCounting(tx) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('COUNTING_TRANSACTIONS');
  const totalFisik = (Number(tx.fisikGood)||0) + (Number(tx.fisikBad)||0) + (Number(tx.salesQty)||0);
  const variance = totalFisik - (Number(tx.availableSystem)||0);
  const result = tx.isDraft ? 'PENDING' : (variance === 0 && tx.slocMatchStatus === 'Match' ? 'MATCH' : 'UNMATCH');
  sh.appendRow([tx.countingId, tx.assignmentId, tx.stockKey, tx.sku, tx.hubCode, tx.fisikGood, tx.fisikBad, tx.salesQty, totalFisik, tx.systemStock, tx.availableSystem, variance, result, tx.slocSystem, tx.slocActual, tx.slocMatchStatus, tx.unmatchReason || '', tx.batchCode || '', tx.expiredDate || '', tx.wmsContext || 'GENERAL', tx.wmsMinDays || 30, tx.msltcStatus || 'SKU Aman', tx.geoLocation || '', tx.remarks || '', tx.evidenceUrl || '', tx.isDraft, tx.versionNo || 1, tx.countedByEmail || '', Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss')]);
}

function classifyAudit(aud) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('TA_AUDITS');
  sh.appendRow([aud.auditId, aud.countingId, aud.assignmentId, aud.stockKey, aud.sku, aud.hubCode, aud.sloc, aud.auditorName, aud.systemStock, aud.availableSystem, aud.physicalResult, aud.variance, aud.auditResult, aud.matchStatus, aud.validationStatus, aud.auditNotes || '', aud.versionNo || 1, Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss')]);
}

function logWarehouseScan(scan) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('WAREHOUSE_SCANS');
  if (!sh) return;
  sh.appendRow([scan.scanId, scan.hubCode || HUB_DEFAULT, scan.scanMode, scan.sku, scan.productName, scan.productType, scan.slocFrom || '', scan.slocTo || '', Number(scan.qty)||1, scan.expiredDate || '', scan.remainingDays || '', scan.wmsMinDaysRequired || '', scan.shelfLifeDecision || '', scan.scannedByName || '', scan.geoLocation || '', scan.notes || '', Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss')]);
}

function refreshDCCProgress(summary) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('DCC_PROGRESS');
  sh.appendRow([summary.hubCode || HUB_DEFAULT, normalizeDCCDate(new Date()), summary.totalMasterSkus, summary.uniqueSkuCounted, summary.totalCountingTransactions, summary.recountTransactions, summary.coveragePct, summary.clearedCount, summary.notClearedCount, Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss')]);
}

function logDCC(actor, action, entityType, entityId, status, details) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('DCC_LOGS');
  if (sh) sh.appendRow([Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'), actor, action, entityType, entityId, status, details]);
}

function doPost(e) {
  const body = JSON.parse(e.postData.contents || '{}');
  if (body.action === 'setupDCC') setupDCC();
  else if (body.action === 'refreshStocklist') refreshStocklist(body.items);
  else if (body.action === 'leaderPullDCC') leaderPullDCC(body.assignment);
  else if (body.action === 'submitCounting') submitCounting(body.transaction);
  else if (body.action === 'classifyAudit') classifyAudit(body.audit);
  else if (body.action === 'logWarehouseScan') logWarehouseScan(body.scan);
  else if (body.action === 'refreshDCCProgress') refreshDCCProgress(body.summary);
  return ContentService.createTextOutput(JSON.stringify({ ok: true, timestampWIB: Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss') })).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ service: 'TA HUB DCC JBG Sync Bridge', timezone: TZ })).setMimeType(ContentService.MimeType.JSON);
}`;

const APPSHEET_SPEC = `# APPSHEET SECURITY FILTERS, SLICES & FORMULAS (TA HUB DCC JBG)
# Role "ta_mobile" di UI = Technical Audit Hub JBG

1. SECURITY FILTERS (Per Tabel via USEREMAIL())
- DCC_ASSIGNMENTS Security Filter:
  OR(
    IN(LOOKUP(USEREMAIL(), "USERS", "Email", "Role"), {"super_admin","ta_leader","ta_mobile","leader_hub"}),
    AND(
      [PIC_Email] = USEREMAIL(),
      IF(
        LOOKUP(USEREMAIL(), "USERS", "Email", "Role") = "ic",
        [Product_Type] = "DRY",
        IN([Product_Type], {"FRESH","FROZEN","CHILLER"})
      )
    )
  )

- COUNTING_TRANSACTIONS Security Filter:
  OR(
    IN(LOOKUP(USEREMAIL(), "USERS", "Email", "Role"), {"super_admin","ta_leader","ta_mobile","leader_hub"}),
    [Counted_By_Email] = USEREMAIL()
  )

- WAREHOUSE_SCANS (Scan Inbound / Putaway / Replenish — Terpisah dari Counting):
  ISNOTBLANK([SKU])

2. SLICES OPERASIONAL
- SL_IC_ASSIGNED: AND([MP_Role] = "ic", [Product_Type] = "DRY", IN([Status], {"ASSIGNED","IN_PROGRESS","RECOUNT_REQUESTED"}))
- SL_QA_ASSIGNED: AND([MP_Role] = "qa", IN([Product_Type], {"FRESH","FROZEN","CHILLER"}), IN([Status], {"ASSIGNED","IN_PROGRESS","RECOUNT_REQUESTED"}))
- SL_TA_AUDIT_QUEUE: AND([Is_Draft] = FALSE, ISBLANK(SELECT(TA_AUDITS[AuditID], [CountingID] = [_THISROW].[CountingID])))
- SL_RECOUNT_OPEN: [Status] = "RECOUNT_REQUESTED"
- SL_WMS_INBOUND_HOLD: AND([Scan_Mode] = "INBOUND", CONTAINS([Shelf_Life_Decision], "Hold"))

3. APPSHEET FORMULAS (MATCHING POSTGRESQL & SHEETS)
- StockKey (Initial Value): UPPER([HUB]) & "::" & UPPER([SKU]) & "::" & UPPER([SLOC])
- Total_Fisik (App Formula): [Fisik_Good] + [Fisik_Bad] + [Sales_Qty]
- Variance (App Formula): [Total_Fisik] - [Available_System]
- Result (App Formula): IF([Is_Draft] = TRUE, "PENDING", IF(AND([Variance] = 0, [SLOC_Match] = "Match"), "MATCH", "UNMATCH"))
- WMS_Shelf_Life (Virtual Column):
  IF(
    [WMS_Context] = "INBOUND_WMS",
    IF(([Expired_Date] - TODAY()) >= IF([Product_Type]="DRY", 90, 30), "AMAN_INBOUND", "HOLD_OR_REJECT"),
    IF(([Expired_Date] - TODAY()) >= 14, "AMAN_SALES", "NEAR_ED_KRITIS")
  )
- Editable_If (Counting Columns): NOT(IN([AssignmentID].[Status], {"COMPLETED","CANCELLED"}))`;

export const SuperAdminView: React.FC<SuperAdminViewProps> = ({
  hubCode,
  currentUserEmail,
}) => {
  const [subTab, setSubTab] = useState<'users' | 'monitoring' | 'reset' | 'broadcasts' | 'blueprint'>('users');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [queueRows, setQueueRows] = useState<SyncQueueRecord[]>([]);
  const [logRows, setLogRows] = useState<ActivityLogRecord[]>([]);
  const [broadcasts, setBroadcasts] = useState<SystemBroadcastRecord[]>([]);
  const [brdCategory, setBrdCategory] = useState<'UPDATE_WEB' | 'KENDALA' | 'PENGUMUMAN'>('UPDATE_WEB');
  const [brdTitle, setBrdTitle] = useState('');
  const [brdMessage, setBrdMessage] = useState('');
  const [brdPrompt, setBrdPrompt] = useState('');
  const [brdSeverity, setBrdSeverity] = useState<'INFO' | 'WARNING' | 'CRITICAL'>('INFO');
  const [brdFileName, setBrdFileName] = useState('');
  const [brdFileDataUrl, setBrdFileDataUrl] = useState('');
  const [brdUseAi, setBrdUseAi] = useState(true);
  const [sendingBrd, setSendingBrd] = useState(false);
  const [resetConfig, setResetConfig] = useState<DccResetConfigRecord>({
    hubCode: hubCode || 'JBG',
    resetFrequency: 'MANUAL',
    resetTimeWib: '00:00',
    resetDayOfWeek: 1,
    scheduledAtWib: '',
    resetScope: 'ASSIGNMENTS_AND_COUNTING',
    autoResetEnabled: false,
  });
  const [resetLogs, setResetLogs] = useState<DccResetLogRecord[]>([]);
  const [manualResetScope, setManualResetScope] = useState<DccResetConfigRecord['resetScope']>('ASSIGNMENTS_AND_COUNTING');
  const [cutoffBeforeWib, setCutoffBeforeWib] = useState('');
  const [resetReason, setResetReason] = useState('');
  const [savingResetCfg, setSavingResetCfg] = useState(false);
  const [executingReset, setExecutingReset] = useState(false);

  const [loading, setLoading] = useState(false);
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadUsersAndMonitoring = async () => {
    setLoading(true);
    try {
      const [uRes, monRes, rstRes, brdRes] = await Promise.all([
        apiFetch<{ users: UserProfile[] }>('/api/dcc/users'),
        apiFetch<{ queueRows: SyncQueueRecord[]; logRows: ActivityLogRecord[] }>('/api/dcc/monitoring').catch(() => ({
          queueRows: [],
          logRows: [],
        })),
        apiFetch<{ config: DccResetConfigRecord; logs: DccResetLogRecord[] }>(
          `/api/dcc/reset-config?hubCode=${hubCode || 'JBG'}`
        ).catch(() => null),
        apiFetch<{ broadcasts: SystemBroadcastRecord[] }>(
          `/api/dcc/broadcasts?hubCode=${hubCode || 'JBG'}`
        ).catch(() => ({ broadcasts: [] })),
      ]);
      setUsers(uRes.users || []);
      setQueueRows(monRes.queueRows || []);
      setLogRows(monRes.logRows || []);
      setBroadcasts(brdRes.broadcasts || []);
      if (rstRes?.config) {
        setResetConfig({
          ...rstRes.config,
          scheduledAtWib: rstRes.config.scheduledAtWib || '',
        });
      }
      if (rstRes?.logs) setResetLogs(rstRes.logs);
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal memuat data admin.' });
    } finally {
      setLoading(false);
    }
  };

  const handleBroadcastFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBrdFileName(file.name);
    if (file.type.startsWith('text/') || /\.(txt|md|json|csv|log)$/i.test(file.name)) {
      const tr = new FileReader();
      tr.onload = (ev) => {
        const txt = String(ev.target?.result || '').slice(0, 3500);
        if (txt) setBrdPrompt(txt);
      };
      tr.readAsText(file);
    }
    const dr = new FileReader();
    dr.onload = (ev) => {
      const r = String(ev.target?.result || '');
      if (r.length <= 900_000) setBrdFileDataUrl(r);
    };
    dr.readAsDataURL(file);
  };

  const handleCreateBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brdTitle.trim() || !brdMessage.trim()) return;
    setSendingBrd(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ broadcast: SystemBroadcastRecord }>('/api/dcc/broadcasts', {
        method: 'POST',
        body: JSON.stringify({
          hubCode: hubCode || 'JBG',
          category: brdCategory,
          title: brdTitle.trim(),
          message: brdMessage.trim(),
          severity: brdSeverity,
          attachmentName: brdFileName || undefined,
          attachmentDataUrl: brdFileDataUrl || undefined,
          promptCommand: brdPrompt.trim() || undefined,
          summarizeWithAi: brdUseAi,
          isPinned: brdSeverity === 'CRITICAL',
        }),
      });
      setBroadcasts((prev) => [res.broadcast, ...prev]);
      setBrdTitle('');
      setBrdMessage('');
      setBrdPrompt('');
      setBrdFileName('');
      setBrdFileDataUrl('');
      setNotice({ type: 'success', text: `Broadcast ${res.broadcast.broadcastId} berhasil dikirim ke seluruh user!` });
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal mengirim broadcast.' });
    } finally {
      setSendingBrd(false);
    }
  };

  const handleDeleteBroadcast = async (broadcastId: string) => {
    try {
      await apiFetch(`/api/dcc/broadcasts/${encodeURIComponent(broadcastId)}`, { method: 'DELETE' });
      setBroadcasts((prev) => prev.filter((b) => b.broadcastId !== broadcastId));
      setNotice({ type: 'success', text: `Broadcast ${broadcastId} dihapus.` });
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    }
  };

  useEffect(() => {
    loadUsersAndMonitoring();
  }, [hubCode]);

  const handleSaveResetConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingResetCfg(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ config: DccResetConfigRecord }>('/api/dcc/reset-config', {
        method: 'PUT',
        body: JSON.stringify({
          hubCode: hubCode || 'JBG',
          resetFrequency: resetConfig.resetFrequency,
          resetTimeWib: resetConfig.resetTimeWib,
          resetDayOfWeek: resetConfig.resetDayOfWeek ?? 1,
          scheduledAtWib: resetConfig.scheduledAtWib || null,
          resetScope: resetConfig.resetScope,
          autoResetEnabled: resetConfig.autoResetEnabled,
        }),
      });
      setResetConfig(res.config);
      setNotice({
        type: 'success',
        text: `Jadwal Reset WIB tersimpan (${res.config.resetFrequency} @ ${res.config.resetTimeWib} WIB).`,
      });
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal menyimpan jadwal reset.' });
    } finally {
      setSavingResetCfg(false);
    }
  };

  const handleExecuteManualReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetReason.trim()) {
      setNotice({ type: 'error', text: 'Wajib isi alasan reset operasional sebelum mengeksekusi reset.' });
      return;
    }
    setExecutingReset(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ log: DccResetLogRecord }>('/api/dcc/reset-execute', {
        method: 'POST',
        body: JSON.stringify({
          hubCode: hubCode || 'JBG',
          scope: manualResetScope,
          cutoffBeforeWib: cutoffBeforeWib || null,
          reason: resetReason.trim(),
        }),
      });
      setResetReason('');
      setNotice({
        type: 'success',
        text: `Reset ${res.log.resetId} selesai (${res.log.scope}): ${res.log.affectedAssignments} assignment, ${res.log.affectedCountings} counting, ${res.log.affectedAudits} audit, ${res.log.affectedSkus} SKU terdampak.`,
      });
      await loadUsersAndMonitoring();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal mengeksekusi reset.' });
    } finally {
      setExecutingReset(false);
    }
  };

  const handlePatchUser = async (
    targetUid: string,
    payload: { role?: OfficialRole; isApproved?: boolean; isActive?: boolean; hubCode?: string; hubName?: string }
  ) => {
    setUpdatingUid(targetUid);
    setNotice(null);
    try {
      await apiFetch(`/api/dcc/users/${targetUid}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setNotice({ type: 'success', text: 'Perubahan user & RBAC berhasil disimpan di PostgreSQL.' });
      await loadUsersAndMonitoring();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleCopy = async (text: string, key: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleDownloadCodeGs = () => {
    const blob = new Blob([APPS_SCRIPT_CODE_GS], { type: 'text/javascript;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'TA_HUB_DCC_JBG_Code.gs';
    a.click();
    URL.revokeObjectURL(url);
  };

  const pendingApprovals = users.filter((u) => !u.isApproved);

  return (
    <div className="space-y-5 text-slate-900">
      {/* Header */}
      <div className="bg-slate-900 rounded-3xl p-5 sm:p-6 text-white border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs text-purple-300 font-semibold">
            SUPER ADMIN CONSOLE · HUB {hubCode} · {currentUserEmail}
          </div>
          <h2 className="text-xl sm:text-2xl font-bold mt-1 flex items-center gap-2">
            <ShieldAlert className="w-6 h-6 text-purple-400" />
            <span>Manajemen User, Approval RBAC, Sync &amp; Blueprint AppSheet</span>
          </h2>
          <p className="text-xs text-slate-300 mt-1">
            Approval registrasi staff baru, pemetaan 6 role resmi, monitoring sync queue, dan export Google Apps Script Code.gs.
          </p>
        </div>

        <button
          type="button"
          onClick={loadUsersAndMonitoring}
          className="px-4 py-2.5 bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold rounded-xl flex items-center gap-2 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Console</span>
        </button>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-medium flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{notice.text}</span>
        </div>
      )}

      {/* Sub-Navigation */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-slate-200 rounded-2xl w-fit text-xs font-bold">
        <button
          type="button"
          onClick={() => setSubTab('users')}
          className={`px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer ${
            subTab === 'users' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Users &amp; Approval ({pendingApprovals.length} Pending)</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('monitoring')}
          className={`px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer ${
            subTab === 'monitoring' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Activity className="w-4 h-4" />
          <span>Sync Queue &amp; Activity Logs</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('reset')}
          className={`px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer ${
            subTab === 'reset' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <CalendarClock className="w-4 h-4" />
          <span>Reset Data &amp; Jadwal (WIB)</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('broadcasts')}
          className={`px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer ${
            subTab === 'broadcasts' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Megaphone className="w-4 h-4" />
          <span>Update Web &amp; Kendala ({broadcasts.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('blueprint')}
          className={`px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer ${
            subTab === 'blueprint' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Code2 className="w-4 h-4" />
          <span>Apps Script &amp; AppSheet Blueprint</span>
        </button>
      </div>

      {/* Tab 1: Users & Role Management */}
      {subTab === 'users' && (
        <div className="space-y-4">
          {pendingApprovals.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 space-y-3">
              <h3 className="font-bold text-sm text-amber-950">
                Antrean Persetujuan Akun Baru ({pendingApprovals.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {pendingApprovals.map((u) => (
                  <div key={u.uid} className="bg-white p-3.5 rounded-xl border border-amber-200 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{u.fullName}</div>
                      <div className="text-slate-500 truncate">{u.email}</div>
                      <div className="text-amber-800 font-semibold mt-0.5">
                        Pengajuan Role: {String(u.requestedRole || u.role).toUpperCase()} · Hub {u.hubCode}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={updatingUid === u.uid}
                      onClick={() => handlePatchUser(u.uid, { isApproved: true, isActive: true })}
                      className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl shrink-0 cursor-pointer"
                    >
                      Approve User
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900 text-slate-200 font-bold text-[11px] uppercase">
                  <tr>
                    <th className="p-3">Staff &amp; Email</th>
                    <th className="p-3">Role Resmi (RBAC)</th>
                    <th className="p-3">Hub Aktif</th>
                    <th className="p-3">Approval</th>
                    <th className="p-3">Status Aktif</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => {
                    const superProtect = isSuperAdmin(u.email);
                    return (
                      <tr key={u.uid} className="hover:bg-slate-50">
                        <td className="p-3">
                          <div className="font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                            <span>{u.fullName}</span>
                            {u.username && (
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                                @{u.username}
                              </span>
                            )}
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                                u.authMethod === 'MANUAL'
                                  ? 'bg-indigo-100 text-indigo-800'
                                  : 'bg-sky-100 text-sky-800'
                              }`}
                            >
                              {u.authMethod || 'GOOGLE'}
                            </span>
                          </div>
                          <div className="text-slate-500">{u.email}</div>
                        </td>
                        <td className="p-3">
                          <select
                            value={u.role}
                            disabled={updatingUid === u.uid || superProtect}
                            onChange={(e) => handlePatchUser(u.uid, { role: e.target.value as OfficialRole })}
                            className="px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-800 disabled:opacity-60"
                          >
                            {Object.values(OFFICIAL_ROLES).map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-3">
                          <select
                            value={u.hubCode || 'JBG'}
                            disabled={updatingUid === u.uid}
                            onChange={(e) => {
                              const hub = ASTRO_HUBS.find((h) => h.code === e.target.value);
                              handlePatchUser(u.uid, {
                                hubCode: e.target.value,
                                hubName: hub?.name || e.target.value,
                              });
                            }}
                            className="px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
                          >
                            {ASTRO_HUBS.map((h) => (
                              <option key={h.code} value={h.code}>
                                [{h.code}] {h.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-3">
                          {u.isApproved ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                              <CheckCircle2 className="w-4 h-4" />
                              Approved
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={updatingUid === u.uid}
                              onClick={() => handlePatchUser(u.uid, { isApproved: true })}
                              className="px-2.5 py-1 bg-emerald-600 text-white font-bold rounded-lg cursor-pointer"
                            >
                              Approve
                            </button>
                          )}
                        </td>
                        <td className="p-3">
                          {superProtect ? (
                            <span className="text-purple-700 font-bold">Protected Master</span>
                          ) : (
                            <button
                              type="button"
                              disabled={updatingUid === u.uid}
                              onClick={() => handlePatchUser(u.uid, { isActive: u.isActive === false })}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                                u.isActive !== false
                                  ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                  : 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                              }`}
                            >
                              {u.isActive !== false ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Aktif
                                </>
                              ) : (
                                <>
                                  <XCircle className="w-3.5 h-3.5" /> Nonaktif
                                </>
                              )}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Monitoring Sync Queue & Activity Logs */}
      {subTab === 'monitoring' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <h3 className="font-bold text-sm">Sync Queue (AppSheet / Sheets Outbox) — {queueRows.length}</h3>
            <div className="max-h-96 overflow-y-auto space-y-2 text-xs">
              {queueRows.length === 0 ? (
                <p className="text-slate-500 py-6 text-center">Antrean sync kosong.</p>
              ) : (
                queueRows.map((q) => (
                  <div key={q.idempotencyKey} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="flex items-center justify-between font-bold">
                      <span className="font-mono text-blue-700">{q.entityType} · {q.entityId}</span>
                      <span>{q.status}</span>
                    </div>
                    <div className="text-slate-500 mt-1">Target: {q.targetSystem} · Retry: {q.retryCount}</div>
                    {q.errorMessage && <div className="text-rose-700 mt-1">{q.errorMessage}</div>}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <h3 className="font-bold text-sm">Activity &amp; Error Audit Trail — {logRows.length}</h3>
            <div className="max-h-96 overflow-y-auto space-y-2 text-xs">
              {logRows.length === 0 ? (
                <p className="text-slate-500 py-6 text-center">Belum ada log aktivitas.</p>
              ) : (
                logRows.map((l, idx) => (
                  <div key={l.id || idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="flex items-center justify-between font-bold">
                      <span>{l.action}</span>
                      <span
                        className={
                          l.status === 'ERROR'
                            ? 'text-rose-700'
                            : l.status === 'WARNING'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }
                      >
                        {l.status}
                      </span>
                    </div>
                    <div className="text-slate-700 mt-0.5">{l.details}</div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      {l.actorName || 'System'} · {l.createdAt ? formatWibTimestamp(l.createdAt) : ''}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Configurable Data Reset & WIB Scheduler */}
      {subTab === 'reset' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Scheduled Reset Form (WIB) */}
            <form onSubmit={handleSaveResetConfig} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <CalendarClock className="w-4 h-4 text-blue-600" />
                    <span>Jadwal Reset Otomatis (WIB / Asia Jakarta)</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Atur kapan &amp; jam berapa data Hub {hubCode} direset otomatis oleh server.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={resetConfig.autoResetEnabled}
                    onChange={(e) => setResetConfig((prev) => ({ ...prev, autoResetEnabled: e.target.checked }))}
                    className="accent-blue-600 w-4 h-4"
                  />
                  <span>Aktifkan Auto-Reset</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Frekuensi Jadwal</label>
                  <select
                    value={resetConfig.resetFrequency}
                    onChange={(e) =>
                      setResetConfig((prev) => ({
                        ...prev,
                        resetFrequency: e.target.value as DccResetConfigRecord['resetFrequency'],
                      }))
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
                  >
                    <option value="MANUAL">Manual Saja</option>
                    <option value="DAILY">Harian (Setiap Hari Jam WIB)</option>
                    <option value="WEEKLY">Mingguan (Hari &amp; Jam WIB)</option>
                    <option value="MONTHLY">Bulanan (Tanggal 1 Jam WIB)</option>
                    <option value="CUSTOM_DATETIME">Tanggal &amp; Jam Spesifik (WIB)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Jam Eksekusi (WIB)</label>
                  <input
                    type="time"
                    value={resetConfig.resetTimeWib}
                    onChange={(e) => setResetConfig((prev) => ({ ...prev, resetTimeWib: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold"
                  />
                </div>

                {resetConfig.resetFrequency === 'WEEKLY' && (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Hari (Untuk Mingguan)</label>
                    <select
                      value={resetConfig.resetDayOfWeek ?? 1}
                      onChange={(e) =>
                        setResetConfig((prev) => ({ ...prev, resetDayOfWeek: Number(e.target.value) }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
                    >
                      <option value={1}>Senin</option>
                      <option value={2}>Selasa</option>
                      <option value={3}>Rabu</option>
                      <option value={4}>Kamis</option>
                      <option value={5}>Jumat</option>
                      <option value={6}>Sabtu</option>
                      <option value={0}>Minggu</option>
                    </select>
                  </div>
                )}

                {resetConfig.resetFrequency === 'CUSTOM_DATETIME' && (
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-slate-700 mb-1">Tanggal &amp; Jam Spesifik (WIB)</label>
                    <input
                      type="datetime-local"
                      value={(resetConfig.scheduledAtWib || '').slice(0, 16)}
                      onChange={(e) => setResetConfig((prev) => ({ ...prev, scheduledAtWib: e.target.value }))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                    />
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">Cakupan Reset Otomatis</label>
                  <select
                    value={resetConfig.resetScope}
                    onChange={(e) =>
                      setResetConfig((prev) => ({
                        ...prev,
                        resetScope: e.target.value as DccResetConfigRecord['resetScope'],
                      }))
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
                  >
                    <option value="ASSIGNMENTS_ONLY">Hanya Leader Pull Assignments</option>
                    <option value="ASSIGNMENTS_AND_COUNTING">Assignments + Counting + TA Audit</option>
                    <option value="MASTER_SKU_ONLY">Hanya Master SKU</option>
                    <option value="ALL_OPERATIONAL">Semua Data Operasional (Master + Assignments + Counting + Audit)</option>
                  </select>
                </div>
              </div>

              {resetConfig.nextScheduledResetAt && (
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 font-mono text-[11px]">
                  Jadwal Reset Berikutnya: <strong>{formatWibTimestamp(resetConfig.nextScheduledResetAt)}</strong>
                </div>
              )}

              <button
                type="submit"
                disabled={savingResetCfg}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{savingResetCfg ? 'Menyimpan Jadwal...' : 'Simpan Pengaturan Jadwal Reset (WIB)'}</span>
              </button>
            </form>

            {/* Manual Immediate Reset with Optional Cutoff Timestamp */}
            <form onSubmit={handleExecuteManualReset} className="bg-white rounded-2xl border border-rose-200 p-5 space-y-4 text-xs">
              <div>
                <h3 className="font-bold text-sm text-rose-900 flex items-center gap-2">
                  <Trash2 className="w-4 h-4 text-rose-600" />
                  <span>Eksekusi Reset Manual Sekarang (Dengan Cutoff Tanggal/Jam)</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Bersihkan data operasional Hub {hubCode} sesuai kebutuhan atau sebelum jam cutoff tertentu.
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Cakupan Data yang Direset</label>
                <select
                  value={manualResetScope}
                  onChange={(e) => setManualResetScope(e.target.value as DccResetConfigRecord['resetScope'])}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
                >
                  <option value="ASSIGNMENTS_ONLY">Hanya Leader Pull Assignments</option>
                  <option value="ASSIGNMENTS_AND_COUNTING">Assignments + Counting + TA Audit</option>
                  <option value="MASTER_SKU_ONLY">Hanya Master SKU (Super Admin)</option>
                  <option value="ALL_OPERATIONAL">Semua Data Operasional (Super Admin)</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Cutoff Sebelum Tanggal/Jam WIB (Opsional — kosongkan untuk reset semua)
                </label>
                <input
                  type="datetime-local"
                  value={cutoffBeforeWib}
                  onChange={(e) => setCutoffBeforeWib(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Alasan Reset Operasional *</label>
                <input
                  type="text"
                  required
                  value={resetReason}
                  onChange={(e) => setResetReason(e.target.value)}
                  placeholder="Contoh: Tutup buku siklus harian / upload mainlist baru JBG..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2 text-[11px]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span>Tindakan ini menghapus data terpilih di PostgreSQL secara permanen dan mencatat log audit reset.</span>
              </div>

              <button
                type="submit"
                disabled={executingReset}
                className="w-full py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>{executingReset ? 'Mengeksekusi Reset...' : 'Jalankan Reset Data Sekarang'}</span>
              </button>
            </form>
          </div>

          {/* Audit Trail of Resets */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 text-xs font-bold text-slate-900">
              Riwayat Audit Reset Data ({resetLogs.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900 text-slate-200 font-bold uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Reset ID &amp; Mode</th>
                    <th className="p-3">Cakupan &amp; Cutoff</th>
                    <th className="p-3 text-right">Asg / Cnt / Audit / SKU</th>
                    <th className="p-3">Alasan</th>
                    <th className="p-3">Eksekutor &amp; Waktu (WIB)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {resetLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-500">
                        Belum ada riwayat eksekusi reset data untuk Hub {hubCode}.
                      </td>
                    </tr>
                  ) : (
                    resetLogs.map((rl) => (
                      <tr key={rl.resetId} className="hover:bg-slate-50">
                        <td className="p-3 font-mono">
                          <div className="font-bold text-slate-900">{rl.resetId}</div>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                            {rl.triggerMode}
                          </span>
                        </td>
                        <td className="p-3">
                          <div className="font-bold text-rose-700">{rl.scope}</div>
                          {rl.cutoffBeforeWib && (
                            <div className="text-[10px] font-mono text-slate-500">
                              Cutoff: {rl.cutoffBeforeWib}
                            </div>
                          )}
                        </td>
                        <td className="p-3 text-right font-mono tabular-nums">
                          {rl.affectedAssignments} / {rl.affectedCountings} / {rl.affectedAudits} / {rl.affectedSkus}
                        </td>
                        <td className="p-3 text-slate-700">{rl.reason || '-'}</td>
                        <td className="p-3">
                          <div className="font-semibold">{rl.triggeredByName || 'System Scheduler'}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {formatWibTimestamp(rl.createdAt)}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Broadcast Kendala & Update Web via Prompt / File */}
      {subTab === 'broadcasts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form onSubmit={handleCreateBroadcast} className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5 text-xs">
            <div>
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-indigo-600" />
                <span>Rilis Update Web / Broadcast Kendala (Prompt &amp; File)</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Semua tim yang sedang login di Hub {hubCode} akan langsung menerima notifikasi mengambang &amp; suara.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Kategori</label>
                <select
                  value={brdCategory}
                  onChange={(e) => setBrdCategory(e.target.value as any)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
                >
                  <option value="UPDATE_WEB">UPDATE_WEB</option>
                  <option value="PENGUMUMAN">PENGUMUMAN</option>
                  <option value="KENDALA">KENDALA</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Prioritas</label>
                <select
                  value={brdSeverity}
                  onChange={(e) => setBrdSeverity(e.target.value as any)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
                >
                  <option value="INFO">INFO</option>
                  <option value="WARNING">WARNING</option>
                  <option value="CRITICAL">CRITICAL</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Judul Update / Kendala *</label>
              <input
                type="text"
                required
                value={brdTitle}
                onChange={(e) => setBrdTitle(e.target.value)}
                placeholder="Misal: Pembaruan Web v2027 — Astro Crew & Musik YouTube"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Pesan untuk Semua User *</label>
              <textarea
                rows={3}
                required
                value={brdMessage}
                onChange={(e) => setBrdMessage(e.target.value)}
                placeholder="Penjelasan ringkas perubahan atau info kendala..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Isi Prompt Pembaruan / File Log</label>
              <textarea
                rows={3}
                value={brdPrompt}
                onChange={(e) => setBrdPrompt(e.target.value)}
                placeholder="Tempel prompt pembaruan web atau unggah file di bawah..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{brdFileName || 'Upload File (.txt/.md/Foto)'}</span>
                <input
                  type="file"
                  accept=".txt,.md,.json,.csv,image/*"
                  onChange={handleBroadcastFileUpload}
                  className="hidden"
                />
              </label>

              <label className="inline-flex items-center gap-1.5 font-semibold text-indigo-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={brdUseAi}
                  onChange={(e) => setBrdUseAi(e.target.checked)}
                  className="w-4 h-4 accent-indigo-600"
                />
                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                <span>Ringkas Pakai AI</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={sendingBrd}
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              <span>{sendingBrd ? 'Mengirim...' : 'Publikasikan ke Semua User'}</span>
            </button>
          </form>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
            <h3 className="font-bold text-sm text-slate-900">Riwayat Update Web &amp; Laporan Kendala ({broadcasts.length})</h3>
            <div className="space-y-2.5 max-h-[65vh] overflow-y-auto">
              {broadcasts.length === 0 ? (
                <div className="py-8 text-center text-slate-500">Belum ada broadcast tercatat di Hub {hubCode}.</div>
              ) : (
                broadcasts.map((b) => (
                  <div key={b.broadcastId} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 font-bold mr-1.5">
                          {b.category}
                        </span>
                        <span className="font-bold text-slate-900">{b.title}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteBroadcast(b.broadcastId)}
                        className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-lg cursor-pointer shrink-0"
                        title="Hapus broadcast"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-slate-700 leading-relaxed">{b.message}</p>
                    {b.aiSummary && (
                      <div className="p-2 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-950 text-[11px]">
                        <strong>Ringkasan AI:</strong> {b.aiSummary}
                      </div>
                    )}
                    {b.attachmentName && (
                      <div className="text-[11px] font-mono text-blue-700">Lampiran: {b.attachmentName}</div>
                    )}
                    <div className="text-[10px] text-slate-400 font-mono">
                      Oleh: {b.createdByName} ({b.createdByRole}) · {formatWibTimestamp(b.createdAt)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Apps Script Code.gs & AppSheet Blueprint */}
      {subTab === 'blueprint' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-slate-900 text-slate-100 rounded-2xl border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-sm">Google Apps Script (Code.gs)</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy(APPS_SCRIPT_CODE_GS, 'gs')}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey === 'gs' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'gs' ? 'Tersalin' : 'Salin Code.gs'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCodeGs}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download .gs</span>
                </button>
              </div>
            </div>
            <pre className="text-[11px] font-mono bg-slate-950 p-3 rounded-xl border border-slate-800 overflow-x-auto max-h-[500px] leading-relaxed">
              {APPS_SCRIPT_CODE_GS}
            </pre>
          </div>

          <div className="bg-slate-900 text-slate-100 rounded-2xl border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-sm">AppSheet Security Filters, Slices &amp; Formulas</h3>
              <button
                type="button"
                onClick={() => handleCopy(APPSHEET_SPEC, 'appsheet')}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer"
              >
                {copiedKey === 'appsheet' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'appsheet' ? 'Tersalin' : 'Salin Spec'}</span>
              </button>
            </div>
            <pre className="text-[11px] font-mono bg-slate-950 p-3 rounded-xl border border-slate-800 overflow-x-auto max-h-[500px] leading-relaxed">
              {APPSHEET_SPEC}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
