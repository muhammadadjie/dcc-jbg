import React, { useState, useRef } from 'react';
import {
  UploadCloud,
  FileSpreadsheet,
  FileText,
  CheckCircle2,
  Trash2,
  Send,
  Boxes,
  Sparkles,
  AlertCircle,
  Clock,
  Layers,
  Info,
  UserCheck,
  Activity,
  Calendar,
  AlertTriangle,
  Camera
} from 'lucide-react';
import { DccTask, DccBatch, UserProfile } from '../types';
import { parseExcelOrCsv, parsePdfFile, ParsedItem } from '../utils/fileParser';
import { parseHizkiaExcelData } from '../utils/hizkiaExcelParser';
import { inspectExcelWorkbook, InspectedSheet } from '../utils/excelWorkbookParser';
import { ExcelSheetImportModal } from './ExcelSheetImportModal';
import { SpreadsheetWorkingHub } from './SpreadsheetWorkingHub';

interface LeaderViewProps {
  batches: DccBatch[];
  tasks: DccTask[];
  pendingUsers?: UserProfile[];
  onApproveUser?: (uid: string) => Promise<void>;
  onUploadTasks: (items: ParsedItem[], batchTitle: string, fileName: string, fileType: 'excel' | 'pdf' | 'csv' | 'clipboard') => Promise<void>;
  onClearAllTasks: () => Promise<void>;
  userName: string;
  currentHubCode?: string;
  onOpenSlocGuide: () => void;
}

