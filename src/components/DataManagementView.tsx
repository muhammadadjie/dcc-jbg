import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  UploadCloud,
  FileSpreadsheet,
  Layers,
  History,
  AlertOctagon,
  Database,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Download,
  SlidersHorizontal,
  Play,
  FileWarning,
  XCircle,
  Trash2,
} from 'lucide-react';
import {
  ExcelImportErrorRecord,
  ExcelImportRecord,
  ExcelImportSheetRecord,
  ExcelReferenceSummaryRecord,
  ExcelSheetImportMode,
  OfficialRole,
} from '../types';
import {
  CanonicalExcelField,
  InspectedSheet,
  extractCountingHistoryFromSheet,
  extractReferenceRowsFromSheet,
  extractSkusFromSelectedSheets,
  inspectExcelWorkbook,
  reinspectSheetAtHeaderRow,
} from '../utils/excelWorkbookParser';
import { apiFetch } from '../utils/dccApi';
import { getJakartaTimestampString } from '../utils/rolePermissions';

interface DataManagementViewProps {
  hubCode: string;
  userRole: OfficialRole;
  onGoToMasterSku?: () => void;
}

const MODE_LABELS: Record<ExcelSheetImportMode, string> = {
  IMPORT_MASTER_SKU: 'Import Master SKU',
  IMPORT_COUNTING_HISTORY: 'Import Counting History',
  IMPORT_BACKUP_HISTORY: 'Import Backup History',
  IMPORT_REFERENCE: 'Import Reference / Summary',
  SKIP_SHEET: 'Skip Sheet',
};

const MAPPING_OPTIONS: Array<{ key: CanonicalExcelField; label: string }> = [
  { key: 'sku', label: 'SKU / sku_number' },
  { key: 'productName', label: 'Product Name' },
  { key: 'productType', label: 'Product Type (DRY/FRESH/FROZEN/CHILLER)' },
  { key: 'sloc', label: 'SLOC System / rack_name' },
  { key: 'slocActual', label: 'SLOC Actual (Counting)' },
  { key: 'systemStock', label: 'System Stock / QTY System / stock' },
  { key: 'availableSystem', label: 'Available System' },
  { key: 'qtyActual', label: 'QTY Actual (Counting)' },
  { key: 'gap', label: 'GAP (Counting)' },
  { key: 'categoryL1', label: 'L1 Category' },
  { key: 'categoryL2', label: 'L2 Category' },
  { key: 'inventoryStatus', label: 'Inventory Status' },
  { key: 'locationId', label: 'location_id' },
  { key: 'productId', label: 'product_id' },
  { key: 'sourceTimestamp', label: 'Timestamp / soh_latest_timestamp' },
  { key: 'ketSloc', label: 'KET SLOC' },
  { key: 'actionTaken', label: 'ACTION' },
  { key: 'remarks', label: 'Remarks' },
  { key: 'remarksSloc', label: 'Remarks sloc' },
];

