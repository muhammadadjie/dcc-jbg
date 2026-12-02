import * as XLSX from 'xlsx';
import {
  CleansingDdnRecord,
  CountingFraudFlag,
  CountingTransactionRecord,
  DccAssetRecord,
  DccAssignmentRecord,
  DccBasketRecord,
  DccTask,
  MasterSkuRecord,
  TaAuditRecord,
  WarehouseScanLogRecord,
} from '../types';

export interface AppSheetSyncConfig {
  webhookUrl: string;
  appSheetAppId?: string;
  appSheetApiKey?: string;
  tableName: string;
  autoSyncOnComplete: boolean;
  destinationDriveSheetUrl?: string;
}

export const DEFAULT_APPSHEET_CONFIG: AppSheetSyncConfig = {
  webhookUrl: '',
  appSheetAppId: '',
  tableName: 'COUNTING_TRANSACTIONS',
  autoSyncOnComplete: false,
  destinationDriveSheetUrl: '',
};

export interface AppSheetRowRecord {
  Task_Key: string;
  Hub_Code: string;
  Batch_ID: string;
  SKU_Code: string;
  Product_Name: string;
  Category: string;
  SLoc_Rack: string;
  System_Qty: number;
  Fisik_Good: number;
  Fisik_Bad: number;
  Sales_Qty: number;
  Actual_Qty: number;
  Variance: number;
  LDP_Qty: number;
  LBH_Qty: number;
  SLoc_Status: string;
  Unmatch_Reason: string;
  Expired_Date: string;
  MSLTC_Status: string;
  Bad_Stock_Reason: string;
  Screening_Status: string;
  Screened_By: string;
  TA_Status: string;
  TA_Auditor: string;
  TA_Notes: string;
  Photo_Evidence_URL: string;
  Audit_Timestamp_WIB: string;
}

export function formatWibTimestamp(isoOrDate?: string | Date | null): string {
  if (!isoOrDate) return '-';
  const dt = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(dt.getTime())) return String(isoOrDate);
  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(dt);
  return `${formatted.replace(/\./g, ':')} WIB`;
}

