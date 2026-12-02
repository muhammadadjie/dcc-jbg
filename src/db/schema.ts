import { pgTable, serial, text, integer, timestamp, boolean } from 'drizzle-orm/pg-core';

// Users table linked with Firebase Auth UID (additive columns preserve existing data)
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase Auth UID
  email: text('email').notNull(),
  displayName: text('display_name'),
  fullName: text('full_name'),
  role: text('role').default('ic'), // super_admin, ta_leader, ta_mobile, leader_hub, ic, qa
  requestedRole: text('requested_role').default('ic'),
  rolesJson: text('roles_json').default('[]'), // multi-role mapping JSON
  hubCode: text('hub_code').default('JBG'),
  hubName: text('hub_name').default('Hub Jombang (JBG)'),
  department: text('department').default('Warehouse Operations'),
  avatarUrl: text('avatar_url'),
  bio: text('bio'),
  pin: text('pin'),
  username: text('username'),
  pinHash: text('pin_hash'),
  authMethod: text('auth_method').default('GOOGLE'),
  isApproved: boolean('is_approved').default(false),
  isActive: boolean('is_active').default(true),
  approvedBy: text('approved_by'),
  approvedAt: timestamp('approved_at'),
  createdAt: timestamp('created_at').defaultNow(),
  lastLoginAt: timestamp('last_login_at').defaultNow(),
});

