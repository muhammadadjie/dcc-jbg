export type OfficialRole =
  | 'super_admin'
  | 'ta_leader'
  | 'ta_mobile'
  | 'leader_hub'
  | 'ic'
  | 'qa';

// Keep legacy role strings accepted for backward compatibility; normalize via normalizeRole()
export type RoleType =
  | OfficialRole
  | 'stockkeeper'
  | 'leader'
  | 'qa_ic'
  | 'ta'
  | 'spv';

export type ProductType = 'DRY' | 'FRESH' | 'FROZEN' | 'CHILLER';
export type AssignmentFrequency = 'Daily' | 'Weekly' | 'Monthly' | 'Quarterly' | 'Adhoc';
export type AssignmentPriority = 'Low' | 'Normal' | 'High' | 'Urgent';
export type AssignmentStatus = 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'RECOUNT_REQUESTED';
export type CountingResult = 'PENDING' | 'MATCH' | 'UNMATCH' | 'RECOUNT_REQUIRED' | 'COMPLETED';
export type TaAuditResult = 'CLEARED' | 'NOT_CLEARED';
export type TaMatchStatus = 'MATCH' | 'UNMATCH';
export type TaValidationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'RECOUNT_REQUIRED';

export type ProjectType = 'msltc_v5' | 'dcc_asset' | 'dcc_basket' | 'cleansing_ddn';

export type TaskCondition = 'Match' | 'Unmatch';
export type SlocMatchStatus = 'Match' | 'Unmatch';
export type MsltcStatus = 'SKU Aman' | 'SKU Bad';
export type ReportCategory = 'Good' | 'LDP' | 'LBH' | 'Lainnya' | '';
export type TaskStatus = 'Belum' | 'Sudah';
export type TaStatus = 'Pending' | 'Approved' | 'Flagged';

export interface UserProfile {
  uid: string;
  email: string;
  fullName: string;
  displayName: string;
  role: RoleType;
  requestedRole?: RoleType;
  roles?: OfficialRole[];
  hubCode: string;
  hubName: string;
  department?: string | null;
  photoUrl?: string;
  avatarUrl?: string | null;
  bio?: string | null;
  isApproved: boolean;
  isActive?: boolean;
  hasCompletedRegistration?: boolean;
  approvedBy?: string;
  approvedAt?: any;
  pin?: string;
  username?: string | null;
  authMethod?: 'GOOGLE' | 'MANUAL' | string;
  createdAt: any;
  updatedAt?: any;
  lastLoginAt?: any;
}

export interface MasterSkuRecord {
  id?: number;
  stockKey: string;
  locationId?: string | null;
  productId?: string | null;
  sku: string;
  productName: string;
  productType: ProductType;
  categoryL1?: string;
  categoryL2?: string;
  hubCode: string;
  sloc: string;
  systemStock: number;
  availableSystem: number;
  inventoryStatus?: string;
  dataStatus?: string;
  sourceSheet?: string | null;
  barcode?: string | null;
  frequency?: string;
  imageUrl?: string | null;
  rawHeadersJson?: string | null;
  rawDataJson?: string | null;
  rawHeaders?: string[];
  rawData?: Record<string, string>;
  isActive: boolean;
  sourceTimestamp?: string | null;
  updatedAt?: string;
}

