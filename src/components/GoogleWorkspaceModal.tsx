import React, { useState, useEffect } from 'react';
import {
  X,
  FileSpreadsheet,
  HardDrive,
  CheckSquare,
  ExternalLink,
  RefreshCw,
  Upload,
  Download,
  AlertCircle,
  CheckCircle2,
  Database,
  ArrowRight,
  Shield,
  Layers,
  Sparkles,
  Info,
  Clock,
  LogIn
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import { DccTask } from '../types';
import {
  createAndExportSpreadsheet,
  listUserSpreadsheets,
  fetchSpreadsheetRows,
  uploadFileToGoogleDrive,
  listDriveOpnameFiles,
  getOrCreateOpnameTaskList,
  createGoogleTaskItem,
  listGoogleTasks,
  GoogleSheetInfo,
  GoogleDriveFile,
  GoogleTaskItem
} from '../utils/googleWorkspace.ts';
import { getAccessToken, signInWithGoogle } from '../firebase.ts';

interface GoogleWorkspaceModalProps {
  isOpen: boolean;
  onClose: () => void;
  tasks: DccTask[];
  currentUser: FirebaseUser | null;
  currentHubCode: string;
  onImportTasksFromSheet?: (importedTasks: Partial<DccTask>[]) => void;
}

export const GoogleWorkspaceModal: React.FC<GoogleWorkspaceModalProps> = ({
  isOpen,
  onClose,
  tasks,
  currentUser,
  currentHubCode,
  onImportTasksFromSheet,
}) => {
  const [activeTab, setActiveTab] = useState<'sheets' | 'drive' | 'tasks' | 'cloudsql'>('sheets');
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Sheets state
  const [createdSheetUrl, setCreatedSheetUrl] = useState<string | null>(null);
  const [userSheets, setUserSheets] = useState<GoogleSheetInfo[]>([]);
  const [selectedSheetId, setSelectedSheetId] = useState<string>('');
  const [previewSheetData, setPreviewSheetData] = useState<{ headers: string[]; rows: string[][] } | null>(null);

  // Drive state
  const [driveFiles, setDriveFiles] = useState<GoogleDriveFile[]>([]);
  const [lastUploadedDriveUrl, setLastUploadedDriveUrl] = useState<string | null>(null);

  // Tasks state
  const [taskListId, setTaskListId] = useState<string | null>(null);
  const [googleTasksList, setGoogleTasksList] = useState<GoogleTaskItem[]>([]);

  // Cloud SQL state
  const [cloudSqlStats, setCloudSqlStats] = useState<any>(null);
  const [cloudSqlLogs, setCloudSqlLogs] = useState<any[]>([]);
  const [isSyncingSql, setIsSyncingSql] = useState(false);

  // Confirmation Modal for Destructive/Mutating operations per Workspace guidelines
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    itemCount?: number;
    onConfirm: () => void;
  } | null>(null);

  // Retrieve in-memory token on modal open
  useEffect(() => {
    if (isOpen) {
      getAccessToken().then((token) => {
        setAccessToken(token);
        if (token) {
          refreshAllWorkspaceData(token);
        }
      });
      fetchCloudSqlData();
    }
  }, [isOpen]);

  const fetchCloudSqlData = async () => {
    try {
      const statsRes = await fetch('/api/cloudsql/stats');
      if (statsRes.ok) {
        const stats = await statsRes.json();
        setCloudSqlStats(stats);
      }
      const logsRes = await fetch('/api/cloudsql/logs');
      if (logsRes.ok) {
        const logs = await logsRes.json();
        setCloudSqlLogs(logs.logs || []);
      }
    } catch (err) {
      console.warn('Cloud SQL fetch notice:', err);
    }
  };

  const refreshAllWorkspaceData = async (token: string) => {
    setLoading(true);
    try {
      // Load user sheets
      const sheets = await listUserSpreadsheets(token);
      setUserSheets(sheets);

      // Load drive files
      const files = await listDriveOpnameFiles(token);
      setDriveFiles(files);

      // Load task list
      try {
        const list = await getOrCreateOpnameTaskList(token);
        setTaskListId(list.id);
        const tList = await listGoogleTasks(list.id, token);
        setGoogleTasksList(tList);
      } catch (tErr) {
        console.warn('Google Tasks load notice:', tErr);
      }
    } catch (err: any) {
      console.error('Refresh error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSignInGoogle = async () => {
    setIsAuthenticating(true);
    setMessage(null);
    try {
      const result = await signInWithGoogle();
      if (result?.accessToken) {
        setAccessToken(result.accessToken);
        setMessage({ type: 'success', text: 'Berhasil terhubung dengan Google Workspace (Sheets, Drive, Tasks)!' });
        refreshAllWorkspaceData(result.accessToken);
      } else if (result?.user) {
        setMessage({ type: 'info', text: 'Login berhasil, token OAuth siap digunakan.' });
      } else {
        setMessage({
          type: 'info',
          text: 'Jendela login Google ditutup sebelum selesai. Klik "Hubungkan Akun Google" lagi untuk memberikan izin Workspace.',
        });
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Gagal menghubungkan akun Google.' });
    } finally {
      setIsAuthenticating(false);
    }
  };

  // 1. Google Sheets Export Handler with mandatory confirmation
  const triggerExportGoogleSheet = () => {
    if (!accessToken) {
      setMessage({ type: 'error', text: 'Silakan masuk dengan Google terlebih dahulu untuk menghubungkan Sheets.' });
      return;
    }

    setConfirmModal({
      isOpen: true,
      title: 'Buat Spreadsheet Baru di Google Drive?',
      description: `Sistem akan membuat file Google Spreadsheet baru di Google Drive Anda berisi ${tasks.length} baris data Stock Opname Hub ${currentHubCode}.`,
      itemCount: tasks.length,
      onConfirm: async () => {
        setConfirmModal(null);
        setLoading(true);
        setMessage(null);
        try {
          const headers = [
            'No',
            'Task ID',
            'SKU',
            'Nama Produk',
            'SLOC',
            'Rak',
            'Stock Sistem',
            'Stock Fisik',
            'Selisih',
            'Status Selisih',
            'Kondisi',
            'Status',
            'Petugas Counter',
            'Waktu Audit',
            'Hub Code',
          ];

          const rows = tasks.map((t, idx) => {
            const sysQty = t.systemQty ?? t.systemStock ?? 0;
            const actQty = t.actualQty ?? t.actualStock ?? 0;
            const diff = t.variance ?? (actQty - sysQty);
            const disc = t.reportCategory || (diff < 0 ? 'LDP' : diff > 0 ? 'LBH' : 'MATCH');
            const counter = t.workerName || t.screenedByName || t.countedBy || '-';

            return [
              idx + 1,
              t.id,
              t.sku,
              t.productName || '-',
              t.sloc,
              t.rak || (t.sloc.split('-').slice(0, 3).join('-') || '-'),
              sysQty,
              actQty,
              diff,
              disc,
              t.condition || 'Baik',
              t.status,
              counter,
              t.updatedAt || new Date().toISOString(),
              currentHubCode,
            ];
          });

          const title = `DCC_TA_Opname_${currentHubCode}_${new Date().toISOString().slice(0, 10)}`;
          const result = await createAndExportSpreadsheet(title, headers, rows, accessToken);
          setCreatedSheetUrl(result.spreadsheetUrl);
          setMessage({
            type: 'success',
            text: `Berhasil membuat spreadsheet: "${title}" (${result.rowsCount} baris).`,
          });

          // Log to Cloud SQL
          await fetch('/api/cloudsql/log-action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              serviceType: 'spreadsheets',
              action: 'EXPORT_SHEET',
              resourceId: result.spreadsheetId,
              resourceTitle: title,
              resourceLink: result.spreadsheetUrl,
              itemCount: result.rowsCount,
              status: 'SUCCESS',
              performedBy: currentUser?.displayName || 'Petugas',
              performedByUid: currentUser?.uid,
            }),
          });
          fetchCloudSqlData();
          refreshAllWorkspaceData(accessToken);
        } catch (err: any) {
          setMessage({ type: 'error', text: `Gagal export ke Google Sheets: ${err.message}` });
        } finally {
          setLoading(false);
        }
      },
    });
  };

  // 2. Read from selected sheet
  const handleLoadSheetPreview = async () => {
    if (!selectedSheetId || !accessToken) return;
    setLoading(true);
    setMessage(null);
    try {
      const data = await fetchSpreadsheetRows(selectedSheetId, 'Sheet1!A1:N100', accessToken);
      setPreviewSheetData(data);
      setMessage({ type: 'info', text: `Berhasil membaca ${data.rows.length} baris dari Google Sheet terpilih.` });
    } catch (err: any) {
      setMessage({ type: 'error', text: `Gagal membaca Google Sheet: ${err.message}` });
    } finally {
      setLoading(false);
    }
  };

  // 3. Drive Backup Handler with confirmation
  const triggerDriveBackup = () => {
    if (!accessToken) {
      setMessage({ type: 'error', text: 'Silakan login Google terlebih dahulu.' });
      return;
    }

    setConfirmModal({
      isOpen: true,
      title: 'Cadangkan Database ke Google Drive?',
      description: `Sistem akan mengunggah file cadangan snapshot data JSON (${tasks.length} item) ke akun Google Drive Anda.`,
      itemCount: tasks.length,
      onConfirm: async () => {
        setConfirmModal(null);
        setLoading(true);
        setMessage(null);
        try {
          const backupPayload = {
            hubCode: currentHubCode,
            exportedAt: new Date().toISOString(),
            exportedBy: currentUser?.email,
            tasksCount: tasks.length,
            records: tasks,
          };
          const jsonStr = JSON.stringify(backupPayload, null, 2);
          const fileName = `DCC_TA_Backup_${currentHubCode}_${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
          
          const uploaded = await uploadFileToGoogleDrive(jsonStr, fileName, 'application/json', accessToken);
          setLastUploadedDriveUrl(uploaded.webViewLink || null);
          setMessage({ type: 'success', text: `Cadangan berhasil disimpan ke Google Drive: "${fileName}"` });

          // Log to Cloud SQL
          await fetch('/api/cloudsql/log-action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              serviceType: 'drive',
              action: 'BACKUP_DRIVE',
              resourceId: uploaded.id,
              resourceTitle: fileName,
              resourceLink: uploaded.webViewLink,
              itemCount: tasks.length,
              status: 'SUCCESS',
              performedBy: currentUser?.displayName || 'Petugas',
              performedByUid: currentUser?.uid,
            }),
          });
          fetchCloudSqlData();
          refreshAllWorkspaceData(accessToken);
        } catch (err: any) {
          setMessage({ type: 'error', text: `Gagal backup ke Drive: ${err.message}` });
        } finally {
          setLoading(false);
        }
      },
    });
  };

  // 4. Tasks Sync Handler with confirmation
  const triggerSyncToGoogleTasks = () => {
    if (!accessToken) {
      setMessage({ type: 'error', text: 'Silakan login Google terlebih dahulu.' });
      return;
    }

    const discrepancyTasks = tasks.filter((t) => {
      const disc = t.reportCategory || t.discrepancyType;
      const sys = t.systemQty ?? t.systemStock ?? 0;
      const act = t.actualQty ?? t.actualStock ?? 0;
      return disc === 'LDP' || disc === 'LBH' || (act !== sys && t.status === 'Sudah');
    });

    if (discrepancyTasks.length === 0) {
      setMessage({ type: 'info', text: 'Tidak ada item dengan selisih stok (LDP/LBH) saat ini. Semua stok match.' });
      return;
    }

    setConfirmModal({
      isOpen: true,
      title: 'Sinkronkan Selisih Stok ke Google Tasks?',
      description: `Ditemukan ${discrepancyTasks.length} item selisih stok (LDP/LBH). Sistem akan membuat daftar checklist tugas investigasi otomatis di Google Tasks Anda.`,
      itemCount: discrepancyTasks.length,
      onConfirm: async () => {
        setConfirmModal(null);
        setLoading(true);
        setMessage(null);
        try {
          const list = await getOrCreateOpnameTaskList(accessToken);
          setTaskListId(list.id);

          let createdCount = 0;
          for (const item of discrepancyTasks.slice(0, 20)) {
            const sys = item.systemQty ?? item.systemStock ?? 0;
            const act = item.actualQty ?? item.actualStock ?? 0;
            const diff = item.variance ?? (act - sys);
            const disc = item.reportCategory || item.discrepancyType || (diff < 0 ? 'LDP' : 'LBH');
            const diffLabel = disc === 'LDP' ? `[LDP Kurang ${Math.abs(diff)}]` : `[LBH Lebih ${diff}]`;
            const counter = item.workerName || item.screenedByName || item.countedBy || '-';
            const rak = item.rak || (item.sloc.split('-').slice(0, 3).join('-') || '-');

            await createGoogleTaskItem(
              list.id,
              {
                title: `${diffLabel} SKU ${item.sku} - SLOC ${item.sloc}`,
                notes: `Produk: ${item.productName || '-'}\nRak: ${rak}\nStock Sistem: ${sys} | Stock Fisik: ${act}\nPetugas: ${counter}\nHub: ${currentHubCode}`,
              },
              accessToken
            );
            createdCount++;
          }

          const updatedTasks = await listGoogleTasks(list.id, accessToken);
          setGoogleTasksList(updatedTasks);
          setMessage({
            type: 'success',
            text: `Berhasil membuat ${createdCount} checklist tugas investigasi di Google Tasks!`,
          });

          // Log to Cloud SQL
          await fetch('/api/cloudsql/log-action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              serviceType: 'tasks',
              action: 'CREATE_TASK',
              resourceId: list.id,
              resourceTitle: `Investigasi Selisih Stok (${createdCount} items)`,
              itemCount: createdCount,
              status: 'SUCCESS',
              performedBy: currentUser?.displayName || 'Petugas',
              performedByUid: currentUser?.uid,
            }),
          });
          fetchCloudSqlData();
        } catch (err: any) {
          setMessage({ type: 'error', text: `Gagal sync ke Google Tasks: ${err.message}` });
        } finally {
          setLoading(false);
        }
      },
    });
  };

  // 5. Cloud SQL Synchronizer
  const handleSyncToCloudSql = async () => {
    setIsSyncingSql(true);
    setMessage(null);
    try {
      const recordsToSync = tasks.map((t) => {
        const sys = t.systemQty ?? t.systemStock ?? 0;
        const act = t.actualQty ?? t.actualStock ?? 0;
        const diff = t.variance ?? (act - sys);
        const disc = t.reportCategory || t.discrepancyType || (diff < 0 ? 'LDP' : diff > 0 ? 'LBH' : 'MATCH');
        const counter = t.workerName || t.screenedByName || t.countedBy || currentUser?.displayName || 'Petugas';
        const rak = t.rak || (t.sloc.split('-').slice(0, 3).join('-') || 'R-00');
        const evidence = t.evidencePhotoUrl || t.imageUrl || t.evidenceUrl;

        return {
          taskId: t.id,
          sku: t.sku,
          productName: t.productName || 'Unknown Product',
          sloc: t.sloc,
          rak,
          systemStock: sys,
          actualStock: act,
          difference: diff,
          discrepancyType: disc,
          status: t.status || 'PENDING',
          condition: t.condition || 'Baik',
          countedBy: counter,
          countedByUid: currentUser?.uid,
          evidenceUrl: evidence,
          notes: t.notes,
          latitude: t.latitude?.toString(),
          longitude: t.longitude?.toString(),
          locationName: currentHubCode,
        };
      });

      const res = await fetch('/api/cloudsql/sync-records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: recordsToSync }),
      });

      if (!res.ok) {
        throw new Error(`Sync failed with status ${res.status}`);
      }

      const resData = await res.json();
      setMessage({
        type: 'success',
        text: `Sukses sinkronkan ${resData.count} data Opname ke PostgreSQL Cloud SQL!`,
      });
      fetchCloudSqlData();
    } catch (err: any) {
      setMessage({ type: 'error', text: `Gagal sync Cloud SQL: ${err.message}` });
    } finally {
      setIsSyncingSql(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-gradient-to-r from-slate-900 via-slate-850 to-slate-900">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-teal-500 flex items-center justify-center text-white shadow-lg shadow-teal-500/20">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                Google Workspace &amp; Cloud SQL Hub
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-500/20 text-teal-300 border border-teal-500/30">
                  Live OAuth 2.0
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Integrasi real-time Google Sheets, Google Drive, Google Tasks &amp; PostgreSQL Cloud SQL
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* OAuth Authentication Banner */}
        <div className="px-6 py-3 bg-slate-800/70 border-b border-slate-700/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className={`w-2.5 h-2.5 rounded-full ${accessToken ? 'bg-emerald-400 shadow-sm shadow-emerald-400/50' : 'bg-amber-400'}`} />
            <div>
              <div className="text-xs font-semibold text-white">
                {currentUser ? (
                  <span>
                    Akun: <span className="text-blue-300 font-mono">{currentUser.email}</span>
                  </span>
                ) : (
                  <span>Belum Terhubung dengan Akun Google</span>
                )}
              </div>
              <div className="text-[11px] text-slate-400">
                {accessToken
                  ? 'Izin aktif: Google Sheets (Baca/Tulis), Google Drive (Upload), Google Tasks (Checklist Selisih)'
                  : 'Klik tombol di samping untuk mengaktifkan izin Google Workspace secara aman'}
              </div>
            </div>
          </div>

          {!accessToken && (
            <button
              onClick={handleSignInGoogle}
              disabled={isAuthenticating}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-semibold flex items-center gap-2 shadow-sm transition-all"
            >
              <LogIn className="w-4 h-4" />
              <span>{isAuthenticating ? 'Menghubungkan...' : 'Hubungkan Akun Google'}</span>
            </button>
          )}

          {accessToken && (
            <button
              onClick={() => refreshAllWorkspaceData(accessToken)}
              disabled={loading}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Segarkan Data</span>
            </button>
          )}
        </div>

        {/* Status Message */}
        {message && (
          <div
            className={`px-6 py-2.5 text-xs flex items-center gap-2 border-b ${
              message.type === 'success'
                ? 'bg-emerald-950/40 text-emerald-300 border-emerald-800/50'
                : message.type === 'error'
                ? 'bg-red-950/40 text-red-300 border-red-800/50'
                : 'bg-blue-950/40 text-blue-300 border-blue-800/50'
            }`}
          >
            {message.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
            {message.type === 'error' && <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />}
            {message.type === 'info' && <Info className="w-4 h-4 text-blue-400 shrink-0" />}
            <span>{message.text}</span>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="px-6 border-b border-slate-800 bg-slate-900/50 flex space-x-2 overflow-x-auto no-scrollbar">
          <button
            onClick={() => setActiveTab('sheets')}
            className={`py-3 px-3.5 text-xs font-semibold border-b-2 flex items-center gap-2 transition-colors whitespace-nowrap ${
              activeTab === 'sheets'
                ? 'border-emerald-500 text-emerald-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Google Sheets</span>
          </button>
          <button
            onClick={() => setActiveTab('drive')}
            className={`py-3 px-3.5 text-xs font-semibold border-b-2 flex items-center gap-2 transition-colors whitespace-nowrap ${
              activeTab === 'drive'
                ? 'border-amber-500 text-amber-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <HardDrive className="w-4 h-4" />
            <span>Google Drive</span>
          </button>
          <button
            onClick={() => setActiveTab('tasks')}
            className={`py-3 px-3.5 text-xs font-semibold border-b-2 flex items-center gap-2 transition-colors whitespace-nowrap ${
              activeTab === 'tasks'
                ? 'border-blue-500 text-blue-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <CheckSquare className="w-4 h-4" />
            <span>Google Tasks (Checklist Selisih)</span>
          </button>
          <button
            onClick={() => setActiveTab('cloudsql')}
            className={`py-3 px-3.5 text-xs font-semibold border-b-2 flex items-center gap-2 transition-colors whitespace-nowrap ${
              activeTab === 'cloudsql'
                ? 'border-indigo-500 text-indigo-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Database className="w-4 h-4" />
            <span>Cloud SQL PostgreSQL</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-slate-200 text-xs">
          {/* TAB 1: GOOGLE SHEETS */}
          {activeTab === 'sheets' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Export Card */}
                <div className="bg-slate-850 border border-slate-700/80 rounded-xl p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm mb-2">
                      <FileSpreadsheet className="w-4 h-4" />
                      <span>Buat &amp; Export ke Google Spreadsheet</span>
                    </div>
                    <p className="text-slate-400 mb-4 text-xs leading-relaxed">
                      Membuat spreadsheet baru langsung di Google Drive Anda dengan styling header profesional, freeze
                      baris, dan data opname live ({tasks.length} item).
                    </p>
                  </div>

                  <div className="space-y-2">
                    <button
                      onClick={triggerExportGoogleSheet}
                      disabled={loading}
                      className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl flex items-center justify-center gap-2 transition-all shadow-sm"
                    >
                      <Download className="w-4 h-4" />
                      <span>{loading ? 'Memproses Spreadsheet...' : `Export ${tasks.length} Baris ke Google Sheets`}</span>
                    </button>

                    {createdSheetUrl && (
                      <a
                        href={createdSheetUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="w-full py-2 px-3 bg-emerald-950/60 hover:bg-emerald-900/80 text-emerald-300 border border-emerald-700/50 rounded-xl flex items-center justify-center gap-2 transition-colors font-medium text-xs"
                      >
                        <ExternalLink className="w-4 h-4" />
                        <span>Buka Spreadsheet di Tab Baru</span>
                      </a>
                    )}
                  </div>
                </div>

                {/* Import / Browse Card */}
                <div className="bg-slate-850 border border-slate-700/80 rounded-xl p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center gap-2 text-blue-400 font-bold text-sm mb-2">
                      <ExternalLink className="w-4 h-4" />
                      <span>Tarik Data dari Spreadsheet Anda</span>
                    </div>
                    <p className="text-slate-400 mb-3 text-xs leading-relaxed">
                      Pilih salah satu spreadsheet yang ada di Google Drive Anda untuk membaca kolom SKU, SLoc, dan Stok.
                    </p>

                    <div className="space-y-2 mb-3">
                      <label className="text-[11px] text-slate-300 font-medium">Pilih File dari Google Drive:</label>
                      <select
                        value={selectedSheetId}
                        onChange={(e) => setSelectedSheetId(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                      >
                        <option value="">-- Pilih Spreadsheet ({userSheets.length} file ditemukan) --</option>
                        {userSheets.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} (diubah: {new Date(s.modifiedTime).toLocaleDateString()})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <button
                    onClick={handleLoadSheetPreview}
                    disabled={!selectedSheetId || loading}
                    className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-xl flex items-center justify-center gap-2 transition-all shadow-sm"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Baca &amp; Tampilkan Preview Data</span>
                  </button>
                </div>
              </div>

              {/* Sheet Preview Table */}
              {previewSheetData && (
                <div className="bg-slate-850 border border-slate-700 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-white flex items-center gap-2 text-xs">
                      <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                      <span>Preview Isi Spreadsheet ({previewSheetData.rows.length} baris)</span>
                    </h4>
                    <span className="text-[10px] text-slate-400">Sheet1 (Range A1:N100)</span>
                  </div>

                  <div className="overflow-x-auto max-h-60 border border-slate-800 rounded-lg">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-800 text-slate-300 font-bold sticky top-0">
                        <tr>
                          {previewSheetData.headers.map((h, i) => (
                            <th key={i} className="p-2 border-b border-slate-700 whitespace-nowrap">
                              {h || `Kolom ${i + 1}`}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800 text-slate-300">
                        {previewSheetData.rows.map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-slate-800/40">
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="p-2 whitespace-nowrap">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: GOOGLE DRIVE */}
          {activeTab === 'drive' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-slate-850 border border-slate-700/80 rounded-xl p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center gap-2 text-amber-400 font-bold text-sm mb-2">
                      <HardDrive className="w-4 h-4" />
                      <span>Cadangkan Data ke Google Drive</span>
                    </div>
                    <p className="text-slate-400 mb-4 text-xs leading-relaxed">
                      Menyimpan seluruh data opname, hasil rekonsiliasi, dan metadata hub ke file JSON di Google Drive
                      pribadi Anda sebagai arsip permanen aman.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <button
                      onClick={triggerDriveBackup}
                      disabled={loading}
                      className="w-full py-2.5 px-4 bg-amber-600 hover:bg-amber-500 text-white font-semibold rounded-xl flex items-center justify-center gap-2 transition-all shadow-sm"
                    >
                      <Upload className="w-4 h-4" />
                      <span>{loading ? 'Mengunggah Cadangan...' : 'Buat Cadangan Baru di Drive'}</span>
                    </button>

                    {lastUploadedDriveUrl && (
                      <a
                        href={lastUploadedDriveUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="w-full py-2 px-3 bg-amber-950/60 hover:bg-amber-900/80 text-amber-300 border border-amber-700/50 rounded-xl flex items-center justify-center gap-2 transition-colors font-medium text-xs"
                      >
                        <ExternalLink className="w-4 h-4" />
                        <span>Buka File Cadangan di Drive</span>
                      </a>
                    )}
                  </div>
                </div>

                <div className="bg-slate-850 border border-slate-700/80 rounded-xl p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center gap-2 text-teal-400 font-bold text-sm mb-2">
                      <Shield className="w-4 h-4" />
                      <span>Keamanan &amp; Penyimpanan Dokumen</span>
                    </div>
                    <p className="text-slate-400 mb-4 text-xs leading-relaxed">
                      Dokumen opname dan evidence foto disimpan dengan enkripsi cloud resmi Google. Sesuai prinsip
                      keamanan least privilege, aplikasi hanya mengakses file yang Anda izinkan.
                    </p>
                    <div className="space-y-1.5 text-slate-300 text-[11px]">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-teal-400" />
                        <span>Akses Token disimpan aman di memori sesi</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-teal-400" />
                        <span>Konfirmasi eksplisit sebelum file dibuat</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Drive Files List */}
              <div className="bg-slate-850 border border-slate-700 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-white flex items-center gap-2 text-xs">
                    <HardDrive className="w-4 h-4 text-amber-400" />
                    <span>File Opname &amp; Cadangan di Google Drive ({driveFiles.length} file)</span>
                  </h4>
                  <button
                    onClick={() => accessToken && refreshAllWorkspaceData(accessToken)}
                    className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Refresh</span>
                  </button>
                </div>

                {driveFiles.length === 0 ? (
                  <div className="text-center py-6 text-slate-400 text-xs">
                    Belum ada file opname atau cadangan di Google Drive. Klik &quot;Buat Cadangan Baru&quot; di atas.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800">
                    {driveFiles.map((file) => (
                      <div key={file.id} className="py-2.5 flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <HardDrive className="w-4 h-4 text-amber-400 shrink-0" />
                          <div>
                            <div className="font-semibold text-white text-xs">{file.name}</div>
                            <div className="text-[10px] text-slate-400">
                              Diubah: {new Date(file.modifiedTime).toLocaleString()} &bull; {file.mimeType}
                            </div>
                          </div>
                        </div>

                        {file.webViewLink && (
                          <a
                            href={file.webViewLink}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-blue-300 rounded-lg flex items-center gap-1 text-[11px] font-medium"
                          >
                            <span>Buka di Drive</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: GOOGLE TASKS */}
          {activeTab === 'tasks' && (
            <div className="space-y-6">
              <div className="bg-slate-850 border border-slate-700/80 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-blue-400 font-bold text-sm mb-1.5">
                    <CheckSquare className="w-4 h-4" />
                    <span>Checklist Investigasi Selisih Stok ke Google Tasks</span>
                  </div>
                  <p className="text-slate-400 text-xs leading-relaxed max-w-xl">
                    Secara otomatis mengirimkan item yang mengalami selisih stok (LDP Kurang atau LBH Lebih) ke Google
                    Tasks Anda sebagai daftar checklist investigasi lapangan, lengkap dengan SKU, SLOC, dan perbedaan jumlah.
                  </p>
                </div>

                <button
                  onClick={triggerSyncToGoogleTasks}
                  disabled={loading}
                  className="py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl flex items-center gap-2 transition-all shadow-sm shrink-0 justify-center"
                >
                  <CheckSquare className="w-4 h-4" />
                  <span>{loading ? 'Mengirim Tugas...' : 'Sinkronkan ke Google Tasks'}</span>
                </button>
              </div>

              {/* Tasks List */}
              <div className="bg-slate-850 border border-slate-700 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-white flex items-center gap-2 text-xs">
                    <CheckSquare className="w-4 h-4 text-blue-400" />
                    <span>Daftar Tugas di Google Tasks: &quot;DCC TA - Opname Discrepancies&quot;</span>
                  </h4>
                  <span className="text-[10px] text-slate-400">{googleTasksList.length} tugas aktif</span>
                </div>

                {googleTasksList.length === 0 ? (
                  <div className="text-center py-6 text-slate-400 text-xs">
                    Belum ada tugas investigasi di Google Tasks. Klik tombol sinkronisasi di atas untuk membuat checklist.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800 max-h-72 overflow-y-auto">
                    {googleTasksList.map((t, idx) => (
                      <div key={t.id || idx} className="py-2.5 flex items-start gap-3">
                        <div
                          className={`w-4 h-4 rounded mt-0.5 flex items-center justify-center border ${
                            t.status === 'completed'
                              ? 'bg-emerald-500 border-emerald-500 text-white'
                              : 'border-slate-600'
                          }`}
                        >
                          {t.status === 'completed' && <CheckCircle2 className="w-3.5 h-3.5" />}
                        </div>
                        <div className="flex-1">
                          <div
                            className={`font-semibold text-xs ${
                              t.status === 'completed' ? 'line-through text-slate-500' : 'text-white'
                            }`}
                          >
                            {t.title}
                          </div>
                          {t.notes && (
                            <div className="text-[11px] text-slate-400 mt-0.5 whitespace-pre-line font-mono bg-slate-900/50 p-2 rounded border border-slate-800">
                              {t.notes}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: CLOUD SQL POSTGRESQL */}
          {activeTab === 'cloudsql' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-slate-850 border border-slate-700/80 rounded-xl p-4">
                  <div className="text-slate-400 text-[11px] font-medium">Status Instance Cloud SQL</div>
                  <div className="text-sm font-bold text-emerald-400 flex items-center gap-1.5 mt-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span>Terhubung (Active)</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1 font-mono">
                    ai-studio-84f4ced2 &bull; PostgreSQL
                  </div>
                </div>

                <div className="bg-slate-850 border border-slate-700/80 rounded-xl p-4">
                  <div className="text-slate-400 text-[11px] font-medium">Total Rekod Opname di SQL</div>
                  <div className="text-lg font-bold text-white mt-1">
                    {cloudSqlStats?.totalOpnameRecords ?? 0} Item
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1">Tersinkronisasi &amp; terarsip di RDBMS</div>
                </div>

                <div className="bg-slate-850 border border-slate-700/80 rounded-xl p-4">
                  <div className="text-slate-400 text-[11px] font-medium">Total Log Sinkronisasi</div>
                  <div className="text-lg font-bold text-white mt-1">
                    {cloudSqlStats?.totalLogs ?? 0} Transaksi
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1">Audit log Google Workspace</div>
                </div>
              </div>

              <div className="bg-slate-850 border border-slate-700/80 rounded-xl p-5 flex items-center justify-between gap-4">
                <div>
                  <h4 className="font-bold text-white text-sm">Sinkronkan Data Opname ke PostgreSQL</h4>
                  <p className="text-slate-400 text-xs mt-0.5">
                    Mengirimkan seluruh data opname saat ini ({tasks.length} item) ke tabel database PostgreSQL
                    Cloud SQL melalui Drizzle ORM.
                  </p>
                </div>
                <button
                  onClick={handleSyncToCloudSql}
                  disabled={isSyncingSql}
                  className="py-2 px-4 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl flex items-center gap-2 transition-all shadow-sm shrink-0"
                >
                  <Database className="w-4 h-4" />
                  <span>{isSyncingSql ? 'Menyinkronkan...' : 'Sinkronkan Sekarang'}</span>
                </button>
              </div>

              {/* Cloud SQL Audit Logs Table */}
              <div className="bg-slate-850 border border-slate-700 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-white flex items-center gap-2 text-xs">
                    <Clock className="w-4 h-4 text-indigo-400" />
                    <span>Riwayat Audit Log Sinkronisasi Workspace (Cloud SQL)</span>
                  </h4>
                  <button
                    onClick={fetchCloudSqlData}
                    className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Refresh</span>
                  </button>
                </div>

                {cloudSqlLogs.length === 0 ? (
                  <div className="text-center py-6 text-slate-400 text-xs">
                    Belum ada log transaksi sinkronisasi di Cloud SQL.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800 max-h-60 overflow-y-auto">
                    {cloudSqlLogs.map((log) => (
                      <div key={log.id} className="py-2.5 flex items-center justify-between text-[11px]">
                        <div>
                          <div className="font-semibold text-white flex items-center gap-2">
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300 border border-slate-700">
                              {log.serviceType?.toUpperCase()}
                            </span>
                            <span>{log.resourceTitle}</span>
                          </div>
                          <div className="text-slate-400 text-[10px] mt-0.5">
                            Oleh: {log.performedBy || 'Petugas'} &bull; Waktu: {new Date(log.createdAt).toLocaleString()}
                          </div>
                        </div>

                        {log.resourceLink && (
                          <a
                            href={log.resourceLink}
                            target="_blank"
                            rel="noreferrer"
                            className="text-blue-400 hover:text-blue-300 flex items-center gap-1 text-[10px]"
                          >
                            <span>Lihat Resource</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-800 bg-slate-900 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <Shield className="w-3.5 h-3.5 text-teal-400" />
            <span>Terhubung ke GCP Project: rational-sector-lct7q (asia-southeast1)</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg transition-colors font-medium"
          >
            Tutup
          </button>
        </div>
      </div>

      {/* Confirmation Modal for Mutating / Destructive Operations */}
      {confirmModal?.isOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-md animate-fade-in">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-amber-400">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center shrink-0">
                <AlertCircle className="w-6 h-6 text-amber-400" />
              </div>
              <h3 className="font-bold text-white text-base">{confirmModal.title}</h3>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">{confirmModal.description}</p>

            {confirmModal.itemCount !== undefined && (
              <div className="p-2.5 bg-slate-800/80 rounded-xl border border-slate-700 text-xs text-slate-300 flex justify-between items-center">
                <span>Jumlah data terdampak:</span>
                <span className="font-bold text-white bg-slate-700 px-2 py-0.5 rounded">
                  {confirmModal.itemCount} Item
                </span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition-colors"
              >
                Batal
              </button>
              <button
                onClick={confirmModal.onConfirm}
                className="px-4 py-2 bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white rounded-xl text-xs font-bold transition-all shadow-md"
              >
                Lanjutkan &amp; Simpan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