// Existing Opname Tasks and Audit Records table (preserved for backward compatibility)
export const opnameRecords = pgTable('opname_records', {
  id: serial('id').primaryKey(),
  taskId: text('task_id').notNull().unique(),
  sku: text('sku').notNull(),
  productName: text('product_name').notNull(),
  sloc: text('sloc').notNull(),
  rak: text('rak').notNull(),
  systemStock: integer('system_stock').notNull().default(0),
  actualStock: integer('actual_stock').notNull().default(0),
  difference: integer('difference').notNull().default(0),
  discrepancyType: text('discrepancy_type').default('MATCH'), // MATCH, LDP, LBH, UNKNOWN
  status: text('status').notNull().default('PENDING'), // PENDING, COUNTED, APPROVED, INVESTIGATING
  condition: text('condition').default('Baik'),
  countedBy: text('counted_by'),
  countedByUid: text('counted_by_uid'),
  evidenceUrl: text('evidence_url'),
  notes: text('notes'),
  latitude: text('latitude'),
  longitude: text('longitude'),
  locationName: text('location_name'),
  syncedToSheets: boolean('synced_to_sheets').default(false),
  syncedToAppSheet: boolean('synced_to_appsheet').default(false),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Google Workspace Sync Logs (Sheets, Drive, Tasks)
export const workspaceSyncLogs = pgTable('workspace_sync_logs', {
  id: serial('id').primaryKey(),
  serviceType: text('service_type').notNull(), // 'spreadsheets' | 'drive' | 'tasks' | 'apps_script' | 'appsheet'
  action: text('action').notNull(),
  resourceId: text('resource_id'),
  resourceTitle: text('resource_title').notNull(),
  resourceLink: text('resource_link'),
  itemCount: integer('item_count').default(0),
  status: text('status').notNull().default('SUCCESS'), // 'SUCCESS' | 'FAILED' | 'PENDING'
  details: text('details'),
  performedBy: text('performed_by'),
  performedByUid: text('performed_by_uid'),
  createdAt: timestamp('created_at').defaultNow(),
});

// Real Meeting Room sessions
export const meetingSessions = pgTable('meeting_sessions', {
  id: serial('id').primaryKey(),
  roomCode: text('room_code').notNull().unique(),
  title: text('title').notNull(),
  hostUid: text('host_uid').notNull(),
  hostName: text('host_name').notNull(),
  isLive: boolean('is_live').default(true),
  participantsCount: integer('participants_count').default(1),
  createdAt: timestamp('created_at').defaultNow(),
  endedAt: timestamp('ended_at'),
});

// ============================================================================
// NEW OPERATIONAL TABLES (ADDITIVE MIGRATION FOR TA HUB DCC JBG)
// ============================================================================

// Master SKU Table (supports 13,042+ SKUs with stable StockKey)
export const masterSkus = pgTable('master_skus', {
  id: serial('id').primaryKey(),
  stockKey: text('stock_key').notNull().unique(), // e.g., JBG::8999777017675::L2-AMD-D4-T6-3
  locationId: text('location_id'),
  productId: text('product_id'),
  sku: text('sku').notNull(),
  productName: text('product_name').notNull(),
  productType: text('product_type').notNull().default('DRY'), // DRY | FRESH | FROZEN | CHILLER
  categoryL1: text('category_l1').default('General'),
  categoryL2: text('category_l2').default('Standard'),
  hubCode: text('hub_code').notNull().default('JBG'),
  sloc: text('sloc').notNull(),
  systemStock: integer('system_stock').notNull().default(0),
  availableSystem: integer('available_system').notNull().default(0),
  inventoryStatus: text('inventory_status').default('Active'),
  dataStatus: text('data_status').default('ACTIVE'),
  sourceSheet: text('source_sheet'),
  barcode: text('barcode'),
  imageUrl: text('image_url'),
  frequency: text('frequency').default('Weekly'),
  rawHeadersJson: text('raw_headers_json').default('[]'),
  rawDataJson: text('raw_data_json').default('{}'),
  isActive: boolean('is_active').default(true),
  sourceTimestamp: text('source_timestamp'),
  updatedAt: timestamp('updated_at').defaultNow(),
  createdAt: timestamp('created_at').defaultNow(),
});

// Leader Pull -> Shared DCC Assignments (Website & AppSheet aligned via AssignmentID)
export const dccAssignments = pgTable('dcc_assignments', {
  id: serial('id').primaryKey(),
  assignmentId: text('assignment_id').notNull().unique(),
  stockKey: text('stock_key').notNull(),
  sku: text('sku').notNull(),
  productName: text('product_name').notNull(),
  productType: text('product_type').notNull().default('DRY'), // DRY -> IC, FRESH/FROZEN/CHILLER -> QA
  hubCode: text('hub_code').notNull().default('JBG'),
  sloc: text('sloc').notNull(),
  systemStock: integer('system_stock').notNull().default(0),
  availableSystem: integer('available_system').notNull().default(0),
  mpRole: text('mp_role').notNull().default('ic'), // 'ic' | 'qa'
  picUid: text('pic_uid'),
  picName: text('pic_name').notNull(),
  picEmail: text('pic_email'),
  leaderUid: text('leader_uid'),
  leaderName: text('leader_name'),
  dccDate: text('dcc_date').notNull(), // YYYY-MM-DD (Asia/Jakarta)
  targetDate: text('target_date'),
  frequency: text('frequency').notNull().default('Daily'), // Daily | Weekly | Monthly | Quarterly | Adhoc
  period: text('period').notNull(), // e.g., 2026-11-30 or 2026-W48 or 2026-11 or 2026-Q4
  priority: text('priority').notNull().default('Normal'), // Low | Normal | High | Urgent
  status: text('status').notNull().default('ASSIGNED'), // ASSIGNED | IN_PROGRESS | COMPLETED | CANCELLED | RECOUNT_REQUESTED
  leaderNotes: text('leader_notes'),
  requiresTaGate: boolean('requires_ta_gate').default(true),
  taGateStatus: text('ta_gate_status').default('PENDING'), // PENDING | CLEARED | NOT_CLEARED
  isRecount: boolean('is_recount').default(false),
  parentAssignmentId: text('parent_assignment_id'),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Immutable Counting Transactions (Save Input drafts + Submitted multi-batch + Imported history)
export const countingTransactions = pgTable('counting_transactions', {
  id: serial('id').primaryKey(),
  countingId: text('counting_id').notNull().unique(),
  assignmentId: text('assignment_id').notNull(),
  stockKey: text('stock_key').notNull(),
  sku: text('sku').notNull(),
  hubCode: text('hub_code').notNull().default('JBG'),
  fisikGood: integer('fisik_good').notNull().default(0),
  fisikBad: integer('fisik_bad').notNull().default(0),
  salesQty: integer('sales_qty').notNull().default(0),
  totalFisik: integer('total_fisik').notNull().default(0),
  systemStock: integer('system_stock').notNull().default(0),
  availableSystem: integer('available_system').notNull().default(0),
  variance: integer('variance').notNull().default(0), // totalFisik - availableSystem
  result: text('result').notNull().default('PENDING'), // PENDING | MATCH | UNMATCH | RECOUNT_REQUIRED | COMPLETED
  slocSystem: text('sloc_system').notNull(),
  slocActual: text('sloc_actual').notNull(),
  slocMatchStatus: text('sloc_match_status').notNull().default('Match'), // Match | Unmatch
  unmatchReason: text('unmatch_reason'),
  ketSloc: text('ket_sloc'),
  actionTaken: text('action_taken'),
  remarksSloc: text('remarks_sloc'),
  batchCode: text('batch_code'),
  expiredDate: text('expired_date'),
  msltcStatus: text('msltc_status').default('SKU Aman'),
  wmsContext: text('wms_context').default('GENERAL'), // GENERAL | INBOUND_WMS | SALES_DISPLAY
  wmsMinDays: integer('wms_min_days').default(30),
  badStockReason: text('bad_stock_reason'),
  remarks: text('remarks'),
  evidenceUrl: text('evidence_url'),
  isDraft: boolean('is_draft').default(true), // false when Submit Counting is clicked
  isRecount: boolean('is_recount').default(false),
  versionNo: integer('version_no').notNull().default(1),
  parentCountingId: text('parent_counting_id'),
  sourceType: text('source_type').default('LIVE'), // LIVE | IMPORTED_HISTORY | BACKUP_HISTORY
  fraudFlagsJson: text('fraud_flags_json').default('[]'),
  fraudScore: integer('fraud_score').notNull().default(0),
  countingDurationSec: integer('counting_duration_sec'),
  evidenceHash: text('evidence_hash'),
  geoLocation: text('geo_location'),
  rawDataJson: text('raw_data_json').default('{}'),
  countedByUid: text('counted_by_uid'),
  countedByName: text('counted_by_name'),
  countedByEmail: text('counted_by_email'),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow(),
  submittedAt: timestamp('submitted_at'),
});

// Technical Audit & Validation Records (versioned, never overwrites counting transactions)
export const taAudits = pgTable('ta_audits', {
  id: serial('id').primaryKey(),
  auditId: text('audit_id').notNull().unique(),
  countingId: text('counting_id').notNull(),
  assignmentId: text('assignment_id').notNull(),
  stockKey: text('stock_key').notNull(),
  sku: text('sku').notNull(),
  hubCode: text('hub_code').notNull().default('JBG'),
  sloc: text('sloc').notNull(),
  auditorUid: text('auditor_uid'),
  auditorName: text('auditor_name'),
  auditorRole: text('auditor_role').default('ta_mobile'),
  systemStock: integer('system_stock').notNull().default(0),
  availableSystem: integer('available_system').notNull().default(0),
  physicalResult: integer('physical_result').notNull().default(0),
  variance: integer('variance').notNull().default(0),
  auditResult: text('audit_result').notNull().default('NOT_CLEARED'), // CLEARED | NOT_CLEARED
  matchStatus: text('match_status').notNull().default('UNMATCH'), // MATCH | UNMATCH
  validationStatus: text('validation_status').notNull().default('PENDING'), // PENDING | APPROVED | REJECTED | RECOUNT_REQUIRED
  evidenceUrl: text('evidence_url'),
  auditNotes: text('audit_notes'),
  versionNo: integer('version_no').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow(),
});

// Recount Requests linking original assignment/counting to recount assignment
export const recountRequests = pgTable('recount_requests', {
  id: serial('id').primaryKey(),
  recountId: text('recount_id').notNull().unique(),
  parentAssignmentId: text('parent_assignment_id').notNull(),
  newAssignmentId: text('new_assignment_id'),
  countingId: text('counting_id'),
  auditId: text('audit_id'),
  stockKey: text('stock_key').notNull(),
  sku: text('sku').notNull(),
  hubCode: text('hub_code').notNull().default('JBG'),
  requestedByUid: text('requested_by_uid'),
  requestedByName: text('requested_by_name'),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('OPEN'), // OPEN | REASSIGNED | COMPLETED | CANCELLED
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// JBG Chat Multi-Room & Private Messages
export const jbgChatMessages = pgTable('jbg_chat_messages', {
  id: serial('id').primaryKey(),
  messageId: text('message_id').notNull().unique(),
  roomId: text('room_id').notNull(), // e.g., hub:JBG, role:ta, role:leader, role:ic, role:qa, dm:uid1__uid2
  roomType: text('room_type').notNull().default('group'), // 'group' | 'private'
  hubCode: text('hub_code').default('JBG'),
  senderUid: text('sender_uid').notNull(),
  senderName: text('sender_name').notNull(),
  senderEmail: text('sender_email'),
  senderRole: text('sender_role').notNull(),
  recipientUid: text('recipient_uid'),
  replyToId: text('reply_to_id'),
  replyPreview: text('reply_preview'),
  text: text('text').notNull(),
  attachmentUrl: text('attachment_url'),
  readByJson: text('read_by_json').default('[]'),
  isDeleted: boolean('is_deleted').default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

// Sync Queue & Idempotency Tracking
export const syncQueue = pgTable('sync_queue', {
  id: serial('id').primaryKey(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  entityType: text('entity_type').notNull(), // master_sku | assignment | counting | ta_audit
  entityId: text('entity_id').notNull(),
  targetSystem: text('target_system').notNull(), // sheets | apps_script | appsheet | cloudsql
  payloadJson: text('payload_json').notNull(),
  status: text('status').notNull().default('PENDING'), // PENDING | SUCCESS | FAILED
  retryCount: integer('retry_count').notNull().default(0),
  errorMessage: text('error_message'),
  lastAttemptAt: timestamp('last_attempt_at'),
  createdAt: timestamp('created_at').defaultNow(),
});

// Comprehensive Activity & Security Audit Log
export const activityLogs = pgTable('activity_logs', {
  id: serial('id').primaryKey(),
  actorUid: text('actor_uid'),
  actorName: text('actor_name'),
  actorEmail: text('actor_email'),
  actorRole: text('actor_role'),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  details: text('details'),
  status: text('status').default('INFO'), // INFO | SUCCESS | WARNING | ERROR
  createdAt: timestamp('created_at').defaultNow(),
});

// Operational Target Settings (Daily, Weekly, Monthly, Quarterly)
export const dccTargetSettings = pgTable('dcc_target_settings', {
  id: serial('id').primaryKey(),
  hubCode: text('hub_code').notNull().unique(),
  dailyTarget: integer('daily_target').notNull().default(50),
  weeklyTarget: integer('weekly_target').notNull().default(300),
  monthlyTarget: integer('monthly_target').notNull().default(1200),
  quarterlyTarget: integer('quarterly_target').notNull().default(3600),
  inboundMinDaysDry: integer('inbound_min_days_dry').notNull().default(90),
  inboundMinDaysPerishable: integer('inbound_min_days_perishable').notNull().default(30),
  salesMinDays: integer('sales_min_days').notNull().default(14),
  updatedBy: text('updated_by'),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// ============================================================================
// EXCEL DATA MANAGEMENT & AUDIT LOG TABLES
// ============================================================================

export const excelImports = pgTable('excel_imports', {
  id: serial('id').primaryKey(),
  importId: text('import_id').notNull().unique(),
  fileName: text('file_name').notNull(),
  fileSizeBytes: integer('file_size_bytes').default(0),
  totalSheets: integer('total_sheets').notNull().default(0),
  totalValidRows: integer('total_valid_rows').notNull().default(0),
  totalInvalidRows: integer('total_invalid_rows').notNull().default(0),
  totalDuplicates: integer('total_duplicates').notNull().default(0),
  totalFormulaErrors: integer('total_formula_errors').notNull().default(0),
  status: text('status').notNull().default('COMPLETED'), // ANALYZED | PARTIAL | COMPLETED | FAILED
  uploadedByUid: text('uploaded_by_uid'),
  uploadedByName: text('uploaded_by_name'),
  hubCode: text('hub_code').notNull().default('JBG'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const excelImportSheets = pgTable('excel_import_sheets', {
  id: serial('id').primaryKey(),
  importId: text('import_id').notNull(),
  sheetName: text('sheet_name').notNull(),
  sheetIndex: integer('sheet_index').notNull().default(0),
  importMode: text('import_mode').notNull().default('SKIP_SHEET'), // IMPORT_MASTER_SKU | IMPORT_COUNTING_HISTORY | IMPORT_BACKUP_HISTORY | IMPORT_REFERENCE | SKIP_SHEET
  headerRowIndex: integer('header_row_index').notNull().default(0),
  rowCount: integer('row_count').notNull().default(0),
  colCount: integer('col_count').notNull().default(0),
  headersJson: text('headers_json').default('[]'),
  validCount: integer('valid_count').notNull().default(0),
  invalidCount: integer('invalid_count').notNull().default(0),
  duplicateCount: integer('duplicate_count').notNull().default(0),
  formulaErrorCount: integer('formula_error_count').notNull().default(0),
  sheetStatus: text('sheet_status').notNull().default('READY'), // READY | EMPTY | HAS_ERRORS | IMPORTED | SKIPPED
  mappingJson: text('mapping_json').default('{}'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const excelImportErrors = pgTable('excel_import_errors', {
  id: serial('id').primaryKey(),
  importId: text('import_id').notNull(),
  sheetName: text('sheet_name').notNull(),
  rowNumber: integer('row_number').notNull().default(0),
  columnName: text('column_name'),
  sku: text('sku'),
  errorType: text('error_type').notNull(), // FORMULA_ERROR | DUPLICATE_SKU | MISSING_SKU | INVALID_VALUE | UNMAPPED
  rawValue: text('raw_value'),
  message: text('message').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const excelReferenceSummaries = pgTable('excel_reference_summaries', {
  id: serial('id').primaryKey(),
  summaryId: text('summary_id').notNull().unique(),
  importId: text('import_id').notNull(),
  sheetName: text('sheet_name').notNull(),
  rowIndex: integer('row_index').notNull().default(0),
  rowDataJson: text('row_data_json').notNull(),
  hubCode: text('hub_code').notNull().default('JBG'),
  createdAt: timestamp('created_at').defaultNow(),
});

// ============================================================================
// OPERATIONAL RESET SCHEDULER & AUDIT LOGS + REAL APPSHEET SYNC CONFIG
// ============================================================================

export const dccResetConfigs = pgTable('dcc_reset_configs', {
  id: serial('id').primaryKey(),
  hubCode: text('hub_code').notNull().unique(),
  resetFrequency: text('reset_frequency').notNull().default('MANUAL'), // MANUAL | DAILY | WEEKLY | MONTHLY
  resetTimeWib: text('reset_time_wib').notNull().default('00:00'), // HH:mm WIB
  resetDayOfWeek: integer('reset_day_of_week').default(1), // 0=Sun..6=Sat
  scheduledAtWib: text('scheduled_at_wib'), // ISO local WIB YYYY-MM-DDTHH:mm
  resetScope: text('reset_scope').notNull().default('ASSIGNMENTS_AND_COUNTING'), // ASSIGNMENTS_ONLY | ASSIGNMENTS_AND_COUNTING | MASTER_SKU_ONLY | ALL_OPERATIONAL
  autoResetEnabled: boolean('auto_reset_enabled').default(false),
  nextScheduledResetAt: timestamp('next_scheduled_reset_at'),
  lastResetAt: timestamp('last_reset_at'),
  lastResetBy: text('last_reset_by'),
  updatedBy: text('updated_by'),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const dccResetLogs = pgTable('dcc_reset_logs', {
  id: serial('id').primaryKey(),
  resetId: text('reset_id').notNull().unique(),
  hubCode: text('hub_code').notNull().default('JBG'),
  scope: text('scope').notNull(),
  triggerMode: text('trigger_mode').notNull().default('MANUAL'), // MANUAL | SCHEDULED
  cutoffBeforeWib: text('cutoff_before_wib'),
  affectedAssignments: integer('affected_assignments').notNull().default(0),
  affectedCountings: integer('affected_countings').notNull().default(0),
  affectedAudits: integer('affected_audits').notNull().default(0),
  affectedSkus: integer('affected_skus').notNull().default(0),
  reason: text('reason'),
  triggeredByUid: text('triggered_by_uid'),
  triggeredByName: text('triggered_by_name'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const appsheetConfigs = pgTable('appsheet_configs', {
  id: serial('id').primaryKey(),
  hubCode: text('hub_code').notNull().unique(),
  appId: text('app_id').default(''),
  accessKey: text('access_key').default(''),
  webhookUrl: text('webhook_url').default(''),
  inboundSecret: text('inbound_secret').default(''),
  tableMasterSku: text('table_master_sku').default('SKU_MASTER'),
  tableAssignments: text('table_assignments').default('DCC_ASSIGNMENTS'),
  tableCounting: text('table_counting').default('COUNTING_TRANSACTIONS'),
  tableTaAudits: text('table_ta_audits').default('TA_AUDITS'),
  autoSyncOnSubmit: boolean('auto_sync_on_submit').default(false),
  autoSyncOnPull: boolean('auto_sync_on_pull').default(false),
  lastSyncAt: timestamp('last_sync_at'),
  lastSyncStatus: text('last_sync_status'),
  lastSyncMessage: text('last_sync_message'),
  updatedBy: text('updated_by'),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// ============================================================================
// REAL DCC ASSET, DCC BASKET (HALAL), CLEANSING DDN, WAREHOUSE SCAN, PRESENCE, HUB MUSIC
// ============================================================================

export const dccAssets = pgTable('dcc_assets', {
  id: serial('id').primaryKey(),
  assetId: text('asset_id').notNull().unique(),
  hubCode: text('hub_code').notNull().default('JBG'),
  name: text('name').notNull(),
  category: text('category').notNull().default('Operasional'),
  condition: text('condition').notNull().default('Baik (Normal)'),
  qtySystem: integer('qty_system').notNull().default(1),
  qtyActual: integer('qty_actual').notNull().default(1),
  variance: integer('variance').notNull().default(0),
  evidenceUrl: text('evidence_url'),
  notes: text('notes'),
  verifiedBy: text('verified_by'),
  verifiedAt: timestamp('verified_at'),
  updatedAt: timestamp('updated_at').defaultNow(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const dccBaskets = pgTable('dcc_baskets', {
  id: serial('id').primaryKey(),
  basketId: text('basket_id').notNull().unique(),
  hubCode: text('hub_code').notNull().default('JBG'),
  basketType: text('basket_type').notNull(),
  standard: text('standard').notNull().default('Halal Segregation Standard'),
  systemQty: integer('system_qty').notNull().default(0),
  goodQty: integer('good_qty').notNull().default(0),
  badQty: integer('bad_qty').notNull().default(0),
  notes: text('notes'),
  verifiedBy: text('verified_by'),
  verifiedAt: timestamp('verified_at'),
  updatedAt: timestamp('updated_at').defaultNow(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const cleansingDdnItems = pgTable('cleansing_ddn_items', {
  id: serial('id').primaryKey(),
  ddnId: text('ddn_id').notNull().unique(),
  hubCode: text('hub_code').notNull().default('JBG'),
  doNumber: text('do_number').notNull(),
  vendor: text('vendor').notNull(),
  sku: text('sku').notNull(),
  productName: text('product_name').notNull(),
  qtyDo: integer('qty_do').notNull().default(0),
  qtyReceived: integer('qty_received').notNull().default(0),
  gapQty: integer('gap_qty').notNull().default(0),
  status: text('status').notNull().default('Farming Pending'), // Farming Pending | Resolved Clean
  ddnDate: text('ddn_date').notNull(),
  resolutionNotes: text('resolution_notes'),
  resolvedBy: text('resolved_by'),
  resolvedAt: timestamp('resolved_at'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const warehouseScanLogs = pgTable('warehouse_scan_logs', {
  id: serial('id').primaryKey(),
  scanId: text('scan_id').notNull().unique(),
  hubCode: text('hub_code').notNull().default('JBG'),
  scanMode: text('scan_mode').notNull().default('INBOUND'), // INBOUND | PUTAWAY | REPLENISH
  sku: text('sku').notNull(),
  productName: text('product_name').notNull(),
  productType: text('product_type').notNull().default('DRY'),
  slocFrom: text('sloc_from'),
  slocTo: text('sloc_to').notNull(),
  qty: integer('qty').notNull().default(0),
  expiredDate: text('expired_date'),
  remainingDays: integer('remaining_days'),
  wmsMinDaysRequired: integer('wms_min_days_required').default(60),
  shelfLifeDecision: text('shelf_life_decision').notNull().default('AMAN_INBOUND'), // AMAN_INBOUND | AMAN_SALES | HOLD_SHORT_ED | REJECT_EXPIRED | PUTAWAY_OK | REPLENISH_OK
  photoUrl: text('photo_url'),
  geoLocation: text('geo_location'),
  notes: text('notes'),
  scannedByUid: text('scanned_by_uid'),
  scannedByName: text('scanned_by_name'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const userPresence = pgTable('user_presence', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email'),
  fullName: text('full_name').notNull(),
  role: text('role').notNull(),
  hubCode: text('hub_code').notNull().default('JBG'),
  activeTab: text('active_tab').notNull().default('dashboard'),
  activeTabLabel: text('active_tab_label').notNull().default('Dashboard'),
  isOnline: boolean('is_online').default(true),
  lastSeenAt: timestamp('last_seen_at').defaultNow(),
});

export const hubMusicStates = pgTable('hub_music_states', {
  id: serial('id').primaryKey(),
  hubCode: text('hub_code').notNull().unique(),
  trackTitle: text('track_title').notNull().default('Lo-Fi Hub Chill Beats'),
  trackUrl: text('track_url').default(''),
  sourceType: text('source_type').notNull().default('SYNTH_RADIO'), // SYNTH_RADIO | STREAM_URL
  presetId: text('preset_id').default('lofi_chill'),
  isPlaying: boolean('is_playing').notNull().default(false),
  positionSec: integer('position_sec').notNull().default(0),
  startedAtEpochMs: text('started_at_epoch_ms').default('0'),
  updatedByUid: text('updated_by_uid'),
  updatedByName: text('updated_by_name'),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// ============================================================================
// SCHEDULE REQUESTS (IC / QA / SK -> LEADER), BA ONLINE REPORTS, SYSTEM BROADCASTS
// ============================================================================

export const dccScheduleRequests = pgTable('dcc_schedule_requests', {
  id: serial('id').primaryKey(),
  requestId: text('request_id').notNull().unique(),
  hubCode: text('hub_code').notNull().default('JBG'),
  requesterUid: text('requester_uid').notNull(),
  requesterName: text('requester_name').notNull(),
  requesterRole: text('requester_role').notNull().default('ic'),
  mpRole: text('mp_role').notNull().default('ic'),
  requestedDate: text('requested_date').notNull(),
  shiftName: text('shift_name').notNull().default('Shift Pagi'),
  productTypeFilter: text('product_type_filter').default('ALL'),
  requestedCount: integer('requested_count').notNull().default(50),
  selectionMode: text('selection_mode').notNull().default('RANDOM'), // RANDOM | MANUAL
  skusJson: text('skus_json').default('[]'),
  notes: text('notes'),
  status: text('status').notNull().default('PENDING'), // PENDING | APPROVED | REJECTED
  reviewedBy: text('reviewed_by'),
  reviewedAt: timestamp('reviewed_at'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const baReports = pgTable('ba_reports', {
  id: serial('id').primaryKey(),
  baId: text('ba_id').notNull().unique(),
  hubCode: text('hub_code').notNull().default('JBG'),
  title: text('title').notNull(),
  periodLabel: text('period_label').notNull(),
  shiftName: text('shift_name').notNull().default('Shift Operasional'),
  draftMode: text('draft_mode').notNull().default('AI_GENERATED'), // AI_GENERATED | MANUAL
  authorUid: text('author_uid').notNull(),
  authorName: text('author_name').notNull(),
  authorRole: text('author_role').notNull(),
  metricsSnapshotJson: text('metrics_snapshot_json').default('{}'),
  summaryMarkdown: text('summary_markdown').notNull(),
  promptNotes: text('prompt_notes'),
  status: text('status').notNull().default('DRAFT'), // DRAFT | FINAL
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const systemBroadcasts = pgTable('system_broadcasts', {
  id: serial('id').primaryKey(),
  broadcastId: text('broadcast_id').notNull().unique(),
  hubCode: text('hub_code').notNull().default('JBG'),
  category: text('category').notNull().default('KENDALA'), // KENDALA | UPDATE_WEB | PENGUMUMAN
  title: text('title').notNull(),
  message: text('message').notNull(),
  severity: text('severity').notNull().default('WARNING'), // INFO | WARNING | CRITICAL
  attachmentName: text('attachment_name'),
  attachmentDataUrl: text('attachment_data_url'),
  promptCommand: text('prompt_command'),
  aiSummary: text('ai_summary'),
  isPinned: boolean('is_pinned').default(false),
  createdByUid: text('created_by_uid').notNull(),
  createdByName: text('created_by_name').notNull(),
  createdByRole: text('created_by_role').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

// ============================================================================
// COMPLIANCE / KOMPLAIN / TUGAS ANTAR ROLE & NOTED APP (PRIVATE BY DEFAULT)
// ============================================================================

export const hubComplianceTasks = pgTable('hub_compliance_tasks', {
  id: serial('id').primaryKey(),
  ticketId: text('ticket_id').notNull().unique(),
  hubCode: text('hub_code').notNull().default('JBG'),
  ticketType: text('ticket_type').notNull().default('TUGAS_ANTAR_ROLE'), // COMPLIANCE | KOMPLAIN | TUGAS_ANTAR_ROLE
  priority: text('priority').notNull().default('NORMAL'), // LOW | NORMAL | HIGH | URGENT
  title: text('title').notNull(),
  description: text('description').notNull(),
  fromUid: text('from_uid').notNull(),
  fromName: text('from_name').notNull(),
  fromRole: text('from_role').notNull(),
  fromAvatar: text('from_avatar'),
  targetRole: text('target_role').notNull().default('ALL'),
  targetUid: text('target_uid'),
  targetName: text('target_name'),
  relatedSku: text('related_sku'),
  relatedSloc: text('related_sloc'),
  evidenceUrl: text('evidence_url'),
  status: text('status').notNull().default('OPEN'), // OPEN | IN_PROGRESS | RESOLVED | CLOSED
  resolutionNotes: text('resolution_notes'),
  resolvedByName: text('resolved_by_name'),
  resolvedAt: timestamp('resolved_at'),
  dueDate: text('due_date'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const hubNotes = pgTable('hub_notes', {
  id: serial('id').primaryKey(),
  noteId: text('note_id').notNull().unique(),
  hubCode: text('hub_code').notNull().default('JBG'),
  authorUid: text('author_uid').notNull(),
  authorName: text('author_name').notNull(),
  authorRole: text('author_role').notNull(),
  authorAvatar: text('author_avatar'),
  title: text('title').notNull(),
  content: text('content').notNull(),
  category: text('category').notNull().default('Umum'),
  colorTag: text('color_tag').notNull().default('slate'),
  visibility: text('visibility').notNull().default('PRIVATE'), // PRIVATE | SHARED_USERS | SHARED_ROLE | PUBLIC_HUB
  sharedWithUidsJson: text('shared_with_uids_json').default('[]'),
  sharedWithRolesJson: text('shared_with_roles_json').default('[]'),
  isPinned: boolean('is_pinned').default(false),
  attachmentName: text('attachment_name'),
  attachmentDataUrl: text('attachment_data_url'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});