export interface DccAssignmentRecord {
  id?: number;
  assignmentId: string;
  stockKey: string;
  sku: string;
  productName: string;
  productType: ProductType;
  hubCode: string;
  sloc: string;
  systemStock: number;
  availableSystem: number;
  mpRole: 'ic' | 'qa' | 'ic_qa' | string;
  picUid?: string | null;
  picName: string;
  picEmail?: string | null;
  picAvatar?: string | null;
  imageUrl?: string | null;
  barcode?: string | null;
  leaderUid?: string | null;
  leaderName?: string | null;
  dccDate: string;
  targetDate?: string | null;
  frequency: AssignmentFrequency;
  period: string;
  priority: AssignmentPriority;
  status: AssignmentStatus;
  leaderNotes?: string | null;
  requiresTaGate: boolean;
  taGateStatus: 'PENDING' | 'CLEARED' | 'NOT_CLEARED';
  isRecount: boolean;
  parentAssignmentId?: string | null;
  idempotencyKey: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CountingAuditSummary {
  auditId: string;
  auditResult: TaAuditResult;
  matchStatus: TaMatchStatus;
  validationStatus: TaValidationStatus;
  auditNotes?: string | null;
  auditorName?: string | null;
  createdAt?: string;
}

export interface CountingTransactionRecord {
  id?: number;
  countingId: string;
  assignmentId: string;
  stockKey: string;
  sku: string;
  productName?: string | null;
  productType?: ProductType | string | null;
  hubCode: string;
  fisikGood: number;
  fisikBad: number;
  salesQty: number;
  totalFisik: number;
  systemStock: number;
  availableSystem: number;
  variance: number;
  result: CountingResult;
  slocSystem: string;
  slocActual: string;
  slocMatchStatus: SlocMatchStatus;
  unmatchReason?: string | null;
  ketSloc?: string | null;
  actionTaken?: string | null;
  remarksSloc?: string | null;
  batchCode?: string | null;
  expiredDate?: string | null;
  msltcStatus?: MsltcStatus | string;
  wmsContext?: 'GENERAL' | 'INBOUND_WMS' | 'SALES_DISPLAY' | string;
  wmsMinDays?: number;
  badStockReason?: string | null;
  remarks?: string | null;
  evidenceUrl?: string | null;
  isDraft: boolean;
  isRecount: boolean;
  versionNo: number;
  parentCountingId?: string | null;
  sourceType?: 'LIVE' | 'IMPORTED_HISTORY' | 'BACKUP_HISTORY' | string;
  countedByUid?: string | null;
  countedByName?: string | null;
  countedByEmail?: string | null;
  countedByAvatar?: string | null;
  countedByRole?: string | null;
  countedByUsername?: string | null;
  idempotencyKey: string;
  fraudFlagsJson?: string | null;
  fraudScore?: number;
  countingDurationSec?: number | null;
  evidenceHash?: string | null;
  geoLocation?: string | null;
  rawDataJson?: string | null;
  imageUrl?: string | null;
  createdAt?: string;
  submittedAt?: string | null;
  latestAudit?: CountingAuditSummary | null;
}

export interface CountingFraudFlag {
  code:
    | 'BYPASS_FAST_COUNT'
    | 'SINGLE_ED_BULK_STOCK'
    | 'BLIND_SYSTEM_COPY'
    | 'DUPLICATE_EVIDENCE_PHOTO'
    | 'HIGH_VARIANCE_NO_EXPLANATION';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  label: string;
  detail: string;
}

export interface DccResetConfigRecord {
  id?: number;
  hubCode: string;
  resetFrequency: 'MANUAL' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM_DATETIME';
  resetTimeWib: string;
  resetDayOfWeek?: number;
  scheduledAtWib?: string | null;
  resetScope:
    | 'ASSIGNMENTS_ONLY'
    | 'ASSIGNMENTS_AND_COUNTING'
    | 'MASTER_SKU_ONLY'
    | 'ALL_OPERATIONAL';
  autoResetEnabled: boolean;
  nextScheduledResetAt?: string | null;
  lastResetAt?: string | null;
  lastResetBy?: string | null;
  updatedBy?: string | null;
  updatedAt?: string;
}

export interface DccResetLogRecord {
  id?: number;
  resetId: string;
  hubCode: string;
  scope: string;
  triggerMode: 'MANUAL' | 'SCHEDULED' | string;
  cutoffBeforeWib?: string | null;
  affectedAssignments: number;
  affectedCountings: number;
  affectedAudits: number;
  affectedSkus: number;
  reason?: string | null;
  triggeredByUid?: string | null;
  triggeredByName?: string | null;
  createdAt?: string;
}

export interface AppSheetHubConfigRecord {
  id?: number;
  hubCode: string;
  appId: string;
  hasAccessKey?: boolean;
  accessKeyMasked?: string;
  webhookUrl: string;
  hasInboundSecret?: boolean;
  tableMasterSku: string;
  tableAssignments: string;
  tableCounting: string;
  tableTaAudits: string;
  autoSyncOnSubmit: boolean;
  autoSyncOnPull: boolean;
  lastSyncAt?: string | null;
  lastSyncStatus?: string | null;
  lastSyncMessage?: string | null;
  updatedBy?: string | null;
  updatedAt?: string;
}

export interface TeamMonitoringSummary {
  hubCode: string;
  picStats: Array<{
    uid: string;
    name: string;
    role: string;
    assignedCount: number;
    completedCount: number;
    matchCount: number;
    unmatchCount: number;
    avgDurationSec: number | null;
    flaggedCount: number;
    lastActivityAt: string | null;
  }>;
  flaggedTransactions: CountingTransactionRecord[];
  recentSubmissions: CountingTransactionRecord[];
}

export type ExcelSheetImportMode =
  | 'IMPORT_MASTER_SKU'
  | 'IMPORT_COUNTING_HISTORY'
  | 'IMPORT_BACKUP_HISTORY'
  | 'IMPORT_REFERENCE'
  | 'SKIP_SHEET';

export type ExcelErrorType =
  | 'FORMULA_ERROR'
  | 'DUPLICATE_SKU'
  | 'MISSING_SKU'
  | 'INVALID_VALUE'
  | 'UNMAPPED';

export interface ExcelImportRecord {
  id?: number;
  importId: string;
  fileName: string;
  fileSizeBytes?: number;
  totalSheets: number;
  totalValidRows: number;
  totalInvalidRows: number;
  totalDuplicates: number;
  totalFormulaErrors: number;
  status: 'ANALYZED' | 'PARTIAL' | 'COMPLETED' | 'FAILED' | string;
  uploadedByUid?: string | null;
  uploadedByName?: string | null;
  hubCode: string;
  createdAt?: string;
}

export interface ExcelImportSheetRecord {
  id?: number;
  importId: string;
  sheetName: string;
  sheetIndex: number;
  importMode: ExcelSheetImportMode | string;
  headerRowIndex: number;
  rowCount: number;
  colCount: number;
  headersJson?: string;
  validCount: number;
  invalidCount: number;
  duplicateCount: number;
  formulaErrorCount: number;
  sheetStatus: 'READY' | 'EMPTY' | 'HAS_ERRORS' | 'IMPORTED' | 'SKIPPED' | string;
  mappingJson?: string;
  createdAt?: string;
}

export interface ExcelImportErrorRecord {
  id?: number;
  importId: string;
  sheetName: string;
  rowNumber: number;
  columnName?: string | null;
  sku?: string | null;
  errorType: ExcelErrorType | string;
  rawValue?: string | null;
  message: string;
  createdAt?: string;
}

export interface ExcelReferenceSummaryRecord {
  id?: number;
  summaryId: string;
  importId: string;
  sheetName: string;
  rowIndex: number;
  rowDataJson: string;
  hubCode: string;
  createdAt?: string;
}

export interface TaAuditRecord {
  id?: number;
  auditId: string;
  countingId: string;
  assignmentId: string;
  stockKey: string;
  sku: string;
  hubCode: string;
  sloc: string;
  auditorUid?: string | null;
  auditorName?: string | null;
  auditorRole?: string;
  systemStock: number;
  availableSystem: number;
  physicalResult: number;
  variance: number;
  auditResult: TaAuditResult;
  matchStatus: TaMatchStatus;
  validationStatus: TaValidationStatus;
  evidenceUrl?: string | null;
  auditNotes?: string | null;
  versionNo: number;
  createdAt?: string;
}

export interface RecountRequestRecord {
  id?: number;
  recountId: string;
  parentAssignmentId: string;
  newAssignmentId?: string | null;
  countingId?: string | null;
  auditId?: string | null;
  stockKey: string;
  sku: string;
  hubCode: string;
  requestedByUid?: string | null;
  requestedByName?: string | null;
  reason: string;
  status: 'OPEN' | 'REASSIGNED' | 'COMPLETED' | 'CANCELLED';
  createdAt?: string;
  updatedAt?: string;
}

export interface JbgChatMessageRecord {
  id?: number;
  messageId: string;
  roomId: string;
  roomType: 'group' | 'private';
  hubCode: string;
  senderUid: string;
  senderName: string;
  senderEmail?: string | null;
  senderRole: string;
  senderAvatar?: string | null;
  senderUsername?: string | null;
  recipientUid?: string | null;
  replyToId?: string | null;
  replyPreview?: string | null;
  text: string;
  attachmentUrl?: string | null;
  readByJson?: string;
  isDeleted: boolean;
  createdAt?: string;
}

export interface HubComplianceTaskRecord {
  id?: number;
  ticketId: string;
  hubCode: string;
  ticketType: 'COMPLIANCE' | 'KOMPLAIN' | 'TUGAS_ANTAR_ROLE' | string;
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT' | string;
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
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED' | string;
  resolutionNotes?: string | null;
  resolvedByName?: string | null;
  resolvedAt?: string | null;
  dueDate?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface HubNoteRecord {
  id?: number;
  noteId: string;
  hubCode: string;
  authorUid: string;
  authorName: string;
  authorRole: string;
  authorAvatar?: string | null;
  title: string;
  content: string;
  category: string;
  colorTag: string;
  visibility: 'PRIVATE' | 'SHARED_USERS' | 'SHARED_ROLE' | 'PUBLIC_HUB' | string;
  sharedWithUidsJson?: string;
  sharedWithRolesJson?: string;
  sharedWithUids?: string[];
  sharedWithRoles?: string[];
  isPinned: boolean;
  attachmentName?: string | null;
  attachmentDataUrl?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface SlocLabelSpec {
  sloc: string;
  title?: string;
  skuHint?: string;
  notes?: string;
}

export interface SyncQueueRecord {
  id?: number;
  idempotencyKey: string;
  entityType: string;
  entityId: string;
  targetSystem: string;
  payloadJson: string;
  status: 'PENDING' | 'SUCCESS' | 'FAILED';
  retryCount: number;
  errorMessage?: string | null;
  lastAttemptAt?: string | null;
  createdAt?: string;
}

export interface ActivityLogRecord {
  id?: number;
  actorUid?: string | null;
  actorName?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: string | null;
  status: 'INFO' | 'SUCCESS' | 'WARNING' | 'ERROR';
  createdAt?: string;
}

export interface DccTargetSetting {
  hubCode: string;
  dailyTarget: number;
  weeklyTarget: number;
  monthlyTarget: number;
  quarterlyTarget: number;
  inboundMinDaysDry?: number;
  inboundMinDaysPerishable?: number;
  salesMinDays?: number;
  updatedBy?: string | null;
  updatedAt?: string;
}

export interface DccAssetRecord {
  id?: number;
  assetId: string;
  hubCode: string;
  name: string;
  category: string;
  condition: string;
  qtySystem: number;
  qtyActual: number;
  variance: number;
  evidenceUrl?: string | null;
  notes?: string | null;
  verifiedBy?: string | null;
  verifiedAt?: string | null;
  updatedAt?: string;
  createdAt?: string;
}

export interface DccBasketRecord {
  id?: number;
  basketId: string;
  hubCode: string;
  basketType: string;
  standard: string;
  systemQty: number;
  goodQty: number;
  badQty: number;
  notes?: string | null;
  verifiedBy?: string | null;
  verifiedAt?: string | null;
  updatedAt?: string;
  createdAt?: string;
}

export interface CleansingDdnRecord {
  id?: number;
  ddnId: string;
  hubCode: string;
  doNumber: string;
  vendor: string;
  sku: string;
  productName: string;
  qtyDo: number;
  qtyReceived: number;
  gapQty: number;
  status: 'Farming Pending' | 'Resolved Clean' | string;
  ddnDate: string;
  resolutionNotes?: string | null;
  resolvedBy?: string | null;
  resolvedAt?: string | null;
  createdAt?: string;
}

export type WarehouseScanMode = 'INBOUND' | 'PUTAWAY' | 'REPLENISH';

export interface WarehouseScanLogRecord {
  id?: number;
  scanId: string;
  hubCode: string;
  scanMode: WarehouseScanMode;
  sku: string;
  productName: string;
  productType: ProductType | string;
  slocFrom?: string | null;
  slocTo: string;
  qty: number;
  expiredDate?: string | null;
  remainingDays?: number | null;
  wmsMinDaysRequired?: number | null;
  shelfLifeDecision: string;
  photoUrl?: string | null;
  geoLocation?: string | null;
  notes?: string | null;
  scannedByUid?: string | null;
  scannedByName?: string | null;
  createdAt?: string;
}

export interface UserPresenceRecord {
  uid: string;
  email?: string | null;
  fullName: string;
  role: string;
  hubCode: string;
  activeTab: string;
  activeTabLabel: string;
  isOnline: boolean;
  lastSeenAt: string;
}

export interface HubMusicStateRecord {
  hubCode: string;
  trackTitle: string;
  trackUrl: string;
  sourceType: 'SYNTH_RADIO' | 'YOUTUBE' | 'MP4_VIDEO' | 'STREAM_URL';
  presetId: string;
  isPlaying: boolean;
  positionSec: number;
  startedAtEpochMs: string;
  updatedByUid?: string | null;
  updatedByName?: string | null;
  updatedAt?: string;
}

export interface DccScheduleRequestRecord {
  id?: number;
  requestId: string;
  hubCode: string;
  requesterUid: string;
  requesterName: string;
  requesterRole: string;
  mpRole: 'ic' | 'qa' | string;
  requestedDate: string;
  shiftName: string;
  productTypeFilter: string;
  requestedCount: number;
  selectionMode: 'RANDOM' | 'MANUAL' | string;
  skusJson?: string;
  notes?: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | string;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  createdAt?: string;
}

export interface BaReportRecord {
  id?: number;
  baId: string;
  hubCode: string;
  title: string;
  periodLabel: string;
  shiftName: string;
  draftMode: 'AI_GENERATED' | 'MANUAL' | string;
  authorUid: string;
  authorName: string;
  authorRole: string;
  metricsSnapshotJson?: string;
  summaryMarkdown: string;
  promptNotes?: string | null;
  status: 'DRAFT' | 'FINAL' | string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SystemBroadcastRecord {
  id?: number;
  broadcastId: string;
  hubCode: string;
  category: 'KENDALA' | 'UPDATE_WEB' | 'PENGUMUMAN' | string;
  title: string;
  message: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL' | string;
  attachmentName?: string | null;
  attachmentDataUrl?: string | null;
  promptCommand?: string | null;
  aiSummary?: string | null;
  isPinned?: boolean;
  createdByUid: string;
  createdByName: string;
  createdByRole: string;
  createdAt?: string;
}


export interface SkuBatchEntry {
  id: string;
  batchCode?: string;
  fisikGood: number;
  fisikBad: number;
  salesQty: number;
  totalFisik: number;
  expiredDate: string;
  remainingMsltcDays: number | null;
  msltcStatus: MsltcStatus;
  badStockReason?: string;
  slocMatchStatus: SlocMatchStatus;
  unmatchReason?: string;
  evidencePhotoUrl?: string;
  notes?: string;
  timestamp: string;
  savedBy: string;
}

export interface DccTask {
  id: string;
  batchId?: string;
  batchTitle?: string;
  sku: string;
  productName?: string;
  category?: string;
  sloc: string;
  systemQty: number;
  
  // Real counting fields matching TA Mobile App (Screenshot)
  fisikGood?: number;
  fisikBad?: number;
  salesQty?: number;
  actualQty?: number | null; // Total fisik = Fisik Good + Fisik Bad + Sales
  variance?: number | null; // Total fisik - Available sistem
  
  // Multiple Batch/Expired entries support ("Bisa disimpan beberapa kali untuk batch/expired berbeda")
  entries?: SkuBatchEntry[];
  
  // SLoc condition: Match vs Unmatch
  slocMatchStatus?: SlocMatchStatus;
  unmatchReason?: string;
  
  // MSLTC & Expiration
  expiredDate?: string;
  remainingMsltcDays?: number | null;
  msltcStatus?: MsltcStatus;
  badStockReason?: string;
  
  // Legacy / Category fields
  condition?: TaskCondition;
  reportCategory?: ReportCategory;
  notes?: string;
  evidencePhotoUrl?: string;
  imageUrl?: string;
  status: TaskStatus;
  
  // Realtime Worker Tracking (Leader & TA visibility)
  workingStartedAt?: string;
  workingSavedAt?: string;
  workerName?: string;
  workerEmail?: string;
  screenedBy?: string;
  screenedByName?: string;
  screenedAt?: any;
  
  // Technical Audit fields
  taStatus?: TaStatus;
  taNotes?: string;
  auditedBy?: string;
  auditedByName?: string;
  auditedAt?: any;
  // Convenience aliases for Cloud SQL & Workspace exports
  rak?: string;
  systemStock?: number;
  actualStock?: number;
  discrepancyType?: string;
  countedBy?: string;
  evidenceUrl?: string;
  latitude?: string | number;
  longitude?: string | number;

  createdBy?: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface DccBatch {
  id: string;
  title: string;
  fileName: string;
  fileType: 'excel' | 'pdf' | 'csv' | 'clipboard';
  totalItems: number;
  uploadedBy: string;
  uploadedByName: string;
  createdAt: any;
}

export interface ActivityNotification {
  id: string;
  title: string;
  message: string;
  type: 'upload' | 'screening' | 'ta_approval' | 'discrepancy' | 'email_alert' | 'unmatch' | 'bad_stock';
  sku?: string;
  sloc?: string;
  actor?: string;
  timestampStr?: string;
  createdAt: any;
  read?: boolean;
}

export interface HubChatMessage {
  id: string;
  senderUid: string;
  senderName: string;
  senderEmail: string;
  senderRole: RoleType;
  senderPhoto?: string;
  text: string;
  attachmentUrl?: string;
  attachmentType?: 'image' | 'pdf' | 'none';
  attachmentName?: string;
  createdAt: any;
  timestampStr: string;
}

export interface EmailSettings {
  recipients: string;
  notifyOnDiscrepancy: boolean;
  notifyOnBatchComplete: boolean;
  notifyOnTaApproval: boolean;
  autoSendReportPdf: boolean;
  senderName: string;
}

export interface EmailLog {
  id: string;
  recipient: string;
  subject: string;
  body: string;
  timestamp: string;
  status: 'Sent' | 'Failed';
  type: 'Discrepancy Alert' | 'Batch Complete' | 'TA Approval' | 'Manual Report';
}
