import React, { useState } from 'react';
import {
  ClipboardCheck,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  Search,
  Filter,
  Eye,
  Camera,
  Layers,
  Thermometer,
  BookOpen,
  Boxes,
  FileCheck2,
  Calendar,
  X
} from 'lucide-react';
import { DccTask } from '../types';
import { decodeSlocCode } from '../utils/slocDecoder';

interface QaIcViewProps {
  tasks: DccTask[];
  onOpenSlocGuide: (sloc?: string) => void;
  userName: string;
}

export const QaIcView: React.FC<QaIcViewProps> = ({
  tasks,
  onOpenSlocGuide,
  userName,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'ALL' | 'UNMATCH' | 'BAD_STOCK' | 'EXPIRED' | 'MATCH'>('ALL');
  const [selectedTaskEvidence, setSelectedTaskEvidence] = useState<DccTask | null>(null);

  const total = tasks.length;
  const screened = tasks.filter((t) => t.status === 'Sudah');
  const unmatchTasks = tasks.filter((t) => t.slocMatchStatus === 'Unmatch' || t.condition === 'Unmatch');
  const badStockTasks = tasks.filter((t) => t.msltcStatus === 'SKU Bad');
  const expiredNearEdTasks = tasks.filter(
    (t) =>
      (typeof t.remainingMsltcDays === 'number' && t.remainingMsltcDays <= 30) ||
      t.msltcStatus === 'SKU Bad'
  );
  const matchedTasks = tasks.filter((t) => (t.slocMatchStatus === 'Match' || t.condition === 'Match') && t.status === 'Sudah');

  // Filter tasks
  const filteredTasks = tasks.filter((task) => {
    const matchesSearch =
      task.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
      task.sloc.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (task.productName && task.productName.toLowerCase().includes(searchQuery.toLowerCase()));

    if (!matchesSearch) return false;

    if (filterType === 'UNMATCH') return task.slocMatchStatus === 'Unmatch' || task.condition === 'Unmatch';
    if (filterType === 'BAD_STOCK') return task.msltcStatus === 'SKU Bad';
    if (filterType === 'EXPIRED') {
      return (
        (typeof task.remainingMsltcDays === 'number' && task.remainingMsltcDays <= 30) ||
        task.msltcStatus === 'SKU Bad'
      );
    }
    if (filterType === 'MATCH') return (task.slocMatchStatus === 'Match' || task.condition === 'Match') && task.status === 'Sudah';
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-teal-900 to-slate-900 rounded-3xl p-6 text-white shadow-md flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="bg-teal-500/30 text-teal-200 border border-teal-400/30 text-xs px-2.5 py-0.5 rounded-full font-bold">
              Role: Inventory Control (IC) &amp; QA Hub
            </span>
            <span className="text-xs text-teal-200/80">Kepatuhan Kualitas, MSLTC &amp; Verifikasi Evidence</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
            Pemeriksaan Kualitas &amp; Kepatuhan SLOC
          </h2>
          <p className="text-xs text-teal-100/90 mt-1 max-w-xl">
            Tujuan aplikasi ini mempermudah TA &amp; QA gais! Cek temuan Bad Stock (kemasan sobek, expired, bau) &amp; Unmatch SLOC (rak nyasar, label buram, barang hilang). Wajib ada foto bukti biar TA ga pusing.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => onOpenSlocGuide()}
            className="px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold rounded-xl shadow-md transition-all flex items-center gap-2"
          >
            <BookOpen className="w-4 h-4" />
            <span>Dokumen SLOC Decode V2</span>
          </button>
        </div>
      </div>

      {/* KPI Cards for QA & IC */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <span className="text-xs font-semibold text-slate-500 uppercase">Unmatch SLOC</span>
          <div className="text-2xl font-bold text-rose-600 mt-1">{unmatchTasks.length}</div>
          <p className="text-[11px] text-slate-400 mt-0.5">Lokasi rak / label bermasalah</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <span className="text-xs font-semibold text-slate-500 uppercase">Bad Stock / MSLTC</span>
          <div className="text-2xl font-bold text-amber-600 mt-1">{badStockTasks.length}</div>
          <p className="text-[11px] text-slate-400 mt-0.5">Rusak / Expired / Karantina</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <span className="text-xs font-semibold text-slate-500 uppercase">Match &amp; Aman</span>
          <div className="text-2xl font-bold text-emerald-600 mt-1">{matchedTasks.length}</div>
          <p className="text-[11px] text-slate-400 mt-0.5">Sesuai standar SLOC &amp; Good</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <span className="text-xs font-semibold text-slate-500 uppercase">Progress Audit</span>
          <div className="text-2xl font-bold text-slate-800 mt-1">
            {screened.length} <span className="text-xs text-slate-400 font-normal">/ {total}</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">Total SKU telah di-screening</p>
        </div>
      </div>

      {/* Filter Tabs & Search */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari SKU, Nama Barang, SLoc..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 font-medium"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 w-full md:w-auto">
          <button
            onClick={() => setFilterType('ALL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              filterType === 'ALL'
                ? 'bg-teal-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Semua ({tasks.length})
          </button>

          <button
            onClick={() => setFilterType('UNMATCH')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 ${
              filterType === 'UNMATCH'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Unmatch SLOC ({unmatchTasks.length})</span>
          </button>

          <button
            onClick={() => setFilterType('BAD_STOCK')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 ${
              filterType === 'BAD_STOCK'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Bad Stock ({badStockTasks.length})</span>
          </button>

          <button
            onClick={() => setFilterType('EXPIRED')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 ${
              filterType === 'EXPIRED'
                ? 'bg-orange-600 text-white shadow-sm'
                : 'bg-orange-50 text-orange-700 hover:bg-orange-100'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Near ED / Expired ({expiredNearEdTasks.length})</span>
          </button>

          <button
            onClick={() => setFilterType('MATCH')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 ${
              filterType === 'MATCH'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Match ({matchedTasks.length})</span>
          </button>
        </div>
      </div>

      {/* Quality Verification Table */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[11px] border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">SKU / Nama Barang</th>
                <th className="py-3 px-3">SLOC &amp; Decode</th>
                <th className="py-3 px-3 text-center">Status SLOC</th>
                <th className="py-3 px-3">Reason Unmatch SLOC</th>
                <th className="py-3 px-3 text-center">Status MSLTC</th>
                <th className="py-3 px-3">Reason Bad Stock</th>
                <th className="py-3 px-3 text-center">Staff &amp; Jam Cek</th>
                <th className="py-3 px-3 text-center">Evidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTasks.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Tidak ada item yang sesuai dengan filter.
                  </td>
                </tr>
              ) : (
                filteredTasks.map((task) => {
                  const decoded = decodeSlocCode(task.sloc);
                  const isUnmatch = task.slocMatchStatus === 'Unmatch' || task.condition === 'Unmatch';
                  const isBad = task.msltcStatus === 'SKU Bad';

                  return (
                    <tr
                      key={task.id}
                      className={`hover:bg-slate-50 transition-colors ${
                        isUnmatch || isBad ? 'bg-rose-50/20' : ''
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{task.sku}</div>
                        <div className="text-[11px] text-slate-500 truncate max-w-xs">
                          {task.productName || '-'}
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => onOpenSlocGuide(task.sloc)}
                          className="font-mono font-bold text-blue-700 hover:underline inline-flex items-center gap-1"
                        >
                          <span>{task.sloc}</span>
                        </button>
                        <div className="text-[10px] text-slate-400 truncate max-w-[140px]">
                          {decoded.levelName} &bull; {decoded.environmentName}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-center">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            !task.slocMatchStatus && !task.condition
                              ? 'bg-slate-100 text-slate-500'
                              : isUnmatch
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {task.slocMatchStatus || (task.condition === 'Unmatch' ? 'Unmatch' : 'Match')}
                        </span>
                      </td>

                      <td className="py-3 px-3 max-w-xs">
                        {task.unmatchReason ? (
                          <span className="text-[11px] font-semibold text-rose-700 leading-tight block">
                            {task.unmatchReason}
                          </span>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-center">
                        {task.msltcStatus ? (
                          <div className="space-y-0.5">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded text-[10px] font-bold ${
                                task.msltcStatus === 'SKU Aman'
                                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                  : 'bg-rose-50 text-rose-700 border border-rose-200'
                              }`}
                            >
                              {task.msltcStatus}
                            </span>
                            {typeof task.remainingMsltcDays === 'number' && (
                              <div className="text-[10px] font-mono text-slate-500">
                                {task.remainingMsltcDays <= 0
                                  ? `ED (${task.remainingMsltcDays}h)`
                                  : `${task.remainingMsltcDays} hari`}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>

                      <td className="py-3 px-3 max-w-xs">
                        {task.badStockReason ? (
                          <span className="text-[11px] font-semibold text-amber-700 leading-tight block">
                            {task.badStockReason}
                          </span>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-center text-[11px]">
                        <div className="font-semibold text-slate-800">
                          {task.workerName || task.screenedByName || '-'}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {task.workingSavedAt || 'Belum'}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-center">
                        {task.evidencePhotoUrl ? (
                          <button
                            type="button"
                            onClick={() => setSelectedTaskEvidence(task)}
                            className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 transition-colors inline-flex items-center gap-1 font-bold text-[10px]"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            <span>Lihat Foto</span>
                          </button>
                        ) : isUnmatch || isBad ? (
                          <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded">
                            Foto Kosong!
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400">Tidak Wajib</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Evidence Viewer Modal with Watermark verification */}
      {selectedTaskEvidence && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-scaleUp">
            <div className="bg-slate-900 text-white p-4 flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase font-bold text-teal-300">
                  Verifikasi Bukti Foto (Evidence Watermark)
                </span>
                <h4 className="font-bold text-base">{selectedTaskEvidence.sku}</h4>
              </div>
              <button
                onClick={() => setSelectedTaskEvidence(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <img
                src={selectedTaskEvidence.evidencePhotoUrl}
                alt="Foto Evidence"
                className="w-full h-64 object-cover rounded-2xl border border-slate-200 shadow-sm"
              />

              <div className="bg-slate-50 p-3 rounded-2xl text-xs space-y-1.5 border border-slate-200">
                <div className="flex justify-between">
                  <span className="text-slate-500">Storage Location (SLOC):</span>
                  <strong className="font-mono text-blue-700">{selectedTaskEvidence.sloc}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Kondisi SLOC:</span>
                  <strong className={selectedTaskEvidence.slocMatchStatus === 'Unmatch' ? 'text-rose-600' : 'text-emerald-600'}>
                    {selectedTaskEvidence.slocMatchStatus || 'Match'}
                  </strong>
                </div>
                {selectedTaskEvidence.unmatchReason && (
                  <div>
                    <span className="text-slate-500 block">Alasan Unmatch:</span>
                    <strong className="text-rose-700">{selectedTaskEvidence.unmatchReason}</strong>
                  </div>
                )}
                {selectedTaskEvidence.badStockReason && (
                  <div>
                    <span className="text-slate-500 block">Alasan Bad Stock:</span>
                    <strong className="text-amber-700">{selectedTaskEvidence.badStockReason}</strong>
                  </div>
                )}
                <div className="flex justify-between pt-1 border-t border-slate-200">
                  <span className="text-slate-500">Petugas Input:</span>
                  <strong>{selectedTaskEvidence.workerName || selectedTaskEvidence.screenedByName || '-'}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Waktu Pengerjaan Realtime:</span>
                  <span className="font-mono text-slate-700">{selectedTaskEvidence.workingSavedAt || '-'}</span>
                </div>
              </div>
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedTaskEvidence(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs rounded-xl"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
