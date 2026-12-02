import React, { useState } from 'react';
import {
  X,
  FileSpreadsheet,
  ArrowUpDown,
  CheckCircle2,
  AlertTriangle,
  UploadCloud,
  Download,
  Copy,
  Check,
  Search,
  Sparkles,
  Info,
  Layers,
  Boxes,
  HelpCircle
} from 'lucide-react';
import { parseClipboardSpreadsheetText, SmartParsedRow, ParseResultSummary } from '../utils/clipboardTextParser';
import { ParsedItem } from '../utils/fileParser';
import { getAccessToken } from '../firebase';
import { listUserSpreadsheets, fetchSpreadsheetRows } from '../utils/googleWorkspace';

interface SmartTextSorterModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyParsedTasks: (items: ParsedItem[], batchTitle: string) => Promise<void>;
  userName: string;
}

const SAMPLE_RAW_PASTE = `SKU\tNama Produk\tSLoc Rak\tAvailable Stock\tKategori
237255\tUltra Milk Full Cream 1000ml (7255)\tL1-AMD-F2-T2-2\t15\tBeverages
963313\tAqua Air Mineral 600ml\tL1-AMF-RF3-T3-3\t24\tBeverages
881920\tIndomie Goreng Spesial 85g\tL1-AMD-F1-T3-1\t40\tInstant Food
991201\tBimoli Minyak Goreng 2L Pouch\tL1-AMD-F4-T1-5\t8\tCooking Needs
102911\tBarang Rak Tertukar\tL1-INVALID-BIN\t5\tReguler
237255\tUltra Milk Cokelat 1000ml\tL1-AMD-F2-T2-2\t10\tBeverages`;

