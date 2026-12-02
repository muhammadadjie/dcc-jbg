import React, { useState, useEffect } from 'react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  Save,
  CheckCircle2,
  AlertTriangle,
  Users,
  ShieldAlert,
  Clock,
  Sparkles,
  Copy,
  Check,
  Trash2,
  Printer,
} from 'lucide-react';
import {
  BaReportRecord,
  CountingTransactionRecord,
  DccAssignmentRecord,
  DccTargetSetting,
  OfficialRole,
  TeamMonitoringSummary,
} from '../types';
import { apiFetch } from '../utils/dccApi';
import { getJakartaTimestampString } from '../utils/rolePermissions';
import { ProductImage } from './ProductImage';
import { formatWibTimestamp, parseFraudFlags } from '../utils/appsheetSync';

interface ProgressMetricsResponse {
  hubCode: string;
  totalMasterSkus: number;
  uniqueSkuAssigned: number;
  uniqueSkuCounted: number;
  totalAssignments: number;
  totalCountingTransactions: number;
  recountTransactions: number;
  completedAssignments: number;
  pendingAssignments: number;
  matchCount: number;
  unmatchCount: number;
  clearedCount: number;
  notClearedCount: number;
  coveragePct: number;
  progressPct: number;
  targets: DccTargetSetting;
}

interface ProgressReportsViewProps {
  hubCode: string;
  userRole: OfficialRole;
  userName: string;
}