export function parseFraudFlags(raw?: string | null): CountingFraudFlag[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function parseRawDataJson(raw?: string | null): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function parseRawHeadersJson(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

/**
 * Format internal DccTasks into AppSheet & Google Sheets standard tabular schema
 */
export function formatTasksForAppSheet(tasks: DccTask[], hubCode: string = 'JBG'): AppSheetRowRecord[] {
  return tasks.map((task) => {
    const variance =
      task.variance ??
      (task.actualQty !== undefined && task.actualQty !== null ? task.actualQty - task.systemQty : 0);
    const ldpQty = variance < 0 ? Math.abs(variance) : 0;
    const lbhQty = variance > 0 ? variance : 0;

    return {
      Task_Key: task.id,
      Hub_Code: hubCode,
      Batch_ID: task.batchId || 'BATCH-MANUAL',
      SKU_Code: task.sku,
      Product_Name: task.productName || 'Item Hub JBG',
      Category: task.category || 'Reguler',
      SLoc_Rack: task.sloc,
      System_Qty: task.systemQty || 0,
      Fisik_Good: task.fisikGood || 0,
      Fisik_Bad: task.fisikBad || 0,
      Sales_Qty: task.salesQty || 0,
      Actual_Qty: task.actualQty ?? (task.status === 'Sudah' ? task.systemQty : 0),
      Variance: variance,
      LDP_Qty: ldpQty,
      LBH_Qty: lbhQty,
      SLoc_Status: task.slocMatchStatus || task.condition || 'Match',
      Unmatch_Reason: task.unmatchReason || '',
      Expired_Date: task.expiredDate || '',
      MSLTC_Status: task.msltcStatus || 'SKU Aman',
      Bad_Stock_Reason: task.badStockReason || '',
      Screening_Status: task.status,
      Screened_By: task.screenedByName || 'Petugas Hub',
      TA_Status: task.taStatus || 'Pending',
      TA_Auditor: task.auditedByName || '',
      TA_Notes: task.taNotes || '',
      Photo_Evidence_URL: task.evidencePhotoUrl
        ? task.evidencePhotoUrl.startsWith('data:')
          ? '[Base64 Captured Image]'
          : task.evidencePhotoUrl
        : '',
      Audit_Timestamp_WIB: formatWibTimestamp(task.screenedAt || task.updatedAt || new Date()),
    };
  });
}

/**
 * Download live PostgreSQL Counting Transactions directly to Excel (.xlsx)
 * Mobile-friendly browser Blob download + includes WIB Timestamp, SLOC, Fraud Flags & Original Excel columns.
 */
export function exportCountingToExcel(
  transactions: CountingTransactionRecord[],
  hubCode: string = 'JBG',
  filenamePrefix: string = 'Hasil_Counting_DCC'
): number {
  if (!transactions || transactions.length === 0) return 0;

  const extraColsSet = new Set<string>();
  transactions.forEach((tx) => {
    const raw = parseRawDataJson(tx.rawDataJson);
    Object.keys(raw).forEach((k) => extraColsSet.add(k));
  });
  const extraCols = Array.from(extraColsSet);

  const rows = transactions.map((tx, idx) => {
    const flags = parseFraudFlags(tx.fraudFlagsJson);
    const raw = parseRawDataJson(tx.rawDataJson);
    const base: Record<string, any> = {
      No: idx + 1,
      Counting_ID: tx.countingId,
      Assignment_ID: tx.assignmentId,
      Hub: tx.hubCode || hubCode,
      Timestamp_WIB: formatWibTimestamp(tx.submittedAt || tx.createdAt),
      SKU: tx.sku,
      Nama_Produk: tx.productName || tx.sku,
      Tipe_Produk: tx.productType || '',
      SLOC_Sistem: tx.slocSystem,
      SLOC_Aktual: tx.slocActual,
      SLOC_Status: tx.slocMatchStatus,
      Alasan_SLOC_Unmatch: tx.unmatchReason || '',
      Qty_Sistem: tx.systemStock,
      Available_Sistem: tx.availableSystem,
      Fisik_Good: tx.fisikGood,
      Fisik_Bad: tx.fisikBad,
      Sales_Qty: tx.salesQty,
      Total_Fisik: tx.totalFisik,
      Gap_Variance: tx.variance,
      Hasil_Counting: tx.result,
      Status_Validasi_TA: tx.latestAudit?.validationStatus || 'PENDING',
      Keputusan_TA_Gate: tx.latestAudit?.auditResult || 'PENDING',
      Auditor_TA: tx.latestAudit?.auditorName || '',
      Batch: tx.batchCode || '',
      Expired_Date: tx.expiredDate || '',
      WMS_Context: tx.wmsContext || 'GENERAL',
      WMS_Min_Days: tx.wmsMinDays ?? '',
      MSLTC_Status: tx.msltcStatus || '',
      Alasan_Bad_Stock: tx.badStockReason || '',
      PIC_Counting: tx.countedByName || '',
      GeoLocation_GPS: tx.geoLocation || '',
      Durasi_Hitung_Detik: tx.countingDurationSec ?? '',
      Skor_Anomali: tx.fraudScore ?? 0,
      Indikasi_Anomali_Fraud: flags.map((f) => f.label).join(' | '),
      Remarks: tx.remarks || '',
      Evidence_Foto: tx.evidenceUrl
        ? tx.evidenceUrl.startsWith('data:')
          ? '[Foto Evidence Terlampir]'
          : tx.evidenceUrl
        : '',
      Versi: `v${tx.versionNo}`,
      Recount: tx.isRecount ? 'YA' : 'TIDAK',
    };

    for (const col of extraCols) {
      if (!(col in base)) {
        base[`Excel_${col}`] = raw[col] ?? '';
      }
    }
    return base;
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `Counting_${hubCode}`);
  const stamp = new Date().toISOString().slice(0, 10);
  const fileName = `${filenamePrefix}_${hubCode}_${stamp}.xlsx`;

  // Use Blob URL download so Android Chrome & iOS Safari handle mobile downloads cleanly
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1000);

  return rows.length;
}

/**
 * Ekspor data DccTask ke file Excel (.xlsx)
 */
export function exportToGoogleDriveExcel(
  tasks: DccTask[],
  hubCode: string = 'JBG',
  filenamePrefix: string = 'AppSheet_Sync_JBG'
): void {
  const records = formatTasksForAppSheet(tasks, hubCode);
  const worksheet = XLSX.utils.json_to_sheet(records);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'AppSheet_DCC_Opname');

  const dateStr = new Date().toISOString().slice(0, 10);
  const out = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenamePrefix}_${dateStr}.xlsx`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1000);
}

/**
 * Ekspor data ke CSV berstandar RFC4180 untuk sinkronisasi Google Sheets
 */
export function exportToGoogleSheetsCsv(tasks: DccTask[], hubCode: string = 'JBG'): void {
  const records = formatTasksForAppSheet(tasks, hubCode);
  if (records.length === 0) return;

  const headers = Object.keys(records[0]) as (keyof AppSheetRowRecord)[];
  const csvRows: string[] = [];
  csvRows.push(headers.join(','));

  records.forEach((row) => {
    const values = headers.map((header) => {
      const val = row[header];
      const escaped = String(val ?? '').replace(/"/g, '""');
      return `"${escaped}"`;
    });
    csvRows.push(values.join(','));
  });

  const blob = new Blob([csvRows.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `GoogleSheets_DCC_Hub_${hubCode}_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1000);
}