export const SmartTextSorterModal: React.FC<SmartTextSorterModalProps> = ({
  isOpen,
  onClose,
  onApplyParsedTasks,
  userName,
}) => {
  const [inputText, setInputText] = useState(SAMPLE_RAW_PASTE);
  const [filterMode, setFilterMode] = useState<'all' | 'unmatch' | 'discrepancy' | 'matched'>('all');
  const [batchTitle, setBatchTitle] = useState('Hasil Tarik Teks Spreadsheet ' + new Date().toLocaleDateString('id-ID'));
  const [isApplying, setIsApplying] = useState(false);
  const [copiedSuccess, setCopiedSuccess] = useState(false);
  const [isFetchingSheets, setIsFetchingSheets] = useState(false);
  const [sheetsList, setSheetsList] = useState<any[]>([]);
  const [showSheetsPicker, setShowSheetsPicker] = useState(false);

  const handleFetchDriveSheets = async () => {
    setIsFetchingSheets(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        alert('Silakan hubungkan akun Google terlebih dahulu melalui tombol Google Workspace di bar navigasi atas.');
        return;
      }
      const list = await listUserSpreadsheets(token);
      setSheetsList(list);
      setShowSheetsPicker(true);
    } catch (err: any) {
      alert(`Gagal memuat Google Sheets: ${err.message}`);
    } finally {
      setIsFetchingSheets(false);
    }
  };

  const handleSelectDriveSheet = async (sheetId: string) => {
    if (!sheetId) return;
    setIsFetchingSheets(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const data = await fetchSpreadsheetRows(sheetId, 'Sheet1!A1:N200', token);
      if (data.rows.length === 0) {
        alert('Spreadsheet kosong atau Sheet1 tidak memiliki data.');
        return;
      }
      const allLines = [data.headers.join('\t'), ...data.rows.map((r) => r.join('\t'))].join('\n');
      setInputText(allLines);
      setShowSheetsPicker(false);
      const chosen = sheetsList.find((s) => s.id === sheetId);
      if (chosen) setBatchTitle(`Tarik Google Sheet: ${chosen.name}`);
    } catch (err: any) {
      alert(`Gagal membaca isi Google Sheet: ${err.message}`);
    } finally {
      setIsFetchingSheets(false);
    }
  };

  if (!isOpen) return null;

  const result: ParseResultSummary = parseClipboardSpreadsheetText(inputText);

  const filteredRows = result.rows.filter((row) => {
    if (filterMode === 'unmatch') return row.slocStatus !== 'Match';
    if (filterMode === 'discrepancy') return row.ldpQty > 0 || row.lbhQty > 0;
    if (filterMode === 'matched') return row.slocStatus === 'Match';
    return true;
  });

  const handleApplyToFirestore = async () => {
    if (result.rows.length === 0) {
      alert('Tidak ada baris valid yang ditemukan dari teks.');
      return;
    }

    setIsApplying(true);
    try {
      const items: ParsedItem[] = result.rows.map((r) => ({
        sku: r.sku,
        productName: r.matchedMasterName || r.productName,
        sloc: r.sloc,
        systemQty: r.systemQty,
        category: r.category,
      }));

      await onApplyParsedTasks(items, batchTitle);
      alert(`Berhasil membuat batch baru dengan ${items.length} SKU terurut rapi!`);
      onClose();
    } catch (e: any) {
      alert(`Gagal menerapkan: ${e.message}`);
    } finally {
      setIsApplying(false);
    }
  };

  const handleCopyCleanTsv = () => {
    if (result.rows.length === 0) return;
    const header = ['SKU', 'Nama Produk', 'SLoc Rak', 'Stock Available', 'LDP', 'LBH', 'Status SLoc', 'Catatan/Kesesuaian'].join('\t');
    const lines = result.rows.map((r) =>
      [
        r.sku,
        r.matchedMasterName || r.productName,
        r.sloc,
        r.systemQty,
        r.ldpQty,
        r.lbhQty,
        r.slocStatus,
        r.suggestion || r.skuStatus,
      ].join('\t')
    );
    navigator.clipboard.writeText([header, ...lines].join('\n'));
    setCopiedSuccess(true);
    setTimeout(() => setCopiedSuccess(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-6xl w-full shadow-2xl border border-slate-200 overflow-hidden my-4 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-500/20 border border-blue-400/30 flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5 text-blue-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-lg">Smart Clipboard &amp; SLoc Auto-Sorter</span>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                  Auto-Detect Tab/Excel
                </span>
              </div>
              <p className="text-xs text-blue-200">
                Salin teks dari Google Sheets / Excel, sistem akan otomatis mencocokkan SKU, SLoc Rak, dan Stock Available.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 flex-1 overflow-y-auto space-y-5 text-slate-800">
          {/* Top Paste Box */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Copy className="w-3.5 h-3.5 text-blue-600" />
                  <span>Tempelkan Salinan Data Spreadsheet di sini:</span>
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleFetchDriveSheets}
                    disabled={isFetchingSheets}
                    className="text-[11px] text-teal-600 hover:text-teal-700 hover:underline font-semibold flex items-center gap-1"
                  >
                    <FileSpreadsheet className="w-3 h-3" />
                    <span>{isFetchingSheets ? 'Memuat Sheets...' : 'Tarik dari Google Sheets'}</span>
                  </button>
                  <span className="text-slate-300">&bull;</span>
                  <button
                    type="button"
                    onClick={() => setInputText(SAMPLE_RAW_PASTE)}
                    className="text-[11px] text-blue-600 hover:underline font-semibold"
                  >
                    Gunakan Contoh Spreadsheet JBG
                  </button>
                </div>
              </div>

              {showSheetsPicker && (
                <div className="p-3 bg-teal-50 border border-teal-200 rounded-xl space-y-2 animate-fade-in text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-teal-900">Pilih Google Spreadsheet untuk Diimpor:</span>
                    <button
                      type="button"
                      onClick={() => setShowSheetsPicker(false)}
                      className="text-slate-500 hover:text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {sheetsList.length === 0 ? (
                    <div className="text-slate-500 py-1">Tidak ada spreadsheet ditemukan di Google Drive Anda.</div>
                  ) : (
                    <div className="space-y-1 max-h-36 overflow-y-auto">
                      {sheetsList.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => handleSelectDriveSheet(s.id)}
                          className="w-full text-left p-1.5 rounded hover:bg-teal-100/70 text-slate-800 flex items-center justify-between transition-colors"
                        >
                          <span className="font-medium truncate mr-2">{s.name}</span>
                          <span className="text-[10px] text-slate-500 shrink-0">
                            {new Date(s.modifiedTime).toLocaleDateString()}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <textarea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Salin baris-baris dari Excel atau Google Sheets lalu paste ke sini..."
                rows={5}
                className="w-full p-3 font-mono text-xs bg-slate-50 border border-slate-300 rounded-2xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-900 transition-all resize-y"
              />
            </div>

            {/* Quick Metrics from Parser */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col justify-between">
              <div>
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-2">
                  Hasil Deteksi Otomatis
                </span>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                    <span className="text-slate-400 block text-[10px]">Total Baris</span>
                    <span className="text-lg font-bold text-slate-800">{result.totalRows}</span>
                  </div>
                  <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                    <span className="text-slate-400 block text-[10px]">Total Stock</span>
                    <span className="text-lg font-bold text-blue-600">{result.totalSystemStock}</span>
                  </div>
                  <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                    <span className="text-slate-400 block text-[10px]">SLoc Match</span>
                    <span className="text-lg font-bold text-emerald-600">{result.matchedSlocCount}</span>
                  </div>
                  <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                    <span className="text-slate-400 block text-[10px]">SLoc Unmatch</span>
                    <span className="text-lg font-bold text-rose-600">{result.unmatchedSlocCount}</span>
                  </div>
                </div>
              </div>

              <div className="pt-2 text-[11px] text-slate-500 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>Terhubung ke Master List 564 SKU JBG</span>
              </div>
            </div>
          </div>

          {/* Action & Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
            {/* Filter Tabs */}
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  filterMode === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Semua ({result.totalRows})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('unmatch')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  filterMode === 'unmatch' ? 'bg-rose-50 text-rose-700 shadow-sm' : 'text-slate-600 hover:text-rose-700'
                }`}
              >
                Unmatch SLoc ({result.unmatchedSlocCount})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('matched')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  filterMode === 'matched' ? 'bg-emerald-50 text-emerald-700 shadow-sm' : 'text-slate-600 hover:text-emerald-700'
                }`}
              >
                Sesuai ({result.matchedSlocCount})
              </button>
            </div>

            {/* Quick Export & Actions */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyCleanTsv}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 border border-slate-300"
              >
                {copiedSuccess ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSuccess ? 'Tersalin!' : 'Salin Tabel Rapih'}</span>
              </button>
            </div>
          </div>

          {/* Parsed & Sorted Table */}
          <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
            <div className="max-h-80 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider sticky top-0 border-b border-slate-200 z-10">
                  <tr>
                    <th className="py-2.5 px-3">No</th>
                    <th className="py-2.5 px-3">SKU</th>
                    <th className="py-2.5 px-3">Nama Produk (Spreadsheet &amp; Master)</th>
                    <th className="py-2.5 px-3">SLoc Rak</th>
                    <th className="py-2.5 px-3 text-right">Stock Avail</th>
                    <th className="py-2.5 px-3">Status SLoc</th>
                    <th className="py-2.5 px-3">Rekomendasi / Master</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-8 text-slate-400">
                        Tidak ada data yang cocok dengan filter saat ini.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((r, idx) => (
                      <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-2 px-3 text-slate-400 font-mono">{idx + 1}</td>
                        <td className="py-2 px-3 font-mono font-bold text-slate-800">{r.sku}</td>
                        <td className="py-2 px-3">
                          <span className="font-semibold text-slate-800 block">{r.productName}</span>
                          {r.matchedMasterName && r.matchedMasterName !== r.productName && (
                            <span className="text-[11px] text-blue-600 block">
                              Master: {r.matchedMasterName}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3">
                          <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold border border-slate-200">
                            {r.sloc}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-800">
                          {r.systemQty}
                        </td>
                        <td className="py-2 px-3">
                          {r.slocStatus === 'Match' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              Match
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                              <AlertTriangle className="w-3 h-3 text-rose-600" />
                              {r.slocStatus}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-slate-500 text-[11px]">
                          {r.suggestion || (
                            <span className="text-emerald-600 font-medium flex items-center gap-1">
                              <Check className="w-3 h-3" /> Valid Sesuai
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Batch Push to Active Tasks Footer */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex-1 w-full sm:w-auto">
              <label className="text-[11px] font-bold text-slate-600 block mb-1">
                Judul Batch Opname Baru:
              </label>
              <input
                type="text"
                value={batchTitle}
                onChange={(e) => setBatchTitle(e.target.value)}
                className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <button
              type="button"
              onClick={handleApplyToFirestore}
              disabled={isApplying || result.rows.length === 0}
              className="w-full sm:w-auto px-5 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold text-xs sm:text-sm rounded-xl shadow-md shadow-blue-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <UploadCloud className="w-4 h-4" />
              <span>{isApplying ? 'Menerapkan Batch...' : `Terapkan ${result.totalRows} SKU ke Task Aktif`}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
