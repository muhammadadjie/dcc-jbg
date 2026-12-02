import React, { useState, useMemo } from 'react';
import {
  X,
  FileSpreadsheet,
  CheckSquare,
  Square,
  ArrowUpDown,
  AlertTriangle,
  CheckCircle2,
  Layers,
  UploadCloud,
} from 'lucide-react';
import {
  CanonicalExcelField,
  InspectedSheet,
  ParsedMasterSkuRow,
  extractSkusFromSelectedSheets,
  reinspectSheetAtHeaderRow,
} from '../utils/excelWorkbookParser';

interface ExcelSheetImportModalProps {
  isOpen: boolean;
  fileName: string;
  hubCode: string;
  initialSheets: InspectedSheet[];
  onClose: () => void;
  onConfirmImport: (
    items: ParsedMasterSkuRow[],
    summaryLabel: string,
    syncMode: 'REPLACE' | 'MERGE'
  ) => Promise<void>;
}

const MAPPING_FIELDS: Array<{ key: CanonicalExcelField; label: string; required?: boolean }> = [
  { key: 'sku', label: 'SKU / Kode Barang', required: true },
  { key: 'productName', label: 'Nama Produk' },
  { key: 'sloc', label: 'SLOC / Rak' },
  { key: 'productType', label: 'Tipe Produk (DRY/FRESH/FROZEN)' },
  { key: 'systemStock', label: 'System Stock' },
  { key: 'availableSystem', label: 'Available System' },
  { key: 'frequency', label: 'Frequency' },
  { key: 'categoryL1', label: 'Category L1' },
  { key: 'inventoryStatus', label: 'Inventory Status' },
  { key: 'barcode', label: 'Barcode' },
];