export const DataManagementView: React.FC<DataManagementViewProps> = ({
  hubCode,
  userRole,
  onGoToMasterSku,
}) => {
  const [subTab, setSubTab] = useState<'import' | 'mapping' | 'history' | 'errors' | 'reference'>('import');
  const [fileName, setFileName] = useState<string>('');
  const [fileSizeBytes, setFileSizeBytes] = useState<number>(0);
  const [sheets, setSheets] = useState<InspectedSheet[]>([]);
  const [focusedSheetName, setFocusedSheetName] = useState<string>('');
  const [analyzing, setAnalyzing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [masterSyncMode, setMasterSyncMode] = useState<'REPLACE' | 'MERGE'>('REPLACE');
  const [confirmDeleteImportId, setConfirmDeleteImportId] = useState<string | null>(null);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'warning'; text: string } | null>(null);

  // Persisted DB logs
  const [importHistory, setImportHistory] = useState<ExcelImportRecord[]>([]);
  const [importSheetsLog, setImportSheetsLog] = useState<ExcelImportSheetRecord[]>([]);
  const [referenceSummaries, setReferenceSummaries] = useState<ExcelReferenceSummaryRecord[]>([]);
  const [errorLogs, setErrorLogs] = useState<ExcelImportErrorRecord[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [errorTypeFilter, setErrorTypeFilter] = useState('ALL');
  const [errorSheetFilter, setErrorSheetFilter] = useState('ALL');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const canManage = userRole === 'super_admin' || userRole === 'leader_hub';

  const loadPersistedLogs = async () => {
    setLoadingLogs(true);
    try {
      const [impRes, errRes] = await Promise.all([
        apiFetch<{
          imports: ExcelImportRecord[];
          sheets: ExcelImportSheetRecord[];
          referenceSummaries: ExcelReferenceSummaryRecord[];
        }>(`/api/dcc/excel-imports?hubCode=${hubCode || 'JBG'}`),
        apiFetch<{ errors: ExcelImportErrorRecord[] }>('/api/dcc/excel-errors'),
      ]);
      setImportHistory(impRes.imports || []);
      setImportSheetsLog(impRes.sheets || []);
      setReferenceSummaries(impRes.referenceSummaries || []);
      setErrorLogs(errRes.errors || []);
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal memuat riwayat import Excel.' });
    } finally {
      setLoadingLogs(false);
    }
  };

  useEffect(() => {
    loadPersistedLogs();
  }, [hubCode]);

  const focusedSheet = useMemo(
    () => sheets.find((s) => s.name === focusedSheetName) || sheets[0] || null,
    [sheets, focusedSheetName]
  );

  const workbookSummary = useMemo(() => {
    return sheets.reduce(
      (acc, s) => ({
        totalSheets: acc.totalSheets + 1,
        totalRows: acc.totalRows + s.estimatedDataRows,
        totalValid: acc.totalValid + s.validCount,
        totalInvalid: acc.totalInvalid + s.invalidCount,
        totalDuplicates: acc.totalDuplicates + s.duplicateCount,
        totalFormulaErrors: acc.totalFormulaErrors + s.formulaErrorCount,
      }),
      { totalSheets: 0, totalRows: 0, totalValid: 0, totalInvalid: 0, totalDuplicates: 0, totalFormulaErrors: 0 }
    );
  }, [sheets]);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAnalyzing(true);
    setNotice(null);
    try {
      const parsedSheets = await inspectExcelWorkbook(file);
      // Keep original workbook order for Data Management table
      const ordered = [...parsedSheets].sort((a, b) => a.sheetIndex - b.sheetIndex);
      setFileName(file.name);
      setFileSizeBytes(file.size);
      setSheets(ordered);
      setFocusedSheetName(ordered[0]?.name || '');
      const formulaErrTotal = ordered.reduce((s, x) => s + x.formulaErrorCount, 0);
      setNotice({
        type: formulaErrTotal > 0 ? 'warning' : 'success',
        text: `Workbook "${file.name}" berhasil dibaca: ${ordered.length} worksheet terdeteksi${
          formulaErrTotal > 0
            ? ` (${formulaErrTotal} error formula seperti #REF! ditemukan dan ditandai).`
            : '.'
        }`,
      });
    } catch (err: any) {
      setNotice({ type: 'error', text: `Gagal membaca workbook Excel: ${err.message}` });
    } finally {
      setAnalyzing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updateSheetMode = (sheetName: string, mode: ExcelSheetImportMode) => {
    setSheets((prev) =>
      prev.map((s) => (s.name === sheetName ? reinspectSheetAtHeaderRow(s, s.headerRowIndex, mode) : s))
    );
  };

  const updateHeaderRow = (sheetName: string, headerRowIndex: number) => {
    setSheets((prev) =>
      prev.map((s) => (s.name === sheetName ? reinspectSheetAtHeaderRow(s, headerRowIndex, s.selectedMode) : s))
    );
  };

  const updateColumnMapping = (sheetName: string, field: CanonicalExcelField, col: string) => {
    setSheets((prev) =>
      prev.map((s) =>
        s.name === sheetName
          ? {
              ...s,
              mapping: {
                ...s.mapping,
                [field]: col || undefined,
              },
            }
          : s
      )
    );
  };

  const handleExecuteImport = async () => {
    if (sheets.length === 0 || !canManage) return;
    const activeSheets = sheets.filter((s) => s.selectedMode !== 'SKIP_SHEET');
    if (activeSheets.length === 0) {
      setNotice({ type: 'warning', text: 'Semua sheet diset ke Skip Sheet. Pilih minimal 1 sheet untuk diimpor.' });
      return;
    }

    setImporting(true);
    setNotice(null);
    const importId = `IMP-${(hubCode || 'JBG').toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;

    try {
      let masterUpserted = 0;
      let masterCreated = 0;
      let masterUpdated = 0;
      let countingImported = 0;
      let referenceSaved = 0;

      // 1. Import Master SKU sheets
      const masterSheets = activeSheets.filter((s) => s.selectedMode === 'IMPORT_MASTER_SKU');
      let deactivatedMaster = 0;
      if (masterSheets.length > 0) {
        const extracted = extractSkusFromSelectedSheets(
          masterSheets,
          masterSheets.map((s) => s.name),
          hubCode || 'JBG'
        );
        const CHUNK = 500;
        for (let i = 0; i < extracted.items.length; i += CHUNK) {
          const chunk = extracted.items.slice(i, i + CHUNK);
          setProgressText(
            `Mengimpor Master SKU: ${Math.min(i + CHUNK, extracted.items.length).toLocaleString('id-ID')} / ${extracted.items.length.toLocaleString('id-ID')}...`
          );
          const res = await apiFetch<{ upsertedCount: number; createdCount?: number; updatedCount?: number }>(
            '/api/dcc/master-skus/bulk',
            {
              method: 'POST',
              body: JSON.stringify({ items: chunk, hubCode: hubCode || 'JBG' }),
            }
          );
          masterUpserted += res.upsertedCount || chunk.length;
          masterCreated += res.createdCount || 0;
          masterUpdated += res.updatedCount || 0;
        }
        if (masterSyncMode === 'REPLACE' && extracted.items.length > 0) {
          setProgressText('Menonaktifkan SKU lama biar Mainlist Hub tetap bersih...');
          const activeHub = (hubCode || 'JBG').trim().toUpperCase();
          const keepStockKeys = extracted.items.map(
            (it) => `${activeHub}::${String(it.sku || '').trim().toUpperCase()}::${String(it.sloc || 'UNASSIGNED').trim().toUpperCase()}`
          );
          const rep = await apiFetch<{ deactivatedCount?: number }>('/api/dcc/master-skus/finalize-replace', {
            method: 'POST',
            body: JSON.stringify({ hubCode: activeHub, keepStockKeys }),
          });
          deactivatedMaster = rep.deactivatedCount || 0;
        }
      }

      // 2. Import Historical Counting & Backup sheets
      const historySheets = activeSheets.filter(
        (s) => s.selectedMode === 'IMPORT_COUNTING_HISTORY' || s.selectedMode === 'IMPORT_BACKUP_HISTORY'
      );
      for (const hSheet of historySheets) {
        const rows = extractCountingHistoryFromSheet(
          hSheet,
          hSheet.selectedMode as 'IMPORT_COUNTING_HISTORY' | 'IMPORT_BACKUP_HISTORY'
        );
        const CHUNK = 300;
        for (let i = 0; i < rows.length; i += CHUNK) {
          setProgressText(`Mengimpor ${hSheet.name}: ${Math.min(i + CHUNK, rows.length)} / ${rows.length} baris...`);
          const res = await apiFetch<{ importedCount: number }>('/api/dcc/excel-imports/counting-history', {
            method: 'POST',
            body: JSON.stringify({
              importId,
              hubCode: hubCode || 'JBG',
              rows: rows.slice(i, i + CHUNK),
            }),
          });
          countingImported += res.importedCount || 0;
        }
      }

      // 3. Save Reference / Summary sheets
      const refSheets = activeSheets.filter((s) => s.selectedMode === 'IMPORT_REFERENCE');
      for (const rSheet of refSheets) {
        setProgressText(`Menyimpan referensi sheet ${rSheet.name}...`);
        const refRows = extractReferenceRowsFromSheet(rSheet);
        if (refRows.length > 0) {
          const res = await apiFetch<{ savedCount: number }>('/api/dcc/excel-imports/reference-summary', {
            method: 'POST',
            body: JSON.stringify({
              importId,
              hubCode: hubCode || 'JBG',
              sheetName: rSheet.name,
              rows: refRows,
            }),
          });
          referenceSaved += res.savedCount || 0;
        }
      }

      // 4. Record full workbook import log + error log in PostgreSQL
      setProgressText('Mencatat Import History & Error Log ke PostgreSQL...');
      const allIssues = sheets.flatMap((s) => s.issues);
      await apiFetch('/api/dcc/excel-imports', {
        method: 'POST',
        body: JSON.stringify({
          importId,
          fileName,
          fileSizeBytes,
          hubCode: hubCode || 'JBG',
          sheets: sheets.map((s) => ({
            sheetName: s.name,
            sheetIndex: s.sheetIndex,
            importMode: s.selectedMode,
            headerRowIndex: s.headerRowIndex,
            rowCount: s.estimatedDataRows,
            colCount: s.colCount,
            headers: s.headers,
            validCount: s.validCount,
            invalidCount: s.invalidCount,
            duplicateCount: s.duplicateCount,
            formulaErrorCount: s.formulaErrorCount,
            sheetStatus: s.selectedMode === 'SKIP_SHEET' ? 'SKIPPED' : s.sheetStatus === 'HAS_ERRORS' ? 'HAS_ERRORS' : 'IMPORTED',
            mapping: s.mapping,
          })),
          errors: allIssues,
        }),
      });

      setNotice({
        type: allIssues.some((i) => i.errorType === 'FORMULA_ERROR') ? 'warning' : 'success',
        text: `Import beres (${importId}): ${masterUpserted.toLocaleString('id-ID')} Master SKU (${masterCreated} baru · ${masterUpdated} diupdate${deactivatedMaster > 0 ? ` · ${deactivatedMaster} lama dinonaktifkan` : ''}), ${countingImported.toLocaleString('id-ID')} Counting History, ${referenceSaved} Referensi. ${allIssues.length} temuan dicatat di Error Log.`,
      });
      await loadPersistedLogs();
    } catch (err: any) {
      setNotice({ type: 'error', text: `Gagal mengeksekusi import Excel: ${err.message}` });
    } finally {
      setImporting(false);
      setProgressText(null);
    }
  };

  const handleDeleteImportLog = async (importId: string) => {
    try {
      await apiFetch(`/api/dcc/excel-imports/${encodeURIComponent(importId)}`, { method: 'DELETE' });
      setConfirmDeleteImportId(null);
      setNotice({ type: 'success', text: `Log import ${importId} berhasil dihapus.` });
      await loadPersistedLogs();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal menghapus log import.' });
    }
  };

  const filteredErrors = useMemo(() => {
    return errorLogs.filter((e) => {
      if (errorTypeFilter !== 'ALL' && e.errorType !== errorTypeFilter) return false;
      if (errorSheetFilter !== 'ALL' && e.sheetName !== errorSheetFilter) return false;
      return true;
    });
  }, [errorLogs, errorTypeFilter, errorSheetFilter]);

  const errorSheetNames = useMemo(
    () => Array.from(new Set(errorLogs.map((e) => e.sheetName))),
    [errorLogs]
  );

  const handleExportErrorsCsv = () => {
    if (filteredErrors.length === 0) return;
    const headers = ['ImportID', 'Sheet', 'Row', 'Column', 'SKU', 'ErrorType', 'RawValue', 'Message'];
    const rows = filteredErrors.map((e) => [
      e.importId,
      e.sheetName,
      e.rowNumber,
      e.columnName || '-',
      e.sku || '-',
      e.errorType,
      e.rawValue || '-',
      e.message,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Excel_Import_Error_Log_${hubCode}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 text-slate-900">
      {/* Header Banner */}
      <div className="bg-slate-900 rounded-2xl border border-slate-800 p-5 sm:p-6 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-sky-300">
            DATA MANAGEMENT &amp; EXCEL ENGINE · HUB {hubCode}
          </div>
          <h2 className="text-xl sm:text-2xl font-bold mt-1 flex items-center gap-2">
            <FileSpreadsheet className="w-6 h-6 text-emerald-400" />
            <span>Multi-Sheet Excel (.xlsx) Reader, Mapping &amp; Import Audit</span>
          </h2>
          <p className="text-xs text-slate-300 mt-1 max-w-2xl">
            Unggah workbook Excel multi-sheet langsung dari perangkat (hingga 13.000+ SKU). Sistem otomatis mendeteksi header baris ke-1 hingga baris ke-20, error formula (#REF!), duplikasi SKU, dan sheet kosong sebelum masuk PostgreSQL.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canManage && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,.tsv"
                onChange={handleFileSelected}
                className="hidden"
              />
              <button
                type="button"
                disabled={analyzing || importing}
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <UploadCloud className="w-4 h-4" />
                <span>{analyzing ? 'Membaca Workbook...' : 'Pilih & Analisis File XLSX'}</span>
              </button>
            </>
          )}
          {onGoToMasterSku && (
            <button
              type="button"
              onClick={onGoToMasterSku}
              className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Database className="w-4 h-4" />
              <span>Buka Master SKU</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-Navigation */}
      <div className="bg-white rounded-2xl border border-slate-200 p-1.5 flex flex-wrap items-center gap-1 text-xs font-bold">
        {[
          { id: 'import', label: `Import & Sheet Preview (${sheets.length})`, icon: Layers },
          { id: 'mapping', label: 'Sheet Mapping & Header', icon: SlidersHorizontal },
          { id: 'history', label: `Import History (${importHistory.length})`, icon: History },
          { id: 'errors', label: `Import Error Log (${errorLogs.length})`, icon: AlertOctagon },
          { id: 'reference', label: `Data Source / Summary (${referenceSummaries.length})`, icon: Database },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as any)}
              className={`px-3.5 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors ${
                active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {progressText && (
        <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs font-semibold flex items-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
          <span>{progressText}</span>
        </div>
      )}

      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : notice.type === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* SUBTAB 1: IMPORT EXCEL & SHEET PREVIEW */}
      {subTab === 'import' && (
        <div className="space-y-4">
          {sheets.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
              <FileSpreadsheet className="w-12 h-12 text-slate-300 mx-auto" />
              <h3 className="text-base font-bold text-slate-900">Belum Ada Workbook Excel Dianalisis</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Klik <strong>Pilih &amp; Analisis File XLSX</strong> untuk membaca seluruh worksheet (misalnya <em>Stock System</em>, <em>Summary</em>, <em>Input DCC MANDIRI JBG</em>, <em>Backup DCC</em>, <em>Tim 1</em>) secara langsung di aplikasi.
              </p>
              {canManage && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <UploadCloud className="w-4 h-4" />
                  <span>Upload File XLSX</span>
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Summary Metrics Strip */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-4 text-xs flex-1 font-mono tabular-nums">
                  <div>
                    <span className="font-sans text-slate-500 block">Workbook</span>
                    <strong className="font-sans text-slate-900 truncate block max-w-[160px]">{fileName}</strong>
                  </div>
                  <div>
                    <span className="font-sans text-slate-500 block">Total Sheet</span>
                    <strong className="text-slate-900 text-sm">{workbookSummary.totalSheets}</strong>
                  </div>
                  <div>
                    <span className="font-sans text-slate-500 block">Baris Valid</span>
                    <strong className="text-emerald-700 text-sm">{workbookSummary.totalValid.toLocaleString('id-ID')}</strong>
                  </div>
                  <div>
                    <span className="font-sans text-slate-500 block">Baris Invalid</span>
                    <strong className="text-amber-700 text-sm">{workbookSummary.totalInvalid.toLocaleString('id-ID')}</strong>
                  </div>
                  <div>
                    <span className="font-sans text-slate-500 block">Error Formula</span>
                    <strong className="text-rose-700 text-sm">{workbookSummary.totalFormulaErrors}</strong>
                  </div>
                  <div>
                    <span className="font-sans text-slate-500 block">Duplikat SKU</span>
                    <strong className="text-slate-800 text-sm">{workbookSummary.totalDuplicates}</strong>
                  </div>
                </div>

                {canManage && (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={masterSyncMode}
                      onChange={(e) => setMasterSyncMode(e.target.value as 'REPLACE' | 'MERGE')}
                      className="px-3 py-2.5 rounded-xl bg-slate-100 border border-slate-300 text-xs font-bold text-slate-800"
                      title="Mode sinkronisasi Master SKU"
                    >
                      <option value="REPLACE">Mode: Replace Mainlist (Anti-Numpuk)</option>
                      <option value="MERGE">Mode: Merge / Tambah Sebagian</option>
                    </select>
                    <button
                      type="button"
                      disabled={importing}
                      onClick={handleExecuteImport}
                      className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <Play className="w-4 h-4" />
                      <span>{importing ? 'Memproses Import...' : 'Eksekusi Import ke Database'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Per-Sheet Inspector Table */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-900 text-slate-200 font-bold uppercase text-[11px]">
                      <tr>
                        <th className="p-3">Nama Sheet</th>
                        <th className="p-3 text-right">Baris</th>
                        <th className="p-3 text-right">Kolom</th>
                        <th className="p-3">Header Row</th>
                        <th className="p-3 text-right">Valid</th>
                        <th className="p-3 text-right">Invalid</th>
                        <th className="p-3 text-right">Formula Err</th>
                        <th className="p-3 text-right">Duplikat</th>
                        <th className="p-3">Status</th>
                        <th className="p-3">Mode Import</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {sheets.map((s) => {
                        const isFocused = focusedSheet?.name === s.name;
                        return (
                          <tr
                            key={s.name}
                            onClick={() => setFocusedSheetName(s.name)}
                            className={`cursor-pointer transition-colors ${
                              isFocused ? 'bg-blue-50' : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="p-3 font-sans">
                              <div className="font-bold text-slate-900">{s.name}</div>
                              <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                                {s.headers.slice(0, 4).join(', ') || 'Tidak ada header'}
                              </div>
                            </td>
                            <td className="p-3 text-right">{s.estimatedDataRows.toLocaleString('id-ID')}</td>
                            <td className="p-3 text-right">{s.colCount}</td>
                            <td className="p-3">#{s.headerRowIndex + 1}</td>
                            <td className="p-3 text-right text-emerald-700 font-bold">{s.validCount.toLocaleString('id-ID')}</td>
                            <td className="p-3 text-right text-amber-700">{s.invalidCount}</td>
                            <td className="p-3 text-right text-rose-700 font-bold">{s.formulaErrorCount}</td>
                            <td className="p-3 text-right text-slate-700">{s.duplicateCount}</td>
                            <td className="p-3 font-sans">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                  s.sheetStatus === 'EMPTY'
                                    ? 'bg-slate-100 text-slate-600'
                                    : s.sheetStatus === 'HAS_ERRORS'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-emerald-100 text-emerald-800'
                                }`}
                              >
                                {s.sheetStatus}
                              </span>
                            </td>
                            <td className="p-3 font-sans" onClick={(e) => e.stopPropagation()}>
                              <select
                                value={s.selectedMode}
                                onChange={(e) => updateSheetMode(s.name, e.target.value as ExcelSheetImportMode)}
                                className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800"
                              >
                                {Object.entries(MODE_LABELS).map(([mode, label]) => (
                                  <option key={mode} value={mode}>
                                    {label}
                                  </option>
                                ))}
                              </select>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Focused Sheet Live Data Preview */}
              {focusedSheet && (
                <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-bold text-slate-900">
                        Preview Sheet: {focusedSheet.name}
                      </span>
                      <span className="text-slate-500 ml-2">
                        (Header baris #{focusedSheet.headerRowIndex + 1} · {focusedSheet.previewRows.length} baris sampel)
                      </span>
                    </div>
                    {focusedSheet.issues.length > 0 && (
                      <span className="text-rose-700 font-bold flex items-center gap-1">
                        <FileWarning className="w-4 h-4" />
                        <span>{focusedSheet.issues.length} catatan validasi ditemukan pada sheet ini</span>
                      </span>
                    )}
                  </div>
                  <div className="overflow-x-auto max-h-72">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-100 text-slate-700 font-bold text-[11px]">
                        <tr>
                          {focusedSheet.headers.slice(0, 14).map((h) => (
                            <th key={h} className="px-3 py-2 whitespace-nowrap border-b border-slate-200">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {focusedSheet.previewRows.length === 0 ? (
                          <tr>
                            <td colSpan={Math.max(1, focusedSheet.headers.length)} className="p-6 text-center text-slate-400">
                              Sheet ini kosong atau tidak memiliki baris data di bawah header.
                            </td>
                          </tr>
                        ) : (
                          focusedSheet.previewRows.map((row, idx) => (
                            <tr key={idx} className="hover:bg-slate-50">
                              {focusedSheet.headers.slice(0, 14).map((h) => {
                                const val = String(row[h] ?? '');
                                const isFormulaErr = /^#(REF!|N\/A|VALUE!|DIV\/0!|NAME\?|NUM!)/i.test(val.trim());
                                return (
                                  <td
                                    key={h}
                                    className={`px-3 py-2 whitespace-nowrap max-w-[220px] truncate ${
                                      isFormulaErr ? 'bg-rose-50 text-rose-700 font-mono font-bold' : 'text-slate-800'
                                    }`}
                                  >
                                    {val || '-'}
                                  </td>
                                );
                              })}
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* SUBTAB 2: SHEET MAPPING & HEADER ROW */}
      {subTab === 'mapping' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          {sheets.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-8">
              Upload dan analisis file Excel terlebih dahulu untuk mengatur Header Row dan Mapping Kolom.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label className="font-bold text-slate-700">Pilih Sheet:</label>
                  <select
                    value={focusedSheet?.name || ''}
                    onChange={(e) => setFocusedSheetName(e.target.value)}
                    className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                  >
                    {sheets.map((s) => (
                      <option key={s.name} value={s.name}>
                        {s.name} ({s.estimatedDataRows} baris)
                      </option>
                    ))}
                  </select>
                </div>

                {focusedSheet && (
                  <div className="flex items-center gap-2 text-xs">
                    <label className="font-bold text-slate-700">Posisi Baris Header:</label>
                    <select
                      value={focusedSheet.headerRowIndex}
                      onChange={(e) => updateHeaderRow(focusedSheet.name, Number(e.target.value))}
                      className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold"
                    >
                      {Array.from({ length: Math.min(20, Math.max(1, focusedSheet.rawMatrix.length)) }).map((_, i) => (
                        <option key={i} value={i}>
                          Baris #{i + 1}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {focusedSheet && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                  {MAPPING_OPTIONS.map((opt) => (
                    <div key={opt.key} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <label className="block font-bold text-slate-700 mb-1">{opt.label}</label>
                      <select
                        value={focusedSheet.mapping[opt.key] || ''}
                        onChange={(e) => updateColumnMapping(focusedSheet.name, opt.key, e.target.value)}
                        className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                      >
                        <option value="">-- Tidak dipakai / Auto --</option>
                        {focusedSheet.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* SUBTAB 3: IMPORT HISTORY (PERSISTED IN POSTGRESQL) */}
      {subTab === 'history' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between text-xs">
            <span className="font-bold text-slate-900">Riwayat Eksekusi Import Workbook Excel ({importHistory.length})</span>
            <button
              type="button"
              onClick={loadPersistedLogs}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 text-slate-200 font-bold uppercase text-[11px]">
                <tr>
                  <th className="p-3">ImportID &amp; File</th>
                  <th className="p-3 text-right">Sheets</th>
                  <th className="p-3 text-right">Valid</th>
                  <th className="p-3 text-right">Invalid</th>
                  <th className="p-3 text-right">Formula Err</th>
                  <th className="p-3 text-right">Duplikat</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Uploader &amp; Waktu (WIB)</th>
                  {canManage && <th className="p-3 text-center">Hapus</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {importHistory.length === 0 ? (
                  <tr>
                    <td colSpan={canManage ? 9 : 8} className="p-8 text-center text-slate-500 font-sans">
                      Belum ada riwayat import file Excel tersimpan di database.
                    </td>
                  </tr>
                ) : (
                  importHistory.map((imp) => {
                    const sheetsOfImp = importSheetsLog.filter((s) => s.importId === imp.importId);
                    return (
                      <tr key={imp.importId} className="hover:bg-slate-50">
                        <td className="p-3 font-sans">
                          <div className="font-mono font-bold text-blue-700">{imp.importId}</div>
                          <div className="font-bold text-slate-900">{imp.fileName}</div>
                          <div className="text-[11px] text-slate-500">
                            {sheetsOfImp.map((sh) => `${sh.sheetName} (${sh.importMode})`).slice(0, 4).join(' · ')}
                          </div>
                        </td>
                        <td className="p-3 text-right">{imp.totalSheets}</td>
                        <td className="p-3 text-right text-emerald-700 font-bold">{imp.totalValidRows.toLocaleString('id-ID')}</td>
                        <td className="p-3 text-right text-amber-700">{imp.totalInvalidRows}</td>
                        <td className="p-3 text-right text-rose-700 font-bold">{imp.totalFormulaErrors}</td>
                        <td className="p-3 text-right">{imp.totalDuplicates}</td>
                        <td className="p-3 font-sans">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              imp.status === 'COMPLETED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : imp.status === 'PARTIAL'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {imp.status}
                          </span>
                        </td>
                        <td className="p-3 font-sans">
                          <div className="font-semibold text-slate-900">{imp.uploadedByName || '-'}</div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {imp.createdAt ? getJakartaTimestampString(new Date(imp.createdAt)) : '-'}
                          </div>
                        </td>
                        {canManage && (
                          <td className="p-3 text-center font-sans">
                            {confirmDeleteImportId === imp.importId ? (
                              <button
                                type="button"
                                onClick={() => handleDeleteImportLog(imp.importId)}
                                className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                              >
                                Yakin Hapus
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteImportId(imp.importId)}
                                className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                                title="Hapus Riwayat Import"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUBTAB 4: IMPORT ERROR LOG */}
      {subTab === 'errors' && (
        <div className="space-y-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={errorTypeFilter}
                onChange={(e) => setErrorTypeFilter(e.target.value)}
                className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
              >
                <option value="ALL">Semua Tipe Error</option>
                <option value="FORMULA_ERROR">FORMULA_ERROR (#REF!, #N/A)</option>
                <option value="DUPLICATE_SKU">DUPLICATE_SKU</option>
                <option value="MISSING_SKU">MISSING_SKU</option>
                <option value="INVALID_VALUE">INVALID_VALUE</option>
              </select>
              <select
                value={errorSheetFilter}
                onChange={(e) => setErrorSheetFilter(e.target.value)}
                className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
              >
                <option value="ALL">Semua Sheet</option>
                {errorSheetNames.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleExportErrorsCsv}
              disabled={filteredErrors.length === 0}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Error Log CSV</span>
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900 text-slate-200 font-bold uppercase text-[11px]">
                  <tr>
                    <th className="p-3">Sheet &amp; Baris</th>
                    <th className="p-3">Tipe Error</th>
                    <th className="p-3">Kolom / SKU</th>
                    <th className="p-3">Nilai Mentah</th>
                    <th className="p-3">Pesan Diagnostik</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredErrors.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-slate-500">
                        Tidak ada error import tercatat untuk filter ini.
                      </td>
                    </tr>
                  ) : (
                    filteredErrors.map((err, i) => (
                      <tr key={`${err.importId}-${i}`} className="hover:bg-slate-50">
                        <td className="p-3 font-mono">
                          <div className="font-bold text-slate-900">{err.sheetName}</div>
                          <div className="text-[11px] text-slate-500">Baris #{err.rowNumber}</div>
                        </td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 ${
                              err.errorType === 'FORMULA_ERROR'
                                ? 'bg-rose-100 text-rose-800'
                                : err.errorType === 'DUPLICATE_SKU'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-800'
                            }`}
                          >
                            <XCircle className="w-3 h-3" />
                            <span>{err.errorType}</span>
                          </span>
                        </td>
                        <td className="p-3 font-mono">
                          <div>{err.columnName || '-'}</div>
                          {err.sku && <div className="text-blue-700 font-bold">{err.sku}</div>}
                        </td>
                        <td className="p-3 font-mono font-bold text-rose-700">{err.rawValue || '-'}</td>
                        <td className="p-3 text-slate-700">{err.message}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 5: DATA SOURCE / REFERENCE SUMMARIES */}
      {subTab === 'reference' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 text-xs font-bold text-slate-900">
            Referensi Summary Sheet Tersimpan ({referenceSummaries.length} baris)
          </div>
          <div className="overflow-x-auto max-h-[540px]">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 text-slate-200 font-bold uppercase text-[11px]">
                <tr>
                  <th className="p-3">Sheet Sumber</th>
                  <th className="p-3 text-right">Baris</th>
                  <th className="p-3">Data Ringkasan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {referenceSummaries.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="p-8 text-center text-slate-500">
                      Belum ada sheet Summary / Reference yang diimpor.
                    </td>
                  </tr>
                ) : (
                  referenceSummaries.map((ref) => (
                    <tr key={ref.summaryId} className="hover:bg-slate-50">
                      <td className="p-3 font-bold text-slate-900 whitespace-nowrap">{ref.sheetName}</td>
                      <td className="p-3 text-right font-mono tabular-nums">{ref.rowIndex}</td>
                      <td className="p-3 font-mono text-[11px] text-slate-700">{ref.rowDataJson}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
