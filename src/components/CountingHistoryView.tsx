import React, { useState, useEffect, useMemo } from 'react';
import {
  History,
  Search,
  RefreshCw,
  Download,
  FileSpreadsheet,
  Eye,
  X,
  RotateCcw,
  ShieldCheck,
  Filter,
  AlertTriangle,
  Trash2,
} from 'lucide-react';
import { CountingTransactionRecord, OfficialRole } from '../types';
import { apiFetch } from '../utils/dccApi';
import { getJakartaTimestampString, normalizeRole, OFFICIAL_ROLES } from '../utils/rolePermissions';
import { ProductImage } from './ProductImage';
import {
  exportCountingToExcel,
  formatWibTimestamp,
  parseFraudFlags,
  parseRawDataJson,
} from '../utils/appsheetSync';

interface CountingHistoryViewProps {
  hubCode: string;
  userRole: OfficialRole;
  userName: string;
}

export const CountingHistoryView: React.FC<CountingHistoryViewProps> = ({
  hubCode,
  userRole,
  userName,
}) => {
  const [rows, setRows] = useState<CountingTransactionRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Comprehensive History Filters (Section J)
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [slocFilter, setSlocFilter] = useState('');
  const [batchFilter, setBatchFilter] = useState('');
  const [resultFilter, setResultFilter] = useState('ALL');
  const [recountFilter, setRecountFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [showDrafts, setShowDrafts] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [detailTx, setDetailTx] = useState<CountingTransactionRecord | null>(null);
  const isSuperAdminRole = userRole === 'super_admin';

  const loadHistory = async () => {
    setLoading(true);
    setNotice(null);
    try {
      const qs = new URLSearchParams({ hubCode: hubCode || 'JBG' });
      if (search.trim()) qs.set('search', search.trim());
      if (dateFrom) qs.set('dateFrom', dateFrom);
      if (dateTo) qs.set('dateTo', dateTo);
      if (slocFilter.trim()) qs.set('sloc', slocFilter.trim().toUpperCase());
      if (batchFilter.trim()) qs.set('batchCode', batchFilter.trim());
      if (resultFilter !== 'ALL') qs.set('result', resultFilter);
      if (recountFilter !== 'ALL') qs.set('isRecount', recountFilter);
      if (sourceFilter !== 'ALL') qs.set('sourceType', sourceFilter);

      const res = await apiFetch<{ transactions: CountingTransactionRecord[] }>(
        `/api/dcc/counting?${qs.toString()}`
      );
      setRows(res.transactions || []);
    } catch (err: any) {
      setNotice(err.message || 'Gagal memuat riwayat counting.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [hubCode, resultFilter, recountFilter, sourceFilter]);

  const visibleRows = useMemo(() => {
    return rows.filter((r) => {
      if (!showDrafts && r.isDraft) return false;
      if (userRole === 'ic' && r.productType && r.productType !== 'DRY') return false;
      if (userRole === 'qa' && r.productType === 'DRY') return false;
      return true;
    });
  }, [rows, showDrafts, userRole]);

  const summary = useMemo(() => {
    const submitted = visibleRows.filter((r) => !r.isDraft);
    return {
      total: visibleRows.length,
      match: submitted.filter((r) => r.result === 'MATCH').length,
      unmatch: submitted.filter((r) => r.result === 'UNMATCH').length,
      recounts: visibleRows.filter((r) => r.isRecount).length,
      drafts: visibleRows.filter((r) => r.isDraft).length,
    };
  }, [visibleRows]);

  const handleExportExcel = () => {
    if (visibleRows.length === 0) return;
    exportCountingToExcel(visibleRows, hubCode, `Counting_History_${userRole.toUpperCase()}`);
  };

  const handleDeleteCounting = async (countingId: string) => {
    try {
      await apiFetch(`/api/dcc/counting/${encodeURIComponent(countingId)}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      if (detailTx?.countingId === countingId) setDetailTx(null);
      await loadHistory();
    } catch (err: any) {
      setNotice(err.message || 'Gagal menghapus riwayat counting.');
    }
  };

  const handleExportCsv = () => {
    if (visibleRows.length === 0) return;
    const headers = [
      'CountingID',
      'AssignmentID',
      'Source',
      'Ver',
      'Recount',
      'SKU',
      'ProductName',
      'SLOC_Actual',
      'Avail',
      'TotalFisik',
      'Gap',
      'Result',
      'TA_Validation',
      'PIC',
      'Time_WIB',
    ];
    const data = visibleRows.map((r) => [
      r.countingId,
      r.assignmentId,
      r.sourceType || 'LIVE',
      `v${r.versionNo}`,
      r.isRecount ? 'RECOUNT' : 'INITIAL',
      r.sku,
      r.productName || '-',
      r.slocActual,
      r.availableSystem,
      r.totalFisik,
      r.variance,
      r.result,
      r.latestAudit?.validationStatus || 'PENDING',
      r.countedByName || '-',
      r.createdAt ? getJakartaTimestampString(new Date(r.createdAt)) : '-',
    ]);
    const csv = [headers.join(','), ...data.map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Counting_History_${hubCode}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 text-slate-900">
      {/* Header */}
      <div className="bg-slate-900 rounded-2xl border border-slate-800 p-5 sm:p-6 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs text-sky-300 font-semibold">
            IMMUTABLE AUDIT TRAIL · HUB {hubCode} · {userName}
          </div>
          <h2 className="text-xl sm:text-2xl font-bold mt-1 flex items-center gap-2">
            <History className="w-6 h-6 text-sky-400" />
            <span>Counting History &amp; Riwayat Recount</span>
          </h2>
          <p className="text-xs text-slate-300 mt-1">
            Seluruh riwayat counting tersimpan permanen (append-only, tanpa penghapusan). Menampilkan versi batch, status Match/Unmatch, hasil recount, dan validasi Technical Audit.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={visibleRows.length === 0}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Download className="w-4 h-4" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={visibleRows.length === 0}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={loadHistory}
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono tabular-nums">
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <span className="font-sans text-xs text-slate-500 block">Total Record</span>
          <strong className="text-xl text-slate-900">{summary.total}</strong>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <span className="font-sans text-xs text-emerald-700 font-semibold block">MATCH</span>
          <strong className="text-xl text-emerald-700">{summary.match}</strong>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <span className="font-sans text-xs text-rose-700 font-semibold block">UNMATCH / GAP</span>
          <strong className="text-xl text-rose-700">{summary.unmatch}</strong>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <span className="font-sans text-xs text-amber-700 font-semibold block">Recount Chain</span>
          <strong className="text-xl text-amber-700">{summary.recounts}</strong>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <span className="font-sans text-xs text-slate-500 block">Draft Batch</span>
          <strong className="text-xl text-slate-700">{summary.drafts}</strong>
        </div>
      </div>

      {/* Multi-Criteria Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 text-xs">
        <div className="flex items-center gap-1.5 font-bold text-slate-700">
          <Filter className="w-3.5 h-3.5 text-blue-600" />
          <span>Filter Riwayat Counting</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadHistory()}
              placeholder="Cari SKU, Nama Produk, PIC, CountingID..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
            />
          </div>
          <input
            type="text"
            value={slocFilter}
            onChange={(e) => setSlocFilter(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadHistory()}
            placeholder="Filter SLOC (mis. L2-AMD)"
            className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
          />
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="Dari Tanggal"
            className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="Sampai Tanggal"
            className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
          />
          <select
            value={resultFilter}
            onChange={(e) => setResultFilter(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
          >
            <option value="ALL">Semua Hasil (Match &amp; Unmatch)</option>
            <option value="MATCH">MATCH</option>
            <option value="UNMATCH">UNMATCH</option>
            <option value="PENDING">PENDING (Draft)</option>
          </select>
          <select
            value={recountFilter}
            onChange={(e) => setRecountFilter(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
          >
            <option value="ALL">Semua Counting &amp; Recount</option>
            <option value="true">Khusus Recount</option>
            <option value="false">Counting Awal</option>
          </select>
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
          >
            <option value="ALL">Semua Sumber Data</option>
            <option value="LIVE">Live Mobile Counting</option>
            <option value="IMPORTED_HISTORY">Imported Excel History</option>
            <option value="BACKUP_HISTORY">Imported Backup Sheet</option>
          </select>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value)}
              placeholder="Filter Batch / Sheet..."
              className="flex-1 px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
            />
            <button
              type="button"
              onClick={loadHistory}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl cursor-pointer shrink-0"
            >
              Cari
            </button>
          </div>
        </div>
        <label className="inline-flex items-center gap-2 text-slate-600 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={showDrafts}
            onChange={(e) => setShowDrafts(e.target.checked)}
            className="accent-blue-600"
          />
          <span>Tampilkan input Draft Batch (Save Input sebelum Submit)</span>
        </label>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
          {notice}
        </div>
      )}

      {/* History Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900 text-slate-200 font-bold uppercase text-[11px]">
              <tr>
                <th className="p-3">ID &amp; Versi</th>
                <th className="p-3">SKU &amp; Produk</th>
                <th className="p-3">SLOC (Sys / Act)</th>
                <th className="p-3 text-right">Avail</th>
                <th className="p-3 text-right">Good/Bad/Sales</th>
                <th className="p-3 text-right">Total</th>
                <th className="p-3 text-center">Gap &amp; Status</th>
                <th className="p-3">Validasi TA</th>
                <th className="p-3">PIC &amp; Waktu (WIB)</th>
                <th className="p-3 text-center">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-slate-500">
                    Memuat riwayat counting dari PostgreSQL...
                  </td>
                </tr>
              ) : visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-slate-500">
                    Belum ada transaksi counting yang cocok dengan filter ini.
                  </td>
                </tr>
              ) : (
                visibleRows.map((tx) => {
                  const statusTone =
                    tx.result === 'MATCH'
                      ? 'bg-emerald-100 text-emerald-800'
                      : tx.result === 'UNMATCH'
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-amber-100 text-amber-800';
                  return (
                    <tr key={tx.countingId} className="hover:bg-slate-50">
                      <td className="p-3 font-mono">
                        <div className="font-bold text-blue-700">{tx.countingId}</div>
                        <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1">
                          <span>v{tx.versionNo}</span>
                          {tx.isRecount && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold inline-flex items-center gap-0.5">
                              <RotateCcw className="w-2.5 h-2.5" /> RECOUNT
                            </span>
                          )}
                          {tx.sourceType && tx.sourceType !== 'LIVE' && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                              {tx.sourceType === 'BACKUP_HISTORY' ? 'BACKUP' : 'EXCEL'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="flex items-center gap-2.5">
                          <ProductImage
                            sku={tx.sku}
                            productName={tx.productName}
                            productType={tx.productType}
                            imageUrl={tx.imageUrl}
                            autoResolve
                            allowRefresh
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="font-mono font-bold text-slate-900">{tx.sku}</div>
                            <div className="text-slate-600 line-clamp-1 max-w-[200px]">
                              {tx.productName || tx.remarks || '-'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="p-3 font-mono">
                        <div className="text-slate-500 text-[11px]">Sys: {tx.slocSystem}</div>
                        <div className={tx.slocMatchStatus === 'Match' ? 'text-slate-900 font-semibold' : 'text-rose-700 font-bold'}>
                          Act: {tx.slocActual}
                        </div>
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums">{tx.availableSystem}</td>
                      <td className="p-3 text-right font-mono tabular-nums text-[11px] text-slate-600">
                        {tx.fisikGood} / {tx.fisikBad} / {tx.salesQty}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        {tx.totalFisik}
                      </td>
                      <td className="p-3 text-center font-mono tabular-nums">
                        <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${statusTone}`}>
                          {tx.result} ({tx.variance > 0 ? `+${tx.variance}` : tx.variance})
                        </span>
                        {(tx.remarks || tx.unmatchReason || tx.badStockReason) && (
                          <div
                            className="font-sans text-[10px] text-slate-600 mt-1 max-w-[170px] line-clamp-2 mx-auto"
                            title={[tx.remarks, tx.unmatchReason, tx.badStockReason].filter(Boolean).join(' · ')}
                          >
                            {[tx.remarks, tx.unmatchReason, tx.badStockReason].filter(Boolean).join(' · ')}
                          </div>
                        )}
                        {parseFraudFlags(tx.fraudFlagsJson).length > 0 && (
                          <div className="mt-1 flex flex-wrap justify-center gap-1 font-sans">
                            {parseFraudFlags(tx.fraudFlagsJson).map((f) => (
                              <span
                                key={f.code}
                                title={f.detail}
                                className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold inline-flex items-center gap-0.5"
                              >
                                <AlertTriangle className="w-2.5 h-2.5" />
                                {f.label}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        {tx.latestAudit ? (
                          <div>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 ${
                                tx.latestAudit.validationStatus === 'APPROVED'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : tx.latestAudit.validationStatus === 'RECOUNT_REQUIRED'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              <ShieldCheck className="w-3 h-3" />
                              {tx.latestAudit.validationStatus}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400 text-[11px]">
                            {tx.isDraft ? 'Draft' : 'Pending TA'}
                          </span>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          {tx.countedByAvatar ? (
                            <img
                              src={tx.countedByAvatar}
                              alt={tx.countedByName || 'PIC'}
                              referrerPolicy="no-referrer"
                              className="w-6 h-6 rounded-full object-cover border border-slate-300 shrink-0"
                            />
                          ) : (
                            <span className="w-6 h-6 rounded-full bg-slate-800 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                              {(tx.countedByName || 'MP').slice(0, 2).toUpperCase()}
                            </span>
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-800 truncate max-w-[140px]">
                              {tx.countedByName || '-'}
                            </div>
                            <div className="text-[10px] text-slate-500 flex items-center gap-1">
                              {tx.countedByRole && (
                                <span className="px-1 py-0.2 rounded bg-slate-100 text-slate-700 font-bold uppercase">
                                  {OFFICIAL_ROLES[normalizeRole(tx.countedByRole)]?.shortLabel || tx.countedByRole}
                                </span>
                              )}
                              {tx.countedByUsername && <span className="font-mono">@{tx.countedByUsername}</span>}
                            </div>
                          </div>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-1">
                          {formatWibTimestamp(tx.submittedAt || tx.createdAt)}
                        </div>
                        {tx.countingDurationSec != null && (
                          <div className="text-[10px] text-slate-400 font-mono tabular-nums">
                            Durasi: {tx.countingDurationSec} detik
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailTx(tx)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-blue-700 cursor-pointer"
                            title="Lihat Detail & Evidence"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {isSuperAdminRole && (
                            confirmDeleteId === tx.countingId ? (
                              <button
                                type="button"
                                onClick={() => handleDeleteCounting(tx.countingId)}
                                className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                              >
                                Hapus?
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(tx.countingId)}
                                className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                                title="Hapus Transaksi Counting"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )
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

      {/* Immutable Record Detail Modal */}
      {detailTx && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-xl w-full p-5 border border-slate-200 shadow-2xl space-y-4 my-auto">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <ProductImage
                  sku={detailTx.sku}
                  productName={detailTx.productName}
                  productType={detailTx.productType}
                  imageUrl={detailTx.imageUrl}
                  autoResolve
                  allowRefresh
                  size="lg"
                />
                <div className="min-w-0">
                  <div className="font-mono text-xs font-bold text-blue-700">
                    {detailTx.countingId} · Assignment {detailTx.assignmentId}
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                    {detailTx.sku} — {detailTx.productName || 'Detail Transaksi'}
                  </h3>
                  <div className="flex items-center gap-2 mt-1 text-xs text-slate-700">
                    {detailTx.countedByAvatar ? (
                      <img
                        src={detailTx.countedByAvatar}
                        alt={detailTx.countedByName || 'PIC'}
                        referrerPolicy="no-referrer"
                        className="w-5 h-5 rounded-full object-cover border border-slate-300"
                      />
                    ) : (
                      <span className="w-5 h-5 rounded-full bg-slate-800 text-white text-[9px] font-bold flex items-center justify-center">
                        {(detailTx.countedByName || 'MP').slice(0, 2).toUpperCase()}
                      </span>
                    )}
                    <span className="font-semibold">{detailTx.countedByName || '-'}</span>
                    {detailTx.countedByRole && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-bold uppercase text-slate-700">
                        {OFFICIAL_ROLES[normalizeRole(detailTx.countedByRole)]?.shortLabel || detailTx.countedByRole}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                    {formatWibTimestamp(detailTx.submittedAt || detailTx.createdAt)}
                    {detailTx.countingDurationSec != null ? ` · Durasi ${detailTx.countingDurationSec} detik` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailTx(null)}
                className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {parseFraudFlags(detailTx.fraudFlagsJson).length > 0 && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs space-y-1">
                <div className="font-bold text-rose-800 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  <span>Peringatan Integritas / Deteksi Kecurangan (Skor {detailTx.fraudScore || 0})</span>
                </div>
                {parseFraudFlags(detailTx.fraudFlagsJson).map((f) => (
                  <div key={f.code} className="text-rose-700">
                    <strong>[{f.severity}] {f.label}:</strong> {f.detail}
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs font-mono tabular-nums">
              <div><span className="font-sans text-slate-500 block">Available Sys</span><strong>{detailTx.availableSystem}</strong></div>
              <div><span className="font-sans text-slate-500 block">Total Fisik</span><strong>{detailTx.totalFisik}</strong></div>
              <div>
                <span className="font-sans text-slate-500 block">Gap (+/-)</span>
                <strong className={detailTx.variance === 0 ? 'text-emerald-700' : 'text-rose-700'}>
                  {detailTx.variance > 0 ? `+${detailTx.variance}` : detailTx.variance}
                </strong>
              </div>
              <div><span className="font-sans text-slate-500 block">SLOC Sistem</span><strong>{detailTx.slocSystem}</strong></div>
              <div><span className="font-sans text-slate-500 block">SLOC Aktual</span><strong>{detailTx.slocActual}</strong></div>
              <div><span className="font-sans text-slate-500 block">Batch / Ver</span><strong>{detailTx.batchCode || '-'} (v{detailTx.versionNo})</strong></div>
            </div>

            <div className="text-xs space-y-1.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div><strong>Remarks / Alasan Gap:</strong> {detailTx.remarks || '-'}</div>
              <div><strong>Unmatch Reason / Ket SLOC:</strong> {detailTx.unmatchReason || detailTx.ketSloc || '-'}</div>
              <div>
                <strong>Bad Stock / MSLTC:</strong> {detailTx.msltcStatus || 'SKU Aman'}
                {detailTx.wmsContext ? ` · Mode ${detailTx.wmsContext}` : ''}
                {detailTx.wmsMinDays ? ` (Min ${detailTx.wmsMinDays}h)` : ''}
                {detailTx.badStockReason ? ` (${detailTx.badStockReason})` : ''}
              </div>
              {detailTx.geoLocation && <div><strong>Lokasi GPS:</strong> <span className="font-mono">{detailTx.geoLocation}</span></div>}
              {detailTx.latestAudit && (
                <div className="pt-1 border-t border-slate-200 text-indigo-800">
                  <strong>Keputusan TA ({detailTx.latestAudit.auditId}):</strong>{' '}
                  {detailTx.latestAudit.auditResult} · {detailTx.latestAudit.validationStatus}{' '}
                  {detailTx.latestAudit.auditNotes ? `— ${detailTx.latestAudit.auditNotes}` : ''}
                </div>
              )}
            </div>

            {Object.keys(parseRawDataJson(detailTx.rawDataJson)).length > 0 && (
              <div className="grid grid-cols-2 gap-2 max-h-40 overflow-y-auto bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
                {Object.entries(parseRawDataJson(detailTx.rawDataJson)).map(([k, v]) => (
                  <div key={k} className="truncate">
                    <span className="text-[10px] text-slate-500 block truncate">{k}</span>
                    <strong>{v || '-'}</strong>
                  </div>
                ))}
              </div>
            )}

            {detailTx.evidenceUrl && (
              <div>
                <div className="text-xs font-bold text-slate-700 mb-1.5">Foto Bukti (Evidence)</div>
                <img
                  src={detailTx.evidenceUrl}
                  alt="Evidence Counting"
                  className="w-full max-h-64 object-contain rounded-xl border border-slate-200 bg-slate-100"
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
