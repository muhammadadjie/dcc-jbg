import * as XLSX from 'xlsx';
import {
  ExcelErrorType,
  ExcelSheetImportMode,
  ProductType,
} from '../types';
import { normalizeProductType } from './rolePermissions';

export type CanonicalExcelField =
  | 'locationId'
  | 'productId'
  | 'sku'
  | 'productName'
  | 'productType'
  | 'sloc'
  | 'slocActual'
  | 'systemStock'
  | 'availableSystem'
  | 'qtyActual'
  | 'gap'
  | 'categoryL1'
  | 'categoryL2'
  | 'inventoryStatus'
  | 'barcode'
  | 'frequency'
  | 'sourceTimestamp'
  | 'ketSloc'
  | 'actionTaken'
  | 'remarks'
  | 'remarksSloc';

export interface SheetColumnMapping {
  locationId?: string;
  productId?: string;
  sku?: string;
  productName?: string;
  productType?: string;
  sloc?: string;
  slocActual?: string;
  systemStock?: string;
  availableSystem?: string;
  qtyActual?: string;
  gap?: string;
  categoryL1?: string;
  categoryL2?: string;
  inventoryStatus?: string;
  barcode?: string;
  frequency?: string;
  sourceTimestamp?: string;
  ketSloc?: string;
  actionTaken?: string;
  remarks?: string;
  remarksSloc?: string;
}

export interface SheetValidationIssue {
  sheetName: string;
  rowNumber: number; // 1-indexed Excel row
  columnName?: string;
  sku?: string;
  errorType: ExcelErrorType;
  rawValue?: string;
  message: string;
}

export interface InspectedSheet {
  name: string;
  sheetIndex: number;
  totalRawRows: number;
  colCount: number;
  estimatedDataRows: number;
  headerRowIndex: number; // 0-indexed
  headers: string[];
  mapping: SheetColumnMapping;
  relevanceScore: number;
  inferredTypeHint: ProductType | null;
  recommendedMode: ExcelSheetImportMode;
  selectedMode: ExcelSheetImportMode;
  validCount: number;
  invalidCount: number;
  duplicateCount: number;
  formulaErrorCount: number;
  sheetStatus: 'READY' | 'EMPTY' | 'HAS_ERRORS';
  issues: SheetValidationIssue[];
  previewRows: Record<string, any>[];
  rawMatrix: any[][];
  errorCells: Map<string, string>; // key: `${row}:${col}` -> raw error string like '#REF!'
  numericCells: Map<string, number>; // key: `${row}:${col}` -> exact IEEE numeric cell.v from SheetJS
}

export interface ParsedMasterSkuRow {
  locationId?: string;
  productId?: string;
  sku: string;
  productName: string;
  productType: ProductType;
  categoryL1: string;
  categoryL2: string;
  hubCode: string;
  sloc: string;
  systemStock: number;
  availableSystem: number;
  inventoryStatus: string;
  barcode?: string;
  frequency: string;
  sourceTimestamp?: string;
  sourceSheet: string;
  rawHeaders: string[];
  rawData: Record<string, string>;
}

export interface ParsedCountingHistoryRow {
  sku: string;
  productName: string;
  productType: ProductType;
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
  sourceType: 'IMPORTED_HISTORY' | 'BACKUP_HISTORY';
  rawData: Record<string, string>;
}

const EXCEL_ERROR_TOKENS = ['#REF!', '#N/A', '#VALUE!', '#DIV/0!', '#NAME?', '#NUM!', '#NULL!', '#GETTING_DATA'];

