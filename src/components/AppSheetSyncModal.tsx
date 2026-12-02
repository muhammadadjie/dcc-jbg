import React, { useState, useEffect } from 'react';
import {
  Share2,
  X,
  Download,
  Send,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  Table,
  Save,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import {
  AppSheetHubConfigRecord,
  CleansingDdnRecord,
  CountingTransactionRecord,
  DccAssetRecord,
  DccAssignmentRecord,
  DccBasketRecord,
  DccTask,
  MasterSkuRecord,
  TaAuditRecord,
  WarehouseScanLogRecord,
} from '../types';
import {
  exportAppSheetFullTemplateWorkbook,
  exportToGoogleDriveExcel,
  exportToGoogleSheetsCsv,
  formatTasksForAppSheet,
  formatWibTimestamp,
  dispatchAppSheetServerSync,
} from '../utils/appsheetSync';
import { apiFetch } from '../utils/dccApi';
import { auth } from '../firebase';

interface AppSheetSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  tasks: DccTask[];
  hubCode: string;
}

export const AppSheetSyncModal: React.FC<AppSheetSyncModalProps> = ({
  isOpen,
  onClose,
  tasks,
  hubCode,
}) => {
  const [config, setConfig] = useState<AppSheetHubConfigRecord>({
    hubCode: hubCode || 'JBG',
    appId: '',
    webhookUrl: '',
    tableMasterSku: 'SKU_MASTER',
    tableAssignments: 'DCC_ASSIGNMENTS',
    tableCounting: 'COUNTING_TRANSACTIONS',
    tableTaAudits: 'TA_AUDITS',
    autoSyncOnSubmit: false,
    autoSyncOnPull: false,
  });
  const [accessKeyInput, setAccessKeyInput] = useState('');
  const [inboundSecretInput, setInboundSecretInput] = useState('');
  const [selectedTargets, setSelectedTargets] = useState<
    Array<'master_skus' | 'assignments' | 'counting' | 'ta_audits' | 'warehouse_scans' | 'assets' | 'baskets' | 'ddn'>
  >(['assignments', 'counting', 'ta_audits', 'warehouse_scans', 'assets', 'baskets', 'ddn']);

  const [loadingCfg, setLoadingCfg] = useState(false);
  const [savingCfg, setSavingCfg] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isExportingWorkbook, setIsExportingWorkbook] = useState(false);
  const [syncStatus, setSyncStatus] = useState<{ success: boolean; message: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setLoadingCfg(true);
    setSyncStatus(null);
    apiFetch<{ config: AppSheetHubConfigRecord }>(
      `/api/dcc/appsheet/config?hubCode=${encodeURIComponent(hubCode || 'JBG')}`
    )
      .then((res) => {
        if (res.config) {
          setConfig(res.config);
        }
      })
      .catch((err) => {
        setSyncStatus({ success: false, message: err.message || 'Gagal memuat konfigurasi AppSheet.' });
      })
      .finally(() => setLoadingCfg(false));
  }, [isOpen, hubCode]);

  if (!isOpen) return null;

  const sampleFormatted = formatTasksForAppSheet(tasks.slice(0, 5), hubCode);

  const toggleTarget = (
    t: 'master_skus' | 'assignments' | 'counting' | 'ta_audits' | 'warehouse_scans' | 'assets' | 'baskets' | 'ddn'
  ) => {
    setSelectedTargets((prev) =>
      prev.includes(t) ? prev.filter((item) => item !== t) : [...prev, t]
    );
  };

  const handleDownload8SheetWorkbook = async () => {
    setIsExportingWorkbook(true);
    setSyncStatus(null);
    try {
      const hub = encodeURIComponent(hubCode || 'JBG');
      const [skuRes, asgRes, cntRes, audRes, scanRes, astRes, bskRes, ddnRes] = await Promise.all([
        apiFetch<{ items?: MasterSkuRecord[]; rows?: MasterSkuRecord[] }>(`/api/dcc/master-skus?hubCode=${hub}&limit=500`).catch(() => ({})),
        apiFetch<{ assignments?: DccAssignmentRecord[] }>(`/api/dcc/assignments?hubCode=${hub}`).catch(() => ({})),
        apiFetch<{ transactions?: CountingTransactionRecord[] }>(`/api/dcc/counting?hubCode=${hub}`).catch(() => ({})),
        apiFetch<{ audits?: TaAuditRecord[] }>(`/api/dcc/ta-audits?hubCode=${hub}`).catch(() => ({})),
        apiFetch<{ scans?: WarehouseScanLogRecord[] }>(`/api/dcc/warehouse-scans?hubCode=${hub}`).catch(() => ({})),
        apiFetch<{ assets?: DccAssetRecord[] }>(`/api/dcc/projects/assets?hubCode=${hub}`).catch(() => ({})),
        apiFetch<{ baskets?: DccBasketRecord[] }>(`/api/dcc/projects/baskets?hubCode=${hub}`).catch(() => ({})),
        apiFetch<{ items?: CleansingDdnRecord[] }>(`/api/dcc/projects/ddn?hubCode=${hub}`).catch(() => ({})),
      ]);
      const fileName = exportAppSheetFullTemplateWorkbook({
        hubCode: hubCode || 'JBG',
        masterSkus: (skuRes as any).items || (skuRes as any).rows || [],
        assignments: (asgRes as any).assignments || [],
        transactions: (cntRes as any).transactions || [],
        audits: (audRes as any).audits || [],
        warehouseScans: (scanRes as any).scans || [],
        assets: (astRes as any).assets || [],
        baskets: (bskRes as any).baskets || [],
        ddnItems: (ddnRes as any).items || [],
      });
      setSyncStatus({
        success: true,
        message: `Workbook 8-Sheet AppSheet (${fileName}) beres diunduh! Upload langsung ke Google Drive buat nyambung ke AppSheet Counting & WMS.`,
      });
    } catch (err: any) {
      setSyncStatus({ success: false, message: err.message || 'Gagal bikin Workbook 8-Sheet.' });
    } finally {
      setIsExportingWorkbook(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCfg(true);
    setSyncStatus(null);
    try {
      const res = await apiFetch<{ config: AppSheetHubConfigRecord }>('/api/dcc/appsheet/config', {
        method: 'PUT',
        body: JSON.stringify({
          hubCode: hubCode || 'JBG',
          appId: config.appId.trim(),
          accessKey: accessKeyInput.trim() || undefined,
          webhookUrl: config.webhookUrl.trim(),
          inboundSecret: inboundSecretInput.trim() || undefined,
          tableMasterSku: config.tableMasterSku.trim() || 'SKU_MASTER',
          tableAssignments: config.tableAssignments.trim() || 'DCC_ASSIGNMENTS',
          tableCounting: config.tableCounting.trim() || 'COUNTING_TRANSACTIONS',
          tableTaAudits: config.tableTaAudits.trim() || 'TA_AUDITS',
          autoSyncOnSubmit: config.autoSyncOnSubmit,
          autoSyncOnPull: config.autoSyncOnPull,
        }),
      });
      setConfig(res.config);
      setAccessKeyInput('');
      setInboundSecretInput('');
      setSyncStatus({
        success: true,
        message: 'Konfigurasi AppSheet & Google Apps Script tersimpan permanen di PostgreSQL.',
      });
    } catch (err: any) {
      setSyncStatus({ success: false, message: err.message || 'Gagal menyimpan konfigurasi.' });
    } finally {
      setSavingCfg(false);
    }
  };

  const handleSyncReal = async () => {
    if (selectedTargets.length === 0) {
      setSyncStatus({ success: false, message: 'Pilih minimal 1 tabel untuk disinkronkan ke AppSheet.' });
      return;
    }
    setIsSyncing(true);
    setSyncStatus(null);
    try {
      const token = (await auth.currentUser?.getIdToken()) || '';
      const res = await dispatchAppSheetServerSync({
        token,
        hubCode: hubCode || 'JBG',
        targets: selectedTargets,
      });
      setSyncStatus({ success: res.success, message: res.message });
      const refreshed = await apiFetch<{ config: AppSheetHubConfigRecord }>(
        `/api/dcc/appsheet/config?hubCode=${encodeURIComponent(hubCode || 'JBG')}`
      ).catch(() => null);
      if (refreshed?.config) setConfig(refreshed.config);
    } catch (e: any) {
      setSyncStatus({ success: false, message: e.message || 'Gagal sinkronisasi AppSheet.' });
    } finally {
      setIsSyncing(false);
    }
  };

  const inboundWebhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/dcc/webhooks/appsheet`
      : '/api/dcc/webhooks/appsheet';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-slate-900 rounded-3xl max-w-5xl w-full shadow-2xl border border-slate-800 text-slate-100 overflow-hidden my-auto max-h-[92vh] flex flex-col font-sans">
        {/* Header */}
        <div className="bg-slate-950 p-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-500/30 text-amber-400 flex items-center justify-center">
              <Share2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-base sm:text-lg text-white">
                  AppSheet API v2 &amp; Google Apps Script Real Sync
                </h3>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-full">
                  Live Two-Way
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Sinkronisasi nyata dua arah antara PostgreSQL TA HUB DCC {hubCode} dengan AppSheet &amp; Google Sheets.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-colors border border-slate-700 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {config.lastSyncAt && (
            <div className="p-3 rounded-2xl bg-slate-950/70 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="text-slate-400">Status Sync Terakhir:</span>{' '}
                <strong className={config.lastSyncStatus === 'SUCCESS' ? 'text-emerald-400' : 'text-amber-400'}>
                  {config.lastSyncStatus || '-'}
                </strong>{' '}
                <span className="text-slate-400">&bull; {config.lastSyncMessage || '-'}</span>
              </div>
              <span className="font-mono text-slate-400">{formatWibTimestamp(config.lastSyncAt)}</span>
            </div>
          )}

          {syncStatus && (
            <div
              className={`p-3.5 rounded-2xl text-xs flex items-center gap-2.5 ${
                syncStatus.success
                  ? 'bg-emerald-950/60 border border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-950/60 border border-rose-500/40 text-rose-200'
              }`}
            >
              {syncStatus.success ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span className="font-medium leading-relaxed">{syncStatus.message}</span>
            </div>
          )}

          {/* Persistent AppSheet & Apps Script Credentials Form */}
          <form onSubmit={handleSaveConfig} className="bg-slate-950/60 p-4 rounded-2xl border border-slate-800 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-300 uppercase tracking-wider">
                Konfigurasi Koneksi Nyata AppSheet &amp; Apps Script ({hubCode})
              </span>
              {loadingCfg && <RefreshCw className="w-3.5 h-3.5 animate-spin text-slate-400" />}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">AppSheet App ID (API v2)</label>
                <input
                  type="text"
                  value={config.appId}
                  onChange={(e) => setConfig({ ...config, appId: e.target.value })}
                  placeholder="Contoh: 89d5a123-xxxx-xxxx-xxxx"
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white font-mono text-xs"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1 flex items-center justify-between">
                  <span>AppSheet Application Access Key</span>
                  {config.hasAccessKey && (
                    <span className="text-[10px] text-emerald-400 font-mono">
                      Tersimpan ({config.accessKeyMasked || '****'})
                    </span>
                  )}
                </label>
                <input
                  type="password"
                  value={accessKeyInput}
                  onChange={(e) => setAccessKeyInput(e.target.value)}
                  placeholder={config.hasAccessKey ? 'Biarkan kosong jika tidak diganti' : 'V2-xxxxx-xxxxx'}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white font-mono text-xs"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">
                  Google Apps Script Web App URL (HTTPS)
                </label>
                <input
                  type="url"
                  value={config.webhookUrl}
                  onChange={(e) => setConfig({ ...config, webhookUrl: e.target.value })}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white font-mono text-xs"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1 flex items-center justify-between">
                  <span>Inbound Webhook Secret (Header x-appsheet-secret)</span>
                  {config.hasInboundSecret && (
                    <span className="text-[10px] text-emerald-400 font-mono">Secret Aktif</span>
                  )}
                </label>
                <input
                  type="password"
                  value={inboundSecretInput}
                  onChange={(e) => setInboundSecretInput(e.target.value)}
                  placeholder={config.hasInboundSecret ? 'Biarkan kosong jika tidak diganti' : 'Buat token secret aman'}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white font-mono text-xs"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Tabel Master SKU</label>
                <input
                  type="text"
                  value={config.tableMasterSku}
                  onChange={(e) => setConfig({ ...config, tableMasterSku: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Tabel Assignments</label>
                <input
                  type="text"
                  value={config.tableAssignments}
                  onChange={(e) => setConfig({ ...config, tableAssignments: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Tabel Counting</label>
                <input
                  type="text"
                  value={config.tableCounting}
                  onChange={(e) => setConfig({ ...config, tableCounting: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Tabel TA Audits</label>
                <input
                  type="text"
                  value={config.tableTaAudits}
                  onChange={(e) => setConfig({ ...config, tableTaAudits: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white font-mono text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.autoSyncOnPull}
                    onChange={(e) => setConfig({ ...config, autoSyncOnPull: e.target.checked })}
                    className="accent-amber-500"
                  />
                  <span>Auto-Sync saat Leader Pull</span>
                </label>
                <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.autoSyncOnSubmit}
                    onChange={(e) => setConfig({ ...config, autoSyncOnSubmit: e.target.checked })}
                    className="accent-amber-500"
                  />
                  <span>Auto-Sync saat Submit Counting</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={savingCfg}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl border border-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingCfg ? 'Menyimpan...' : 'Simpan Konfigurasi'}</span>
              </button>
            </div>
          </form>

          {/* Inbound Endpoint Info for AppSheet Bot / Apps Script */}
          <div className="bg-slate-950/60 p-3.5 rounded-2xl border border-slate-800 text-xs space-y-1">
            <div className="font-bold text-slate-300 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-sky-400" />
              <span>Endpoint Inbound Webhook (AppSheet Bot / Google Apps Script → Website)</span>
            </div>
            <div className="font-mono text-[11px] text-sky-300 break-all">POST {inboundWebhookUrl}</div>
            <div className="text-[11px] text-slate-400">
              Kirim header <code className="text-slate-200">x-appsheet-secret</code> + body JSON{' '}
              <code className="text-slate-200">{`{ hubCode, eventType: "COUNTING_UPSERT" | "WAREHOUSE_SCAN_UPSERT" | "MASTER_SKU_UPSERT" | "PING", payload }`}</code>.
            </div>
          </div>

          {/* Target Tables + Quick Actions Grid */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="text-slate-400 font-bold">Pilih Tabel Target Sync Real:</span>
              {(
                [
                  { id: 'assignments', label: 'Assignments' },
                  { id: 'counting', label: 'Counting Results' },
                  { id: 'ta_audits', label: 'TA Audits' },
                  { id: 'warehouse_scans', label: 'Scan WMS' },
                  { id: 'assets', label: 'DCC Asset' },
                  { id: 'baskets', label: 'DCC Basket' },
                  { id: 'ddn', label: 'Cleansing DDN' },
                  { id: 'master_skus', label: 'Master SKU (Top 500)' },
                ] as const
              ).map((t) => (
                <label key={t.id} className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedTargets.includes(t.id)}
                    onChange={() => toggleTarget(t.id)}
                    className="accent-amber-500"
                  />
                  <span>{t.label}</span>
                </label>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={handleSyncReal}
                disabled={isSyncing}
                className="p-3.5 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-bold text-xs rounded-2xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>{isSyncing ? 'Lagi Kirim ke AppSheet...' : 'Sync Real ke AppSheet'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownload8SheetWorkbook}
                disabled={isExportingWorkbook}
                className="p-3.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-xs rounded-2xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>{isExportingWorkbook ? 'Lagi Susun...' : 'Workbook 8-Sheet AppSheet'}</span>
              </button>

              <button
                type="button"
                onClick={() => exportToGoogleDriveExcel(tasks, hubCode)}
                className="p-3.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-2xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Excel Format MSLTC (.xlsx)</span>
              </button>

              <button
                type="button"
                onClick={() => exportToGoogleSheetsCsv(tasks, hubCode)}
                className="p-3.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-2xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>CSV Google Sheets</span>
              </button>
            </div>
          </div>

          {/* Sample Tabular Schema Preview */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <Table className="w-3.5 h-3.5 text-amber-400" />
                <span>Pratinjau Format Baris AppSheet (5 Sampel Pertama)</span>
              </span>
              <span className="text-[11px] text-slate-500">27 Kolom Standar AppSheet &amp; WIB</span>
            </div>

            <div className="border border-slate-800 rounded-2xl overflow-hidden shadow-inner max-h-60 overflow-x-auto">
              <table className="w-full text-left text-xs font-mono whitespace-nowrap">
                <thead className="bg-slate-950 text-slate-400 font-bold uppercase sticky top-0 border-b border-slate-800">
                  <tr>
                    <th className="py-2 px-3">SKU_Code</th>
                    <th className="py-2 px-3">Product_Name</th>
                    <th className="py-2 px-3">SLoc_Rack</th>
                    <th className="py-2 px-3 text-right">System_Qty</th>
                    <th className="py-2 px-3 text-right">Actual_Qty</th>
                    <th className="py-2 px-3 text-right">Variance</th>
                    <th className="py-2 px-3">SLoc_Status</th>
                    <th className="py-2 px-3">Screened_By</th>
                    <th className="py-2 px-3">TA_Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-sans">
                  {sampleFormatted.map((r, i) => (
                    <tr key={r.Task_Key || i} className="hover:bg-slate-800/40">
                      <td className="py-2 px-3 font-mono font-bold text-white">{r.SKU_Code}</td>
                      <td className="py-2 px-3 text-slate-300 max-w-[200px] truncate">{r.Product_Name}</td>
                      <td className="py-2 px-3 font-mono text-indigo-300">{r.SLoc_Rack}</td>
                      <td className="py-2 px-3 text-right font-mono text-slate-300">{r.System_Qty}</td>
                      <td className="py-2 px-3 text-right font-mono text-emerald-400">{r.Actual_Qty}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-slate-200">
                        {r.Variance > 0 ? `+${r.Variance}` : r.Variance}
                      </td>
                      <td className="py-2 px-3 font-bold text-xs">{r.SLoc_Status}</td>
                      <td className="py-2 px-3 text-slate-400">{r.Screened_By}</td>
                      <td className="py-2 px-3 text-amber-300">{r.TA_Status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
