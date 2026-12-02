import React, { useState } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Printer,
  Download,
  Filter,
  Search,
  Check,
  XCircle,
  HelpCircle,
  AlertCircle,
  Eye,
  Camera,
  Layers,
  Sparkles,
  Clock,
  BookOpen,
  X
} from 'lucide-react';
import { DccTask, TaStatus } from '../types';
import { generateDccTaReportPdf, generateLdpLbhPdf } from '../utils/pdfGenerator';
import { decodeSlocCode } from '../utils/slocDecoder';

interface TaViewProps {
  tasks: DccTask[];
  onUpdateTaStatus: (taskId: string, taStatus: TaStatus, taNotes?: string) => Promise<void>;
  onBatchApproveMatched: () => Promise<void>;
  userName: string;
  onOpenSlocGuide: (sloc?: string) => void;
}

export const TaView: React.FC<TaViewProps> = ({
  tasks,
  onUpdateTaStatus,
  onBatchApproveMatched,
  userName,
  onOpenSlocGuide,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Sudah' | 'Belum' | 'Selisih' | 'Unmatch' | 'Approved'>('ALL');
  const [slocFilter, setSlocFilter] = useState('ALL');
  const [selectedTaskForDetail, setSelectedTaskForDetail] = useState<DccTask | null>(null);
  const [taAuditNotes, setTaAuditNotes] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [taError, setTaError] = useState<string | null>(null);

  const total = tasks.length;
  const screened = tasks.filter((t) => t.status === 'Sudah').length;
  const pending = tasks.filter((t) => t.status === 'Belum').length;
  const matched = tasks.filter((t) => (t.slocMatchStatus === 'Match' || t.condition === 'Match') && t.status === 'Sudah').length;
  const unmatchCount = tasks.filter((t) => t.slocMatchStatus === 'Unmatch' || t.condition === 'Unmatch').length;
  const approved = tasks.filter((t) => t.taStatus === 'Approved').length;
  const discrepancies = tasks.filter((t) => t.status === 'Sudah' && t.variance !== 0 && t.variance !== null && t.variance !== undefined);

  const uniqueSlocs = Array.from(new Set(tasks.map((t) => t.sloc))).filter(Boolean);

  // Filter tasks
  const filteredTasks = tasks.filter((task) => {
    const matchesSearch =
      task.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
      task.sloc.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (task.productName && task.productName.toLowerCase().includes(searchQuery.toLowerCase()));

    if (!matchesSearch) return false;

    if (slocFilter !== 'ALL' && task.sloc !== slocFilter) return false;

    if (statusFilter === 'Sudah') return task.status === 'Sudah';
    if (statusFilter === 'Belum') return task.status === 'Belum';
    if (statusFilter === 'Approved') return task.taStatus === 'Approved';
    if (statusFilter === 'Unmatch') return task.slocMatchStatus === 'Unmatch' || task.condition === 'Unmatch';
    if (statusFilter === 'Selisih') {
      return task.status === 'Sudah' && task.variance !== 0 && task.variance !== null && task.variance !== undefined;
    }

    return true;
  });

  const handleOpenDetailModal = (task: DccTask) => {
    setSelectedTaskForDetail(task);
    setTaAuditNotes(task.taNotes || '');
  };

  const handleApproveDcc = async (taskId: string) => {
    setIsProcessing(true);
    setTaError(null);
    try {
      await onUpdateTaStatus(taskId, 'Approved', taAuditNotes || 'DCC MSLTC disetujui, SLoc dan quantity pas.');
      setSelectedTaskForDetail(null);
    } catch (e: any) {
      setTaError(`Error approving DCC: ${e.message}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFlagTask = async (taskId: string) => {
    setIsProcessing(true);
    setTaError(null);
    try {
      await onUpdateTaStatus(taskId, 'Flagged', taAuditNotes || 'Perlu screening ulang / investigasi fisik.');
      setSelectedTaskForDetail(null);
    } catch (e: any) {
      setTaError(`Error flagging: ${e.message}`);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-indigo-900 via-slate-900 to-blue-950 rounded-3xl p-6 text-white shadow-md flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="bg-indigo-500/30 text-indigo-200 border border-indigo-400/30 text-xs px-2.5 py-0.5 rounded-full font-bold">
              Role: Technical Audit (TA) Hub
            </span>
            <span className="text-xs text-indigo-200/80">Validasi DCC MSLTC &amp; Akurasi SLoc</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
            Panel Verifikasi &amp; Approval DCC MSLTC
          </h2>
          <p className="text-xs text-indigo-100/90 mt-1 max-w-xl">
            Tujuan aplikasi ini mempermudah TA DCC ya gais! Cek mana yang udah pas, mana yang ada gap minus/plus atau unmatch SLOC biar transfer DCC MSLTC aman tanpa drama selisih barang.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {matched > 0 && (
            <button
              onClick={onBatchApproveMatched}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl shadow-md transition-all flex items-center gap-1.5"
              title="Setujui semua SKU yang sudah match"
            >
              <Check className="w-4 h-4" />
              <span>Approve All Matched ({matched})</span>
            </button>
          )}

          <button
            onClick={() => onOpenSlocGuide()}
            className="px-3.5 py-2 bg-indigo-700 hover:bg-indigo-600 text-white text-xs font-bold rounded-xl shadow-md transition-all flex items-center gap-1.5"
          >
            <BookOpen className="w-4 h-4" />
            <span>SLOC Guide V2</span>
          </button>

          <button
            onClick={() => generateDccTaReportPdf(tasks, 'Rekonsiliasi DCC TA & MSLTC Hub JBG')}
            className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl shadow-md transition-all flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            <span>Ekspor PDF DCC TA</span>
          </button>

          <button
            onClick={() => generateLdpLbhPdf(tasks)}
            className="px-3.5 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-xl shadow-md transition-all flex items-center gap-1.5"
          >
            <AlertTriangle className="w-4 h-4" />
            <span>Berita Acara LDP/LBH</span>
          </button>
        </div>
      </div>

      {taError && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{taError}</span>
        </div>
      )}

      {/* Warning if unmatch or pending exists */}
      {(pending > 0 || unmatchCount > 0) && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0" />
            <div>
              <span className="font-bold">Perhatian Technical Audit:</span> Terdapat{' '}
              <strong>{pending} SKU Belum Screening</strong> dan{' '}
              <strong className="text-rose-700">{unmatchCount} SKU Unmatch SLOC</strong>.
              Sesuai SOP TA, jangan lakukan approval DCC MSLTC bila barang masih berstatus Unmatch tanpa Berita Acara.
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0 font-bold">
            <span className="bg-amber-100 text-amber-800 px-2.5 py-1 rounded-lg">
              {pending} Pending
            </span>
            <span className="bg-rose-100 text-rose-800 px-2.5 py-1 rounded-lg">
              {unmatchCount} Unmatch
            </span>
          </div>
        </div>
      )}

      {/* Filters & Search Row */}
      <div className="bg-white rounded-3xl p-4 border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari SKU, Nama, SLoc..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500 font-medium">Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-semibold"
            >
              <option value="ALL">Semua ({total})</option>
              <option value="Sudah">Sudah Screening ({screened})</option>
              <option value="Belum">Belum Screening ({pending})</option>
              <option value="Unmatch">Unmatch SLOC ({unmatchCount})</option>
              <option value="Selisih">Selisih Fisik ({discrepancies.length})</option>
              <option value="Approved">Approved DCC ({approved})</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500 font-medium">SLoc:</span>
            <select
              value={slocFilter}
              onChange={(e) => setSlocFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-semibold"
            >
              <option value="ALL">Semua SLoc</option>
              {uniqueSlocs.map((sloc) => (
                <option key={sloc} value={sloc}>
                  {sloc}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Main Reconciliation Table */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-100 text-slate-700 font-bold uppercase tracking-wider text-[11px] border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">SKU / Nama Barang</th>
                <th className="py-3 px-3">SLOC &amp; Decode</th>
                <th className="py-3 px-3 text-right">System Qty</th>
                <th className="py-3 px-3 text-right bg-blue-50/50">Total Fisik</th>
                <th className="py-3 px-3 text-right bg-blue-50/50">Selisih</th>
                <th className="py-3 px-3 text-center">Status SLOC</th>
                <th className="py-3 px-3 text-center">Status MSLTC</th>
                <th className="py-3 px-3 text-center">Petugas &amp; Waktu</th>
                <th className="py-3 px-3 text-center">Status DCC TA</th>
                <th className="py-3 px-4 text-center">Aksi TA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTasks.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-400">
                    Tidak ada item yang sesuai dengan filter.
                  </td>
                </tr>
              ) : (
                filteredTasks.map((task) => {
                  const isDone = task.status === 'Sudah';
                  const isUnmatch = task.slocMatchStatus === 'Unmatch' || task.condition === 'Unmatch';
                  const isBad = task.msltcStatus === 'SKU Bad';
                  const decoded = decodeSlocCode(task.sloc);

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
                          className="font-mono font-bold text-blue-700 hover:underline"
                        >
                          {task.sloc}
                        </button>
                        <div className="text-[10px] text-slate-400 truncate max-w-[120px]">
                          {decoded.levelName} &bull; {decoded.environmentName}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right font-semibold text-slate-700">
                        {task.systemQty}
                      </td>

                      <td className="py-3 px-3 text-right font-extrabold text-slate-900 bg-blue-50/30">
                        {isDone ? task.actualQty : '-'}
                      </td>

                      <td className="py-3 px-3 text-right font-bold bg-blue-50/30">
                        {!isDone || task.variance === null || task.variance === undefined ? (
                          <span className="text-slate-300">-</span>
                        ) : task.variance === 0 ? (
                          <span className="text-emerald-600 font-extrabold">0 Pas</span>
                        ) : task.variance > 0 ? (
                          <span className="text-blue-600 font-extrabold">+{task.variance}</span>
                        ) : (
                          <span className="text-rose-600 font-extrabold">{task.variance}</span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-center">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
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

                      <td className="py-3 px-3 text-center text-[11px]">
                        <div className="font-semibold text-slate-800">
                          {task.workerName || task.screenedByName || '-'}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {task.workingSavedAt || 'Belum'}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-center">
                        {task.taStatus === 'Approved' ? (
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            Approved DCC
                          </span>
                        ) : task.taStatus === 'Flagged' ? (
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                            Flagged
                          </span>
                        ) : (
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600">
                            Pending Audit
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => handleOpenDetailModal(task)}
                            className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition-colors flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Audit</span>
                          </button>

                          {isDone && task.taStatus !== 'Approved' && (
                            <button
                              onClick={() => handleApproveDcc(task.id)}
                              className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors flex items-center gap-1 shadow-sm"
                              title="Setujui transfer DCC MSLTC"
                            >
                              <Check className="w-3 h-3" />
                              <span>Approve</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detail Audit & Evidence Inspection Modal */}
      {selectedTaskForDetail && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden my-6 animate-scaleUp">
            <div className="bg-indigo-900 text-white px-5 py-4 flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase font-bold tracking-wider text-indigo-300">
                  Verifikasi Technical Audit (TA) MSLTC
                </span>
                <h3 className="font-bold text-lg text-white">Audit Rekonsiliasi DCC</h3>
              </div>
              <button
                onClick={() => setSelectedTaskForDetail(null)}
                className="text-indigo-300 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <div className="flex justify-between items-start">
                  <div>
                    <h4 className="font-extrabold text-slate-900 text-base">{selectedTaskForDetail.sku}</h4>
                    <p className="text-xs text-slate-600 mt-0.5">{selectedTaskForDetail.productName}</p>
                  </div>
                  <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-blue-100 text-blue-800">
                    {selectedTaskForDetail.sloc}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-slate-200 text-center">
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase">System Qty</span>
                    <div className="font-extrabold text-slate-800 text-base">{selectedTaskForDetail.systemQty}</div>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase">Actual Qty</span>
                    <div className="font-extrabold text-indigo-700 text-base">
                      {selectedTaskForDetail.status === 'Sudah' ? selectedTaskForDetail.actualQty : '-'}
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase">Selisih</span>
                      {selectedTaskForDetail.status !== 'Sudah' || selectedTaskForDetail.variance === null || selectedTaskForDetail.variance === undefined ? (
                        <span className="text-slate-400">-</span>
                      ) : selectedTaskForDetail.variance === 0 ? (
                        <span className="text-emerald-600">0 Pas</span>
                      ) : (selectedTaskForDetail.variance ?? 0) > 0 ? (
                        <span className="text-blue-600">+{selectedTaskForDetail.variance} Plus</span>
                      ) : (
                        <span className="text-rose-600">{selectedTaskForDetail.variance} Minus</span>
                      )}
                  </div>
                </div>
              </div>

              {/* SK Screening Findings Details */}
              <div className="text-xs space-y-2 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                <div className="flex justify-between">
                  <span className="text-slate-500">Status SLOC:</span>
                  <strong className={selectedTaskForDetail.slocMatchStatus === 'Unmatch' ? 'text-rose-600' : 'text-emerald-600'}>
                    {selectedTaskForDetail.slocMatchStatus || 'Match'}
                  </strong>
                </div>
                {selectedTaskForDetail.unmatchReason && (
                  <div className="p-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">
                    <span className="font-bold block">Alasan Unmatch SLOC:</span>
                    <span>{selectedTaskForDetail.unmatchReason}</span>
                  </div>
                )}

                <div className="flex justify-between">
                  <span className="text-slate-500">Status MSLTC:</span>
                  <strong className={selectedTaskForDetail.msltcStatus === 'SKU Bad' ? 'text-rose-600' : 'text-blue-600'}>
                    {selectedTaskForDetail.msltcStatus || 'SKU Aman'}
                  </strong>
                </div>
                {selectedTaskForDetail.badStockReason && (
                  <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800">
                    <span className="font-bold block">Alasan Bad Stock:</span>
                    <span>{selectedTaskForDetail.badStockReason}</span>
                  </div>
                )}

                <div className="flex justify-between pt-1 border-t border-slate-200">
                  <span className="text-slate-500">Stockkeeper Lapangan:</span>
                  <strong className="text-slate-800">
                    {selectedTaskForDetail.workerName || selectedTaskForDetail.screenedByName || '-'}
                  </strong>
                </div>

                <div className="flex justify-between">
                  <span className="text-slate-500">Jam Pengerjaan Realtime:</span>
                  <span className="font-mono text-slate-700 font-semibold">
                    {selectedTaskForDetail.workingSavedAt || '-'}
                  </span>
                </div>

                {selectedTaskForDetail.evidencePhotoUrl && (
                  <div className="pt-2 border-t border-slate-200">
                    <span className="text-slate-500 block mb-1 font-semibold">Foto Evidence &amp; Watermark:</span>
                    <img
                      src={selectedTaskForDetail.evidencePhotoUrl}
                      alt="Bukti SK"
                      className="w-full h-44 object-cover rounded-xl border border-slate-300"
                    />
                  </div>
                )}
              </div>

              {/* TA Notes */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Catatan Rekomendasi Audit (TA / QA):
                </label>
                <textarea
                  value={taAuditNotes}
                  onChange={(e) => setTaAuditNotes(e.target.value)}
                  placeholder="Masukkan keterangan verifikasi TA, misal: 'Aman untuk transfer DCC MSLTC'..."
                  rows={2}
                  className="w-full p-2.5 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedTaskForDetail(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                >
                  Tutup
                </button>

                <button
                  type="button"
                  onClick={() => handleFlagTask(selectedTaskForDetail.id)}
                  disabled={isProcessing}
                  className="px-4 py-2 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-300 rounded-xl transition-colors flex items-center gap-1.5"
                >
                  <XCircle className="w-4 h-4 text-rose-600" />
                  <span>Flagging / Tolak</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleApproveDcc(selectedTaskForDetail.id)}
                  disabled={isProcessing}
                  className="px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md transition-colors flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>Approve DCC MSLTC</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
