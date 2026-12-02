import React, { useState } from 'react';
import {
  Database,
  X,
  Search,
  RefreshCw,
  Download,
  Layers,
  FileCode2,
  CheckCircle2,
  Users,
  Boxes,
  Bell,
  Cpu,
  ShieldCheck,
  Eye,
  Server
} from 'lucide-react';
import { DccTask, DccBatch, ActivityNotification, UserProfile } from '../types';
import firebaseConfig from '../../firebase-applet-config.json';

interface DatabaseInspectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  tasks: DccTask[];
  users: UserProfile[];
  batches: DccBatch[];
  notifications: ActivityNotification[];
  isOnline: boolean;
  onRefreshData?: () => void;
}

export const DatabaseInspectorModal: React.FC<DatabaseInspectorModalProps> = ({
  isOpen,
  onClose,
  tasks,
  users,
  batches,
  notifications,
  isOnline,
  onRefreshData,
}) => {
  const [activeCollection, setActiveCollection] = useState<'dcc_tasks' | 'dcc_users' | 'dcc_batches' | 'dcc_notifications' | 'config'>('dcc_tasks');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRecordJson, setSelectedRecordJson] = useState<any | null>(null);

  if (!isOpen) return null;

  // Filtered records
  const filteredTasks = tasks.filter(
    (t) =>
      t.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.sloc.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (t.productName && t.productName.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const filteredUsers = users.filter(
    (u) =>
      u.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.role.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredBatches = batches.filter(
    (b) =>
      b.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      b.fileName.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredNotifs = notifications.filter(
    (n) =>
      n.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      n.message.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleExportCollectionJson = () => {
    let dataToExport: any[] = [];
    if (activeCollection === 'dcc_tasks') dataToExport = tasks;
    else if (activeCollection === 'dcc_users') dataToExport = users;
    else if (activeCollection === 'dcc_batches') dataToExport = batches;
    else if (activeCollection === 'dcc_notifications') dataToExport = notifications;
    else dataToExport = [firebaseConfig];

    const blob = new Blob([JSON.stringify(dataToExport, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Firestore_${activeCollection}_Export_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-slate-900 rounded-3xl max-w-6xl w-full shadow-2xl border border-slate-800 text-slate-100 overflow-hidden my-4 max-h-[92vh] flex flex-col font-sans">
        {/* Header */}
        <div className="bg-slate-950 border-b border-slate-800 p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-400 flex items-center justify-center">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-lg text-white">Firestore Database Console</span>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Live Connected
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Inspeksi real-time koleksi data cloud, jumlah record, dokumen JSON, dan status jaringan database.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleExportCollectionJson}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 border border-slate-700 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Ekspor JSON</span>
            </button>
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-colors border border-slate-700"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Database Stats Bar */}
        <div className="bg-slate-950/60 border-b border-slate-800 px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex items-center gap-4">
            <span>
              Database ID:{' '}
              <strong className="text-slate-200 font-mono">
                {(firebaseConfig as any).firestoreDatabaseId || '(default)'}
              </strong>
            </span>
            <span>&bull;</span>
            <span>
              Project:{' '}
              <strong className="text-slate-200 font-mono">{firebaseConfig.projectId}</strong>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1 text-slate-300 font-semibold">
              <Server className="w-3.5 h-3.5 text-indigo-400" />
              <span>4 Active Collections</span>
            </span>
          </div>
        </div>

        {/* Collection Selector Tabs */}
        <div className="p-4 border-b border-slate-800 bg-slate-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
            <button
              onClick={() => {
                setActiveCollection('dcc_tasks');
                setSelectedRecordJson(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                activeCollection === 'dcc_tasks'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Boxes className="w-3.5 h-3.5" />
              <span>dcc_tasks ({tasks.length})</span>
            </button>

            <button
              onClick={() => {
                setActiveCollection('dcc_users');
                setSelectedRecordJson(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                activeCollection === 'dcc_users'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>dcc_users ({users.length})</span>
            </button>

            <button
              onClick={() => {
                setActiveCollection('dcc_batches');
                setSelectedRecordJson(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                activeCollection === 'dcc_batches'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>dcc_batches ({batches.length})</span>
            </button>

            <button
              onClick={() => {
                setActiveCollection('dcc_notifications');
                setSelectedRecordJson(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                activeCollection === 'dcc_notifications'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              <span>dcc_notifications ({notifications.length})</span>
            </button>

            <button
              onClick={() => {
                setActiveCollection('config');
                setSelectedRecordJson(firebaseConfig);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                activeCollection === 'config'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>Applet Config</span>
            </button>
          </div>

          {/* Search Field */}
          {activeCollection !== 'config' && (
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari SKU, ID, Nama..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500"
              />
            </div>
          )}
        </div>

        {/* Table & Inspector Split View */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 overflow-hidden divide-y lg:divide-y-0 lg:divide-x divide-slate-800">
          {/* Main Records Table */}
          <div className="lg:col-span-2 overflow-y-auto p-4 max-h-[500px]">
            {activeCollection === 'dcc_tasks' && (
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-slate-950 text-slate-400 sticky top-0 border-b border-slate-800">
                  <tr>
                    <th className="py-2 px-3">SKU</th>
                    <th className="py-2 px-3">Nama Produk</th>
                    <th className="py-2 px-3">SLoc</th>
                    <th className="py-2 px-3 text-right">System</th>
                    <th className="py-2 px-3 text-right">Fisik</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-sans">
                  {filteredTasks.map((t) => (
                    <tr
                      key={t.id}
                      onClick={() => setSelectedRecordJson(t)}
                      className={`hover:bg-slate-800/50 cursor-pointer transition-colors ${
                        selectedRecordJson?.id === t.id ? 'bg-indigo-900/30' : ''
                      }`}
                    >
                      <td className="py-2 px-3 font-mono font-bold text-white">{t.sku}</td>
                      <td className="py-2 px-3 text-slate-300 max-w-[180px] truncate">{t.productName}</td>
                      <td className="py-2 px-3 font-mono text-indigo-300">{t.sloc}</td>
                      <td className="py-2 px-3 text-right font-mono text-slate-300">{t.systemQty}</td>
                      <td className="py-2 px-3 text-right font-mono text-emerald-400">{t.actualQty ?? '-'}</td>
                      <td className="py-2 px-3">
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded ${
                            t.status === 'Sudah' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {t.status}
                        </span>
                      </td>
                      <td className="py-2 px-3">
                        <button className="text-slate-400 hover:text-white p-1">
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeCollection === 'dcc_users' && (
              <table className="w-full text-left text-xs font-sans">
                <thead className="bg-slate-950 text-slate-400 sticky top-0 border-b border-slate-800">
                  <tr>
                    <th className="py-2 px-3">Nama Petugas</th>
                    <th className="py-2 px-3">Role</th>
                    <th className="py-2 px-3">Hub</th>
                    <th className="py-2 px-3">Email</th>
                    <th className="py-2 px-3">Approval</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-medium">
                  {filteredUsers.map((u) => (
                    <tr
                      key={u.uid}
                      onClick={() => setSelectedRecordJson(u)}
                      className={`hover:bg-slate-800/50 cursor-pointer transition-colors ${
                        selectedRecordJson?.uid === u.uid ? 'bg-indigo-900/30' : ''
                      }`}
                    >
                      <td className="py-2 px-3 text-white font-bold">{u.fullName}</td>
                      <td className="py-2 px-3 text-blue-400 uppercase font-mono text-[11px]">{u.role}</td>
                      <td className="py-2 px-3 text-slate-300 font-mono">[{u.hubCode}] {u.hubName}</td>
                      <td className="py-2 px-3 text-slate-400 truncate max-w-[150px]">{u.email}</td>
                      <td className="py-2 px-3">
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded ${
                            u.isApproved ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {u.isApproved ? 'Approved' : 'Pending'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeCollection === 'dcc_batches' && (
              <table className="w-full text-left text-xs font-sans">
                <thead className="bg-slate-950 text-slate-400 sticky top-0 border-b border-slate-800">
                  <tr>
                    <th className="py-2 px-3">Batch Title</th>
                    <th className="py-2 px-3">File Asal</th>
                    <th className="py-2 px-3 text-right">Items</th>
                    <th className="py-2 px-3">Pengunggah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-medium">
                  {filteredBatches.map((b) => (
                    <tr
                      key={b.id}
                      onClick={() => setSelectedRecordJson(b)}
                      className={`hover:bg-slate-800/50 cursor-pointer transition-colors ${
                        selectedRecordJson?.id === b.id ? 'bg-indigo-900/30' : ''
                      }`}
                    >
                      <td className="py-2 px-3 text-white font-bold">{b.title}</td>
                      <td className="py-2 px-3 font-mono text-slate-300">{b.fileName}</td>
                      <td className="py-2 px-3 text-right font-mono text-emerald-400">{b.totalItems}</td>
                      <td className="py-2 px-3 text-slate-400">{b.uploadedByName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeCollection === 'dcc_notifications' && (
              <div className="space-y-2">
                {filteredNotifs.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => setSelectedRecordJson(n)}
                    className={`p-3 rounded-xl border border-slate-800/80 hover:bg-slate-800/60 cursor-pointer transition-all ${
                      selectedRecordJson?.id === n.id ? 'bg-indigo-900/30 border-indigo-500/40' : 'bg-slate-950/60'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-xs text-white">{n.title}</span>
                      <span className="text-[10px] text-slate-500 font-mono">{n.type}</span>
                    </div>
                    <p className="text-xs text-slate-300">{n.message}</p>
                  </div>
                ))}
              </div>
            )}

            {activeCollection === 'config' && (
              <div className="p-4 space-y-4 font-sans text-xs">
                <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-2">
                  <h4 className="font-bold text-white text-sm">Firebase Connection Parameters</h4>
                  <p className="text-slate-400">
                    Koneksi ini terautentikasi langsung dengan Google Cloud Firestore Enterprise Sandbox.
                  </p>
                  <div className="grid grid-cols-2 gap-3 pt-2 text-[11px] font-mono">
                    <div>
                      <span className="text-slate-500 block">Project ID:</span>
                      <span className="text-indigo-300">{firebaseConfig.projectId}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Database ID:</span>
                      <span className="text-indigo-300">{(firebaseConfig as any).firestoreDatabaseId || '(default)'}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Auth Domain:</span>
                      <span className="text-slate-300">{firebaseConfig.authDomain}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">App ID:</span>
                      <span className="text-slate-300 truncate block">{firebaseConfig.appId}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right JSON Document Inspector */}
          <div className="p-4 bg-slate-950/70 overflow-y-auto max-h-[500px] flex flex-col">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <FileCode2 className="w-3.5 h-3.5 text-indigo-400" />
                <span>Document Payload JSON</span>
              </span>
              {selectedRecordJson && (
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(JSON.stringify(selectedRecordJson, null, 2));
                    alert('JSON tersalin ke clipboard!');
                  }}
                  className="text-[10px] text-indigo-400 hover:underline font-mono"
                >
                  Salin JSON
                </button>
              )}
            </div>

            {selectedRecordJson ? (
              <pre className="text-[11px] font-mono text-emerald-400/90 whitespace-pre-wrap break-all bg-slate-950 p-3 rounded-xl border border-slate-800/80 flex-1 overflow-y-auto">
                {JSON.stringify(selectedRecordJson, null, 2)}
              </pre>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-slate-500">
                <Database className="w-8 h-8 text-slate-700 mb-2" />
                <p className="text-xs">Klik salah satu baris di tabel sebelah kiri untuk memeriksa payload JSON lengkap.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