function triggerXlsxDownload(wb: XLSX.WorkBook, fileName: string) {
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1000);
}

function sheetFromObjectsOrHeaders(rows: Array<Record<string, any>>, headers: string[]): XLSX.WorkSheet {
  if (rows.length > 0) {
    return XLSX.utils.json_to_sheet(rows, { header: headers });
  }
  return XLSX.utils.aoa_to_sheet([headers]);
}

/**
 * Generate a complete 8-sheet AppSheet & Operational Excel Workbook (.xlsx)
 * Ready to upload to Google Drive / Google Sheets and connect straight to AppSheet Counting & TA Hub.
 */
export function exportAppSheetFullTemplateWorkbook(params: {
  hubCode?: string;
  masterSkus?: MasterSkuRecord[];
  assignments?: DccAssignmentRecord[];
  transactions?: CountingTransactionRecord[];
  audits?: TaAuditRecord[];
  warehouseScans?: WarehouseScanLogRecord[];
  assets?: DccAssetRecord[];
  baskets?: DccBasketRecord[];
  ddnItems?: CleansingDdnRecord[];
}): string {
  const hub = (params.hubCode || 'JBG').toUpperCase();
  const wb = XLSX.utils.book_new();

  // 1. SKU_MASTER
  const skuHeaders = [
    'Stock_Key', 'Hub_Code', 'SKU', 'Product_Name', 'Product_Type',
    'Category_L1', 'Category_L2', 'SLOC', 'System_Stock', 'Available_System',
    'Inventory_Status', 'Barcode', 'Frequency', 'Image_URL',
  ];
  const skuRows = (params.masterSkus || []).map((m) => ({
    Stock_Key: m.stockKey,
    Hub_Code: m.hubCode,
    SKU: m.sku,
    Product_Name: m.productName,
    Product_Type: m.productType,
    Category_L1: m.categoryL1 || '',
    Category_L2: m.categoryL2 || '',
    SLOC: m.sloc,
    System_Stock: m.systemStock,
    Available_System: m.availableSystem,
    Inventory_Status: m.inventoryStatus || 'Active',
    Barcode: m.barcode || '',
    Frequency: m.frequency || 'Weekly',
    Image_URL: m.imageUrl || '',
  }));
  XLSX.utils.book_append_sheet(wb, sheetFromObjectsOrHeaders(skuRows, skuHeaders), 'SKU_MASTER');

  // 2. DCC_ASSIGNMENTS
  const assignHeaders = [
    'Assignment_ID', 'Hub_Code', 'Period', 'SKU', 'Product_Name', 'Product_Type',
    'SLOC_System', 'System_Stock', 'Available_System', 'MP_Role', 'PIC_Name',
    'Leader_Name', 'DCC_Date', 'Target_Date', 'Frequency', 'Priority', 'Status', 'Is_Recount',
  ];
  const assignRows = (params.assignments || []).map((a) => ({
    Assignment_ID: a.assignmentId,
    Hub_Code: a.hubCode,
    Period: a.period,
    SKU: a.sku,
    Product_Name: a.productName,
    Product_Type: a.productType,
    SLOC_System: a.sloc,
    System_Stock: a.systemStock,
    Available_System: a.availableSystem,
    MP_Role: a.mpRole,
    PIC_Name: a.picName,
    Leader_Name: a.leaderName || '',
    DCC_Date: a.dccDate,
    Target_Date: a.targetDate || '',
    Frequency: a.frequency,
    Priority: a.priority,
    Status: a.status,
    Is_Recount: a.isRecount ? 'YES' : 'NO',
  }));
  XLSX.utils.book_append_sheet(wb, sheetFromObjectsOrHeaders(assignRows, assignHeaders), 'DCC_ASSIGNMENTS');

  // 3. COUNTING_TRANSACTIONS
  const cntHeaders = [
    'Counting_ID', 'Assignment_ID', 'Hub_Code', 'SKU', 'Product_Name', 'SLOC_System',
    'SLOC_Actual', 'SLOC_Match_Status', 'Unmatch_Reason', 'System_Stock', 'Available_System',
    'Fisik_Good', 'Fisik_Bad', 'Sales_Qty', 'Total_Fisik', 'Variance', 'Result',
    'Batch_Code', 'Expired_Date', 'WMS_Context', 'WMS_Min_Days', 'MSLTC_Status',
    'Bad_Stock_Reason', 'Counted_By_Name', 'GeoLocation_GPS', 'Submitted_At_WIB', 'Remarks', 'Evidence_URL',
  ];
  const cntRows = (params.transactions || []).map((t) => ({
    Counting_ID: t.countingId,
    Assignment_ID: t.assignmentId,
    Hub_Code: t.hubCode,
    SKU: t.sku,
    Product_Name: t.productName || t.sku,
    SLOC_System: t.slocSystem,
    SLOC_Actual: t.slocActual,
    SLOC_Match_Status: t.slocMatchStatus,
    Unmatch_Reason: t.unmatchReason || '',
    System_Stock: t.systemStock,
    Available_System: t.availableSystem,
    Fisik_Good: t.fisikGood,
    Fisik_Bad: t.fisikBad,
    Sales_Qty: t.salesQty,
    Total_Fisik: t.totalFisik,
    Variance: t.variance,
    Result: t.result,
    Batch_Code: t.batchCode || '',
    Expired_Date: t.expiredDate || '',
    WMS_Context: t.wmsContext || 'GENERAL',
    WMS_Min_Days: t.wmsMinDays ?? '',
    MSLTC_Status: t.msltcStatus || '',
    Bad_Stock_Reason: t.badStockReason || '',
    Counted_By_Name: t.countedByName || '',
    GeoLocation_GPS: t.geoLocation || '',
    Submitted_At_WIB: formatWibTimestamp(t.submittedAt || t.createdAt),
    Remarks: t.remarks || '',
    Evidence_URL: t.evidenceUrl?.startsWith('data:') ? '[Photo Attached in Web]' : t.evidenceUrl || '',
  }));
  XLSX.utils.book_append_sheet(wb, sheetFromObjectsOrHeaders(cntRows, cntHeaders), 'COUNTING_TRANSACTIONS');

  // 4. TA_AUDITS
  const auditHeaders = [
    'Audit_ID', 'Counting_ID', 'Assignment_ID', 'Hub_Code', 'SKU', 'SLOC',
    'System_Stock', 'Physical_Result', 'Variance',
    'Audit_Result', 'Match_Status', 'Validation_Status', 'Auditor_Name',
    'Audit_Notes', 'Audited_At_WIB',
  ];
  const auditRows = (params.audits || []).map((au) => ({
    Audit_ID: au.auditId,
    Counting_ID: au.countingId,
    Assignment_ID: au.assignmentId,
    Hub_Code: au.hubCode,
    SKU: au.sku,
    SLOC: au.sloc,
    System_Stock: au.systemStock,
    Physical_Result: au.physicalResult,
    Variance: au.variance,
    Audit_Result: au.auditResult,
    Match_Status: au.matchStatus,
    Validation_Status: au.validationStatus,
    Auditor_Name: au.auditorName || '',
    Audit_Notes: au.auditNotes || '',
    Audited_At_WIB: formatWibTimestamp(au.createdAt),
  }));
  XLSX.utils.book_append_sheet(wb, sheetFromObjectsOrHeaders(auditRows, auditHeaders), 'TA_AUDITS');

  // 5. WAREHOUSE_SCANS
  const scanHeaders = [
    'Scan_ID', 'Hub_Code', 'Scan_Mode', 'SKU', 'Product_Name',
    'Product_Type', 'SLOC_From', 'SLOC_To', 'Qty', 'Expired_Date',
    'Remaining_Days', 'Min_Days_Required', 'Shelf_Life_Decision', 'Operator_Name', 'GeoLocation_GPS',
    'Notes', 'Created_At_WIB',
  ];
  const scanRows = (params.warehouseScans || []).map((s) => ({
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
    Created_At_WIB: formatWibTimestamp(s.createdAt),
  }));
  XLSX.utils.book_append_sheet(wb, sheetFromObjectsOrHeaders(scanRows, scanHeaders), 'WAREHOUSE_SCANS');

  // 6. DCC_ASSETS
  const assetHeaders = [
    'Asset_ID', 'Hub_Code', 'Asset_Name', 'Category',
    'Condition', 'Qty_System', 'Qty_Actual', 'Variance', 'Verified_By', 'Verified_At_WIB', 'Notes',
  ];
  const assetRows = (params.assets || []).map((a) => ({
    Asset_ID: a.assetId,
    Hub_Code: a.hubCode,
    Asset_Name: a.name,
    Category: a.category,
    Condition: a.condition,
    Qty_System: a.qtySystem,
    Qty_Actual: a.qtyActual,
    Variance: a.variance,
    Verified_By: a.verifiedBy || '',
    Verified_At_WIB: formatWibTimestamp(a.verifiedAt || a.updatedAt),
    Notes: a.notes || '',
  }));
  XLSX.utils.book_append_sheet(wb, sheetFromObjectsOrHeaders(assetRows, assetHeaders), 'DCC_ASSETS');

  // 7. DCC_BASKETS
  const basketHeaders = [
    'Basket_ID', 'Hub_Code', 'Basket_Type', 'Standard',
    'System_Qty', 'Good_Qty', 'Bad_Qty', 'Verified_By', 'Verified_At_WIB', 'Notes',
  ];
  const basketRows = (params.baskets || []).map((b) => ({
    Basket_ID: b.basketId,
    Hub_Code: b.hubCode,
    Basket_Type: b.basketType,
    Standard: b.standard,
    System_Qty: b.systemQty,
    Good_Qty: b.goodQty,
    Bad_Qty: b.badQty,
    Verified_By: b.verifiedBy || '',
    Verified_At_WIB: formatWibTimestamp(b.verifiedAt || b.updatedAt),
    Notes: b.notes || '',
  }));
  XLSX.utils.book_append_sheet(wb, sheetFromObjectsOrHeaders(basketRows, basketHeaders), 'DCC_BASKETS');

  // 8. CLEANSING_DDN
  const ddnHeaders = [
    'DDN_ID', 'Hub_Code', 'DO_Number', 'Vendor', 'SKU', 'Product_Name',
    'Qty_DO', 'Qty_Received', 'Gap_Qty', 'Status', 'DDN_Date', 'Resolved_By', 'Resolution_Notes',
  ];
  const ddnRows = (params.ddnItems || []).map((d) => ({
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
  XLSX.utils.book_append_sheet(wb, sheetFromObjectsOrHeaders(ddnRows, ddnHeaders), 'CLEANSING_DDN');

  const stamp = new Date().toISOString().slice(0, 10);
  const fileName = `TA_HUB_DCC_${hub}_AppSheet_Master_${stamp}.xlsx`;
  triggerXlsxDownload(wb, fileName);
  return fileName;
}

export function exportWarehouseScansToExcel(scans: WarehouseScanLogRecord[], hubCode: string = 'JBG'): number {
  if (!scans.length) return 0;
  const rows = scans.map((s, idx) => ({
    No: idx + 1,
    Scan_ID: s.scanId,
    Hub: s.hubCode,
    Mode: s.scanMode,
    Timestamp_WIB: formatWibTimestamp(s.createdAt),
    SKU: s.sku,
    Nama_Produk: s.productName,
    Tipe: s.productType,
    SLOC_Asal: s.slocFrom || '',
    SLOC_Tujuan: s.slocTo || '',
    Qty: s.qty,
    Expired_Date: s.expiredDate || '',
    Sisa_Hari: s.remainingDays ?? '',
    Min_Hari_Wajib: s.wmsMinDaysRequired ?? '',
    Status_WMS_ED: s.shelfLifeDecision,
    Operator: s.scannedByName || '',
    GPS_Lokasi: s.geoLocation || '',
    Catatan: s.notes || '',
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), `Scan_WMS_${hubCode}`);
  triggerXlsxDownload(wb, `Scan_WMS_${hubCode}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  return rows.length;
}

export function exportProjectsToExcel(params: {
  hubCode?: string;
  assets: DccAssetRecord[];
  baskets: DccBasketRecord[];
  ddnItems: CleansingDdnRecord[];
}): string {
  const hub = params.hubCode || 'JBG';
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    sheetFromObjectsOrHeaders(
      params.assets.map((a) => ({
        Asset_ID: a.assetId,
        Nama_Asset: a.name,
        Kategori: a.category,
        Kondisi: a.condition,
        Qty_Sistem: a.qtySystem,
        Qty_Aktual: a.qtyActual,
        Variance: a.variance,
        PIC: a.verifiedBy || '',
        Verifikasi_WIB: formatWibTimestamp(a.verifiedAt || a.updatedAt),
        Catatan: a.notes || '',
      })),
      ['Asset_ID', 'Nama_Asset', 'Kategori', 'Kondisi', 'Qty_Sistem', 'Qty_Aktual', 'Variance', 'PIC', 'Verifikasi_WIB', 'Catatan']
    ),
    'DCC_Asset'
  );
  XLSX.utils.book_append_sheet(
    wb,
    sheetFromObjectsOrHeaders(
      params.baskets.map((b) => ({
        Basket_ID: b.basketId,
        Tipe_Keranjang: b.basketType,
        Standar_Halal: b.standard,
        Qty_Sistem: b.systemQty,
        Qty_Good: b.goodQty,
        Qty_Rusak: b.badQty,
        PIC: b.verifiedBy || '',
        Verifikasi_WIB: formatWibTimestamp(b.verifiedAt || b.updatedAt),
        Catatan: b.notes || '',
      })),
      ['Basket_ID', 'Tipe_Keranjang', 'Standar_Halal', 'Qty_Sistem', 'Qty_Good', 'Qty_Rusak', 'PIC', 'Verifikasi_WIB', 'Catatan']
    ),
    'DCC_Basket'
  );
  XLSX.utils.book_append_sheet(
    wb,
    sheetFromObjectsOrHeaders(
      params.ddnItems.map((d) => ({
        DDN_ID: d.ddnId,
        No_DO: d.doNumber,
        Vendor: d.vendor,
        SKU: d.sku,
        Nama_Produk: d.productName,
        Qty_DO: d.qtyDo,
        Qty_Terima: d.qtyReceived,
        Gap_Qty: d.gapQty,
        Status: d.status,
        Tanggal_DDN: d.ddnDate,
        PIC_Resolve: d.resolvedBy || '',
        Catatan: d.resolutionNotes || '',
      })),
      ['DDN_ID', 'No_DO', 'Vendor', 'SKU', 'Nama_Produk', 'Qty_DO', 'Qty_Terima', 'Gap_Qty', 'Status', 'Tanggal_DDN', 'PIC_Resolve', 'Catatan']
    ),
    'Cleansing_DDN'
  );
  const fileName = `Operasional_Asset_Basket_DDN_${hub}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  triggerXlsxDownload(wb, fileName);
  return fileName;
}

/**
 * Real Server-Side AppSheet / Google Apps Script Dispatch (NO FAKE/SIMULATED SUCCESS)
 */
export async function dispatchAppSheetServerSync(params: {
  token: string;
  hubCode: string;
  targets?: Array<
    'master_skus' | 'assignments' | 'counting' | 'ta_audits' | 'warehouse_scans' | 'assets' | 'baskets' | 'ddn'
  >;
}): Promise<{
  success: boolean;
  message: string;
  rowsSynced: number;
  details?: any;
}> {
  const res = await fetch('/api/dcc/appsheet/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.token}`,
    },
    body: JSON.stringify({
      hubCode: params.hubCode,
      targets: params.targets || ['counting', 'assignments', 'ta_audits'],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      success: false,
      message: data.error || `Gagal sinkronisasi ke AppSheet / Apps Script (HTTP ${res.status}).`,
      rowsSynced: 0,
      details: data,
    };
  }
  return {
    success: Boolean(data.success),
    message: data.message || 'Sinkronisasi berhasil.',
    rowsSynced: Number(data.rowsSynced) || 0,
    details: data,
  };
}