const FIELD_CANDIDATES: Record<CanonicalExcelField, string[]> = {
  locationId: ['locationid', 'locid', 'hubid'],
  productId: ['productid', 'prodid'],
  sku: [
    'skunumber',
    'skuid',
    'sku',
    'itemcode',
    'kodebarang',
    'kodesku',
    'partnumber',
    'productcode',
    'itemid',
    'article',
  ],
  productName: [
    'productname',
    'namaproduk',
    'namabarang',
    'itemname',
    'skudesc',
    'skudescription',
    'description',
    'deskripsi',
    'nama',
  ],
  productType: [
    'producttypename',
    'producttype',
    'tipeproduk',
    'storagetype',
    'tempzone',
    'zone',
    'type',
    'tipe',
    'jenis',
    'divisi',
  ],
  sloc: [
    'slocsystems',
    'slocsystem',
    'rackname',
    'slocrak',
    'sloc',
    'storagelocation',
    'msltcsloc',
    'rak',
    'rack',
    'bin',
    'lokasi',
    'location',
    'binlocation',
  ],
  slocActual: ['slocactual', 'actualsloc', 'rakaktual', 'lokasifisik'],
  systemStock: [
    'qtysystem',
    'systemstock',
    'stocksystem',
    'systemqty',
    'sysqty',
    'stoksistem',
    'qtysistem',
    'sumofquantity',
    'totalstock',
    'soh',
    'onhand',
    'stockonhand',
    'stock',
  ],
  availableSystem: [
    'availablesystem',
    'stockavailable',
    'availablestock',
    'stokavailable',
    'stokavail',
    'stockavail',
    'qtyavailable',
    'availableqty',
    'availqty',
    'availstock',
    'available',
    'avail',
    'ats',
  ],
  qtyActual: ['qtyactual', 'actualqty', 'totalfisik', 'qtyfisik', 'fisik', 'actualstock'],
  gap: ['gap', 'variance', 'selisih', 'diff', 'difference'],
  categoryL1: ['l1categoryname', 'categoryl1', 'catl1', 'category1', 'maincategory', 'category', 'kategori'],
  categoryL2: ['l2categoryname', 'categoryl2', 'catl2', 'category2', 'subcategory', 'subkategori'],
  inventoryStatus: ['inventorystatus', 'invstatus', 'aif', 'sotoday', 'status', 'statusproduk'],
  barcode: ['barcode', 'ean', 'upc', 'gtin'],
  frequency: ['frequency', 'frekuensi', 'freq', 'cycle', 'periode'],
  sourceTimestamp: ['sohlatesttimestamp', 'timestamp', 'date', 'tanggal', 'updatedat'],
  ketSloc: ['ketsloc', 'keterangansloc', 'slocnote'],
  actionTaken: ['action', 'tindakan', 'aksi'],
  remarks: ['remarks', 'notes', 'catatan', 'keterangan'],
  remarksSloc: ['remarkssloc', 'slocremarks', 'catatansloc'],
};

