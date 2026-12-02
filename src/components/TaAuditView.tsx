import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldCheck,
  Search,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Eye,
  X,
  RotateCcw,
  ArrowRight,
  FileCheck2,
  ClipboardCheck,
  FileSpreadsheet,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  CountingTransactionRecord,
  DccAssignmentRecord,
  OfficialRole,
  RecountRequestRecord,
  TaAuditRecord,
  TaAuditResult,
  TaMatchStatus,
  TaValidationStatus,
} from '../types';
import { apiFetch } from '../utils/dccApi';
import { ProductImage } from './ProductImage';
import {
  exportCountingToExcel,
  formatWibTimestamp,
  parseFraudFlags,
} from '../utils/appsheetSync';
import { triggerErrorHaptic, triggerSuccessHaptic } from '../utils/haptics';
import { normalizeRole, OFFICIAL_ROLES } from '../utils/rolePermissions';

interface TaAuditViewProps {
  hubCode: string;
  userRole: OfficialRole;
  userName: string;
}

export const TaAuditView: React.FC<TaAuditViewProps> = ({
  hubCode,
  userRole,
  userName,
}) => {
  const [transactions, setTransactions] = useState<CountingTransactionRecord[]>([]);
  const [assignments, setAssignments] = useState<DccAssignmentRecord[]>([]);
  const [audits, setAudits] = useState<TaAuditRecord[]>([]);
  const [recounts, setRecounts] = useState<RecountRequestRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [activeSubTab, setActiveSubTab] = useState<'queue' | 'history' | 'recounts'>('queue');
  const [search, setSearch] = useState('');
  const [selectedTx, setSelectedTx] = useState<CountingTransactionRecord | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Audit Form State
  const [auditResult, setAuditResult] = useState<TaAuditResult>('CLEARED');
  const [matchStatus, setMatchStatus] = useState<TaMatchStatus>('MATCH');
  const [validationStatus, setValidationStatus] = useState<TaValidationStatus>('APPROVED');
  const [auditNotes, setAuditNotes] = useState('');
  const [recountReason, setRecountReason] = useState('');
  const [confirmDeleteAuditId, setConfirmDeleteAuditId] = useState<string | null>(null);
  const [deletingAuditId, setDeletingAuditId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [shakeModal, setShakeModal] = useState(false);

  const canMakeAuditDecision =
    userRole === 'super_admin' || userRole === 'ta_leader' || userRole === 'ta_mobile';
  const canDeleteAudit = userRole === 'super_admin';

  const loadData = async () => {
    setLoading(true);
    try {
      const [cntRes, asgRes, taRes] = await Promise.all([
        apiFetch<{ transactions: CountingTransactionRecord[] }>(`/api/dcc/counting?hubCode=${hubCode || 'JBG'}`),
        apiFetch<{ assignments: DccAssignmentRecord[] }>(`/api/dcc/assignments?hubCode=${hubCode || 'JBG'}`),
        apiFetch<{ audits: TaAuditRecord[]; recounts: RecountRequestRecord[] }>(
          `/api/dcc/ta-audits?hubCode=${hubCode || 'JBG'}`
        ),
      ]);
      // Audit queue prioritizes submitted (non-draft) countings
      setTransactions((cntRes.transactions || []).filter((t) => !t.isDraft));
      setAssignments(asgRes.assignments || []);
      setAudits(taRes.audits || []);
      setRecounts(taRes.recounts || []);
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal memuat antrean Technical Audit.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [hubCode]);

  const assignmentMap = useMemo(() => {
    const map = new Map<string, DccAssignmentRecord>();
    assignments.forEach((a) => map.set(a.assignmentId, a));
    return map;
  }, [assignments]);

  const latestAuditByCountingId = useMemo(() => {
    const map = new Map<string, TaAuditRecord>();
    audits.forEach((au) => {
      const curr = map.get(au.countingId);
      if (!curr || au.versionNo > curr.versionNo) {
        map.set(au.countingId, au);
      }
    });
    return map;
  }, [audits]);

  const openAuditForm = (tx: CountingTransactionRecord) => {
    setSelectedTx(tx);
    const isMatch = tx.result === 'MATCH' && tx.variance === 0 && tx.slocMatchStatus === 'Match';
    setAuditResult(isMatch ? 'CLEARED' : 'NOT_CLEARED');
    setMatchStatus(isMatch ? 'MATCH' : 'UNMATCH');
    setValidationStatus(isMatch ? 'APPROVED' : 'RECOUNT_REQUIRED');
    setAuditNotes('');
    setRecountReason(isMatch ? '' : `Variance ${tx.variance} (${tx.slocMatchStatus})`);
    setNotice(null);
  };

  const handleSubmitAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTx) return;
    if (validationStatus === 'RECOUNT_REQUIRED' && !recountReason.trim() && !auditNotes.trim()) {
      setNotice({ type: 'error', text: 'Mohon isi alasan Recount terlebih dahulu.' });
      setShakeModal(true);
      triggerErrorHaptic();
      setTimeout(() => setShakeModal(false), 420);
      return;
    }

    setSubmitting(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ audit: TaAuditRecord; gateStatus: string }>('/api/dcc/ta-audits', {
        method: 'POST',
        body: JSON.stringify({
          countingId: selectedTx.countingId,
          auditResult,
          matchStatus,
          validationStatus,
          auditNotes: auditNotes.trim(),
          recountReason: recountReason.trim(),
        }),
      });
      triggerSuccessHaptic();
      setNotice({
        type: 'success',
        text: `Audit ${res.audit.auditId} tersimpan: ${auditResult} + ${matchStatus} (${validationStatus}). Gate: ${res.gateStatus}.`,
      });
      setSelectedTx(null);
      await loadData();
    } catch (err: any) {
      triggerErrorHaptic();
      setNotice({ type: 'error', text: err.message || 'Gagal menyimpan keputusan TA Audit.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteAudit = async (auditId: string) => {
    setDeletingAuditId(auditId);
    setNotice(null);
    try {
      await apiFetch(`/api/dcc/ta-audits/${encodeURIComponent(auditId)}`, { method: 'DELETE' });
      setConfirmDeleteAuditId(null);
      setNotice({ type: 'success', text: `Riwayat audit ${auditId} udah dihapus permanen.` });
      await loadData();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal ngehapus riwayat audit.' });
    } finally {
      setDeletingAuditId(null);
    }
  };

  const filteredTx = useMemo(() => {
    if (!search.trim()) return transactions;
    const q = search.toLowerCase();
    return transactions.filter((t) => {
      const asg = assignmentMap.get(t.assignmentId);
      return (
        t.sku.toLowerCase().includes(q) ||
        t.countingId.toLowerCase().includes(q) ||
        t.assignmentId.toLowerCase().includes(q) ||
        (asg?.productName || '').toLowerCase().includes(q) ||
        (t.countedByName || '').toLowerCase().includes(q)
      );
    });
  }, [transactions, assignmentMap, search]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-slate-900 rounded-3xl p-5 sm:p-6 text-white border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-sky-300 font-semibold">
            <span>HUB {hubCode}</span>
            <span aria-hidden="true">·</span>
            <span>{userRole === 'ta_leader' ? 'TA Leader Validation' : userRole === 'ta_mobile' ? 'Technical Audit Hub JBG' : 'Technical Audit Gate'}</span>
            <span aria-hidden="true">·</span>
            <span>{userName}</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold mt-1 flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-indigo-400" />
            <span>Technical Audit Hub JBG — Validasi &amp; Recount</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300 mt-2">
            <span className="font-semibold text-white">Alur Gate:</span>
            <span>Counting Submitted</span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
            <span>TA Audit (CLEARED + MATCH)</span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
            <span className="text-emerald-300 font-semibold">DCC Process Approved</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={filteredTx.length === 0}
            onClick={() => exportCountingToExcel(filteredTx, hubCode, 'Antrean_TA_Audit')}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl flex items-center gap-2 cursor-pointer disabled:opacity-40"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={loadData}
            className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl flex items-center gap-2 cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang Data Audit</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-medium flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Sub Tabs & Search */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 text-slate-900">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveSubTab('queue')}
            className={`px-3.5 py-2 rounded-lg cursor-pointer transition-colors ${
              activeSubTab === 'queue' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Antrean Audit ({transactions.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('history')}
            className={`px-3.5 py-2 rounded-lg cursor-pointer transition-colors ${
              activeSubTab === 'history' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Riwayat Audit ({audits.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('recounts')}
            className={`px-3.5 py-2 rounded-lg cursor-pointer transition-colors ${
              activeSubTab === 'recounts' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Permintaan Recount ({recounts.length})
          </button>
        </div>

        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari SKU, CountingID, atau Petugas..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      {/* SubTab 1: Audit Queue */}
      {activeSubTab === 'queue' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden text-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 text-slate-200 font-bold text-[11px] uppercase">
                <tr>
                  <th className="p-3">CountingID &amp; SKU</th>
                  <th className="p-3">SLOC (Sys / Act)</th>
                  <th className="p-3 text-right">Avail Sys</th>
                  <th className="p-3 text-right">Total Fisik</th>
                  <th className="p-3 text-right">Variance</th>
                  <th className="p-3">Petugas MP</th>
                  <th className="p-3">Evidence</th>
                  <th className="p-3">Status TA Gate</th>
                  <th className="p-3 text-center">Aksi Audit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-slate-500">
                      Memuat hasil counting untuk Technical Audit...
                    </td>
                  </tr>
                ) : filteredTx.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-slate-500">
                      Belum ada transaksi counting yang disubmit oleh IC/QA.
                    </td>
                  </tr>
                ) : (
                  filteredTx.map((tx) => {
                    const asg = assignmentMap.get(tx.assignmentId);
                    const latestAudit = latestAuditByCountingId.get(tx.countingId);
                    return (
                      <tr key={tx.countingId} className="hover:bg-slate-50">
                        <td className="p-3">
                          <div className="flex items-center gap-2.5">
                            <ProductImage
                              sku={tx.sku}
                              productName={asg?.productName || tx.productName}
                              productType={asg?.productType || tx.productType}
                              imageUrl={tx.imageUrl}
                              autoResolve
                              allowRefresh
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="font-mono font-bold text-indigo-700">{tx.countingId}</div>
                              <div className="font-bold text-slate-900 mt-0.5">{tx.sku}</div>
                              <div className="text-slate-500 line-clamp-1 max-w-[200px]">
                                {asg?.productName || tx.productName || '-'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="p-3 font-mono">
                          <div>Sys: {tx.slocSystem}</div>
                          <div className={tx.slocMatchStatus === 'Match' ? 'text-emerald-700' : 'text-rose-700 font-bold'}>
                            Act: {tx.slocActual} ({tx.slocMatchStatus})
                          </div>
                        </td>
                        <td className="p-3 text-right font-mono tabular-nums font-semibold">
                          {tx.availableSystem}
                        </td>
                        <td className="p-3 text-right font-mono tabular-nums font-bold">
                          {tx.totalFisik}
                        </td>
                        <td
                          className={`p-3 text-right font-mono tabular-nums font-bold ${
                            tx.variance === 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {tx.variance > 0 ? `+${tx.variance}` : tx.variance}
                          <div className="text-[10px] font-sans font-semibold">{tx.result}</div>
                          {(tx.remarks || tx.unmatchReason || tx.badStockReason) && (
                            <div
                              className="text-[10px] font-sans font-normal text-slate-600 line-clamp-2 max-w-[160px] ml-auto mt-0.5"
                              title={[tx.remarks, tx.unmatchReason, tx.badStockReason].filter(Boolean).join(' · ')}
                            >
                              {[tx.remarks, tx.unmatchReason, tx.badStockReason].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-2">
                            {tx.countedByAvatar ? (
                              <img
                                src={tx.countedByAvatar}
                                alt={tx.countedByName || 'MP'}
                                referrerPolicy="no-referrer"
                                className="w-6 h-6 rounded-full object-cover border border-slate-300 shrink-0"
                              />
                            ) : (
                              <span className="w-6 h-6 rounded-full bg-slate-800 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                                {(tx.countedByName || 'MP').slice(0, 2).toUpperCase()}
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 truncate max-w-[130px]">
                                {tx.countedByName || '-'}
                              </div>
                              {tx.countedByRole && (
                                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 uppercase">
                                  {OFFICIAL_ROLES[normalizeRole(tx.countedByRole)]?.shortLabel || tx.countedByRole}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-1">
                            {formatWibTimestamp(tx.submittedAt || tx.createdAt)}
                          </div>
                          {parseFraudFlags(tx.fraudFlagsJson).length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {parseFraudFlags(tx.fraudFlagsJson).map((f) => (
                                <span
                                  key={f.code}
                                  title={f.detail}
                                  className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold inline-flex items-center gap-0.5"
                                >
                                  <ShieldAlert className="w-2.5 h-2.5" />
                                  {f.label}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="p-3">
                          {tx.evidenceUrl ? (
                            <button
                              type="button"
                              onClick={() => setLightboxUrl(tx.evidenceUrl!)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 hover:bg-indigo-100 text-slate-800 rounded-lg font-semibold cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Foto</span>
                            </button>
                          ) : (
                            <span className="text-slate-400">Tidak ada</span>
                          )}
                        </td>
                        <td className="p-3">
                          {latestAudit ? (
                            <div>
                              <div
                                className={`font-bold ${
                                  latestAudit.auditResult === 'CLEARED' ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {latestAudit.auditResult} · {latestAudit.matchStatus}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Val: {latestAudit.validationStatus} (v{latestAudit.versionNo})
                              </div>
                            </div>
                          ) : (
                            <span className="text-amber-700 font-semibold">Menunggu Audit TA</span>
                          )}
                        </td>
                        <td className="p-3 text-center">
                          {canMakeAuditDecision ? (
                            <button
                              type="button"
                              onClick={() => openAuditForm(tx)}
                              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl cursor-pointer inline-flex items-center gap-1"
                            >
                              <ClipboardCheck className="w-3.5 h-3.5" />
                              <span>{latestAudit ? 'Re-Audit' : 'Audit'}</span>
                            </button>
                          ) : (
                            <span className="text-slate-400">View Only</span>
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
      )}

      {/* SubTab 2: Versioned Audit History */}
      {activeSubTab === 'history' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden text-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 text-slate-200 font-bold text-[11px] uppercase">
                <tr>
                  <th className="p-3">AuditID</th>
                  <th className="p-3">SKU &amp; SLOC</th>
                  <th className="p-3 text-right">Sys / Avail</th>
                  <th className="p-3 text-right">Fisik / Var</th>
                  <th className="p-3">Keputusan TA</th>
                  <th className="p-3">Validation</th>
                  <th className="p-3">Auditor &amp; Waktu</th>
                  {canDeleteAudit && <th className="p-3 text-center">Hapus</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {audits.length === 0 ? (
                  <tr>
                    <td colSpan={canDeleteAudit ? 8 : 7} className="p-8 text-center text-slate-500">
                      Belum ada riwayat keputusan Technical Audit nih.
                    </td>
                  </tr>
                ) : (
                  audits.map((au) => (
                    <tr key={au.auditId} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-bold text-indigo-700">
                        {au.auditId} (v{au.versionNo})
                        <div className="text-[11px] text-slate-500 font-normal">{au.countingId}</div>
                      </td>
                      <td className="p-3">
                        <div className="font-bold">{au.sku}</div>
                        <div className="font-mono text-slate-500">{au.sloc}</div>
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums">
                        {au.systemStock} / {au.availableSystem}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums font-bold">
                        {au.physicalResult} (Var {au.variance > 0 ? `+${au.variance}` : au.variance})
                      </td>
                      <td className="p-3 font-bold">
                        <span className={au.auditResult === 'CLEARED' ? 'text-emerald-700' : 'text-rose-700'}>
                          {au.auditResult}
                        </span>{' '}
                        · {au.matchStatus}
                      </td>
                      <td className="p-3 font-semibold">{au.validationStatus}</td>
                      <td className="p-3">
                        <div className="font-semibold">{au.auditorName || '-'}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {formatWibTimestamp(au.createdAt)}
                        </div>
                      </td>
                      {canDeleteAudit && (
                        <td className="p-3 text-center">
                          {confirmDeleteAuditId === au.auditId ? (
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                disabled={deletingAuditId === au.auditId}
                                onClick={() => handleDeleteAudit(au.auditId)}
                                className="px-2 py-1 bg-rose-600 text-white rounded-lg font-bold cursor-pointer"
                              >
                                Yakin?
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteAuditId(null)}
                                className="px-2 py-1 bg-slate-200 text-slate-700 rounded-lg font-bold cursor-pointer"
                              >
                                Gak
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteAuditId(au.auditId)}
                              className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-lg cursor-pointer"
                              title="Hapus Riwayat Audit"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SubTab 3: Open Recount Requests */}
      {activeSubTab === 'recounts' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs text-slate-900 space-y-3">
          {recounts.length === 0 ? (
            <p className="text-center text-xs text-slate-500 py-8">Belum ada permintaan Recount yang tercatat.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {recounts.map((rec) => (
                <div key={rec.recountId} className="p-4 rounded-2xl border border-amber-200 bg-amber-50/50 text-xs space-y-1.5">
                  <div className="flex items-center justify-between font-bold">
                    <span className="font-mono text-amber-900">{rec.recountId} · {rec.sku}</span>
                    <span className="text-amber-800">{rec.status}</span>
                  </div>
                  <div className="text-slate-700">Alasan: {rec.reason}</div>
                  <div className="text-slate-500 font-mono text-[11px]">
                    Parent ASG: {rec.parentAssignmentId}
                    {rec.newAssignmentId ? ` -> Recount ASG: ${rec.newAssignmentId}` : ' (Menunggu Leader Pull)'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Audit Decision Modal */}
      {selectedTx && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmitAudit}
            className={`bg-white rounded-3xl max-w-lg w-full p-6 border border-slate-200 shadow-2xl text-slate-900 space-y-4 my-auto ${
              shakeModal ? 'animate-input-shake' : ''
            }`}
          >
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-mono font-bold text-indigo-700">{selectedTx.countingId}</div>
                <h3 className="text-lg font-bold">Keputusan Technical Audit — {selectedTx.sku}</h3>
                <div className="flex items-center gap-2 mt-1 text-xs text-slate-600">
                  {selectedTx.countedByAvatar ? (
                    <img
                      src={selectedTx.countedByAvatar}
                      alt={selectedTx.countedByName || 'MP'}
                      referrerPolicy="no-referrer"
                      className="w-5 h-5 rounded-full object-cover border border-slate-300"
                    />
                  ) : (
                    <span className="w-5 h-5 rounded-full bg-slate-800 text-white text-[9px] font-bold flex items-center justify-center">
                      {(selectedTx.countedByName || 'MP').slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <span className="font-semibold">{selectedTx.countedByName || '-'}</span>
                  <span className="font-mono text-[11px] text-slate-400">
                    · {formatWibTimestamp(selectedTx.submittedAt || selectedTx.createdAt)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 p-3 rounded-2xl border border-slate-200 font-mono tabular-nums">
              <div><span className="text-slate-500 block font-sans">Available Sys</span><strong>{selectedTx.availableSystem}</strong></div>
              <div><span className="text-slate-500 block font-sans">Total Fisik</span><strong>{selectedTx.totalFisik}</strong></div>
              <div>
                <span className="text-slate-500 block font-sans">Variance</span>
                <strong className={selectedTx.variance === 0 ? 'text-emerald-700' : 'text-rose-700'}>
                  {selectedTx.variance > 0 ? `+${selectedTx.variance}` : selectedTx.variance}
                </strong>
              </div>
            </div>

            {(selectedTx.remarks || selectedTx.unmatchReason || selectedTx.badStockReason) && (
              <div className="p-3 rounded-2xl bg-sky-50 border border-sky-200 text-xs text-sky-950 space-y-1">
                <div className="font-bold">Penjelasan Petugas Lapangan:</div>
                {selectedTx.remarks && <div><strong>Remarks Gap:</strong> {selectedTx.remarks}</div>}
                {selectedTx.unmatchReason && <div><strong>Unmatch SLOC:</strong> {selectedTx.unmatchReason}</div>}
                {selectedTx.badStockReason && <div><strong>Bad Stock / MSLTC:</strong> {selectedTx.badStockReason}</div>}
              </div>
            )}

            {parseFraudFlags(selectedTx.fraudFlagsJson).length > 0 && (
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs space-y-1">
                <div className="font-bold text-rose-800 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" />
                  <span>Deteksi Kecurangan / Anomali Sistem (Skor {selectedTx.fraudScore || 0})</span>
                </div>
                {parseFraudFlags(selectedTx.fraudFlagsJson).map((f) => (
                  <div key={f.code} className="text-rose-700">
                    <strong>[{f.severity}] {f.label}:</strong> {f.detail}
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">TA Audit Gate Status</label>
                <select
                  value={auditResult}
                  onChange={(e) => setAuditResult(e.target.value as TaAuditResult)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                >
                  <option value="CLEARED">CLEARED</option>
                  <option value="NOT_CLEARED">NOT_CLEARED</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Match / Unmatch</label>
                <select
                  value={matchStatus}
                  onChange={(e) => setMatchStatus(e.target.value as TaMatchStatus)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                >
                  <option value="MATCH">MATCH</option>
                  <option value="UNMATCH">UNMATCH</option>
                </select>
              </div>
            </div>

            <div className="text-xs">
              <label className="block font-bold text-slate-700 mb-1">Validation Outcome</label>
              <select
                value={validationStatus}
                onChange={(e) => setValidationStatus(e.target.value as TaValidationStatus)}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
              >
                <option value="APPROVED">APPROVED (Final DCC Process)</option>
                <option value="RECOUNT_REQUIRED">RECOUNT_REQUIRED (Buat Antrean Recount)</option>
                <option value="REJECTED">REJECTED</option>
                <option value="PENDING">PENDING</option>
              </select>
            </div>

            {validationStatus === 'RECOUNT_REQUIRED' && (
              <div className="text-xs">
                <label className="block font-bold text-amber-800 mb-1">Alasan Wajib Recount *</label>
                <input
                  type="text"
                  value={recountReason}
                  onChange={(e) => setRecountReason(e.target.value)}
                  placeholder="Contoh: Selisih fisik tidak wajar, cek ulang rak bawah..."
                  className="w-full px-3 py-2.5 bg-amber-50 border border-amber-300 rounded-xl"
                />
              </div>
            )}

            <div className="text-xs">
              <label className="block font-bold text-slate-700 mb-1">Catatan Auditor TA</label>
              <textarea
                rows={2}
                value={auditNotes}
                onChange={(e) => setAuditNotes(e.target.value)}
                placeholder="Catatan hasil investigasi SLOC / evidence..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
              />
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-xl cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {validationStatus === 'RECOUNT_REQUIRED' ? (
                  <RotateCcw className="w-4 h-4" />
                ) : (
                  <FileCheck2 className="w-4 h-4" />
                )}
                <span>{submitting ? 'Menyimpan...' : 'Simpan Keputusan TA'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Evidence Lightbox */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4 cursor-pointer"
        >
          <div className="max-w-3xl w-full bg-slate-900 rounded-2xl p-3 border border-slate-700" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => setLightboxUrl(null)}
                className="px-3 py-1.5 bg-slate-800 text-white text-xs font-bold rounded-lg cursor-pointer"
              >
                Tutup
              </button>
            </div>
            <img src={lightboxUrl} alt="Foto Evidence Counting" className="w-full max-h-[75vh] object-contain rounded-xl" />
          </div>
        </div>
      )}
    </div>
  );
};
