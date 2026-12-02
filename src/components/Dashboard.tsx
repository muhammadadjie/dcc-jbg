import React, { useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Boxes,
  TrendingUp,
  Search,
  Filter,
  ArrowUpRight,
  ShieldAlert,
  Download,
  Clock,
  Printer,
  ClipboardCheck,
  BookOpen
} from 'lucide-react';
import { DccTask, ActivityNotification } from '../types';
import { generateDccTaReportPdf, generateLdpLbhPdf } from '../utils/pdfGenerator';
import { decodeSlocCode } from '../utils/slocDecoder';

interface DashboardProps {
  tasks: DccTask[];
  notifications: ActivityNotification[];
  onNavigateToRole: (role: 'leader' | 'stockkeeper' | 'qa_ic' | 'ta') => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  tasks,
  notifications,
  onNavigateToRole,
}) => {
  const [selectedSlocFilter, setSelectedSlocFilter] = useState<string>('ALL');

  const totalTasks = tasks.length;
  const screenedTasks = tasks.filter((t) => t.status === 'Sudah');
  const pendingTasks = tasks.filter((t) => t.status === 'Belum');

  const matchTasks = screenedTasks.filter(
    (t) => (t.slocMatchStatus === 'Match' || t.condition === 'Match') && t.variance === 0 && t.msltcStatus !== 'SKU Bad'
  );
  const unmatchTasks = screenedTasks.filter(
    (t) => t.slocMatchStatus === 'Unmatch' || t.condition === 'Unmatch'
  );
  const badStockTasks = screenedTasks.filter((t) => t.msltcStatus === 'SKU Bad');
  const surplusTasks = screenedTasks.filter((t) => t.variance && t.variance > 0);
  const minusTasks = screenedTasks.filter((t) => t.variance && t.variance < 0);

  const ldpTasks = tasks.filter((t) => t.reportCategory === 'LDP' || (t.unmatchReason && t.unmatchReason.includes('LDP')));
  const lbhTasks = tasks.filter((t) => t.reportCategory === 'LBH' || (t.variance && t.variance < 0));
  const approvedTasks = tasks.filter((t) => t.taStatus === 'Approved');

  // SLoc Accuracy Rate (Strict: must be Match SLOC, 0 variance, and SKU Aman)
  const accuracyRate = screenedTasks.length > 0
    ? Math.round((matchTasks.length / screenedTasks.length) * 100)
    : 0;

  // Unique SLocs
  const uniqueSlocs = Array.from(new Set(tasks.map((t) => t.sloc))).filter(Boolean);

  // Filter tasks for table
  const displayedTasks = tasks.filter((t) => {
    if (selectedSlocFilter === 'ALL') return true;
    return t.sloc === selectedSlocFilter;
  });

  return (
    <div className="space-y-6">
      {/* Top Banner & Quick Actions */}
      <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 rounded-3xl p-6 text-white shadow-lg border border-blue-800/40 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
              Hub JBG &bull; Live Real-Time
            </span>
            <span className="text-xs text-blue-200">
              Technical Audit &amp; SLOC Enforcement V2.0
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Monitoring DCC TA &amp; Stock Opname
          </h1>
          <p className="text-xs sm:text-sm text-blue-200/90 mt-1 max-w-2xl leading-relaxed">
            Pantau screening SKU list, akurasi SLoc strict, barang selisih (Minus/Surplus/Bad Stock), serta kesiapan validasi DCC MSLTC transfer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => generateDccTaReportPdf(tasks, 'Audit DCC SLoc & MSLTC Hub JBG')}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold rounded-2xl shadow-md transition-all flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Ekspor PDF DCC TA</span>
          </button>

          <button
            onClick={() => generateLdpLbhPdf(tasks)}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-semibold rounded-2xl shadow-md transition-all flex items-center gap-2"
          >
            <ShieldAlert className="w-4 h-4" />
            <span>Berita Acara LDP/LBH</span>
          </button>
        </div>
      </div>

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        {/* Total SKU */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Total SKU</span>
            <Boxes className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-slate-800">{totalTasks}</div>
          <p className="text-[11px] text-slate-400 mt-1">Item dalam mainlist</p>
        </div>

        {/* Akurasi SLoc */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Akurasi SLOC</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-emerald-600">{accuracyRate}%</div>
          <div className="w-full bg-slate-100 rounded-full h-1.5 mt-2 overflow-hidden">
            <div
              className={`h-full rounded-full ${
                accuracyRate >= 95 ? 'bg-emerald-500' : accuracyRate >= 75 ? 'bg-amber-500' : 'bg-red-500'
              }`}
              style={{ width: `${accuracyRate}%` }}
            />
          </div>
        </div>

        {/* Status Screening */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Screening</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-slate-800">
            {screenedTasks.length} <span className="text-xs text-slate-400 font-normal">/ {totalTasks}</span>
          </div>
          <p className="text-[11px] text-amber-600 font-medium mt-1">
            {pendingTasks.length} SKU antre cek SK
          </p>
        </div>

        {/* Match Sesuai */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Match &amp; Aman</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-emerald-600">{matchTasks.length}</div>
          <p className="text-[11px] text-slate-400 mt-1">Qty pas &amp; rak sesuai</p>
        </div>

        {/* Unmatch SLOC */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Unmatch SLOC</span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-2xl font-bold text-rose-600">{unmatchTasks.length}</div>
          <p className="text-[11px] text-rose-600 font-medium mt-1">Wajib ada photo evidence</p>
        </div>

        {/* Bad Stock / MSLTC */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Bad Stock</span>
            <ShieldAlert className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-2xl font-bold text-purple-700">{badStockTasks.length}</div>
          <p className="text-[11px] text-slate-400 mt-1">Rusak / Expired / Karantina</p>
        </div>
      </div>

      {/* 4 Dedicated Roles Flow Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Leader Card */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-sm mb-3">
              1
            </div>
            <h3 className="font-bold text-slate-800 text-sm">Leader (Upload &amp; Live Tim)</h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Upload file Excel/PDF dan pantau realtime jam pengerjaan Stockkeeper.
            </p>
          </div>
          <button
            onClick={() => onNavigateToRole('leader')}
            className="mt-4 w-full py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1"
          >
            <span>Panel Leader</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Stockkeeper Card */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-sm mb-3">
              2
            </div>
            <h3 className="font-bold text-slate-800 text-sm">Stockkeeper (Screening Mobile)</h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Input fisik good, bad, sales, cek SLOC Match/Unmatch, foto watermark jika selisih.
            </p>
          </div>
          <button
            onClick={() => onNavigateToRole('stockkeeper')}
            className="mt-4 w-full py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1"
          >
            <span>Screening Mobile</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* QA & IC Card */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="w-8 h-8 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center font-bold text-sm mb-3">
              3
            </div>
            <h3 className="font-bold text-slate-800 text-sm">QA &amp; IC (Kualitas &amp; SLOC)</h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Verifikasi reason Unmatch (3 opsi) dan Bad Stock (6 opsi), cek kepatuhan sekat rak.
            </p>
          </div>
          <button
            onClick={() => onNavigateToRole('qa_ic')}
            className="mt-4 w-full py-2 bg-teal-50 hover:bg-teal-100 text-teal-700 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1"
          >
            <span>Panel QA &amp; IC</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* TA Audit Card */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-sm mb-3">
              4
            </div>
            <h3 className="font-bold text-slate-800 text-sm">TA Hub (DCC MSLTC Approval)</h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Validasi clearance tanpa unmatch dan eksekusi approval transfer aman DCC MSLTC.
            </p>
          </div>
          <button
            onClick={() => onNavigateToRole('ta')}
            className="mt-4 w-full py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1"
          >
            <span>Panel Audit TA</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* SLoc Summary Breakdown & Filter */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div>
            <h2 className="font-bold text-slate-800 text-base flex items-center gap-2">
              <Boxes className="w-4 h-4 text-blue-600" />
              <span>Status Rekonsiliasi SLoc &amp; SKU List</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cek akurasi lokasi penyimpanan (Storage Location) untuk mencegah barang hilang atau selisih
            </p>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <span className="text-xs text-slate-500 font-medium">Filter SLoc:</span>
            <select
              value={selectedSlocFilter}
              onChange={(e) => setSelectedSlocFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 font-semibold"
            >
              <option value="ALL">Semua SLoc ({tasks.length})</option>
              {uniqueSlocs.map((sloc) => (
                <option key={sloc} value={sloc}>
                  {sloc} ({tasks.filter((t) => t.sloc === sloc).length})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Table View */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-bold uppercase tracking-wider text-[11px] border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">SKU / Nama Barang</th>
                <th className="py-3 px-3">SLoc</th>
                <th className="py-3 px-3 text-right">System Qty</th>
                <th className="py-3 px-3 text-right">Actual Qty</th>
                <th className="py-3 px-3 text-right">Selisih</th>
                <th className="py-3 px-3 text-center">SLOC Status</th>
                <th className="py-3 px-3 text-center">Status MSLTC</th>
                <th className="py-3 px-3 text-center">Screening</th>
                <th className="py-3 px-3 text-center">Status TA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedTasks.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    Belum ada data SKU list. Silakan upload melalui menu Leader.
                  </td>
                </tr>
              ) : (
                displayedTasks.slice(0, 15).map((task) => {
                  const isDone = task.status === 'Sudah';
                  const isUnmatch = task.slocMatchStatus === 'Unmatch' || task.condition === 'Unmatch';

                  return (
                    <tr key={task.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-800">{task.sku}</div>
                        <div className="text-[11px] text-slate-500 truncate max-w-xs">
                          {task.productName || '-'}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold text-slate-700">
                        {task.sloc}
                      </td>
                      <td className="py-3 px-3 text-right font-medium">{task.systemQty}</td>
                      <td className="py-3 px-3 text-right font-bold text-slate-800">
                        {isDone ? task.actualQty : '-'}
                      </td>
                      <td className="py-3 px-3 text-right font-bold">
                        {!isDone || task.variance === null || task.variance === undefined ? (
                          <span className="text-slate-300">-</span>
                        ) : task.variance === 0 ? (
                          <span className="text-emerald-600">0</span>
                        ) : task.variance > 0 ? (
                          <span className="text-blue-600">+{task.variance}</span>
                        ) : (
                          <span className="text-rose-600">{task.variance}</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            !isDone
                              ? 'bg-slate-100 text-slate-400'
                              : isUnmatch
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {!isDone ? 'Belum Cek' : isUnmatch ? 'Unmatch' : 'Match'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center">
                        {task.msltcStatus ? (
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                              task.msltcStatus === 'SKU Aman'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                          >
                            {task.msltcStatus}
                          </span>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        {isDone ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold text-[11px]">
                            <CheckCircle2 className="w-3 h-3" /> Selesai
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-600 font-medium text-[11px]">
                            <Clock className="w-3 h-3" /> Antre
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        {task.taStatus === 'Approved' ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold text-[10px]">
                            Approved DCC
                          </span>
                        ) : task.taStatus === 'Flagged' ? (
                          <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-semibold text-[10px]">
                            Flagged
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium text-[10px]">
                            Pending
                          </span>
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
    </div>
  );
};