export const LeaderView: React.FC<LeaderViewProps> = ({
  batches,
  tasks,
  pendingUsers = [],
  onApproveUser,
  onUploadTasks,
  onClearAllTasks,
  userName,
  currentHubCode = 'JBG',
  onOpenSlocGuide,
}) => {
  const [activeLeaderTab, setActiveLeaderTab] = useState<'spreadsheet' | 'upload'>('spreadsheet');
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [batchTitle, setBatchTitle] = useState('Counting DCC MSLTC Periode ' + new Date().toLocaleDateString('id-ID'));
  const [parsedPreview, setParsedPreview] = useState<ParsedItem[]>([]);
  const [currentFileName, setCurrentFileName] = useState('');
  const [currentFileType, setCurrentFileType] = useState<'excel' | 'pdf' | 'csv' | 'clipboard'>('excel');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingWorkbook, setPendingWorkbook] = useState<{
    fileName: string;
    fileType: 'excel' | 'csv';
    sheets: InspectedSheet[];
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await processFiles(Array.from(e.dataTransfer.files));
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      await processFiles(Array.from(e.target.files));
    }
  };

  const processFiles = async (files: File[]) => {
    setIsProcessing(true);
    setErrorMessage(null);
    const combinedResults: ParsedItem[] = [];

    try {
      // Single Excel/CSV upload opens the interactive sheet sorter & column mapper
      if (files.length === 1) {
        const single = files[0];
        const ext = single.name.split('.').pop()?.toLowerCase();
        if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
          const sheets = await inspectExcelWorkbook(single);
          if (sheets.length === 0) {
            setErrorMessage(`File "${single.name}" tidak memiliki sheet yang dapat dibaca.`);
          } else {
            setPendingWorkbook({
              fileName: single.name,
              fileType: ext === 'csv' ? 'csv' : 'excel',
              sheets,
            });
          }
          return;
        }
      }

      for (const file of files) {
        const ext = file.name.split('.').pop()?.toLowerCase();
        setCurrentFileName(file.name);

        if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
          setCurrentFileType(ext === 'csv' ? 'csv' : 'excel');
          const parsed = await parseExcelOrCsv(file);
          combinedResults.push(...parsed);
        } else if (ext === 'pdf') {
          setCurrentFileType('pdf');
          const parsed = await parsePdfFile(file);
          combinedResults.push(...parsed);
        } else {
          setErrorMessage(`Format file ${file.name} tidak didukung. Mohon gunakan .xlsx, .xls, .csv, atau .pdf.`);
        }
      }

      if (combinedResults.length > 0) {
        setParsedPreview(combinedResults);
      } else if (!errorMessage) {
        setErrorMessage('Tidak dapat menemukan data kolom SKU, SLoc, atau Qty. Pastikan format tabel memiliki header yang sesuai.');
      }
    } catch (err: any) {
      console.error(err);
      setErrorMessage(`Terjadi kesalahan saat memproses file: ${err.message || 'Error pembacaan dokumen'}`);
    } finally {
      setIsProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Load Hizkia Setiadi Master Excel Data
  const handleLoadHizkiaMaster = () => {
    try {
      const hizkiaItems = parseHizkiaExcelData();
      const mapped: ParsedItem[] = hizkiaItems.map((item) => ({
        sku: item.sku,
        productName: item.productName,
        sloc: item.sloc || 'L2-AMD-GENERAL',
        systemQty: item.stockAvail,
        category: item.productType || 'Dry',
      }));
      setParsedPreview(mapped);
      setCurrentFileName('Master_Excel_Hizkia_Setiadi.xlsx');
      setCurrentFileType('excel');
      setBatchTitle('Master Excel Hizkia Setiadi & TA Ihsan - ' + new Date().toLocaleDateString('id-ID'));
      setErrorMessage(null);
    } catch (err: any) {
      setErrorMessage(`Gagal memuat master Hizkia: ${err.message}`);
    }
  };

  // Submit parsed tasks to Firebase
  const handleDistributeTasks = async () => {
    if (parsedPreview.length === 0) return;
    setIsSubmitting(true);
    try {
      await onUploadTasks(parsedPreview, batchTitle, currentFileName || 'Import_Manual.xlsx', currentFileType);
      setParsedPreview([]);
    } catch (err: any) {
      setErrorMessage(`Gagal menyimpan ke server: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Recent worker activity
  const recentWorkings = tasks.filter((t) => t.status === 'Sudah' && t.workingSavedAt);

  return (
    <div className="space-y-6">
      {/* Header Info */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-blue-600 bg-blue-50 px-2.5 py-1 rounded-full">
            Role: Team Leader Hub Jombang
          </span>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-800 mt-2">
            Upload &amp; Distribusi Task SKU List ke Stockkeeper
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Kirimkan mainlist dokumen dari format Excel atau PDF agar Stockkeeper dapat langsung melakukan counting fisik SLoc secara strict.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {tasks.length > 0 && (
            <button
              onClick={() => {
                if (window.confirm('Apakah Anda yakin ingin menghapus semua task counting yang ada? Tindakan ini tidak dapat dibatalkan.')) {
                  onClearAllTasks();
                }
              }}
              className="px-3.5 py-2 text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-xl border border-rose-200 transition-colors flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Reset Data</span>
            </button>
          )}
        </div>
      </div>

      {/* Pending Staff Registration Approval Card */}
      {pendingUsers.length > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-3xl p-5 shadow-md">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping" />
              <h3 className="font-bold text-sm text-amber-900 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-amber-600" />
                <span>Persetujuan Staff Baru ({pendingUsers.length} Menunggu Verifikasi)</span>
              </h3>
            </div>
            <span className="text-[11px] text-amber-700 font-semibold">
              Otoritas Team Leader &amp; SPV Hub
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {pendingUsers.map((user) => (
              <div
                key={user.uid}
                className="bg-white rounded-2xl p-3.5 border border-amber-200 shadow-sm flex flex-col justify-between"
              >
                <div>
                  <div className="flex justify-between items-start">
                    <span className="font-bold text-slate-800 text-xs truncate">{user.fullName}</span>
                    <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                      {user.role}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">{user.email}</p>
                  <p className="text-[10px] text-slate-400 mt-1">Hub: {user.hubName || user.hubCode}</p>
                </div>

                <div className="pt-2 mt-2 border-t border-slate-100 flex items-center justify-end">
                  <button
                    onClick={() => onApproveUser && onApproveUser(user.uid)}
                    className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-sm transition-all flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Setujui Akun</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Realtime Worker Activity Widget */}
      <div className="bg-slate-900 text-white rounded-3xl p-5 border border-slate-800 shadow-md">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <h3 className="font-bold text-sm text-white flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-emerald-400" />
              <span>Live Aktivitas Pengerjaan Stockkeeper (Real-Time)</span>
            </h3>
          </div>
          <span className="text-[11px] text-slate-400 font-mono">
            Jam Pengerjaan &amp; Akun Login Terpantau
          </span>
        </div>

        {recentWorkings.length === 0 ? (
          <div className="p-6 text-center text-slate-400 text-xs bg-slate-800/40 rounded-2xl">
            Belum ada Stockkeeper yang menyelesaikan screening. Data jam pengerjaan akan muncul di sini secara otomatis.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {recentWorkings.slice(0, 6).map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-2xl bg-slate-800/80 border border-slate-700/80 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-bold text-blue-300 font-mono">{item.sku}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        item.slocMatchStatus === 'Unmatch'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      {item.slocMatchStatus || 'Match'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 font-medium truncate">{item.productName}</p>
                  <p className="text-[11px] font-mono text-slate-400 mt-0.5">SLOC: {item.sloc}</p>
                </div>

                <div className="pt-2 mt-2 border-t border-slate-700/60 flex items-center justify-between text-[11px] text-slate-400">
                  <span className="text-slate-300 font-semibold truncate max-w-[120px]">
                    {item.workerName || item.screenedByName || 'Stockkeeper'}
                  </span>
                  <span className="font-mono text-amber-300 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {item.workingSavedAt}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Sub-tab Switcher: Spreadsheet Working vs Manual Upload */}
      <div className="flex flex-wrap items-center gap-2 bg-slate-200/80 p-1.5 rounded-2xl w-full sm:w-auto self-start">
        <button
          type="button"
          onClick={() => setActiveLeaderTab('spreadsheet')}
          className={`flex-1 sm:flex-initial px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeLeaderTab === 'spreadsheet'
              ? 'bg-blue-600 text-white shadow-md'
              : 'text-slate-700 hover:text-slate-900 hover:bg-slate-300/50'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Spreadsheet &amp; Tarik Sheet (Ihsan Maulana / 564 SKU JBG)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveLeaderTab('upload')}
          className={`flex-1 sm:flex-initial px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
            activeLeaderTab === 'upload'
              ? 'bg-blue-600 text-white shadow-md'
              : 'text-slate-700 hover:text-slate-900 hover:bg-slate-300/50'
          }`}
        >
          <UploadCloud className="w-4 h-4" />
          <span>Upload File Manual (Excel / PDF / CSV)</span>
        </button>
      </div>

      {/* VIEW 1: SPREADSHEET WORKING HUB */}
      {activeLeaderTab === 'spreadsheet' ? (
        <SpreadsheetWorkingHub
          onDistributeToWorking={onUploadTasks}
          userName={userName}
          currentHubCode={currentHubCode}
        />
      ) : (
        /* VIEW 2: MANUAL UPLOAD & PRESET */
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Dropzone Column */}
        <div className="lg:col-span-2">
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-3xl p-8 sm:p-10 text-center transition-all cursor-pointer flex flex-col items-center justify-center min-h-[220px] ${
              isDragging
                ? 'border-blue-500 bg-blue-50/80 scale-[0.99]'
                : 'border-slate-300 hover:border-blue-400 bg-slate-50/70 hover:bg-blue-50/30'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".xlsx,.xls,.csv,.pdf"
              onChange={handleFileChange}
              className="hidden"
            />

            <div className="w-14 h-14 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center mb-3 shadow-inner">
              <UploadCloud className="w-8 h-8" />
            </div>

            <h3 className="font-bold text-slate-800 text-base sm:text-lg">
              Klik atau Drag &amp; Drop Dokumen SKU List
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-md">
              Mendukung file Excel (.xlsx, .xls), CSV, dan PDF hingga beberapa dokumen sekaligus.
            </p>
            <div className="flex items-center gap-2 mt-3 text-[11px] text-slate-400">
              <span className="bg-white px-2 py-0.5 rounded border border-slate-200">Format: SKU</span>
              <span className="bg-white px-2 py-0.5 rounded border border-slate-200">SLoc</span>
              <span className="bg-white px-2 py-0.5 rounded border border-slate-200">Qty Sistem</span>
            </div>
          </div>

          {isProcessing && (
            <div className="mt-4 p-4 rounded-xl bg-blue-50 text-blue-700 text-xs font-semibold flex items-center justify-center gap-2 animate-pulse">
              <Clock className="w-4 h-4 animate-spin" />
              <span>Membaca dan memproses struktur dokumen...</span>
            </div>
          )}

          {errorMessage && (
            <div className="mt-4 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        {/* Master Stocklist Hub JBG Card */}
        <div className="bg-slate-900 rounded-3xl p-6 text-white shadow-md border border-slate-800 flex flex-col justify-between space-y-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold bg-emerald-500/20 text-emerald-300 px-3 py-1 rounded-full border border-emerald-400/30 mb-3">
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-300" />
              <span>Mainlist Operasional Hub JBG</span>
            </div>
            <h3 className="text-lg font-bold text-white">Master Excel Hizkia &amp; TA Ihsan</h3>
            <p className="text-xs text-slate-300 mt-2 leading-relaxed">
              Tarik langsung data master riil Hub Jombang (Dry, Fresh, Frozen, Frequency, SLOC Rak &amp; Stock Avail) tanpa data dummy.
            </p>
          </div>

          <button
            type="button"
            onClick={handleLoadHizkiaMaster}
            className="w-full min-h-[44px] py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm rounded-2xl shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Tarik Master Excel Hub JBG</span>
          </button>
        </div>
      </div>

      {/* Preview Section if Parsed */}
      {parsedPreview.length > 0 && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden animate-fadeIn">
          <div className="p-4 sm:p-5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-blue-600" />
                <h3 className="font-bold text-slate-800 text-base">
                  Preview Dokumen Siap Kirim
                </h3>
                <span className="bg-blue-100 text-blue-800 font-bold text-xs px-2.5 py-0.5 rounded-full">
                  {parsedPreview.length} SKU Terbaca
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Sumber File: <span className="font-semibold text-slate-700">{currentFileName}</span>
              </p>
            </div>

            <div className="w-full sm:w-auto flex-1 max-w-md">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Nama / Judul Batch Tugas:
              </label>
              <input
                type="text"
                value={batchTitle}
                onChange={(e) => setBatchTitle(e.target.value)}
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                placeholder="Misal: DCC TA MSLTC Batch 1"
              />
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-100 sticky top-0 text-slate-700 font-bold uppercase text-[11px] border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4">No</th>
                  <th className="py-2.5 px-4">SKU Code</th>
                  <th className="py-2.5 px-4">Nama Barang</th>
                  <th className="py-2.5 px-4">Storage Location (SLOC)</th>
                  <th className="py-2.5 px-4 text-right">System Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {parsedPreview.map((item, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="py-2 px-4 text-slate-400 font-mono text-[11px]">{idx + 1}</td>
                    <td className="py-2 px-4 font-bold text-slate-800">{item.sku}</td>
                    <td className="py-2 px-4 text-slate-600">{item.productName}</td>
                    <td className="py-2 px-4 font-mono font-semibold text-blue-700">{item.sloc}</td>
                    <td className="py-2 px-4 text-right font-bold text-slate-800">{item.systemQty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-between items-center">
            <button
              onClick={() => setParsedPreview([])}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl transition-colors"
            >
              Batalkan Preview
            </button>

            <button
              onClick={handleDistributeTasks}
              disabled={isSubmitting}
              className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs sm:text-sm rounded-xl shadow-md transition-all flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <Clock className="w-4 h-4 animate-spin" />
                  <span>Menyimpan ke Server Firestore...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Sebarkan {parsedPreview.length} Tugas ke Stockkeeper</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
        </div>
      )}

      {/* Batches History */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-indigo-600" />
            <h3 className="font-bold text-slate-800 text-base">Riwayat Batch Dokumen yang Tersebar</h3>
          </div>
          <span className="text-xs text-slate-500 font-medium">
            Total {batches.length} Batch
          </span>
        </div>

        {batches.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-xs">
            Belum ada batch yang diunggah. Silakan upload file Excel/CSV/PDF mainlist operasional di atas.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {batches.map((batch) => {
              const batchTasks = tasks.filter((t) => t.batchId === batch.id);
              const screened = batchTasks.filter((t) => t.status === 'Sudah').length;
              const percent = batchTasks.length > 0 ? Math.round((screened / batchTasks.length) * 100) : 0;

              return (
                <div key={batch.id} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 transition-colors">
                  <div className="flex justify-between items-start gap-2">
                    <h4 className="font-bold text-sm text-slate-800 line-clamp-1">{batch.title}</h4>
                    <span className="text-[10px] font-bold px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full flex-shrink-0">
                      {batch.fileType.toUpperCase()}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 truncate">File: {batch.fileName}</p>
                  
                  <div className="mt-3">
                    <div className="flex justify-between text-[11px] text-slate-600 mb-1">
                      <span>Progress Screening:</span>
                      <span className="font-bold">{screened} / {batchTasks.length} ({percent}%)</span>
                    </div>
                    <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${percent === 100 ? 'bg-emerald-500' : 'bg-blue-500'}`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      {/* Multi-Sheet Excel Sorter Modal */}
      {pendingWorkbook && (
        <ExcelSheetImportModal
          isOpen={true}
          fileName={pendingWorkbook.fileName}
          hubCode={currentHubCode || 'JBG'}
          initialSheets={pendingWorkbook.sheets}
          onClose={() => setPendingWorkbook(null)}
          onConfirmImport={async (mappedRows, summaryLabel) => {
            const parsedItems: ParsedItem[] = mappedRows.map((m) => ({
              sku: m.sku,
              productName: m.productName,
              sloc: m.sloc,
              systemQty: m.availableSystem ?? m.systemStock,
              category: m.productType,
            }));
            setParsedPreview(parsedItems);
            setCurrentFileName(summaryLabel);
            setCurrentFileType(pendingWorkbook.fileType);
            setErrorMessage(null);
          }}
        />
      )}
    </div>
  );
};