export const ProgressReportsView: React.FC<ProgressReportsViewProps> = ({
  hubCode,
  userRole,
  userName,
}) => {
  const [metrics, setMetrics] = useState<ProgressMetricsResponse | null>(null);
  const [assignments, setAssignments] = useState<DccAssignmentRecord[]>([]);
  const [transactions, setTransactions] = useState<CountingTransactionRecord[]>([]);
  const [teamMonitoring, setTeamMonitoring] = useState<TeamMonitoringSummary | null>(null);
  const [loading, setLoading] = useState(false);

  // Filters
  const [periodType, setPeriodType] = useState<'ALL' | 'Daily' | 'Weekly' | 'Monthly' | 'Quarterly'>('ALL');
  const [dateFilter, setDateFilter] = useState('');
  const [productType, setProductType] = useState('ALL');
  const [slocFilter, setSlocFilter] = useState('');

  // Target Form
  const [dailyTarget, setDailyTarget] = useState(50);
  const [weeklyTarget, setWeeklyTarget] = useState(300);
  const [monthlyTarget, setMonthlyTarget] = useState(1200);
  const [quarterlyTarget, setQuarterlyTarget] = useState(3600);
  const [inboundMinDaysDry, setInboundMinDaysDry] = useState(90);
  const [inboundMinDaysPerishable, setInboundMinDaysPerishable] = useState(30);
  const [salesMinDays, setSalesMinDays] = useState(14);
  const [savingTargets, setSavingTargets] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // BA Online Sementara (AI & Cloud SQL)
  const [activeSubView, setActiveSubView] = useState<'OVERVIEW' | 'BA_ONLINE'>('OVERVIEW');
  const [baReports, setBaReports] = useState<BaReportRecord[]>([]);
  const [baSnapshot, setBaSnapshot] = useState<Record<string, any> | null>(null);
  const [baTitle, setBaTitle] = useState(`BA Sementara DCC & TA Hub ${hubCode || 'JBG'}`);
  const [baShift, setBaShift] = useState('Shift Pagi');
  const [baPeriod, setBaPeriod] = useState(new Date().toISOString().slice(0, 10));
  const [baPromptNotes, setBaPromptNotes] = useState('');
  const [baSummaryText, setBaSummaryText] = useState('');
  const [editingBaId, setEditingBaId] = useState<string | undefined>(undefined);
  const [baStatus, setBaStatus] = useState<'DRAFT' | 'FINAL'>('DRAFT');
  const [generatingBa, setGeneratingBa] = useState(false);
  const [savingBa, setSavingBa] = useState(false);
  const [copiedBa, setCopiedBa] = useState(false);

  const canEditTargets =
    userRole === 'super_admin' || userRole === 'leader_hub' || userRole === 'ta_leader';
  const canGenerateBa =
    userRole === 'super_admin' ||
    userRole === 'leader_hub' ||
    userRole === 'ta_leader' ||
    userRole === 'ta_mobile';
  const canViewTeamMonitoring =
    userRole === 'super_admin' ||
    userRole === 'leader_hub' ||
    userRole === 'ta_leader' ||
    userRole === 'ta_mobile';

  const loadAll = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        hubCode: hubCode || 'JBG',
        periodType,
        productType,
      });
      if (dateFilter) qs.set('date', dateFilter);
      if (slocFilter.trim()) qs.set('sloc', slocFilter.trim().toUpperCase());

      const [progRes, asgRes, cntRes, monRes, baRes] = await Promise.all([
        apiFetch<ProgressMetricsResponse>(`/api/dcc/progress?${qs.toString()}`),
        apiFetch<{ assignments: DccAssignmentRecord[] }>(`/api/dcc/assignments?hubCode=${hubCode || 'JBG'}`),
        apiFetch<{ transactions: CountingTransactionRecord[] }>(`/api/dcc/counting?hubCode=${hubCode || 'JBG'}`),
        canViewTeamMonitoring
          ? apiFetch<TeamMonitoringSummary>(`/api/dcc/team-monitoring?hubCode=${hubCode || 'JBG'}`).catch(() => null)
          : Promise.resolve(null),
        apiFetch<{ reports: BaReportRecord[]; snapshot: Record<string, any> }>(
          `/api/dcc/ba-reports?hubCode=${hubCode || 'JBG'}`
        ).catch(() => null),
      ]);

      setMetrics(progRes);
      setAssignments(asgRes.assignments || []);
      setTransactions((cntRes.transactions || []).filter((t) => !t.isDraft));
      setTeamMonitoring(monRes);
      if (baRes) {
        setBaReports(baRes.reports || []);
        setBaSnapshot(baRes.snapshot || null);
      }

      if (progRes.targets) {
        setDailyTarget(progRes.targets.dailyTarget);
        setWeeklyTarget(progRes.targets.weeklyTarget);
        setMonthlyTarget(progRes.targets.monthlyTarget);
        setQuarterlyTarget(progRes.targets.quarterlyTarget);
        setInboundMinDaysDry(progRes.targets.inboundMinDaysDry ?? 90);
        setInboundMinDaysPerishable(progRes.targets.inboundMinDaysPerishable ?? 30);
        setSalesMinDays(progRes.targets.salesMinDays ?? 14);
      }
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal memuat Progress & Laporan.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [hubCode, periodType, productType]);

  const handleGenerateBaAi = async () => {
    setGeneratingBa(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ report: BaReportRecord; snapshot: Record<string, any> }>(
        '/api/dcc/ba-reports/generate',
        {
          method: 'POST',
          body: JSON.stringify({
            hubCode: hubCode || 'JBG',
            title: baTitle.trim() || `BA Sementara DCC & TA Hub ${hubCode || 'JBG'} — ${baPeriod}`,
            periodLabel: baPeriod,
            shiftName: baShift,
            promptNotes: baPromptNotes.trim(),
          }),
        }
      );
      setEditingBaId(res.report.baId);
      setBaTitle(res.report.title);
      setBaSummaryText(res.report.summaryMarkdown);
      setBaStatus(res.report.status === 'FINAL' ? 'FINAL' : 'DRAFT');
      if (res.snapshot) setBaSnapshot(res.snapshot);
      setBaReports((prev) => [res.report, ...prev.filter((r) => r.baId !== res.report.baId)]);
      setNotice({ type: 'success', text: `Draft BA Online ${res.report.baId} berhasil disusun AI dari data Cloud SQL live!` });
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal menyusun BA Sementara dengan AI.' });
    } finally {
      setGeneratingBa(false);
    }
  };

  const handleSaveBaReport = async (targetStatus: 'DRAFT' | 'FINAL') => {
    if (!baSummaryText.trim()) {
      setNotice({ type: 'error', text: 'Isi dokumen BA Sementara belum ada.' });
      return;
    }
    setSavingBa(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ report: BaReportRecord }>('/api/dcc/ba-reports', {
        method: 'POST',
        body: JSON.stringify({
          baId: editingBaId,
          hubCode: hubCode || 'JBG',
          title: baTitle.trim() || `BA Sementara ${hubCode || 'JBG'} — ${baPeriod}`,
          periodLabel: baPeriod,
          shiftName: baShift,
          draftMode: editingBaId ? 'AI_GENERATED' : 'MANUAL',
          metricsSnapshot: baSnapshot || {},
          summaryMarkdown: baSummaryText,
          promptNotes: baPromptNotes.trim(),
          status: targetStatus,
        }),
      });
      setEditingBaId(res.report.baId);
      setBaStatus(res.report.status === 'FINAL' ? 'FINAL' : 'DRAFT');
      setBaReports((prev) => [res.report, ...prev.filter((r) => r.baId !== res.report.baId)]);
      setNotice({ type: 'success', text: `BA ${res.report.baId} disimpan sebagai ${res.report.status}.` });
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Gagal menyimpan BA.' });
    } finally {
      setSavingBa(false);
    }
  };

  const handleDeleteBaReport = async (baId: string) => {
    try {
      await apiFetch(`/api/dcc/ba-reports/${encodeURIComponent(baId)}`, { method: 'DELETE' });
      setBaReports((prev) => prev.filter((r) => r.baId !== baId));
      if (editingBaId === baId) {
        setEditingBaId(undefined);
        setBaSummaryText('');
      }
      setNotice({ type: 'success', text: `BA ${baId} dihapus.` });
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    }
  };

  const handleExportBaPdf = () => {
    if (!baSummaryText.trim()) return;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 26, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(baTitle || `BERITA ACARA SEMENTARA HUB ${hubCode}`, 14, 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(
      `Periode: ${baPeriod} (${baShift}) | Status: ${baStatus} | Disusun oleh: ${userName} | ${getJakartaTimestampString()}`,
      14,
      19
    );
    doc.setTextColor(20, 25, 35);
    doc.setFontSize(10);
    const lines = doc.splitTextToSize(baSummaryText.replace(/[#*`]/g, ''), 182);
    let y = 36;
    for (const line of lines) {
      if (y > 280) {
        doc.addPage();
        y = 18;
      }
      doc.text(line, 14, y);
      y += 5.2;
    }
    doc.save(`BA_Sementara_${hubCode}_${baPeriod}.pdf`);
  };

  const handleSaveTargets = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTargets(true);
    setNotice(null);
    try {
      await apiFetch('/api/dcc/targets', {
        method: 'PUT',
        body: JSON.stringify({
          hubCode: hubCode || 'JBG',
          dailyTarget,
          weeklyTarget,
          monthlyTarget,
          quarterlyTarget,
          inboundMinDaysDry,
          inboundMinDaysPerishable,
          salesMinDays,
        }),
      });
      setNotice({ type: 'success', text: 'Target DCC Hub & batas ED WMS/Sales beres disimpan ke PostgreSQL!' });
      await loadAll();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setSavingTargets(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'CountingID',
      'AssignmentID',
      'StockKey',
      'SKU',
      'HUB',
      'FisikGood',
      'FisikBad',
      'SalesQty',
      'TotalFisik',
      'SystemStock',
      'AvailableSystem',
      'Variance',
      'Result',
      'SLOC_System',
      'SLOC_Actual',
      'SLOC_Match',
      'CountedBy',
      'SubmittedAt',
    ];
    const rows = transactions.map((t) => [
      t.countingId,
      t.assignmentId,
      t.stockKey,
      t.sku,
      t.hubCode,
      t.fisikGood,
      t.fisikBad,
      t.salesQty,
      t.totalFisik,
      t.systemStock,
      t.availableSystem,
      t.variance,
      t.result,
      t.slocSystem,
      t.slocActual,
      t.slocMatchStatus,
      t.countedByName || '',
      t.submittedAt || t.createdAt || '',
    ]);
    const csv = [
      headers.join(','),
      ...rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')),
    ].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TA_HUB_DCC_${hubCode}_Counting_Report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    const summarySheet = XLSX.utils.json_to_sheet([
      {
        HubCode: hubCode,
        TotalMasterSKUs: metrics?.totalMasterSkus ?? 0,
        UniqueSKUAssigned: metrics?.uniqueSkuAssigned ?? 0,
        UniqueSKUCounted: metrics?.uniqueSkuCounted ?? 0,
        CoveragePercent: metrics?.coveragePct ?? 0,
        TotalCountingTransactions: metrics?.totalCountingTransactions ?? 0,
        RecountTransactions: metrics?.recountTransactions ?? 0,
        MatchCount: metrics?.matchCount ?? 0,
        UnmatchCount: metrics?.unmatchCount ?? 0,
        ClearedCount: metrics?.clearedCount ?? 0,
        NotClearedCount: metrics?.notClearedCount ?? 0,
        ExportedAtWIB: getJakartaTimestampString(),
      },
    ]);
    XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary_Progress');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(assignments), 'Assignments');
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        transactions.map((t) => ({
          ...t,
          Timestamp_WIB: formatWibTimestamp(t.submittedAt || t.createdAt),
          Fraud_Alerts: parseFraudFlags(t.fraudFlagsJson).map((f) => f.label).join(' | '),
        }))
      ),
      'Counting_Transactions'
    );
    if (teamMonitoring?.picStats?.length) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(teamMonitoring.picStats), 'Monitoring_PIC');
    }
    if (teamMonitoring?.flaggedTransactions?.length) {
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          teamMonitoring.flaggedTransactions.map((t) => ({
            CountingID: t.countingId,
            SKU: t.sku,
            PIC: t.countedByName,
            Timestamp_WIB: formatWibTimestamp(t.submittedAt || t.createdAt),
            Durasi_Detik: t.countingDurationSec ?? '',
            Skor_Anomali: t.fraudScore ?? 0,
            Indikasi: parseFraudFlags(t.fraudFlagsJson).map((f) => `${f.label}: ${f.detail}`).join(' | '),
          }))
        ),
        'Deteksi_Kecurangan'
      );
    }
    XLSX.writeFile(wb, `TA_HUB_DCC_${hubCode}_Report.xlsx`);
  };

  const handleExportPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

    // Corporate Header Banner
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 297, 28, 'F');

    // Astro Emblem Badge inside PDF
    doc.setFillColor(2, 132, 199);
    doc.roundedRect(14, 6, 16, 16, 3, 3, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text('ASTRO', 22, 15.5, { align: 'center' });

    doc.setFontSize(15);
    doc.text(`TA HUB DCC ${hubCode} — OPERATIONAL PROGRESS & AUDIT REPORT`, 36, 13);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(
      `Dicetak oleh: ${userName} (${userRole.toUpperCase()}) | Waktu (WIB): ${getJakartaTimestampString()}`,
      36,
      20
    );

    autoTable(doc, {
      startY: 34,
      head: [['Master SKU', 'Unique SKU Counted', 'Coverage %', 'Total Counting Tx', 'Recount Tx', 'Match / Unmatch', 'TA Cleared / Not']],
      body: [
        [
          String(metrics?.totalMasterSkus ?? 0),
          String(metrics?.uniqueSkuCounted ?? 0),
          `${metrics?.coveragePct ?? 0}%`,
          String(metrics?.totalCountingTransactions ?? 0),
          String(metrics?.recountTransactions ?? 0),
          `${metrics?.matchCount ?? 0} / ${metrics?.unmatchCount ?? 0}`,
          `${metrics?.clearedCount ?? 0} / ${metrics?.notClearedCount ?? 0}`,
        ],
      ],
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59] },
      styles: { fontSize: 9 },
    });

    const lastY = (doc as any).lastAutoTable?.finalY || 56;
    autoTable(doc, {
      startY: lastY + 8,
      head: [['CountingID', 'SKU', 'SLOC Act', 'Avail Sys', 'Good', 'Bad', 'Sales', 'Total', 'Var', 'Result', 'PIC']],
      body: transactions.slice(0, 200).map((t) => [
        t.countingId,
        t.sku,
        t.slocActual,
        String(t.availableSystem),
        String(t.fisikGood),
        String(t.fisikBad),
        String(t.salesQty),
        String(t.totalFisik),
        String(t.variance),
        t.result,
        t.countedByName || '-',
      ]),
      theme: 'striped',
      headStyles: { fillColor: [2, 132, 199] },
      styles: { fontSize: 8 },
    });

    doc.save(`TA_HUB_DCC_${hubCode}_Official_Report.pdf`);
  };

  return (
    <div className="space-y-5 text-slate-900">
      {/* Header */}
      <div className="bg-slate-900 rounded-3xl p-5 sm:p-6 text-white border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs text-sky-300 font-semibold">
            HUB {hubCode} ·{' '}
            {userRole === 'super_admin'
              ? 'Super Admin Control Hub'
              : userRole === 'leader_hub'
              ? 'Leader HUB Command Center'
              : userRole === 'ta_leader'
              ? 'TA Leader Audit Oversight'
              : 'Technical Audit Hub JBG'}{' '}
            (Asia/Jakarta)
          </div>
          <h2 className="text-xl sm:text-2xl font-bold mt-1 flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-emerald-400" />
            <span>Progress DCC, Coverage SKU &amp; Laporan Tim</span>
          </h2>
          <p className="text-xs text-slate-300 mt-1">
            Recount gak bakal bikin SKU unik dobel. Semua leader bisa pantau langsung tim &amp; temuan anomali di sini.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSubView(activeSubView === 'BA_ONLINE' ? 'OVERVIEW' : 'BA_ONLINE')}
            className={`px-3.5 py-2 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer ${
              activeSubView === 'BA_ONLINE'
                ? 'bg-indigo-500 text-white'
                : 'bg-indigo-600 hover:bg-indigo-500 text-white'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>{activeSubView === 'BA_ONLINE' ? 'Kembali ke Progress' : 'BA Online Sementara (AI)'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>PDF Resmi</span>
          </button>
        </div>
      </div>

      {/* Sub-View Toggle */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white border border-slate-200 rounded-2xl w-fit text-xs font-bold">
        <button
          type="button"
          onClick={() => setActiveSubView('OVERVIEW')}
          className={`min-h-[38px] px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer ${
            activeSubView === 'OVERVIEW' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>Dashboard &amp; Progress</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSubView('BA_ONLINE')}
          className={`min-h-[38px] px-4 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer ${
            activeSubView === 'BA_ONLINE' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>BA Online Sementara (AI · {baReports.length})</span>
        </button>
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

      {activeSubView === 'BA_ONLINE' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: AI BA Generator & Editor */}
          <div className="lg:col-span-8 bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-600" />
                  <span>Berita Acara (BA) Sementara Online — AI &amp; Cloud SQL</span>
                </h3>
                <p className="text-slate-500 mt-0.5">
                  Otomatis tarik ringkasan stok, Gap (+/-), TA Audit, dan kendala langsung dari database Hub {hubCode}.
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg font-bold ${
                  baStatus === 'FINAL' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                }`}
              >
                Status: {baStatus}
              </span>
            </div>

            {baSnapshot && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-slate-50 p-3 rounded-2xl border border-slate-200 font-mono tabular-nums">
                <div>
                  <span className="text-[10px] text-slate-500 block">Counting Submit</span>
                  <strong className="text-sm text-slate-900">{baSnapshot.countingSubmittedTotal ?? 0}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">Akurasi / Match</span>
                  <strong className="text-sm text-emerald-700">{baSnapshot.accuracyPct ?? 0}%</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">LDP (-) / LBH (+)</span>
                  <strong className="text-sm text-rose-700">
                    {baSnapshot.gapMinusLdpCount ?? 0} / {baSnapshot.gapPlusLbhCount ?? 0}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">TA Cleared</span>
                  <strong className="text-sm text-blue-700">
                    {baSnapshot.taClearedCount ?? 0} / {baSnapshot.taAuditsTotal ?? 0}
                  </strong>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-3">
                <label className="block font-bold text-slate-700 mb-1">Judul Berita Acara</label>
                <input
                  type="text"
                  value={baTitle}
                  onChange={(e) => setBaTitle(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Periode / Tanggal</label>
                <input
                  type="date"
                  value={baPeriod}
                  onChange={(e) => setBaPeriod(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Shift Operasional</label>
                <select
                  value={baShift}
                  onChange={(e) => setBaShift(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
                >
                  <option value="Shift Pagi">Shift Pagi</option>
                  <option value="Shift Siang">Shift Siang</option>
                  <option value="Shift Malam">Shift Malam</option>
                  <option value="Full Day Harian">Full Day Harian</option>
                </select>
              </div>
              <div className="flex items-end">
                {canGenerateBa && (
                  <button
                    type="button"
                    disabled={generatingBa}
                    onClick={handleGenerateBaAi}
                    className="w-full min-h-[40px] px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className={`w-4 h-4 ${generatingBa ? 'animate-spin' : ''}`} />
                    <span>{generatingBa ? 'Menyusun AI...' : 'Generate Draft BA (AI)'}</span>
                  </button>
                )}
              </div>
              <div className="sm:col-span-3">
                <label className="block font-bold text-slate-700 mb-1">
                  Catatan Kendala Lapangan / Instruksi Tambahan untuk AI
                </label>
                <input
                  type="text"
                  value={baPromptNotes}
                  onChange={(e) => setBaPromptNotes(e.target.value)}
                  placeholder="Contoh: Ada kendala scanner di chiller, 3 SKU waiting approval adjustment SLOC..."
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Isi Dokumen BA Sementara (Bisa Diedit Manual)</label>
              <textarea
                rows={14}
                value={baSummaryText}
                onChange={(e) => setBaSummaryText(e.target.value)}
                placeholder="Klik 'Generate Draft BA (AI)' di atas untuk menyusun Berita Acara otomatis dari Cloud SQL, atau ketik isi BA langsung di sini..."
                className="w-full p-3.5 bg-slate-50 border border-slate-300 rounded-2xl font-mono text-xs leading-relaxed text-slate-900"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {canGenerateBa && (
                <>
                  <button
                    type="button"
                    disabled={savingBa || !baSummaryText.trim()}
                    onClick={() => handleSaveBaReport('DRAFT')}
                    className="min-h-[42px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Save className="w-4 h-4" />
                    <span>Simpan Draft</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingBa || !baSummaryText.trim()}
                    onClick={() => handleSaveBaReport('FINAL')}
                    className="min-h-[42px] px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Tandai Final</span>
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={!baSummaryText.trim()}
                onClick={async () => {
                  await navigator.clipboard.writeText(baSummaryText);
                  setCopiedBa(true);
                  setTimeout(() => setCopiedBa(false), 2000);
                }}
                className="min-h-[42px] px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                {copiedBa ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                <span>{copiedBa ? 'Tersalin!' : 'Copy WA/Email'}</span>
              </button>
              <button
                type="button"
                disabled={!baSummaryText.trim()}
                onClick={handleExportBaPdf}
                className="min-h-[42px] px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Printer className="w-4 h-4" />
                <span>Download PDF BA</span>
              </button>
            </div>
          </div>

          {/* Right: Saved BA Archive */}
          <div className="lg:col-span-4 bg-white rounded-3xl border border-slate-200 p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h4 className="font-extrabold text-sm text-slate-900">Arsip BA Hub {hubCode}</h4>
              <span className="font-mono text-slate-500">{baReports.length} Dokumen</span>
            </div>
            <div className="space-y-2.5 max-h-[65vh] overflow-y-auto">
              {baReports.length === 0 ? (
                <div className="py-8 text-center text-slate-500">
                  Belum ada BA tersimpan. Klik Generate Draft BA (AI) untuk membuat laporan perdana.
                </div>
              ) : (
                baReports.map((ba) => (
                  <div
                    key={ba.baId}
                    className={`p-3 rounded-2xl border space-y-1.5 ${
                      editingBaId === ba.baId ? 'bg-indigo-50 border-indigo-300' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-bold text-slate-900 line-clamp-2">{ba.title}</div>
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold text-[10px] shrink-0 ${
                          ba.status === 'FINAL' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {ba.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {ba.periodLabel} · {ba.shiftName} · {ba.authorName}
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBaId(ba.baId);
                          setBaTitle(ba.title);
                          setBaPeriod(ba.periodLabel);
                          setBaShift(ba.shiftName);
                          setBaSummaryText(ba.summaryMarkdown);
                          setBaPromptNotes(ba.promptNotes || '');
                          setBaStatus(ba.status === 'FINAL' ? 'FINAL' : 'DRAFT');
                        }}
                        className="flex-1 py-1.5 px-2.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold rounded-lg cursor-pointer"
                      >
                        Buka / Edit
                      </button>
                      {canEditTargets && (
                        <button
                          type="button"
                          onClick={() => handleDeleteBaReport(ba.baId)}
                          className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-lg cursor-pointer"
                          title="Hapus BA"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : (
        <>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
        <select
          value={periodType}
          onChange={(e) => setPeriodType(e.target.value as any)}
          className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
        >
          <option value="ALL">Semua Periode</option>
          <option value="Daily">Daily</option>
          <option value="Weekly">Weekly</option>
          <option value="Monthly">Monthly</option>
          <option value="Quarterly">Quarterly</option>
        </select>
        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
        />
        <select
          value={productType}
          onChange={(e) => setProductType(e.target.value)}
          className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
        >
          <option value="ALL">Semua Product Type</option>
          <option value="DRY">DRY (IC)</option>
          <option value="FRESH">FRESH (QA)</option>
          <option value="FROZEN">FROZEN (QA)</option>
          <option value="CHILLER">CHILLER (QA)</option>
        </select>
        <input
          type="text"
          value={slocFilter}
          onChange={(e) => setSlocFilter(e.target.value)}
          placeholder="Filter SLOC (mis. L2-AMD)"
          className="px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
        />
        <button
          type="button"
          onClick={loadAll}
          className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Terapkan Filter</span>
        </button>
      </div>

      {/* KPI Cards Grid (Strict Tabular Numerals, 1-elevation) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="text-xs text-slate-500 font-semibold">Unique SKU Coverage</div>
          <div className="text-2xl font-black font-mono tabular-nums text-slate-900 mt-1">
            {(metrics?.uniqueSkuCounted ?? 0).toLocaleString('id-ID')}{' '}
            <span className="text-sm font-normal text-slate-500">
              / {(metrics?.totalMasterSkus ?? 0).toLocaleString('id-ID')}
            </span>
          </div>
          <div className="w-full h-2 bg-slate-100 rounded-full mt-3 overflow-hidden">
            <div
              className="h-full bg-blue-600 rounded-full"
              style={{ width: `${Math.min(100, metrics?.coveragePct ?? 0)}%` }}
            />
          </div>
          <div className="text-xs text-blue-700 font-semibold mt-1.5 tabular-nums">
            {metrics?.coveragePct ?? 0}% dari Master SKU
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="text-xs text-slate-500 font-semibold">Assignment Completion</div>
          <div className="text-2xl font-black font-mono tabular-nums text-slate-900 mt-1">
            {metrics?.completedAssignments ?? 0}{' '}
            <span className="text-sm font-normal text-slate-500">/ {metrics?.totalAssignments ?? 0}</span>
          </div>
          <div className="text-xs text-slate-600 mt-3 tabular-nums">
            Pending / In Progress: <strong>{metrics?.pendingAssignments ?? 0}</strong> · Progress:{' '}
            <strong>{metrics?.progressPct ?? 0}%</strong>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="text-xs text-slate-500 font-semibold">Counting &amp; Recount Activity</div>
          <div className="text-2xl font-black font-mono tabular-nums text-slate-900 mt-1">
            {metrics?.totalCountingTransactions ?? 0}{' '}
            <span className="text-xs font-semibold text-slate-500">Transaksi</span>
          </div>
          <div className="text-xs text-amber-700 font-semibold mt-3 tabular-nums">
            Aktivitas Recount: {metrics?.recountTransactions ?? 0} (terpisah dari Unique SKU)
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="text-xs text-slate-500 font-semibold">Match vs TA Audit Gate</div>
          <div className="text-lg font-black font-mono tabular-nums text-slate-900 mt-1">
            <span className="text-emerald-700">{metrics?.matchCount ?? 0} MATCH</span> ·{' '}
            <span className="text-rose-700">{metrics?.unmatchCount ?? 0} UNMATCH</span>
          </div>
          <div className="text-xs text-slate-600 mt-3 tabular-nums">
            TA Gate: <strong className="text-emerald-700">{metrics?.clearedCount ?? 0} CLEARED</strong> ·{' '}
            <strong className="text-rose-700">{metrics?.notClearedCount ?? 0} NOT CLEARED</strong>
          </div>
        </div>
      </div>

      {/* All-Leader Monitoring: Live PIC Activity, Timestamps WIB & Fraud/Bypass/1-ED Detection */}
      {canViewTeamMonitoring && teamMonitoring && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Per-PIC Performance & Integrity Table */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-600" />
                  <h3 className="font-bold text-sm text-slate-900">
                    Monitoring Aktivitas Semua PIC &amp; Kecepatan Counting (WIB)
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-slate-500">
                  {teamMonitoring.picStats.length} Petugas Aktif
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900 text-slate-200 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="p-3">Petugas / Role</th>
                      <th className="p-3 text-right">Tugas / Selesai</th>
                      <th className="p-3 text-right">Match / Gap</th>
                      <th className="p-3 text-right">Rata2 Durasi</th>
                      <th className="p-3 text-center">Alert Anomali</th>
                      <th className="p-3">Submit Terakhir (WIB)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {teamMonitoring.picStats.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-6 text-center text-slate-500">
                          Belum ada aktivitas counting tercatat di Hub {hubCode}.
                        </td>
                      </tr>
                    ) : (
                      teamMonitoring.picStats.map((pic) => (
                        <tr key={pic.uid || pic.name} className="hover:bg-slate-50">
                          <td className="p-3">
                            <div className="font-bold text-slate-900">{pic.name}</div>
                            <div className="text-[10px] font-mono uppercase text-slate-500">{pic.role}</div>
                          </td>
                          <td className="p-3 text-right font-mono tabular-nums">
                            <strong>{pic.completedCount}</strong> / {pic.assignedCount}
                          </td>
                          <td className="p-3 text-right font-mono tabular-nums">
                            <span className="text-emerald-700 font-bold">{pic.matchCount}</span> /{' '}
                            <span className="text-rose-700 font-bold">{pic.unmatchCount}</span>
                          </td>
                          <td className="p-3 text-right font-mono tabular-nums">
                            {pic.avgDurationSec != null ? `${pic.avgDurationSec}d` : '-'}
                          </td>
                          <td className="p-3 text-center">
                            {pic.flaggedCount > 0 ? (
                              <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold font-mono">
                                {pic.flaggedCount} Alert
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                                Bersih
                              </span>
                            )}
                          </td>
                          <td className="p-3 font-mono text-[11px] text-slate-600">
                            {formatWibTimestamp(pic.lastActivityAt)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Fraud / Cheat Detection Feed (Bypass <8s, 1 ED Bulk, Foto Duplikat, Blind Copy) */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col">
              <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-rose-50/70">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-600" />
                  <h3 className="font-bold text-sm text-rose-950">
                    Deteksi Kecurangan (Bypass / 1 ED / Blind Copy)
                  </h3>
                </div>
                <span className="text-[11px] font-bold font-mono text-rose-800">
                  {teamMonitoring.flaggedTransactions.length} Temuan
                </span>
              </div>
              <div className="p-3 space-y-2.5 max-h-80 overflow-y-auto flex-1">
                {teamMonitoring.flaggedTransactions.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    Tidak ada indikasi bypass (&lt;8 detik), input 1 ED seragam, atau foto duplikat yang terdeteksi.
                  </div>
                ) : (
                  teamMonitoring.flaggedTransactions.map((tx) => (
                    <div
                      key={tx.countingId}
                      className="p-3 rounded-xl bg-rose-50/50 border border-rose-200 text-xs space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <ProductImage
                            sku={tx.sku}
                            productName={tx.productName}
                            productType={tx.productType}
                            imageUrl={tx.imageUrl}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="font-mono font-bold text-slate-900 truncate">
                              {tx.sku} · {tx.countedByName || '-'}
                            </div>
                            <div className="text-[11px] text-slate-600 truncate">
                              {tx.productName || tx.countingId}
                            </div>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-mono font-bold text-[10px] shrink-0">
                          Skor {tx.fraudScore || 0}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {parseFraudFlags(tx.fraudFlagsJson).map((f) => (
                          <span
                            key={f.code}
                            title={f.detail}
                            className="px-2 py-0.5 rounded bg-rose-100 text-rose-900 text-[10px] font-bold"
                          >
                            {f.label}
                          </span>
                        ))}
                      </div>
                      <div className="text-[11px] text-rose-800">
                        {parseFraudFlags(tx.fraudFlagsJson).map((f) => f.detail).join(' · ')}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>{formatWibTimestamp(tx.submittedAt || tx.createdAt)}</span>
                        {tx.countingDurationSec != null && <span>· Durasi {tx.countingDurationSec}d</span>}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Live Feed of Latest Submissions with Exact WIB Timestamps */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-600" />
                <h3 className="font-bold text-sm text-slate-900">
                  Feed Hasil Counting Terbaru (Semua PIC · Timestamp WIB)
                </h3>
              </div>
              <span className="text-[11px] text-slate-500 font-mono">
                {teamMonitoring.recentSubmissions.length} Entri Terbaru
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Waktu Submit (WIB)</th>
                    <th className="p-3">SKU &amp; Produk</th>
                    <th className="p-3">PIC Counting</th>
                    <th className="p-3">SLOC Act</th>
                    <th className="p-3 text-right">Fisik / Avail</th>
                    <th className="p-3 text-center">Hasil &amp; Integritas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {teamMonitoring.recentSubmissions.slice(0, 12).map((tx) => (
                    <tr key={tx.countingId} className="hover:bg-slate-50">
                      <td className="p-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {formatWibTimestamp(tx.submittedAt || tx.createdAt)}
                        {tx.countingDurationSec != null && (
                          <div className="text-[10px] text-slate-400">Durasi: {tx.countingDurationSec}d</div>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <ProductImage
                            sku={tx.sku}
                            productName={tx.productName}
                            productType={tx.productType}
                            imageUrl={tx.imageUrl}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="font-mono font-bold text-slate-900">{tx.sku}</div>
                            <div className="text-slate-600 line-clamp-1 max-w-[200px]">{tx.productName || '-'}</div>
                          </div>
                        </div>
                      </td>
                      <td className="p-3 font-semibold text-slate-800">{tx.countedByName || '-'}</td>
                      <td className="p-3 font-mono">{tx.slocActual}</td>
                      <td className="p-3 text-right font-mono tabular-nums">
                        <strong>{tx.totalFisik}</strong> / {tx.availableSystem}
                      </td>
                      <td className="p-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded font-mono font-bold text-[10px] ${
                            tx.result === 'MATCH'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {tx.result} ({tx.variance > 0 ? `+${tx.variance}` : tx.variance})
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Target Monitoring & Configuration */}
      <form onSubmit={handleSaveTargets} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-base">Target Operasional DCC Hub {hubCode}</h3>
            <p className="text-xs text-slate-500">
              Pencapaian unik saat ini: {metrics?.uniqueSkuCounted ?? 0} SKU unik terhitung.
            </p>
          </div>
          {canEditTargets && (
            <button
              type="submit"
              disabled={savingTargets}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{savingTargets ? 'Menyimpan...' : 'Simpan Target'}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          {[
            { label: 'Target Harian', val: dailyTarget, set: setDailyTarget },
            { label: 'Target Mingguan', val: weeklyTarget, set: setWeeklyTarget },
            { label: 'Target Bulanan', val: monthlyTarget, set: setMonthlyTarget },
            { label: 'Target Kuartalan', val: quarterlyTarget, set: setQuarterlyTarget },
          ].map((t) => {
            const pct = t.val > 0 ? Math.min(100, Math.round(((metrics?.uniqueSkuCounted ?? 0) / t.val) * 100)) : 0;
            return (
              <div key={t.label} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <label className="block font-bold text-slate-700">{t.label} (SKU)</label>
                <input
                  type="number"
                  min={1}
                  disabled={!canEditTargets}
                  value={t.val}
                  onChange={(e) => t.set(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg font-mono tabular-nums font-bold disabled:bg-slate-100"
                />
                <div className="text-[11px] text-slate-600 tabular-nums">
                  Realisasi: {metrics?.uniqueSkuCounted ?? 0} / {t.val} ({pct}%)
                </div>
              </div>
            );
          })}
        </div>

        {/* WMS / SuperSheet Shelf-Life Threshold Configuration */}
        <div className="pt-3 border-t border-slate-200">
          <div className="text-xs font-bold text-slate-800 mb-2">
            Aturan Umur Simpan WMS &amp; SuperSheet (Inbound vs Sales)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200 space-y-1">
              <label className="block font-bold text-slate-700">Inbound WMS — DRY (Min Hari)</label>
              <input
                type="number"
                min={1}
                disabled={!canEditTargets}
                value={inboundMinDaysDry}
                onChange={(e) => setInboundMinDaysDry(Math.max(1, Number(e.target.value) || 90))}
                className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-mono tabular-nums font-bold disabled:bg-slate-100"
              />
              <span className="text-[10px] text-slate-500 block">Default 90 hari aman buat masuk gudang WMS DRY.</span>
            </div>

            <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200 space-y-1">
              <label className="block font-bold text-slate-700">Inbound WMS — Perishable (Min Hari)</label>
              <input
                type="number"
                min={1}
                disabled={!canEditTargets}
                value={inboundMinDaysPerishable}
                onChange={(e) => setInboundMinDaysPerishable(Math.max(1, Number(e.target.value) || 30))}
                className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-mono tabular-nums font-bold disabled:bg-slate-100"
              />
              <span className="text-[10px] text-slate-500 block">Default 30 hari buat Fresh / Frozen / Chiller.</span>
            </div>

            <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1">
              <label className="block font-bold text-slate-700">Jalur Sales / Display (Min Hari)</label>
              <input
                type="number"
                min={1}
                disabled={!canEditTargets}
                value={salesMinDays}
                onChange={(e) => setSalesMinDays(Math.max(1, Number(e.target.value) || 14))}
                className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-mono tabular-nums font-bold disabled:bg-slate-100"
              />
              <span className="text-[10px] text-slate-500 block">Default 14 hari masih oke buat jalur Sales / promo.</span>
            </div>
          </div>
        </div>
      </form>
        </>
      )}
    </div>
  );
};