export const ExcelSheetImportModal: React.FC<ExcelSheetImportModalProps> = ({
  isOpen,
  fileName,
  hubCode,
  initialSheets,
  onClose,
  onConfirmImport,
}) => {
  const [sheets, setSheets] = useState<InspectedSheet[]>(initialSheets);
  const [sortMode, setSortMode] = useState<'relevance' | 'rows' | 'name'>('relevance');
  const [selectedNames, setSelectedNames] = useState<string[]>(() => {
    const valid = initialSheets.filter((s) => s.mapping.sku && s.estimatedDataRows > 0);
    if (valid.length > 0) return [valid[0].name];
    return initialSheets.length > 0 ? [initialSheets[0].name] : [];
  });
  const [focusedSheetName, setFocusedSheetName] = useState<string>(
    initialSheets[0]?.name || ''
  );
  const [syncMode, setSyncMode] = useState<'REPLACE' | 'MERGE'>('REPLACE');
  const [importing, setImporting] = useState(false);

  const sortedSheets = useMemo(() => {
    const copy = [...sheets];
    if (sortMode === 'relevance') {
      return copy.sort((a, b) => b.relevanceScore - a.relevanceScore);
    }
    if (sortMode === 'rows') {
      return copy.sort((a, b) => b.estimatedDataRows - a.estimatedDataRows);
    }
    return copy.sort((a, b) => a.name.localeCompare(b.name));
  }, [sheets, sortMode]);

  const focusedSheet = useMemo(
    () => sheets.find((s) => s.name === focusedSheetName) || sortedSheets[0] || null,
    [sheets, focusedSheetName, sortedSheets]
  );

  const extractionPreview = useMemo(
    () => extractSkusFromSelectedSheets(sheets, selectedNames, hubCode),
    [sheets, selectedNames, hubCode]
  );

  const typeCounts = useMemo(() => {
    const counts = { DRY: 0, FRESH: 0, FROZEN: 0, CHILLER: 0 };
    for (const it of extractionPreview.items) {
      counts[it.productType] = (counts[it.productType] || 0) + 1;
    }
    return counts;
  }, [extractionPreview.items]);

  if (!isOpen) return null;

  const toggleSheetSelection = (name: string) => {
    setSelectedNames((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  };

  const selectAllValidSheets = () => {
    const valid = sheets.filter((s) => s.mapping.sku && s.estimatedDataRows > 0).map((s) => s.name);
    setSelectedNames(valid.length > 0 ? valid : sheets.map((s) => s.name));
  };

  const handleHeaderRowChange = (sheetName: string, newIdx: number) => {
    setSheets((prev) =>
      prev.map((s) => (s.name === sheetName ? reinspectSheetAtHeaderRow(s, newIdx) : s))
    );
  };

  const handleMappingChange = (sheetName: string, field: CanonicalExcelField, colName: string) => {
    setSheets((prev) =>
      prev.map((s) =>
        s.name === sheetName
          ? {
              ...s,
              mapping: {
                ...s.mapping,
                [field]: colName || undefined,
              },
            }
          : s
      )
    );
  };

  const handleConfirm = async () => {
    if (extractionPreview.items.length === 0) return;
    setImporting(true);
    try {
      const sheetSummary = selectedNames.join(', ');
      await onConfirmImport(extractionPreview.items, `${fileName} [${sheetSummary}]`, syncMode);
      onClose();
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between gap-3 bg-slate-950/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-600/20 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-bold text-white truncate">
                Sortir &amp; Pilih Sheet Excel (.xlsx) — {fileName}
              </h3>
              <p className="text-xs text-slate-400">
                Ditemukan <strong className="text-white">{sheets.length}</strong> sheet. Centang sheet yang ingin ditarik, atur baris header bila perlu, lalu cek preview sebelum upload.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer shrink-0"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body Grid */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Sheet Sorter & Multi-Select */}
          <div className="lg:col-span-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-blue-400" />
                <span>Daftar Sheet Workbook ({sheets.length})</span>
              </span>

              <div className="flex items-center gap-1.5">
                <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as any)}
                  className="bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-200"
                >
                  <option value="relevance">Sort: Paling Cocok</option>
                  <option value="rows">Sort: Baris Terbanyak</option>
                  <option value="name">Sort: Nama Sheet A-Z</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={selectAllValidSheets}
                className="px-2.5 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/30 font-semibold cursor-pointer"
              >
                Pilih Semua Sheet Valid
              </button>
              <button
                type="button"
                onClick={() => setSelectedNames(sortedSheets[0] ? [sortedSheets[0].name] : [])}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 font-semibold cursor-pointer"
              >
                Hanya Sheet Terbaik
              </button>
              <button
                type="button"
                onClick={() => setSelectedNames([])}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 border border-slate-700 cursor-pointer"
              >
                Reset
              </button>
            </div>

            <div className="space-y-2 max-h-[48vh] overflow-y-auto pr-1">
              {sortedSheets.map((s) => {
                const isChecked = selectedNames.includes(s.name);
                const isFocused = focusedSheet?.name === s.name;
                const hasSkuCol = Boolean(s.mapping.sku);

                return (
                  <div
                    key={s.name}
                    onClick={() => setFocusedSheetName(s.name)}
                    className={`p-3 rounded-2xl border transition-all cursor-pointer ${
                      isFocused
                        ? 'bg-blue-950/40 border-blue-500'
                        : 'bg-slate-850 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSheetSelection(s.name);
                          setFocusedSheetName(s.name);
                        }}
                        className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
                      >
                        {isChecked ? (
                          <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-500 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-white truncate">{s.name}</div>
                          <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                            {s.estimatedDataRows.toLocaleString('id-ID')} baris · Header baris #{s.headerRowIndex + 1}
                          </div>
                        </div>
                      </button>

                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                            hasSkuCol
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                          }`}
                        >
                          {hasSkuCol ? 'SKU Terdeteksi' : 'Cek Header'}
                        </span>
                        {s.inferredTypeHint && (
                          <span className="text-[10px] text-sky-300 font-mono">{s.inferredTypeHint}</span>
                        )}
                        {s.formulaErrorCount > 0 && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 font-mono">
                            {s.formulaErrorCount} Error Formula
                          </span>
                        )}
                        {s.duplicateCount > 0 && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-mono">
                            {s.duplicateCount} Duplikat
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Header Detector, Column Mapping & Live Preview */}
          <div className="lg:col-span-7 space-y-4">
            {focusedSheet ? (
              <>
                <div className="bg-slate-850 border border-slate-800 rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs text-blue-400 font-bold uppercase">
                        Pengaturan Sheet: {focusedSheet.name}
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Sesuaikan nomor baris header jika baris 1 berisi judul laporan Astro / tanggal export.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <label className="text-slate-300 font-semibold">Baris Header:</label>
                      <select
                        value={focusedSheet.headerRowIndex}
                        onChange={(e) => handleHeaderRowChange(focusedSheet.name, Number(e.target.value))}
                        className="bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono"
                      >
                        {Array.from({ length: Math.min(15, Math.max(1, focusedSheet.rawMatrix.length)) }).map(
                          (_, idx) => (
                            <option key={idx} value={idx}>
                              Baris #{idx + 1}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                  </div>

                  {/* Column Mapper Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-800 text-xs">
                    {MAPPING_FIELDS.map((field) => (
                      <div key={field.key}>
                        <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                          {field.label} {field.required && <span className="text-rose-400">*</span>}
                        </label>
                        <select
                          value={focusedSheet.mapping[field.key] || ''}
                          onChange={(e) => handleMappingChange(focusedSheet.name, field.key, e.target.value)}
                          className={`w-full bg-slate-800 border rounded-lg px-2.5 py-1.5 text-xs ${
                            field.required && !focusedSheet.mapping[field.key]
                              ? 'border-rose-500 text-rose-200'
                              : 'border-slate-700 text-white'
                          }`}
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
                </div>

                {/* Live Preview Table */}
                <div className="bg-slate-850 border border-slate-800 rounded-2xl overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-200">
                      Preview Hasil Parsing ({extractionPreview.items.length.toLocaleString('id-ID')} SKU siap tarik)
                    </span>
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                      <span className="text-emerald-300">DRY: {typeCounts.DRY}</span>
                      <span className="text-sky-300">FRESH: {typeCounts.FRESH}</span>
                      <span className="text-indigo-300">FROZEN: {typeCounts.FROZEN}</span>
                      <span className="text-teal-300">CHILLER: {typeCounts.CHILLER}</span>
                    </div>
                  </div>

                  <div className="overflow-x-auto max-h-56">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-950/70 text-slate-400 uppercase text-[10px]">
                        <tr>
                          <th className="px-3 py-2">Sheet</th>
                          <th className="px-3 py-2">SKU</th>
                          <th className="px-3 py-2">Nama Produk</th>
                          <th className="px-3 py-2">Tipe</th>
                          <th className="px-3 py-2">SLOC</th>
                          <th className="px-3 py-2 text-right">Sys</th>
                          <th className="px-3 py-2 text-right">Avail</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80">
                        {extractionPreview.items.slice(0, 10).map((row, idx) => (
                          <tr key={`${row.sku}-${idx}`} className="hover:bg-slate-800/40">
                            <td className="px-3 py-2 text-slate-400 truncate max-w-[90px]">{row.sourceSheet}</td>
                            <td className="px-3 py-2 font-mono font-bold text-blue-300">{row.sku}</td>
                            <td className="px-3 py-2 text-slate-200 truncate max-w-[180px]">{row.productName}</td>
                            <td className="px-3 py-2 text-[11px] font-semibold text-amber-300">{row.productType}</td>
                            <td className="px-3 py-2 font-mono text-slate-300">{row.sloc}</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">{row.systemStock}</td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-emerald-300">
                              {row.availableSystem}
                            </td>
                          </tr>
                        ))}
                        {extractionPreview.items.length === 0 && (
                          <tr>
                            <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                              Belum ada baris SKU valid dari sheet yang dipilih. Pastikan kolom SKU terpetakan dan nomor Baris Header benar.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            ) : null}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:p-5 border-t border-slate-800 bg-slate-950/70 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <button
              type="button"
              onClick={() => setSyncMode('REPLACE')}
              className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                syncMode === 'REPLACE'
                  ? 'bg-emerald-600/20 border-emerald-500 text-white'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
              }`}
            >
              <div className="font-bold">Replace Mainlist Hub (Anti-Numpuk)</div>
              <div className="text-[11px] opacity-80">Update sesuai file baru &amp; nonaktifkan SKU lama yang gak ada di XLSX ini.</div>
            </button>
            <button
              type="button"
              onClick={() => setSyncMode('MERGE')}
              className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                syncMode === 'MERGE'
                  ? 'bg-blue-600/20 border-blue-500 text-white'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
              }`}
            >
              <div className="font-bold">Merge / Update Sebagian</div>
              <div className="text-[11px] opacity-80">Cuma nambah &amp; update SKU yang ada di sheet terpilih, data lama tetap ada.</div>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs flex items-center gap-2">
              {extractionPreview.items.length > 0 ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-slate-300">
                    Siap tarik <strong className="text-white">{extractionPreview.items.length.toLocaleString('id-ID')} SKU</strong> dari{' '}
                    <strong>{selectedNames.length} sheet</strong>
                    {extractionPreview.skippedRows > 0 && (
                      <span className="text-slate-400"> ({extractionPreview.skippedRows} baris kosong/header dilewati)</span>
                    )}
                  </span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="text-amber-300">Pilih minimal 1 sheet dengan kolom SKU valid.</span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={importing || extractionPreview.items.length === 0}
                onClick={handleConfirm}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <UploadCloud className="w-4 h-4" />
                <span>
                  {importing
                    ? 'Lagi upload ke database...'
                    : `Gas Tarik & Simpan ${extractionPreview.items.length.toLocaleString('id-ID')} SKU`}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