function normHeader(val: any): string {
  return String(val ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function isExcelFormulaErrorValue(val: any): boolean {
  if (val === null || val === undefined) return false;
  const s = String(val).trim().toUpperCase();
  return EXCEL_ERROR_TOKENS.some((tok) => s === tok || s.startsWith(tok));
}

/**
 * Parses numeric values cleanly without turning "14.0" into 140.
 * Explicitly returns null if broken formula token is encountered.
 */
export function parseExcelNumberStrict(raw: any): { value: number; isError: boolean; rawError?: string } {
  if (isExcelFormulaErrorValue(raw)) {
    return { value: 0, isError: true, rawError: String(raw).trim() };
  }
  return { value: parseExcelNumber(raw), isError: false };
}

/**
 * Parses numeric values cleanly without turning "14.0" into 140.
 */
export function parseExcelNumber(raw: any): number {
  if (raw === null || raw === undefined || raw === '') return 0;
  if (isExcelFormulaErrorValue(raw)) return 0;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.round(raw) : 0;
  }

  const s = String(raw).trim();
  if (!s) return 0;

  const cleaned = s.replace(/[^0-9.,-]/g, '');
  if (!cleaned) return 0;

  const hasDot = cleaned.includes('.');
  const hasComma = cleaned.includes(',');

  // Both '.' and ',' present (e.g. "1.200,00" ID format vs "1,200.00" US format)
  if (hasDot && hasComma) {
    const lastDot = cleaned.lastIndexOf('.');
    const lastComma = cleaned.lastIndexOf(',');
    if (lastComma > lastDot) {
      // Indonesian/European: '.' thousands, ',' decimal
      const normalized = cleaned.replace(/\./g, '').replace(',', '.');
      const parsed = parseFloat(normalized);
      return Number.isFinite(parsed) ? Math.round(parsed) : 0;
    } else {
      // US: ',' thousands, '.' decimal
      const normalized = cleaned.replace(/,/g, '');
      const parsed = parseFloat(normalized);
      return Number.isFinite(parsed) ? Math.round(parsed) : 0;
    }
  }

  if (/^-?\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    const parsed = parseInt(cleaned.replace(/\./g, ''), 10);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  if (/^-?\d{1,3}(,\d{3})+$/.test(cleaned)) {
    const parsed = parseInt(cleaned.replace(/,/g, ''), 10);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  if (/^-?\d+\.\d+$/.test(cleaned)) {
    const parsed = parseFloat(cleaned);
    return Number.isFinite(parsed) ? Math.round(parsed) : 0;
  }

  if (/^-?\d+,\d+$/.test(cleaned)) {
    const parsed = parseFloat(cleaned.replace(',', '.'));
    return Number.isFinite(parsed) ? Math.round(parsed) : 0;
  }

  const fallback = parseFloat(cleaned.replace(/,/g, ''));
  return Number.isFinite(fallback) ? Math.round(fallback) : 0;
}

export function detectMappingFromHeaders(headers: string[]): SheetColumnMapping {
  const mapping: SheetColumnMapping = {};
  const usedHeaders = new Set<string>();

  const fieldsOrder: CanonicalExcelField[] = [
    'sku',
    'productName',
    'sloc',
    'slocActual',
    'availableSystem',
    'systemStock',
    'qtyActual',
    'gap',
    'productType',
    'categoryL1',
    'categoryL2',
    'inventoryStatus',
    'locationId',
    'productId',
    'sourceTimestamp',
    'ketSloc',
    'actionTaken',
    'remarks',
    'remarksSloc',
    'frequency',
    'barcode',
  ];

  // Pass 1: exact normalized match
  for (const field of fieldsOrder) {
    const candidates = FIELD_CANDIDATES[field].map((c) => c.toLowerCase());
    const match = headers.find((h) => {
      if (usedHeaders.has(h)) return false;
      const n = normHeader(h);
      return candidates.includes(n);
    });
    if (match) {
      mapping[field] = match;
      usedHeaders.add(match);
    }
  }

  // Pass 2: substring partial match (strict enough to avoid stealing slocActual into sloc)
  for (const field of fieldsOrder) {
    if (mapping[field]) continue;
    const candidates = FIELD_CANDIDATES[field].map((c) => c.toLowerCase());
    const match = headers.find((h) => {
      if (usedHeaders.has(h)) return false;
      const n = normHeader(h);
      if (!n || n.length < 2) return false;
      return candidates.some((c) => n.includes(c));
    });
    if (match) {
      mapping[field] = match;
      usedHeaders.add(match);
    }
  }

  return mapping;
}

function recommendSheetMode(
  sheetName: string,
  mapping: SheetColumnMapping,
  estimatedDataRows: number
): ExcelSheetImportMode {
  if (estimatedDataRows === 0) return 'SKIP_SHEET';
  const lower = sheetName.toLowerCase().trim();

  if (lower.includes('summary') || lower === 'rekap' || lower === 'dashboard') {
    return 'IMPORT_REFERENCE';
  }
  if (lower.includes('backup')) {
    return mapping.sku ? 'IMPORT_BACKUP_HISTORY' : 'IMPORT_REFERENCE';
  }
  if (
    lower.includes('input dcc') ||
    /^tim\s*\d+/i.test(sheetName.trim()) ||
    Boolean(mapping.qtyActual && mapping.slocActual)
  ) {
    return mapping.sku ? 'IMPORT_COUNTING_HISTORY' : 'IMPORT_REFERENCE';
  }
  if (
    lower.includes('stock system') ||
    lower.includes('master') ||
    lower.includes('stocklist') ||
    Boolean(mapping.sku && (mapping.systemStock || mapping.availableSystem))
  ) {
    return 'IMPORT_MASTER_SKU';
  }
  if (mapping.sku) {
    return 'IMPORT_MASTER_SKU';
  }
  return 'SKIP_SHEET';
}

function inferSheetTypeHint(sheetName: string): ProductType | null {
  const upper = sheetName.toUpperCase();
  if (upper.includes('FROZ') || upper.includes('FRZ')) return 'FROZEN';
  if (upper.includes('CHILL') || upper.includes('CHL')) return 'CHILLER';
  if (upper.includes('FRESH') || upper.includes('AMF')) return 'FRESH';
  if (upper.includes('DRY') || upper.includes('AMD')) return 'DRY';
  return null;
}

function evaluateSheetHealth(
  sheetName: string,
  rawMatrix: any[][],
  headerRowIndex: number,
  headers: string[],
  colIndices: number[],
  mapping: SheetColumnMapping,
  errorCells: Map<string, string>,
  mode: ExcelSheetImportMode
) {
  const issues: SheetValidationIssue[] = [];
  const dataRows = rawMatrix.slice(headerRowIndex + 1);
  let nonEmptyCount = 0;
  let validCount = 0;
  let invalidCount = 0;
  let duplicateCount = 0;
  let formulaErrorCount = 0;
  const seenSkuInSheet = new Set<string>();

  const headerToColIdx = new Map<string, number>();
  headers.forEach((h, i) => headerToColIdx.set(h, colIndices[i]));

  const skuColIdx = mapping.sku ? headerToColIdx.get(mapping.sku) : undefined;
  const sysColIdx = mapping.systemStock ? headerToColIdx.get(mapping.systemStock) : undefined;
  const availColIdx = mapping.availableSystem ? headerToColIdx.get(mapping.availableSystem) : undefined;
  const actColIdx = mapping.qtyActual ? headerToColIdx.get(mapping.qtyActual) : undefined;

  for (let offset = 0; offset < dataRows.length; offset++) {
    const row = dataRows[offset];
    if (!Array.isArray(row) || !row.some((c) => String(c ?? '').trim() !== '')) {
      continue;
    }
    nonEmptyCount += 1;
    const excelRowNumber = headerRowIndex + 1 + offset + 1; // 1-indexed

    // Scan cells in this row for formula errors (#REF!, #N/A, #VALUE!, etc.)
    let rowHasFormulaErr = false;
    headers.forEach((h, i) => {
      const cIdx = colIndices[i];
      const cellKey = `${headerRowIndex + 1 + offset}:${cIdx}`;
      const cellVal = row[cIdx];
      const errToken = errorCells.get(cellKey) || (isExcelFormulaErrorValue(cellVal) ? String(cellVal) : undefined);
      if (errToken) {
        rowHasFormulaErr = true;
        formulaErrorCount += 1;
        if (issues.length < 300) {
          issues.push({
            sheetName,
            rowNumber: excelRowNumber,
            columnName: h,
            sku: skuColIdx !== undefined ? String(row[skuColIdx] ?? '').trim() : undefined,
            errorType: 'FORMULA_ERROR',
            rawValue: errToken,
            message: `Error formula Excel (${errToken}) pada kolom "${h}" baris ${excelRowNumber}. Nilai tidak dipaksa menjadi 0.`,
          });
        }
      }
    });

    if (mode === 'IMPORT_REFERENCE' || mode === 'SKIP_SHEET') {
      if (!rowHasFormulaErr) validCount += 1;
      else invalidCount += 1;
      continue;
    }

    const rawSku = skuColIdx !== undefined ? String(row[skuColIdx] ?? '').trim().toUpperCase() : '';
    if (!rawSku || rawSku === 'SKU' || rawSku === 'SKU NUMBER' || rawSku === 'TOTAL' || rawSku === 'GRAND TOTAL') {
      invalidCount += 1;
      if (issues.length < 300 && mapping.sku) {
        issues.push({
          sheetName,
          rowNumber: excelRowNumber,
          columnName: mapping.sku,
          errorType: 'MISSING_SKU',
          rawValue: rawSku,
          message: `Baris ${excelRowNumber} tidak memiliki SKU valid.`,
        });
      }
      continue;
    }

    if (seenSkuInSheet.has(rawSku)) {
      duplicateCount += 1;
      if (issues.length < 300) {
        issues.push({
          sheetName,
          rowNumber: excelRowNumber,
          columnName: mapping.sku,
          sku: rawSku,
          errorType: 'DUPLICATE_SKU',
          rawValue: rawSku,
          message: `SKU duplikat (${rawSku}) terdeteksi di sheet "${sheetName}" baris ${excelRowNumber}.`,
        });
      }
    } else {
      seenSkuInSheet.add(rawSku);
    }

    // Check numeric columns on this row
    const numericCols: Array<{ idx?: number; name?: string }> = [
      { idx: sysColIdx, name: mapping.systemStock },
      { idx: availColIdx, name: mapping.availableSystem },
      { idx: actColIdx, name: mapping.qtyActual },
    ];
    let badNumeric = false;
    for (const nc of numericCols) {
      if (nc.idx === undefined) continue;
      const val = row[nc.idx];
      if (isExcelFormulaErrorValue(val)) {
        badNumeric = true;
      }
    }

    if (rowHasFormulaErr || badNumeric) {
      invalidCount += 1;
    } else {
      validCount += 1;
    }
  }

  // Also scan top header/summary rows for broken formulas (e.g. Summary tab or row 1-5 KPI formulas)
  for (let r = 0; r <= Math.min(headerRowIndex, rawMatrix.length - 1); r++) {
    const row = rawMatrix[r];
    if (!Array.isArray(row)) continue;
    row.forEach((cellVal, cIdx) => {
      const cellKey = `${r}:${cIdx}`;
      const errToken = errorCells.get(cellKey) || (isExcelFormulaErrorValue(cellVal) ? String(cellVal) : undefined);
      if (errToken) {
        formulaErrorCount += 1;
        if (issues.length < 300) {
          issues.push({
            sheetName,
            rowNumber: r + 1,
            columnName: `Kolom ${cIdx + 1}`,
            errorType: 'FORMULA_ERROR',
            rawValue: errToken,
            message: `Error formula (${errToken}) pada area header/summary baris ${r + 1}.`,
          });
        }
      }
    });
  }

  const sheetStatus: 'READY' | 'EMPTY' | 'HAS_ERRORS' =
    nonEmptyCount === 0
      ? 'EMPTY'
      : formulaErrorCount > 0 || (invalidCount > 0 && validCount === 0)
      ? 'HAS_ERRORS'
      : 'READY';

  return {
    nonEmptyCount,
    validCount,
    invalidCount,
    duplicateCount,
    formulaErrorCount,
    sheetStatus,
    issues,
  };
}

function buildHeadersAndPreview(
  sheetName: string,
  rawMatrix: any[][],
  headerRowIndex: number,
  errorCells: Map<string, string>,
  overrideMode?: ExcelSheetImportMode
) {
  const rawHeaderRow = rawMatrix[headerRowIndex] || [];
  const seen = new Map<string, number>();
  const headers: string[] = [];
  const colIndices: number[] = [];

  rawHeaderRow.forEach((cell, idx) => {
    const label = String(cell ?? '').trim();
    if (!label) return;
    const count = seen.get(label) || 0;
    seen.set(label, count + 1);
    const uniqueLabel = count === 0 ? label : `${label} (${count + 1})`;
    headers.push(uniqueLabel);
    colIndices.push(idx);
  });

  const dataRows = rawMatrix.slice(headerRowIndex + 1).filter(
    (r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== '')
  );

  const previewRows = dataRows.slice(0, 12).map((row) => {
    const obj: Record<string, any> = {};
    headers.forEach((h, i) => {
      obj[h] = row[colIndices[i]] ?? '';
    });
    return obj;
  });

  const mapping = detectMappingFromHeaders(headers);
  const recommendedMode = recommendSheetMode(sheetName, mapping, dataRows.length);
  const selectedMode = overrideMode || recommendedMode;
  const health = evaluateSheetHealth(
    sheetName,
    rawMatrix,
    headerRowIndex,
    headers,
    colIndices,
    mapping,
    errorCells,
    selectedMode
  );

  return {
    headers,
    colCount: headers.length,
    estimatedDataRows: dataRows.length,
    mapping,
    previewRows,
    recommendedMode,
    selectedMode,
    ...health,
  };
}

export function reinspectSheetAtHeaderRow(
  sheet: InspectedSheet,
  headerRowIndex: number,
  overrideMode?: ExcelSheetImportMode
): InspectedSheet {
  const safeIdx = Math.max(0, Math.min(headerRowIndex, Math.max(0, sheet.rawMatrix.length - 1)));
  const built = buildHeadersAndPreview(
    sheet.name,
    sheet.rawMatrix,
    safeIdx,
    sheet.errorCells,
    overrideMode || sheet.selectedMode
  );
  const mappedFieldCount = Object.values(built.mapping).filter(Boolean).length;
  const preferredBonus = /stock system|stocklist|dcchub|sku_master|master|input dcc|backup dcc|tim\s*\d+/i.test(
    sheet.name
  )
    ? 20
    : 0;
  const skuBonus = built.mapping.sku ? 40 : 0;

  return {
    ...sheet,
    headerRowIndex: safeIdx,
    headers: built.headers,
    colCount: built.colCount,
    mapping: built.mapping,
    estimatedDataRows: built.estimatedDataRows,
    previewRows: built.previewRows,
    recommendedMode: built.recommendedMode,
    selectedMode: built.selectedMode,
    validCount: built.validCount,
    invalidCount: built.invalidCount,
    duplicateCount: built.duplicateCount,
    formulaErrorCount: built.formulaErrorCount,
    sheetStatus: built.sheetStatus,
    issues: built.issues,
    relevanceScore: skuBonus + mappedFieldCount * 8 + Math.min(20, built.estimatedDataRows) + preferredBonus,
  };
}

function collectWorksheetMeta(ws: XLSX.WorkSheet): {
  errorCells: Map<string, string>;
  numericCells: Map<string, number>;
} {
  const errorCells = new Map<string, string>();
  const numericCells = new Map<string, number>();
  if (!ws || !ws['!ref']) return { errorCells, numericCells };
  for (const addr of Object.keys(ws)) {
    if (addr.startsWith('!')) continue;
    const cell = ws[addr] as XLSX.CellObject | undefined;
    if (!cell) continue;
    const decoded = XLSX.utils.decode_cell(addr);
    const key = `${decoded.r}:${decoded.c}`;
    const isErrType = cell.t === 'e';
    const rawStr = cell.w ?? cell.v;
    if (isErrType || isExcelFormulaErrorValue(rawStr)) {
      errorCells.set(key, String(rawStr || cell.w || '#ERROR!'));
    } else if (cell.t === 'n' && typeof cell.v === 'number' && Number.isFinite(cell.v)) {
      numericCells.set(key, cell.v);
    }
  }
  return { errorCells, numericCells };
}

/**
 * Inspects an entire Excel (.xlsx/.xls/.csv) workbook directly in the browser:
 * - Reads ALL sheets
 * - Auto-detects true header rows up to row 20 (including row-6 Input DCC headers)
 * - Detects formula errors (#REF!, #N/A, #VALUE!, etc.), duplicates, empty sheets
 * - Captures raw numeric cells so formatted numbers like "1.200,00" read accurately
 */
export async function inspectExcelWorkbook(file: File | ArrayBuffer, _fileName?: string): Promise<InspectedSheet[]> {
  const buf = file instanceof ArrayBuffer ? file : await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: false });

  const inspected: InspectedSheet[] = wb.SheetNames.map((name, sheetIndex) => {
    const ws = wb.Sheets[name];
    const { errorCells, numericCells } = collectWorksheetMeta(ws);
    const rawMatrix = XLSX.utils.sheet_to_json<any[]>(ws, {
      header: 1,
      defval: '',
      raw: false,
      range: 0,
    });

    // Score rows 0..19 to find true header row (e.g., Row 1 for Stock System, Row 6 for Input DCC *)
    let bestRow = 0;
    let bestScore = -1;
    const scanLimit = Math.min(20, rawMatrix.length);

    for (let r = 0; r < scanLimit; r++) {
      const row = rawMatrix[r];
      if (!Array.isArray(row)) continue;
      const nonEmpty = row.map((c) => String(c ?? '').trim()).filter(Boolean);
      if (nonEmpty.length < 2) continue;

      const mapping = detectMappingFromHeaders(nonEmpty);
      const mappedCount = Object.values(mapping).filter(Boolean).length;
      const score =
        (mapping.sku ? 55 : 0) +
        (mapping.productName ? 22 : 0) +
        (mapping.sloc || mapping.slocActual ? 18 : 0) +
        mappedCount * 10;

      if (score > bestScore) {
        bestScore = score;
        bestRow = r;
      }
    }

    const built = buildHeadersAndPreview(name, rawMatrix, bestRow, errorCells);
    const mappedFieldCount = Object.values(built.mapping).filter(Boolean).length;
    const preferredBonus = /stock system|stocklist|dcchub|sku_master|master|input dcc|backup dcc|tim\s*\d+/i.test(
      name
    )
      ? 20
      : 0;
    const skuBonus = built.mapping.sku ? 40 : 0;

    return {
      name,
      sheetIndex,
      totalRawRows: rawMatrix.length,
      colCount: built.colCount,
      estimatedDataRows: built.estimatedDataRows,
      headerRowIndex: bestRow,
      headers: built.headers,
      mapping: built.mapping,
      relevanceScore: skuBonus + mappedFieldCount * 8 + Math.min(20, built.estimatedDataRows) + preferredBonus,
      inferredTypeHint: inferSheetTypeHint(name),
      recommendedMode: built.recommendedMode,
      selectedMode: built.selectedMode,
      validCount: built.validCount,
      invalidCount: built.invalidCount,
      duplicateCount: built.duplicateCount,
      formulaErrorCount: built.formulaErrorCount,
      sheetStatus: built.sheetStatus,
      issues: built.issues,
      previewRows: built.previewRows,
      rawMatrix,
      errorCells,
      numericCells,
    };
  });

  return inspected.sort((a, b) => b.relevanceScore - a.relevanceScore);
}

function buildHeaderColIndexMap(sheet: InspectedSheet) {
  const rawHeaderRow = sheet.rawMatrix[sheet.headerRowIndex] || [];
  const seen = new Map<string, number>();
  const headerToColIdx = new Map<string, number>();
  rawHeaderRow.forEach((cell, idx) => {
    const label = String(cell ?? '').trim();
    if (!label) return;
    const count = seen.get(label) || 0;
    seen.set(label, count + 1);
    const uniqueLabel = count === 0 ? label : `${label} (${count + 1})`;
    headerToColIdx.set(uniqueLabel, idx);
  });
  return headerToColIdx;
}

export function extractSkusFromSelectedSheets(
  sheets: InspectedSheet[],
  selectedSheetNames: string[],
  hubCode: string = 'JBG'
): {
  items: ParsedMasterSkuRow[];
  skippedRows: number;
  perSheetCounts: Array<{ sheetName: string; count: number }>;
} {
  const itemMap = new Map<string, ParsedMasterSkuRow>();
  let skippedRows = 0;
  const perSheetCounts: Array<{ sheetName: string; count: number }> = [];

  for (const sheet of sheets) {
    if (!selectedSheetNames.includes(sheet.name)) continue;

    const headerToColIdx = buildHeaderColIndexMap(sheet);
    const getCol = (row: any[], headerName?: string) => {
      if (!headerName) return undefined;
      const idx = headerToColIdx.get(headerName);
      return idx !== undefined ? row[idx] : undefined;
    };
    const getNumericOrRawCol = (row: any[], rawRowIdx: number, headerName?: string) => {
      if (!headerName) return undefined;
      const idx = headerToColIdx.get(headerName);
      if (idx === undefined) return undefined;
      const exactNum = sheet.numericCells?.get(`${rawRowIdx}:${idx}`);
      if (exactNum !== undefined) return exactNum;
      return row[idx];
    };

    let sheetCount = 0;
    const dataRows = sheet.rawMatrix.slice(sheet.headerRowIndex + 1);

    for (let offset = 0; offset < dataRows.length; offset++) {
      const row = dataRows[offset];
      if (!Array.isArray(row) || !row.some((c) => String(c ?? '').trim() !== '')) continue;
      const rawRowIdx = sheet.headerRowIndex + 1 + offset;

      const rawSku = getCol(row, sheet.mapping.sku);
      const sku = String(rawSku ?? '').trim().toUpperCase();
      if (!sku || sku === 'SKU' || sku === 'SKU NUMBER' || sku === 'TOTAL' || sku === 'GRAND TOTAL' || isExcelFormulaErrorValue(sku)) {
        skippedRows += 1;
        continue;
      }

      const rawName = getCol(row, sheet.mapping.productName);
      const productName = String(rawName ?? '').trim() || sku;

      const rawSloc = getCol(row, sheet.mapping.sloc) || getCol(row, sheet.mapping.slocActual);
      const sloc = String(rawSloc ?? '').trim().toUpperCase() || 'UNASSIGNED';

      const rawType = getCol(row, sheet.mapping.productType);
      const productType = normalizeProductType(
        rawType ? String(rawType) : sheet.inferredTypeHint || '',
        sloc,
        sheet.name
      );

      const sysRaw = getNumericOrRawCol(row, rawRowIdx, sheet.mapping.systemStock);
      const availRaw = getNumericOrRawCol(row, rawRowIdx, sheet.mapping.availableSystem);
      const hasSys = sysRaw !== undefined && String(sysRaw).trim() !== '';
      const hasAvail = availRaw !== undefined && String(availRaw).trim() !== '';

      const sysParsed = hasSys
        ? parseExcelNumberStrict(sysRaw)
        : hasAvail
        ? parseExcelNumberStrict(availRaw)
        : { value: 0, isError: false };
      const availParsed = hasAvail
        ? parseExcelNumberStrict(availRaw)
        : hasSys
        ? parseExcelNumberStrict(sysRaw)
        : { value: 0, isError: false };

      if (sysParsed.isError || availParsed.isError) {
        skippedRows += 1;
        continue;
      }

      const cat1 = String(getCol(row, sheet.mapping.categoryL1) ?? '').trim() || productType;
      const cat2 = String(getCol(row, sheet.mapping.categoryL2) ?? '').trim() || 'Standard';
      const invStatus = String(getCol(row, sheet.mapping.inventoryStatus) ?? '').trim() || 'Active';
      const barcodeRaw = String(getCol(row, sheet.mapping.barcode) ?? '').trim();
      const freq = String(getCol(row, sheet.mapping.frequency) ?? '').trim() || 'Weekly';
      const locId = String(getCol(row, sheet.mapping.locationId) ?? '').trim() || undefined;
      const prodId = String(getCol(row, sheet.mapping.productId) ?? '').trim() || undefined;
      const tsRaw = String(getCol(row, sheet.mapping.sourceTimestamp) ?? '').trim() || undefined;

      const normalizedHub = (hubCode || 'JBG').toUpperCase().trim();
      const key = `${normalizedHub}::${sku}::${sloc}`;
      if (!itemMap.has(key)) {
        sheetCount += 1;
      }

      const rawData: Record<string, string> = {};
      for (const hdr of sheet.headers) {
        const idx = headerToColIdx.get(hdr);
        if (idx !== undefined) {
          rawData[hdr] = String(row[idx] ?? '').trim();
        }
      }

      itemMap.set(key, {
        locationId: locId,
        productId: prodId,
        sku,
        productName,
        productType,
        categoryL1: cat1,
        categoryL2: cat2,
        hubCode: normalizedHub,
        sloc,
        systemStock: Math.max(0, sysParsed.value),
        availableSystem: Math.max(0, availParsed.value),
        inventoryStatus: invStatus,
        barcode: barcodeRaw || undefined,
        frequency: freq,
        sourceTimestamp: tsRaw,
        sourceSheet: sheet.name,
        rawHeaders: sheet.headers,
        rawData,
      });
    }

    perSheetCounts.push({ sheetName: sheet.name, count: sheetCount });
  }

  return { items: Array.from(itemMap.values()), skippedRows, perSheetCounts };
}

export function extractCountingHistoryFromSheet(
  sheet: InspectedSheet,
  mode: 'IMPORT_COUNTING_HISTORY' | 'IMPORT_BACKUP_HISTORY'
): ParsedCountingHistoryRow[] {
  const headerToColIdx = buildHeaderColIndexMap(sheet);
  const getCol = (row: any[], headerName?: string) => {
    if (!headerName) return undefined;
    const idx = headerToColIdx.get(headerName);
    return idx !== undefined ? row[idx] : undefined;
  };
  const getNumericOrRawCol = (row: any[], rawRowIdx: number, headerName?: string) => {
    if (!headerName) return undefined;
    const idx = headerToColIdx.get(headerName);
    if (idx === undefined) return undefined;
    const exactNum = sheet.numericCells?.get(`${rawRowIdx}:${idx}`);
    if (exactNum !== undefined) return exactNum;
    return row[idx];
  };

  const rows: ParsedCountingHistoryRow[] = [];
  const dataRows = sheet.rawMatrix.slice(sheet.headerRowIndex + 1);
  const sourceType = mode === 'IMPORT_BACKUP_HISTORY' ? 'BACKUP_HISTORY' : 'IMPORTED_HISTORY';

  for (let offset = 0; offset < dataRows.length; offset++) {
    const row = dataRows[offset];
    if (!Array.isArray(row) || !row.some((c) => String(c ?? '').trim() !== '')) continue;
    const rawRowIdx = sheet.headerRowIndex + 1 + offset;

    const sku = String(getCol(row, sheet.mapping.sku) ?? '').trim().toUpperCase();
    if (!sku || sku === 'SKU' || sku === 'SKU NUMBER' || sku === 'TOTAL' || isExcelFormulaErrorValue(sku)) {
      continue;
    }

    const productName = String(getCol(row, sheet.mapping.productName) ?? '').trim() || sku;
    const slocSystem = String(getCol(row, sheet.mapping.sloc) ?? '').trim().toUpperCase() || 'UNASSIGNED';
    const slocActual = String(getCol(row, sheet.mapping.slocActual) ?? '').trim().toUpperCase() || slocSystem;
    const rawType = getCol(row, sheet.mapping.productType);
    const productType = normalizeProductType(
      rawType ? String(rawType) : sheet.inferredTypeHint || '',
      slocSystem,
      sheet.name
    );

    const sysCell =
      getNumericOrRawCol(row, rawRowIdx, sheet.mapping.systemStock) ??
      getNumericOrRawCol(row, rawRowIdx, sheet.mapping.availableSystem);
    const actCell = getNumericOrRawCol(row, rawRowIdx, sheet.mapping.qtyActual);
    const sysParsed = parseExcelNumberStrict(sysCell);
    const actParsed = parseExcelNumberStrict(actCell);
    if (sysParsed.isError || actParsed.isError) continue;

    const qtySystem = Math.max(0, sysParsed.value);
    const qtyActual = Math.max(0, actParsed.value);
    const gapRaw = getNumericOrRawCol(row, rawRowIdx, sheet.mapping.gap);
    const variance =
      gapRaw !== undefined && String(gapRaw).trim() !== '' && !isExcelFormulaErrorValue(gapRaw)
        ? parseExcelNumber(gapRaw)
        : qtyActual - qtySystem;

    const ketSloc = String(getCol(row, sheet.mapping.ketSloc) ?? '').trim() || undefined;
    const actionTaken = String(getCol(row, sheet.mapping.actionTaken) ?? '').trim() || undefined;
    const remarks = String(getCol(row, sheet.mapping.remarks) ?? '').trim() || undefined;
    const remarksSloc = String(getCol(row, sheet.mapping.remarksSloc) ?? '').trim() || undefined;
    const sourceTimestamp = String(getCol(row, sheet.mapping.sourceTimestamp) ?? '').trim() || undefined;

    const isSlocMatch =
      ketSloc?.toUpperCase() === 'MATCH' ||
      (slocSystem === slocActual && (!ketSloc || !ketSloc.toUpperCase().includes('UNMATCH')));

    const rawData: Record<string, string> = {};
    for (const hdr of sheet.headers) {
      const idx = headerToColIdx.get(hdr);
      if (idx !== undefined) {
        rawData[hdr] = String(row[idx] ?? '').trim();
      }
    }

    rows.push({
      sku,
      productName,
      productType,
      slocSystem,
      slocActual,
      slocMatchStatus: isSlocMatch ? 'Match' : 'Unmatch',
      qtySystem,
      qtyActual,
      variance,
      ketSloc,
      actionTaken,
      remarks,
      remarksSloc,
      sourceTimestamp,
      sourceSheet: sheet.name,
      sourceType,
      rawData,
    });
  }

  return rows;
}

export function extractReferenceRowsFromSheet(sheet: InspectedSheet): Array<Record<string, any>> {
  const rows: Array<Record<string, any>> = [];
  const dataRows = sheet.rawMatrix.slice(sheet.headerRowIndex);
  for (let i = 0; i < Math.min(dataRows.length, 300); i++) {
    const r = dataRows[i];
    if (!Array.isArray(r) || !r.some((c) => String(c ?? '').trim() !== '')) continue;
    const rowObj: Record<string, any> = { _row: sheet.headerRowIndex + i + 1 };
    r.forEach((cell, cIdx) => {
      const val = String(cell ?? '').trim();
      if (val !== '') {
        const hdr = sheet.headers[cIdx] || `Col_${cIdx + 1}`;
        rowObj[hdr] = val;
      }
    });
    rows.push(rowObj);
  }
  return rows;
}
